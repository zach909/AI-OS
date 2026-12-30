"""Everything AI-OS takes from KOS: the model, passwords, the file journal and the system tools.

AI-OS adds no security of its own. The rules are the ones KOS already applies to its own agent
runner: ``agent.run`` to start, ``agent.tool`` to read (once) and to change a file (every time), and
every change journalled with a sealed before-copy so it can be undone (also from ``kos aiaudit``).
"""

import hashlib
import json
import os
import shutil
import sys
import time
import urllib.request
from pathlib import Path


def _find_kos():
    """Put the KOS source on sys.path: KOS_SRC, an installed package, /opt/kos, or where `kos` is."""
    found = shutil.which("kos")
    places = [os.environ.get("KOS_SRC"), "/opt/kos",
              str(Path(found).resolve().parent.parent) if found else None]
    try:
        import kos  # noqa: F401
        return
    except ImportError:
        pass
    for place in places:
        if place and Path(place, "kos", "agentrun.py").is_file():
            sys.path.insert(0, place)
            return
    raise ImportError("KOS was not found. Set KOS_SRC to a copy of zach909/kernal-os.")


_find_kos()

from kos import agentrun, agenttools, ai, aijournal, elevate, portable  # noqa: E402
from kos.auth import AuthError, Authority, AuthorizationDenied  # noqa: E402
from kos.paths import Paths, atomic_write  # noqa: E402
from kos.syncer import Applier, SyncError  # noqa: E402

MAX_FILE = aijournal.MAX_SNAPSHOT   # anything bigger could not be undone, so it is not changed
LOOKS = ("memory", "load", "battery", "network", "settings", "apps", "security", "log", "clock")


class Refused(Exception):
    """Something could not be done; the text is fit to show the person and the model."""


class Denied(Exception):
    """The person said no. The request stops here, as a KOS agent run does."""


class KosModel:
    """The model set with `kos ai set` (or `kos model start`). It must be on this computer."""

    def __init__(self, paths, timeout=600):
        try:
            self.endpoint = agentrun.local_endpoint(paths)
        except agentrun.AgentError as e:
            raise Refused(str(e)) from None
        if self.endpoint.provider != "openai":
            raise Refused("AI-OS needs a local server with an OpenAI-style chat address")
        self.paths, self.timeout = paths, timeout

    def reply(self, messages, on_text=lambda s: None, max_tokens=700):
        body = {"model": self.endpoint.model, "messages": messages, "stream": True,
                "temperature": 0, "max_tokens": max_tokens}
        request = urllib.request.Request(self.endpoint.url, data=json.dumps(body).encode(),
                                         headers={"content-type": "application/json"}, method="POST")
        pieces, size = [], 0
        try:
            # KOS's opener for a local model: no proxy, no redirects.
            with ai._opener(self.endpoint).open(request, timeout=self.timeout) as response:
                for line in response:
                    size += len(line)
                    if size > 4 * ai.MAX_REPLY_BYTES:
                        break
                    if not line.startswith(b"data:"):
                        continue
                    data = line[5:].strip()
                    if data == b"[DONE]":
                        break
                    choices = json.loads(data).get("choices") or [{}]
                    piece = choices[0].get("delta", {}).get("content")
                    if isinstance(piece, str) and piece:
                        pieces.append(piece)
                        on_text(piece)
        except (OSError, ValueError, AttributeError) as e:
            ai.log(self.paths, "aios", self.endpoint.host, "failed")
            raise Refused("could not get an answer from the model on this computer") from e
        ai.log(self.paths, "aios", self.endpoint.host, "allowed")
        return "".join(pieces)


class Machine:
    """The person's files and computer, reached only through KOS's permissions."""

    def __init__(self, paths, folder, prompter):
        self.paths = paths
        self.authority = Authority(paths, prompter, elevation=elevate.Session(paths))
        folder = Path(folder).expanduser()
        if folder.is_symlink():
            raise Refused(f"{folder} is a link")
        folder.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.folder = folder.resolve()
        for own in (paths.state.resolve(), paths.etc.resolve()):
            if self.folder in (own, *own.parents) or own in self.folder.parents:
                raise Refused("the files folder cannot hold, or be inside, KOS's own data")
        self.applier = Applier(self.folder)
        self.run = aijournal.new_run_id()
        self.read_allowed = False
        with self.authority.once():          # one password to start: the run, and seeing file names
            with self.authority.authorize("agent.run", str(self.folder)) as grant:
                try:
                    self.journal = aijournal.Journal.open(paths, grant)
                    self.journal.run_started(self.run, "AI-OS session", str(self.folder))
                except aijournal.JournalError as e:
                    raise Refused(f"no undo journal, so AI-OS will not start: {e}") from None
            self.authority.authorize("agent.tool", "list_files: see the file names").close()
        self.tools = agenttools.system_tools(paths, self.authority)

    def close(self):
        try:
            self.journal.run_ended(self.run, "shut down", "")
        except (aijournal.JournalError, OSError):
            pass
        self.journal.close()

    # ---- files ----------------------------------------------------------------------------------

    def path(self, name):
        try:
            portable.safe_relative(name)
            if any(part.startswith(".") for part in name.split("/")) or not name.isprintable():
                raise Refused(f"hidden or unprintable names are not allowed: {name!r}")
            return self.applier._target(name)
        except (portable.PathRefused, SyncError) as e:
            raise Refused(str(e)) from None

    def names(self):
        found = []
        for root, dirs, files in os.walk(self.folder):
            dirs[:] = sorted(d for d in dirs if not d.startswith("."))
            for f in sorted(files):
                p = Path(root, f)
                if not f.startswith(".") and p.is_file() and not p.is_symlink():
                    found.append(p.relative_to(self.folder).as_posix())
            if len(found) >= 200:
                break
        return found[:200]

    def exists(self, name):
        return self.path(name).is_file()

    def raw_read(self, name):
        path = self.path(name)
        if not path.is_file():
            raise Refused(f"no file named {name}")
        if path.stat().st_size > MAX_FILE:
            raise Refused(f"{name} is too large to open")
        return path.read_bytes().decode("utf-8", errors="replace")

    def read(self, name):
        """The model wants to see a file: asked once per session."""
        if not self.read_allowed:
            self._allow(f"read_file: read {name}")
            self.read_allowed = True
        text = self.raw_read(name)
        self._note("aios.read", f"read {name}", "once", "done", [])
        return text

    def write(self, name, text):
        data = text.encode("utf-8", errors="replace")
        if len(data) > MAX_FILE:
            raise Refused(f"{name} would be too large")
        self._change("aios.save", f"SAVE {name} ({len(data)} bytes)", name, data)

    def append(self, name, text):
        old = self.raw_read(name) if self.exists(name) else ""
        if "\ufffd" in old:
            raise Refused(f"{name} is not plain text, so it is left alone")
        if old and not old.endswith("\n"):
            old += "\n"
        data = (old + text).encode("utf-8", errors="replace")
        if len(data) > MAX_FILE:
            raise Refused(f"{name} would be too large")
        self._change("aios.add", f"ADD to {name}", name, data)

    def delete(self, name):
        if not self.exists(name):
            raise Refused(f"no file named {name}")
        self._change("aios.delete", f"DELETE {name}", name, None)

    def _change(self, tool, what, name, data):
        path = self.path(name)
        if path.is_dir():
            raise Refused(f"{name} is a folder")
        before = self.journal.capture([path])
        if not before[0].reversible:
            raise Refused(f"{name} could not be undone (too large or not a plain file), so it is left alone")
        self._allow(f"{tool}: {what}", tool, what)
        try:
            if data is None:
                path.unlink()
            else:
                path.parent.mkdir(parents=True, exist_ok=True)
                atomic_write(self.path(name), data, 0o600)
        except OSError as e:
            raise Refused(f"could not change {name}: {e.strerror}") from None
        self._note(tool, what, "every", "done", before)

    def _allow(self, target, tool="aios.read", what=""):
        try:
            self.authority.authorize("agent.tool", target).close()
        except AuthorizationDenied as e:
            self._note(tool, what or target, "every", "denied", [])
            raise Denied(str(e)) from None

    def _note(self, tool, what, rule, outcome, changes):
        try:
            self.journal.tool_used(self.run, tool, what, "", "agent.tool", rule, outcome, changes)
        except (aijournal.JournalError, OSError) as e:
            raise Refused(f"the undo journal failed: {e}") from None

    def undo(self):
        """Reverse the latest AI-OS change in this folder. Returns what was undone, or None."""
        try:
            for entry in reversed(self.journal.entries()):
                inside = all(Path(c["path"]).is_relative_to(self.folder) for c in entry.get("changes", []))
                if (entry.get("kind") == "tool" and str(entry.get("tool", "")).startswith("aios.")
                        and entry.get("reversible") and not entry.get("undone") and inside):
                    self.authority.authorize("ai.undo", f"#{entry['id']}").close()
                    self.journal.undo(entry["id"])
                    return entry["what"]
        except (aijournal.JournalError, AuthError, AuthorizationDenied, OSError) as e:
            raise Refused(str(e)) from None
        return None

    # ---- the computer ---------------------------------------------------------------------------

    def look(self, what):
        """Read-only facts, from the OS services KOS gives its own agent. Each asks in its own way."""
        if what in ("memory", "load", "battery", "network", "settings"):
            tool, args = "system_info", {"topic": what}
        else:
            tool = {"apps": "list_apps", "security": "security_check", "log": "audit_log", "clock": "clock"}.get(what)
            args = {"n": 20} if what == "log" else {}
        if tool is None:
            raise Refused(f"can only look at: {', '.join(LOOKS)}")
        try:
            out = self.tools[tool].run(self.tools[tool].check(args))
        except AuthorizationDenied as e:
            raise Denied(str(e)) from None
        except Exception as e:  # a system without that part (no battery, not booted) is an answer, not a crash
            raise Refused(f"could not look at {what}: {e}") from None
        if what == "clock":
            out = time.strftime("%A %d %B %Y, %H:%M:%S UTC", time.gmtime(json.loads(out)["t"]))
        return out
