#!/usr/bin/env python3
"""Teach the AI to see and to draw: every dot of the picture.   python3 train/teach-sight.py BUTTONS.json OUT [--minutes 20]

The picture is 80 x 33 tiles of 12 x 24 dots: the screen, the buttons under it, and a line about the device. Three small parts:
    hand    what stands in a place + which place + the buttons that fit + the device  ->  the dots of that tile
    eye     the dots of a tile  ->  what stands there. The AI remembers nothing but its own picture, so this is all it knows of the screen
    touch   what the eye reads around the place that was tapped  ->  the key that means
BUTTONS.json: node train/sight-lessons.mjs. The letters are taught from a font; AI-OS itself has no font and no code that draws.
"""
import argparse, json, time
import numpy as np, torch
from PIL import Image, ImageDraw, ImageFont
from torch import nn

COLS, ROWS, SCREEN, TW, TH = 80, 33, 23, 12, 24
DOTS, REACH = TW * TH * 3, 10
INK = {0: dict(paper=(255, 255, 255), ink=(18, 19, 22), soft=(91, 96, 107), key=(233, 235, 240)), 1: dict(paper=(18, 19, 22), ink=(236, 238, 241), soft=(162, 168, 180), key=(43, 47, 56))}
FILES = ["files: your account", "files: this browser", "files: not kept"]
FACTS = 48                                    # dark; online yes, no; ram: known, tens, ones; cores: known, tens, ones; which of FILES


def facts_of(dark=0, online=None, ram=None, cores=None, files=None):
    f = np.zeros(FACTS, np.float32); f[0] = dark
    if online is not None: f[1 if online else 2] = 1
    for at, v in ((3, ram), (24, cores)):
        if v is not None: f[at] = 1; f[at + 1 + v // 10] = 1; f[at + 11 + v % 10] = 1
    if files is not None: f[45 + files] = 1
    return f


def layout(labels):
    """The buttons under the screen, as letters and as shapes: 0 paper, 1 inside a button, 2 to 5 its corners, 6 a line in soft letters."""
    text, shape, keys, r, c = np.full((ROWS, COLS), " "), np.zeros((ROWS, COLS), np.int64), {}, SCREEN + 1, 0
    for label, key in labels:
        if not label: continue
        w = max(len(label) + 2, 5)
        if c + w > COLS: r += 4; c = 0
        shape[r:r + 3, c:c + w] = 1; shape[r, c], shape[r, c + w - 1], shape[r + 2, c], shape[r + 2, c + w - 1] = 2, 3, 4, 5
        a = c + (w - len(label)) // 2
        for i, ch in enumerate(label): text[r + 1, a + i] = ch
        for y in range(r, r + 3):
            for x in range(c, c + w): keys[y, x] = key
        c += w + 1
    return text, shape, keys


def device(online, ram, cores, files=None):
    s = ("online" if online else "offline") if online is not None else ""
    s = s.ljust(12) + (f"RAM {ram:2d} GB" if ram is not None else "").ljust(14) + (f"CPU {cores:2d} cores" if cores is not None else "").ljust(16) + (FILES[files] if files is not None else "")
    return s.ljust(COLS)


def table(chars):
    """Every tile there can be: [dark][style][shape][letter]. Styles: plain, bold, soft."""
    font = {b: ImageFont.truetype(f"/usr/share/fonts/truetype/dejavu/DejaVuSansMono{b}.ttf", 19) for b in ("", "-Bold")}
    def mask(ch, bold):
        im = Image.new("L", (TW, TH))
        if ch == "▌": ImageDraw.Draw(im).rectangle((0, 2, 5, 21), fill=255)
        elif ch != " ": ImageDraw.Draw(im).text((TW / 2, 18), ch, font=font[bold], fill=255, anchor="ms")
        return np.asarray(im, np.float32)[..., None] / 255
    big = Image.new("L", (TW * 8, TH * 4)); ImageDraw.Draw(big).rounded_rectangle((0, 0, TW * 8 - 1, TH * 4 - 1), 8, fill=255)
    b = np.asarray(big, np.float32)[..., None] / 255
    box = [np.zeros((TH, TW, 1)), np.ones((TH, TW, 1)), b[:TH, :TW], b[:TH, -TW:], b[-TH:, :TW], b[-TH:, -TW:]]
    out = np.zeros((2, 3, 6, len(chars), TH, TW, 3), np.float32)
    for d, ink in INK.items():
        c = {k: np.array(v, np.float32) / 255 for k, v in ink.items()}
        for st in range(3):
            for sh in range(6):
                ground = c["paper"] * (1 - box[sh]) + c["key"] * box[sh]
                for i, ch in enumerate(chars):
                    m = mask(ch, "-Bold" if st == 1 else ""); out[d, st, sh, i] = ground * (1 - m) + c["soft" if st == 2 else "ink"] * m
    return torch.tensor(out.reshape(2, 3, 6, len(chars), DOTS))


class Sight(nn.Module):
    def __init__(self, chars, offers, keys, wide=160, code=128, eye=48, touch=96):
        super().__init__()
        small = lambda *s, k=0.1: nn.Parameter(torch.randn(*s) * k)
        self.letter, self.row = small(chars, wide, k=0.3), small(ROWS, wide)
        self.fits, self.facts, self.bm = small(offers, code, k=0.5), small(FACTS, code, k=0.5), nn.Parameter(torch.full((code,), 0.2))
        self.place, self.tell, self.theme = small(ROWS * COLS, code, k=0.2), small(code, wide), small(1, wide, k=0.3)
        self.h1, self.mix, self.h2, self.dots, self.h3 = nn.Parameter(torch.zeros(wide)), small(wide, wide), nn.Parameter(torch.zeros(wide)), small(wide, DOTS, k=0.02), nn.Parameter(torch.full((DOTS,), 0.5))
        self.look, self.e1, self.name, self.e2 = small(DOTS, eye, k=0.03), nn.Parameter(torch.zeros(eye)), small(eye, chars), nn.Parameter(torch.zeros(chars))
        self.feel, self.t1, self.means, self.t2 = small(3 * (2 * REACH + 1) * chars, touch, k=0.05), nn.Parameter(torch.zeros(touch)), small(touch, keys), nn.Parameter(torch.zeros(keys))

    def draw(self, ch, place, offers, facts):
        m = torch.relu(offers @ self.fits + facts @ self.facts + self.bm)
        n = self.letter[ch] + self.row[place // COLS] + (m * self.place[place]) @ self.tell + facts[:, :1] @ self.theme + self.h1
        return torch.relu(torch.relu(n) @ self.mix + self.h2) @ self.dots + self.h3

    def read(self, dots): return torch.relu((dots - 0.5) @ self.look + self.e1) @ self.name + self.e2

    def touched(self, near): return torch.relu(self.feel[near].sum(1) + self.t1) @ self.means + self.t2


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("buttons"), ap.add_argument("out"), ap.add_argument("--minutes", type=float, default=20), ap.add_argument("--resume", default="")
    a = ap.parse_args(); torch.manual_seed(1); torch.set_flush_denormal(True); dice = np.random.default_rng(1)
    h = json.load(open(a.buttons)); chars, sets, buttons = h["chars"], h["sets"], h["buttons"]
    extra = sorted({c for l, _ in buttons for c in l} | set("".join(FILES) + "online offline RAM GB CPU cores 0123456789") - set(chars)); chars = chars + [c for c in extra if c not in chars]
    at, keys = {c: i for i, c in enumerate(chars)}, [""] + sorted({k for l, k in buttons if l})
    tiles, model = table(chars), Sight(len(chars), len(buttons), len(keys))
    if a.resume: model.load_state_dict(torch.load(a.resume)["model"])
    offers = torch.tensor(sets, dtype=torch.float32)
    plans = [layout([b for b, on in zip(buttons, s) if on]) for s in sets]
    text = torch.tensor(np.array([[[at[c] for c in row] for row in p[0]] for p in plans])); shape = torch.tensor(np.array([p[1] for p in plans]))
    opt = torch.optim.Adam(model.parameters(), lr=0.002, betas=(0.9, 0.99)); began = told = time.time(); n = 0
    print("weights", sum(p.numel() for p in model.parameters()), flush=True)

    def some(k):
        """k tiles: what is given to the hand, and how the tile should look."""
        s = torch.from_numpy(dice.integers(0, len(sets), k)); low = torch.from_numpy(dice.random(k) < 0.5)
        r = torch.where(low, torch.from_numpy(np.where(dice.random(k) < 0.25, ROWS - 1, dice.integers(SCREEN, ROWS, k))), torch.from_numpy(np.where(dice.random(k) < 0.3, dice.choice([0, 22], k), dice.integers(0, SCREEN, k))))
        c = torch.from_numpy(np.where((r.numpy() == ROWS - 1) & (dice.random(k) < 0.8), dice.integers(0, 62, k), dice.integers(0, COLS, k)))
        ch = torch.from_numpy(np.where(dice.random(k) < 0.15, 0, dice.integers(0, len(h["chars"]), k))); f = np.zeros((k, FACTS), np.float32)
        want = torch.where(low, text[s, r, c], ch); given = torch.where(low, 0, ch)
        for i in range(k):
            o, ram, cores = [None, True, False][dice.integers(3)], None if dice.random() < 0.2 else int(dice.integers(0, 100)), None if dice.random() < 0.2 else int(dice.integers(1, 100))
            kept = [None, 0, 1, 2][dice.integers(4)]; f[i] = facts_of(int(dice.integers(2)), o, ram, cores, kept)
            if r[i] == ROWS - 1: want[i] = at[device(o, ram, cores, kept)[c[i]]]
        style = torch.where(r == 0, 1, torch.where((r == 22) | (r == ROWS - 1), 2, 0)); f = torch.from_numpy(f)
        return given, r * COLS + c, offers[s], f, tiles[f[:, 0].long(), style, shape[s, r, c], want], want

    def taps(k):
        """k taps, some on the buttons and some beside them, with what is read around them."""
        grids = text.numpy().copy(); near, key = [], []
        for _ in range(k):
            s = dice.integers(len(sets)); g = grids[s].copy(); g[:SCREEN] = dice.integers(0, len(h["chars"]), (SCREEN, COLS)); g[ROWS - 1] = [at[c] for c in device(True, 8, 4, 1)]
            on = list(plans[s][2]); r, c = on[dice.integers(len(on))] if on and dice.random() < 0.6 else (dice.integers(ROWS), dice.integers(COLS))
            near.append(around(g, r, c, len(chars))); key.append(keys.index(plans[s][2].get((r, c), "")))
        return torch.from_numpy(np.array(near)), torch.tensor(key)

    while time.time() - began < a.minutes * 60:
        done = (time.time() - began) / a.minutes / 60
        for g in opt.param_groups: g["lr"] = 0.002 * max(0.01, 1 - done)
        ch, place, of, f, tile, want = some(512); drawn = model.draw(ch, place, of, f); near, key = taps(64)
        seen = (drawn.detach().clamp(0, 1) * 255).round() / 255
        loss = (((drawn - tile) ** 2).mean() * 100 + (drawn.clamp(0, 1) - tile).abs().mean() * 2) + nn.functional.cross_entropy(model.read(seen), want) * 0.2 + nn.functional.cross_entropy(model.touched(near), key) * 0.2
        opt.zero_grad(); loss.backward(); nn.utils.clip_grad_norm_(model.parameters(), 5.0); opt.step(); n += 1
        if time.time() - told > 30:
            told = time.time()
            with torch.no_grad():
                ch, place, of, f, tile, want = some(4000); d = model.draw(ch, place, of, f).clamp(0, 1); near, key = taps(1000); e = (d - tile).abs(); low = place // COLS >= SCREEN
                print(f"{(told - began) / 60:.1f} min, step {n}: dots off by {e.mean() * 255:.2f} (screen {e[~low].mean() * 255:.2f}, below {e[low].mean() * 255:.2f}), tiles read right {(model.read(d).argmax(1) == want).float().mean() * 100:.2f}%, taps right {(model.touched(near).argmax(1) == key).float().mean() * 100:.1f}%", flush=True)
            save(model, dict(chars=chars, keys=keys, cols=COLS, rows=ROWS, screen=SCREEN, tile=[TW, TH], reach=REACH), a.out)
    save(model, dict(chars=chars, keys=keys, cols=COLS, rows=ROWS, screen=SCREEN, tile=[TW, TH], reach=REACH), a.out); print("done")


def around(g, r, c, chars):
    out = []
    for i, y in enumerate((r - 1, r, r + 1)):
        for j in range(2 * REACH + 1):
            x = c - REACH + j; out.append((i * (2 * REACH + 1) + j) * chars + (int(g[y, x]) if 0 <= y < ROWS and 0 <= x < COLS else 0))
    return out


def save(model, head, path):
    torch.save(dict(model=model.state_dict()), path + ".pt"); parts, blob = [], []
    for name, w in model.named_parameters():
        w = w.detach().numpy().astype(np.float32); flat = w.reshape(-1, w.shape[-1]); scale = np.maximum(np.abs(flat).max(1), 1e-12) / 127
        parts.append(dict(name=name, shape=list(w.shape))); blob += [scale.astype("<f4").tobytes(), np.round(flat / scale[:, None]).astype(np.int8).tobytes()]
    with open(path, "wb") as f: f.write(json.dumps(dict(version=1, **head, parts=parts), ensure_ascii=False).encode() + b"\n" + b"".join(blob))


if __name__ == "__main__": main()
