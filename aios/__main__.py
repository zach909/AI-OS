"""Start AI-OS: bin/aios"""

import argparse
import sys

try:
    from .kos import Denied, KosModel, Machine, Paths, Refused, AuthError, AuthorizationDenied
except ImportError as error:
    sys.exit(str(error))

from kos.prompt import NoTTY, TTYPrompter

from .experts import EXPERTS
from .kernel import Kernel
from .screen import Filter, clean

# The few things no expert handles, so you can always check the AI and reverse it.
HELP = """:files          list your files
:show NAME      print a file exactly as stored
:undo           reverse the last file change
:use EXPERT     keep talking to one expert (:use auto lets AI-OS choose)
:experts        list the experts
:new            forget this conversation
:quit           shut down"""


def command(line, machine, kernel):
    """Run a ':' command. Returns False to shut down."""
    word, _, rest = line.partition(" ")
    rest = rest.strip()
    try:
        if word == ":quit":
            return False
        if word == ":files":
            print("\n".join(machine.names()) or "(no files)")
        elif word == ":show":
            machine.path(rest)
            machine.authority.authorize("file.view", rest).close()
            print(clean(machine.raw_read(rest)))
        elif word == ":undo":
            what = machine.undo()
            kernel.forget()
            print(f"undone: {what}" if what else "nothing to undo")
        elif word == ":use" and rest in (*EXPERTS, "auto"):
            kernel.pinned = None if rest == "auto" else rest
        elif word == ":experts":
            for e in EXPERTS.values():
                print(f"{e.name:8} {e.handles}")
        elif word == ":new":
            kernel.forget()
        else:
            print(HELP)
    except (Refused, AuthError, AuthorizationDenied) as error:
        print(error)
    return True


def main():
    parser = argparse.ArgumentParser(prog="aios", description="An operating system made of AI experts, on KOS.")
    parser.add_argument("--folder", default="~/aios-files", help="where your files are kept")
    args = parser.parse_args()

    paths = Paths.from_env()
    try:
        prompter = TTYPrompter()
        model = KosModel(paths)
        machine = Machine(paths, args.folder, prompter)
    except (Refused, Denied, NoTTY, AuthError, AuthorizationDenied, OSError) as error:
        sys.exit(f"AI-OS did not start: {error}")
    kernel = Kernel(model, machine)
    print("AI-OS is ready. Ask for anything. :help for the basics.")

    try:
        while True:
            try:
                line = input("\n> ").strip()
            except (EOFError, KeyboardInterrupt):
                print()
                break
            if not line:
                continue
            if line.startswith(":"):
                if not command(line, machine, kernel):
                    break
                continue
            screen = Filter(lambda text: print(text, end="", flush=True))
            receipts = []
            try:
                kernel.handle(line, lambda name: print(f"[{name}]"), screen.feed,
                              lambda message: receipts.append(clean(message)))
            except KeyboardInterrupt:
                print("\n(stopped)")
            except Exception as error:  # one bad answer must not take the system down
                print(f"\nThat failed: {error}")
            screen.end()
            print()
            # Receipts come from the system, not the model: they are what really happened.
            for message in receipts:
                print(f"  [{message}]")
    finally:
        machine.close()


if __name__ == "__main__":
    main()
