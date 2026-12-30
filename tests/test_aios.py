"""Runs against the real KOS code (password, sealed journal, audit) in a temporary root.

Only the model is scripted. Set KOS_SRC to a copy of zach909/kernal-os.
"""

import tempfile
import unittest
from pathlib import Path

from aios.kos import Denied, Machine, Paths, Refused
from aios.kernel import Kernel, parse
from aios.screen import Filter
from kos.auth import AuditLog, KdfParams, PasswordStore

PASSWORD = b"correct horse battery"


class Prompter:
    def __init__(self):
        self.asked, self.refuse = [], False

    def password(self, prompt):
        self.asked.append(prompt)
        return None if self.refuse else PASSWORD

    def confirm(self, prompt):
        return not self.refuse

    def info(self, message):
        pass


class Script:
    """A model that answers with the next prepared reply."""

    def __init__(self, *replies):
        self.replies, self.seen = list(replies), []

    def reply(self, messages, on_text=lambda s: None, max_tokens=700):
        self.seen.append(messages)
        text = self.replies.pop(0)
        on_text(text)
        return text


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name).resolve()
        self.paths = Paths(root / "kos")
        self.paths.ensure()
        params = KdfParams.fresh()
        params = KdfParams(n=2**10, r=params.r, p=params.p, salt=params.salt)   # fast, for tests only
        PasswordStore(self.paths).create(PASSWORD, params=params, throttle_base=0.0).wipe()
        self.prompter = Prompter()
        self.machine = Machine(self.paths, root / "files", self.prompter)
        self.addCleanup(self.machine.close)
        self.folder = self.machine.folder

    def ask(self, text, *replies):
        model, receipts = Script(*replies), []
        self.kernel = getattr(self, "kernel", None) or Kernel(model, self.machine)
        self.kernel.model = model
        self.kernel.handle(text, on_receipt=receipts.append)
        return model, receipts


class Permissions(Base):
    def test_one_password_starts_and_every_change_asks(self):
        self.assertEqual(len(self.prompter.asked), 1)
        self.machine.write("a.txt", "one")
        self.machine.write("a.txt", "two")
        self.assertEqual(len(self.prompter.asked), 3)
        self.machine.read("a.txt")
        self.machine.read("a.txt")
        self.assertEqual(len(self.prompter.asked), 4)       # reading asks once

    def test_saying_no_changes_nothing(self):
        self.prompter.refuse = True
        with self.assertRaises(Denied):
            self.machine.write("a.txt", "one")
        self.assertFalse((self.folder / "a.txt").exists())
        _, receipts = self.ask("save it", "files", '<save name="b.txt">\nx\n</save>')
        self.assertEqual(receipts, ["you said no, so this request stopped"])

    def test_names_cannot_leave_the_folder(self):
        (self.folder / "link").symlink_to(self.tmp.name)
        for name in ("../x", "/etc/passwd", "a/../../x", ".bashrc", "link/x", "a\\b", ""):
            with self.subTest(name), self.assertRaises(Refused):
                self.machine.write(name, "no")

    def test_folder_may_not_hold_kos_data(self):
        with self.assertRaises(Refused):
            Machine(self.paths, self.paths.root, self.prompter)

    def test_every_action_is_in_the_kos_audit_log(self):
        self.machine.write("a.txt", "one")
        actions = [row["action"] for row in AuditLog(self.paths).tail(50)]
        self.assertIn("agent.run", actions)
        self.assertIn("agent.tool", actions)


class Undo(Base):
    def test_undo_walks_back_save_add_delete(self):
        path = self.folder / "list.txt"
        self.machine.write("list.txt", "milk")
        self.machine.append("list.txt", "eggs\n")
        self.machine.delete("list.txt")
        self.assertIsNotNone(self.machine.undo())
        self.assertEqual(path.read_text(), "milk\neggs\n")
        self.machine.undo()
        self.assertEqual(path.read_text(), "milk")
        self.machine.undo()
        self.assertFalse(path.exists())
        self.assertIsNone(self.machine.undo())

    def test_undo_keeps_work_done_outside_aios(self):
        self.machine.write("a.txt", "from the AI")
        (self.folder / "a.txt").write_text("typed by hand")
        with self.assertRaises(Refused):
            self.machine.undo()
        self.assertEqual((self.folder / "a.txt").read_text(), "typed by hand")


class Experts(Base):
    def test_the_router_picks_the_expert(self):
        model, _ = self.ask("play a game", "Apps.", "here is a board")
        self.assertEqual(self.kernel.current, "apps")
        self.assertIn("apps expert", model.seen[1][0]["content"])

    def test_moves_stay_in_the_running_app_without_asking_the_router(self):
        self.ask("play a game", "apps", "board")
        model, _ = self.ask("x in the middle", "new board")
        self.assertEqual((self.kernel.current, len(model.seen)), ("apps", 1))
        self.ask("what is in notes.txt", "files", "nothing")
        self.assertEqual(self.kernel.current, "files")

    def test_an_expert_cannot_use_another_experts_powers(self):
        (self.folder / "keep.txt").write_text("keep")
        _, receipts = self.ask("play", "apps", '<delete name="keep.txt"/>', "ok")
        self.assertTrue((self.folder / "keep.txt").exists())
        self.assertIn("the apps expert may not delete", receipts[0])

    def test_blind_overwrite_is_held_back(self):
        (self.folder / "list.txt").write_text("milk\n")
        model, receipts = self.ask("add eggs", "files", '<save name="list.txt">\neggs\n</save>',
                                   '<save name="list.txt">\nmilk\neggs\n</save>')
        self.assertIn("held back", receipts[0])
        self.assertIn("milk", model.seen[2][-1]["content"])
        self.assertEqual((self.folder / "list.txt").read_text(), "milk\neggs\n")

    def test_a_made_up_action_is_reported_and_retried(self):
        _, receipts = self.ask("make a list", "files", '<create name="l.txt">\nx\n</create>',
                               '<save name="l.txt">\nx\n</save>')
        self.assertEqual(receipts, ["nothing happened: <create> is not a real action", "saved l.txt"])

    def test_another_expert_sees_the_screen(self):
        self.ask("write a poem", "writer", "roses are red")
        model, _ = self.ask("save that", "files", "done")
        self.assertIn("roses are red", model.seen[1][-1]["content"])

    def test_system_expert_reads_the_clock_through_kos(self):
        model, receipts = self.ask("what day is it", "system", '<look what="clock"/>', "It is today.")
        self.assertIn("UTC", model.seen[2][-1]["content"])
        self.assertEqual(receipts, ["looked at clock"])


class Text(unittest.TestCase):
    def test_parse(self):
        actions, broken = parse('<open name="a"/> <save name="b">\nhi\n</save> <look what="load"/> <add name="c">x')
        self.assertEqual(actions, [("open", "a", ""), ("save", "b", "hi\n"), ("look", "load", "")])
        self.assertEqual(broken, "c")

    def test_screen_hides_actions_however_the_text_is_cut(self):
        reply = 'a < b\x1b[2J\n<save name="f">\nsecret\n</save>done<open name="f"/>'
        for size in (1, 3, 7, len(reply)):
            out = []
            screen = Filter(out.append)
            for i in range(0, len(reply), size):
                screen.feed(reply[i:i + size])
            screen.end()
            self.assertEqual("".join(out), "a < b[2J\ndone", size)


if __name__ == "__main__":
    unittest.main()
