#!/usr/bin/env python3
"""Play a KOS app the way a person does and write down every key and screen.

    python3 train/record.py NAME OUT.jsonl --kos ../kernal-os [--sessions 200] [--keys 100] [--seed 1]

NAME is one of PLAYERS below. The recordings are the lessons (and the exam) from which a network learns to be that app;
the app's own code runs here, once, and never in AI-OS. One line is one session:

    {"start": FRAME, "steps": [[KEY, FRAME or 0], ...]}        0: the key left the app

The player matters. KOS apps played with random keys were learned well only for random keys: a chess network taught that
way had never been shown one legal move. So each app here has a player that really plays it.

What an app keeps in its head and does not draw cannot be learned from its screens. New puzzles and deals would come from
such hidden dice, so the dice are replaced: there is one sudoku, and two mahjong deals that `n` goes round. Reads the KOS checkout; changes nothing in it.
"""
import argparse
import importlib
import json
import os
import random
import sys
import tempfile

WIDTH, HEIGHT = 80, 22
ROWS = HEIGHT + 1                      # title + body + status


class Closed(Exception):
    pass


class FakeApp:
    """What kos.sdk.App gives an app: here with a player on the other end, no files, no network and an empty store."""
    width, height, vault_error, mode = WIDTH, HEIGHT, "", "tui"

    def __init__(self, before, player, keys):
        self.before, self.player, self.keys, self.store = before, player, keys, {}
        self.frame, self.start, self.steps = None, None, []

    def events(self):
        yield {"cmd": "hello"}
        for key in self.before:                    # through the menu to the app itself
            yield {"cmd": "key", "key": key}
        self.start, title = self.frame, self.frame[0]
        for _ in range(self.keys):
            key = self.player(self.frame)
            yield {"cmd": "key", "key": key}
            left = self.frame[0] != title          # back in the menu
            self.steps.append([key, 0 if left else self.frame])
            if left:
                break
        raise Closed

    def screen(self, title, lines, status=""):
        rows = [str(title)] + [str(x) for x in list(lines)[:HEIGHT - 1]]
        rows += [""] * (ROWS - 1 - len(rows)) + [str(status)]
        self.frame = ["".join(c if c.isprintable() else " " for c in r)[:WIDTH].rstrip() for r in rows]

    def exit(self, code=0):
        raise Closed

    def present(self, canvas): pass
    def vault_get(self, key, space=None): return self.store.get((space, key))
    def vault_put(self, key, value, space=None): self.store[(space, key)] = value; return True
    def vault_keys(self, space=None): return sorted(k for s, k in self.store if s == space)
    def vault_delete(self, key, space=None): return self.store.pop((space, key), None) is not None
    def vault_spaces(self): return []
    def service(self, name, /, **a): return {"ok": False, "detail": "no OS here", "data": {}}

    def __getattr__(self, name):
        if name.startswith("__"):
            raise AttributeError(name)
        return lambda *a, **k: []


def tictactoe(rnd):
    def pick(frame):
        free = [c for row in frame[4:7] for c in row.split() if c.isdigit()]
        over = any(w in frame[8] for w in ("Draw", "win"))
        if rnd.random() < (0.7 if over else 0.04): return "n"
        if free and rnd.random() < 0.85: return rnd.choice(free)
        return rnd.choice("123456789")
    return pick


def way(here, there):
    """The arrow keys from one place to another."""
    (r, c), (r2, c2) = here, there
    return ["down" if r2 > r else "up"] * abs(r2 - r) + ["right" if c2 > c else "left"] * abs(c2 - c)


def sudoku(rnd):
    """Mostly goes to an empty place and fills it in; now and then wanders, clears or changes something."""
    # No "c": it counts the mistakes, and a network of this kind cannot count. No "n" or "l" either: with six puzzles the network
    # mixed them up. AI-OS ignores keys that were never taught.
    help_ = rnd.choice([0.3, 0.8, 0.97, 1])              # with many hints a puzzle gets finished
    plan = []

    def pick(frame):
        if plan: return plan.pop(0)
        x = rnd.random()
        if x < 0.15: return rnd.choice(["up", "down", "left", "right"])
        if x < 0.20 and help_ < 0.9: return rnd.choice(["backspace", "0", "5", "h"])
        rows = [row.ljust(80) for row in frame[4:15] if "---" not in row]
        cell = lambda r, c: rows[r][2 + 3 * c + (c > 2) + (c > 5):][:3]
        places = [(r, c) for r in range(9) for c in range(9)]
        here = next(p for p in places if cell(*p)[0] == "[")
        empty = sorted((p for p in places if cell(*p)[1] == "."), key=lambda p: abs(p[0] - here[0]) + abs(p[1] - here[1]))
        if not empty: return rnd.choice(["up", "down", "left", "right", "h", "7"])
        plan.extend(way(here, rnd.choice(empty[:6])))
        if rnd.random() < 0.5: rnd.shuffle(plan)
        plan.append("h" if rnd.random() < help_ else rnd.choice("123456789"))
        return plan.pop(0)
    return pick


def mahjong(rnd):
    """Looks for a pair that is free, walks to one tile and then the other; now and then does something else."""
    plan = []

    def pick(frame):
        if plan: return plan.pop(0)
        x = rnd.random()
        if x < 0.005: return "n"
        if x < 0.03: return "h"
        if x < 0.15: return rnd.choice(["up", "down", "left", "right", " "])
        cells = [[row.ljust(80)[2 + 4 * c:6 + 4 * c] for c in range(9)] for row in frame[4:8]]
        at = {(r, c): cells[r][c] for r in range(4) for c in range(9)}
        here = next(p for p, t in at.items() if t[0] == "[")
        free = {p: t[1] for p, t in at.items() if t[1] != " " and t[2] != "-"}
        held = next((p for p, t in at.items() if t[2] == "*"), None)
        want = [p for p in free if p != held and any(q != p and free[q] == free[p] for q in free)
                and (held is None or free[p] == free[held])]
        if not want: return "n" if rnd.random() < 0.3 and not free else rnd.choice(["up", "down", "left", "right", " ", "n"])
        plan.extend(way(here, rnd.choice(want)))
        if rnd.random() < 0.5: rnd.shuffle(plan)
        plan.append(" ")
        return plan.pop(0)
    return pick


def one_sudoku(pack):
    puzzle = pack.make_sudoku(random.Random(1), pack.LEVELS_SUDOKU["easy"])
    pack.make_sudoku = lambda rng, clues=36: tuple(map(list, puzzle))


def few_deals(pack):
    real = pack.random

    class Dice:
        Random = staticmethod(lambda seed=None: real.Random((seed or 0) % 2))
        randrange = staticmethod(lambda *a: 0)

        def __getattr__(self, name): return getattr(real, name)
    pack.random = Dice()


# name: KOS app, the module that holds it, keys through its menu, player, what replaces its dice
PLAYERS = {
    "tic-tac-toe": ("casual-games", "pack_games", ["down", "down", "down", "enter"], tictactoe, None),
    "sudoku": ("casual-games", "pack_games", ["down", "down", "enter"], sudoku, one_sudoku),
    "mahjong": ("mahjong-solitaire", "pack_more", [], mahjong, few_deals),
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("name", choices=PLAYERS), ap.add_argument("out"), ap.add_argument("--kos", required=True)
    ap.add_argument("--sessions", type=int, default=200)
    ap.add_argument("--keys", type=int, default=100)
    ap.add_argument("--seed", type=int, default=1)
    a = ap.parse_args()
    app, pack, before, player, dice = PLAYERS[a.name]
    kos, out = os.path.realpath(a.kos), os.path.realpath(a.out)
    sys.path[:0] = [os.path.join(kos, "apps", app), kos]
    sys.dont_write_bytecode = True
    home = tempfile.TemporaryDirectory(prefix="aios-record-")   # an empty home: no file of the person's is in reach
    os.environ.update(HOME=home.name, KOS_ROOT=home.name)
    os.chdir(home.name)
    import kos.sdk
    if dice: dice(importlib.import_module(pack))
    module = importlib.import_module("app")
    with open(out, "w", encoding="utf-8") as f:
        for i in range(a.sessions):
            fake = FakeApp(before, player(random.Random(f"{a.seed}-{i}")), a.keys)
            kos.sdk.App = module.App = lambda *x, **k: fake
            try:
                module.main()
            except Closed:
                pass
            f.write(json.dumps({"start": fake.start, "steps": fake.steps}, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
