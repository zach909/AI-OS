"""Send each message to one expert and carry out the actions that expert is allowed."""

import re

from .experts import EXPERTS, route
from .kos import Denied, Refused

ACTION = re.compile(
    r'<(save|add)\s+name="([^"\n]*)"\s*>\n?(.*?)</\1>'
    r'|<(open|delete)\s+name="([^"\n]*)"\s*/?>(?:\s*</\4>)?'
    r'|<(look)\s+what="([^"\n]*)"\s*/?>(?:\s*</look>)?',
    re.DOTALL,
)
UNFINISHED = re.compile(r'<(save|add)\s+name="([^"\n]*)"\s*>')

MADE_UP = re.compile(r'<(?!(?:save|add|open|delete|look)\b)([a-z_]+)\s+(?:name|what|file|path)="')

MAX_STEPS = 4
MAX_OPEN_CHARS = 6000
MAX_HISTORY_CHARS = 10000
MAX_SCREEN_CHARS = 2000


def parse(reply):
    """Return ([(verb, name, text)], name of an unfinished write or None)."""
    actions = []
    for m in ACTION.finditer(reply):
        if m.group(1):
            actions.append((m.group(1), m.group(2), m.group(3)))
        elif m.group(4):
            actions.append((m.group(4), m.group(5), ""))
        else:
            actions.append((m.group(6), m.group(7), ""))
    broken = UNFINISHED.search(ACTION.sub("", reply))
    return actions, broken.group(2) if broken else None


class Kernel:
    def __init__(self, model, machine):
        self.model = model
        self.machine = machine
        self.forget()

    def forget(self):
        # Each expert keeps its own memory: [(messages, files whose full text is in them)].
        self.memory = {name: [] for name in EXPERTS}
        self.current = None
        self.pinned = None
        self.screen = ""          # what the person last saw, so another expert can act on "save that"

    def handle(self, text, on_expert=lambda n: None, on_text=lambda s: None, on_receipt=lambda s: None):
        expert = EXPERTS[self.pinned or route(self.model, text, self.current)]
        switched = expert.name != self.current
        self.current = expert.name
        on_expert(expert.name)
        content = text
        if switched and self.screen:
            content = f"[on the screen now]\n{self.screen}\n[the person says]\n{text}"
        messages = [{"role": "user", "content": content}]
        seen = set()
        for _ in range(MAX_STEPS):
            system = expert.prompt(", ".join(self.machine.names()) or "(none)")
            history = [m for turn, _ in self.memory[expert.name] for m in turn]
            reply = self.model.reply([{"role": "system", "content": system}, *expert.turns(), *history, *messages], on_text)
            messages.append({"role": "assistant", "content": reply})
            shown = ACTION.sub("", reply).strip()
            if shown:
                self.screen = shown[-MAX_SCREEN_CHARS:]
            try:
                results, again = self._act(expert, reply, seen, on_receipt)
            except Denied:
                on_receipt("you said no, so this request stopped")
                break
            if not again:
                break
            messages.append({"role": "user", "content": "[result]\n" + "\n".join(results)})
        else:
            on_receipt("stopped: too many steps in a row")
        self.memory[expert.name].append((messages, seen))
        self._trim(expert.name)

    def _trim(self, name):
        turns = self.memory[name]
        while turns and sum(len(m["content"]) for t, _ in turns for m in t) > MAX_HISTORY_CHARS:
            turns.pop(0)

    def _show(self, name, seen):
        text = self.machine.read(name)
        if len(text) > MAX_OPEN_CHARS:
            return f"Start of {name} (too long to show all of it):\n{text[:MAX_OPEN_CHARS]}"
        seen.add(name)
        return f"Contents of {name}:\n{text}"

    def _act(self, expert, reply, seen, on_receipt):
        """Carry out a reply's actions. Returns (results for the expert, needs another step)."""
        actions, broken = parse(reply)
        results, again = [], False
        for verb, name, text in actions:
            try:
                if verb not in expert.actions:
                    raise Refused(f"the {expert.name} expert may not {verb}")
                if verb == "look":
                    results.append(f"{name}:\n{self.machine.look(name)}")
                    on_receipt(f"looked at {name}")
                    again = True
                elif verb == "open":
                    results.append(self._show(name, seen))
                    on_receipt(f"opened {name}")
                    again = True
                elif verb == "delete":
                    self.machine.delete(name)
                    on_receipt(f"deleted {name}  (:undo brings it back)")
                elif verb == "add":
                    self.machine.append(name, text)
                    seen.discard(name)
                    on_receipt(f"added to {name}")
                elif (self.machine.exists(name) and name not in seen
                      and not any(name in s for _, s in self.memory[expert.name])):
                    # A model that has not read a file would wipe it by rewriting it.
                    results.append(f"NOT saved: {name} already exists and you had not read it. "
                                   "Save again keeping what should stay.\n" + self._show(name, seen))
                    on_receipt(f"held back a blind overwrite of {name}")
                    again = True
                else:
                    self.machine.write(name, text)
                    seen.add(name)
                    on_receipt(f"saved {name}")
            except Refused as error:
                results.append(f"Failed: {error}")
                on_receipt(f"failed: {error}")
                again = True
        for verb in sorted(set(MADE_UP.findall(ACTION.sub("", reply)))) if expert.actions else ():
            results.append(f"<{verb}> is not an action, so it did nothing. Use only: {', '.join(expert.actions)}.")
            on_receipt(f"nothing happened: <{verb}> is not a real action")
            again = True
        if broken is not None:
            on_receipt(f"not saved: {broken} (the reply was cut off)")
        return results, again
