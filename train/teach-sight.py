#!/usr/bin/env python3
"""Teach the AI to see and to draw: every dot of the picture.   python3 train/teach-sight.py BUTTONS.json OUT [--minutes 20]

The picture is 80 x 33 tiles of 12 x 24 dots: the screen, the buttons under it, and a line about the device. Three small parts:
    hand    what stands in a place + which place + the buttons that fit + the device + what the camera sees there  ->  the dots of that tile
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
NUMBERS = [13, 14, 19, 20, 21, 29, 30, 37, 38, 39, 51, 52, 53]                 # where the digits of the readings stand: device()
FACTS = 118                                   # what the device says: told() in os/model.mjs, with the same places


def facts_of(d):
    f = np.zeros(FACTS, np.float32); f[0] = d.get("dark", 0)
    def number(at, v, tens=10): f[at] = 1; f[at + 1 + v // 10] = 1; f[at + 1 + tens + v % 10] = 1
    for at, k in ((1, "online"), (114, "charging"), (116, "wifi")):
        if d.get(k) is not None: f[at if d[k] else at + 1] = 1
    for at, k, tens in ((3, "ram", 10), (24, "cores", 10), (48, "ramUsed", 11), (70, "cpuBusy", 11), (92, "battery", 11)):
        if d.get(k) is not None: number(at, d[k], tens)
    if d.get("files") is not None: f[45 + d["files"]] = 1
    return f


def some_device(dice):
    maybe = lambda v, p=0.8: v if dice.random() < p else None
    d = dict(dark=int(dice.integers(2)), online=maybe(bool(dice.integers(2))), ram=maybe(int(dice.integers(0, 100))), cores=maybe(int(dice.integers(1, 100))), files=maybe(int(dice.integers(3))), wifi=maybe(bool(dice.integers(2)), 0.6))
    for k in ("ramUsed", "cpuBusy", "battery"): d[k] = maybe(100 if dice.random() < 0.06 else int(dice.integers(101)) if dice.random() < 0.7 else int(dice.integers(80, 101)) if k != "battery" else int(dice.integers(0, 25)), 0.7)
    d["charging"] = None if d["battery"] is None else bool(dice.integers(2))
    return d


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


def device(d):
    """The two lowest lines: what needs looking after (often nothing), and the readings."""
    has = lambda k: d.get(k) is not None
    warn = ("Battery is low: plug it in" if has("battery") and d["battery"] < 20 and not d["charging"] else "").ljust(30) + ("RAM is nearly full" if has("ramUsed") and d["ramUsed"] >= 90 else "").ljust(22) + ("Wifi is off" if d.get("wifi") is False else "")
    say = (("online" if d["online"] else "offline") if has("online") else "").ljust(9) + (f"RAM {d['ram']:2d} GB" if has("ram") else "").ljust(10) + (f"{d['ramUsed']:3d}%" if has("ramUsed") else "").ljust(6)
    say += (f"CPU {d['cores']:2d} cores" if has("cores") else "").ljust(12) + (f"{d['cpuBusy']:3d}%" if has("cpuBusy") else "").ljust(6) + (f"battery {d['battery']:3d}%{'+' if d['charging'] else ''}" if has("battery") else "").ljust(15) + (FILES[d["files"]] if has("files") else "")
    return warn.ljust(COLS) + say.ljust(COLS)


def tint(view):
    """How a picture looks: two by two dots for every number, and a little blue, so that the eye never takes a dark wall for an empty place."""
    v = view.reshape(-1, TH // 2, TW // 2).repeat_interleave(2, 1).repeat_interleave(2, 2)[..., None]
    return (v * torch.tensor([0.80, 0.84, 0.72]) + torch.tensor([0.06, 0.09, 0.24])).reshape(-1, DOTS)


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
        self.open, self.shown = nn.Parameter(torch.full((chars,), 0.1)), small((TW // 2) * (TH // 2), DOTS, k=0.02)                # how much of the camera each letter lets through
        self.look, self.e1, self.name, self.e2 = small(DOTS, eye, k=0.03), nn.Parameter(torch.zeros(eye)), small(eye, chars), nn.Parameter(torch.zeros(chars))
        self.feel, self.t1, self.means, self.t2 = small(3 * (2 * REACH + 1) * chars, touch, k=0.05), nn.Parameter(torch.zeros(touch)), small(touch, keys), nn.Parameter(torch.zeros(keys))

    def draw(self, ch, place, offers, facts, view):
        m = torch.relu(offers @ self.fits + facts @ self.facts + self.bm)
        n = self.letter[ch] + self.row[place // COLS] + (m * self.place[place]) @ self.tell + facts[:, :1] @ self.theme + self.h1
        return torch.relu(torch.relu(n) @ self.mix + self.h2) @ self.dots + self.h3 + (self.open[ch][:, None] * view) @ self.shown

    def read(self, dots): return torch.relu((dots - 0.5) @ self.look + self.e1) @ self.name + self.e2

    def touched(self, near): return torch.relu(self.feel[near].sum(1) + self.t1) @ self.means + self.t2


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("buttons"), ap.add_argument("out"), ap.add_argument("--minutes", type=float, default=20), ap.add_argument("--resume", default="")
    a = ap.parse_args(); torch.manual_seed(1); torch.set_flush_denormal(True); dice = np.random.default_rng(1)
    h = json.load(open(a.buttons)); chars, sets, buttons = h["chars"], h["sets"], h["buttons"]; sign = chars.index(h["picture"])
    extra = sorted({c for l, _ in buttons for c in l} | set("".join(FILES) + "online offline RAM GB CPU cores 0123456789%+ battery Battery is low: plug it in nearly full Wifi off") - set(chars)); chars = chars + [c for c in extra if c not in chars]
    at, keys = {c: i for i, c in enumerate(chars)}, [""] + sorted({k for l, k in buttons if l})
    tiles, model = table(chars), Sight(len(chars), len(buttons), len(keys))
    if a.resume:                                                     # from one that knew fewer letters or facts, too
        was = torch.load(a.resume); old = was["chars"] if "chars" in was else chars
        with torch.no_grad():
            for name, w in model.named_parameters():
                v = was["model"].get(name)
                if v is None: print("new:", name); continue
                if name in ("facts", "fits"): w.zero_(); w[:len(v)] = v
                elif name == "letter": w[[chars.index(c) for c in old]] = v
                elif name in ("name", "e2"): w[..., [chars.index(c) for c in old]] = v
                elif name == "feel": w.view(-1, len(chars), w.shape[1])[:, [chars.index(c) for c in old]] = v.view(-1, len(old), w.shape[1])
                else: w.copy_(v)
    offers = torch.tensor(sets, dtype=torch.float32)
    plans = [layout([b for b, on in zip(buttons, s) if on]) for s in sets]
    text = torch.tensor(np.array([[[at[c] for c in row] for row in p[0]] for p in plans])); shape = torch.tensor(np.array([p[1] for p in plans]))
    signs = torch.isin(text, torch.tensor([at[c] for c in chars if ord(c) > 0x2100 and c not in "▌▒"])).nonzero()
    words = ((text != 0) & (torch.arange(ROWS)[None, :, None] > SCREEN)).nonzero()
    opt = torch.optim.Adam(model.parameters(), lr=0.002, betas=(0.9, 0.99)); began = told = time.time(); n = 0
    print("weights", sum(p.numel() for p in model.parameters()), flush=True)

    def some(k):
        """k tiles: what is given to the hand, and how the tile should look."""
        s = torch.from_numpy(dice.integers(0, len(sets), k)); low = torch.from_numpy(dice.random(k) < 0.5)
        r = torch.where(low, torch.from_numpy(np.where(dice.random(k) < 0.7, dice.choice([ROWS - 2, ROWS - 1, ROWS - 1], k), dice.integers(SCREEN, ROWS, k))), torch.from_numpy(np.where(dice.random(k) < 0.3, dice.choice([0, 22], k), dice.integers(0, SCREEN, k))))
        c = torch.from_numpy(dice.integers(0, COLS, k))
        count = torch.from_numpy(dice.random(k) < 0.25); low = low | count; r = torch.where(count, ROWS - 1, r); c = torch.where(count, torch.from_numpy(dice.choice(NUMBERS, k)), c)      # the digits of the readings: a wrong one is a wrong answer
        near = ~count & torch.from_numpy(dice.random(k) < 0.2); q = torch.where(torch.from_numpy(dice.random(k) < 0.3)[:, None], signs[torch.from_numpy(dice.integers(0, len(signs), k))], words[torch.from_numpy(dice.integers(0, len(words), k))])      # words and small signs on buttons are rare and fine: look at them more often
        s, r, c, low = torch.where(near, q[:, 0], s), torch.where(near, q[:, 1], r), torch.where(near, q[:, 2], c), low | near
        ch = torch.from_numpy(np.where(dice.random(k) < 0.15, 0, dice.integers(0, len(h["chars"]), k))); f = np.zeros((k, FACTS), np.float32)
        ch = torch.where(torch.from_numpy(dice.random(k) < 0.2), sign, ch); view = scenes(k)
        want = torch.where(low, text[s, r, c], ch); given = torch.where(low, 0, ch)
        for i in range(k):
            d = some_device(dice); f[i] = facts_of(d)
            if r[i] >= ROWS - 2: want[i] = at[device(d)[(r[i] - ROWS + 2) * COLS + c[i]]]
        style = torch.where(r == 0, 1, torch.where((r == 22) | (r == ROWS - 1), 2, 0)); f = torch.from_numpy(f)
        tile = tiles[f[:, 0].long(), style, shape[s, r, c], want]; seen = want == sign
        tile[seen] = tint(view[seen])
        return given, r * COLS + c, offers[s], f, view * ~low[:, None], tile, want

    def scenes(k):
        """What a camera may see in one tile: light that changes across it, an edge or a line now and then, and some noise. A third sees nothing."""
        y, x = np.mgrid[0:TH // 2, 0:TW // 2] / 6 - 0.5; v = lambda s: dice.normal(0, s, (k, 1, 1)) * (dice.random((k, 1, 1)) < 0.6)
        edge = (v(1) * x + v(1) * y + v(0.5) > 0) * v(0.4)
        turn = dice.random((k, 1, 1)) * np.pi; line = (np.abs(np.cos(turn) * x + np.sin(turn) * y + v(0.5)) < dice.random((k, 1, 1)) * 0.3) * v(0.6)
        out = dice.random((k, 1, 1)) * 1.2 - 0.1 + v(0.15) * x + v(0.15) * y + edge + line + dice.normal(0, 1, (k, TH // 2, TW // 2)) * np.abs(v(0.06))
        return torch.from_numpy((out.clip(0, 1) * (dice.random((k, 1, 1)) < 0.67)).astype(np.float32)).reshape(k, -1)

    def taps(k):
        """k taps, some on the buttons and some beside them, with what is read around them."""
        grids = text.numpy().copy(); near, key = [], []
        for _ in range(k):
            s = dice.integers(len(sets)); g = grids[s].copy(); g[:SCREEN] = dice.integers(0, len(h["chars"]), (SCREEN, COLS)); g[ROWS - 2:] = np.reshape([at[x] for x in device(some_device(dice))], (2, COLS))
            on = list(plans[s][2]); r, c = on[dice.integers(len(on))] if on and dice.random() < 0.6 else (dice.integers(ROWS), dice.integers(COLS))
            near.append(around(g, r, c, len(chars))); key.append(keys.index(plans[s][2].get((r, c), "")))
        return torch.from_numpy(np.array(near)), torch.tensor(key)

    while time.time() - began < a.minutes * 60:
        done = (time.time() - began) / a.minutes / 60
        for g in opt.param_groups: g["lr"] = 0.002 * max(0.01, 1 - done)
        ch, place, of, f, view, tile, want = some(512); drawn = model.draw(ch, place, of, f, view); near, key = taps(64)
        seen = (drawn.detach().clamp(0, 1) * 255).round() / 255
        loss = (((drawn - tile) ** 2).mean() * 100 + (drawn.clamp(0, 1) - tile).abs().mean() * 2) + nn.functional.cross_entropy(model.read(seen), want) * 0.2 + nn.functional.cross_entropy(model.touched(near), key) * 0.2
        opt.zero_grad(); loss.backward(); nn.utils.clip_grad_norm_(model.parameters(), 5.0); opt.step(); n += 1
        if time.time() - told > 30:
            told = time.time()
            with torch.no_grad():
                ch, place, of, f, view, tile, want = some(4000); d = model.draw(ch, place, of, f, view).clamp(0, 1); near, key = taps(1000); e = (d - tile).abs(); low = place // COLS >= SCREEN
                print(f"{(told - began) / 60:.1f} min, step {n}: dots off by {e.mean() * 255:.2f} (screen {e[~low].mean() * 255:.2f}, below {e[low].mean() * 255:.2f}), tiles read right {(model.read(d).argmax(1) == want).float().mean() * 100:.2f}%, pictures off by {e[want == sign].mean() * 255:.2f}, taps right {(model.touched(near).argmax(1) == key).float().mean() * 100:.1f}%", flush=True)
            save(model, dict(chars=chars, keys=keys, cols=COLS, rows=ROWS, screen=SCREEN, tile=[TW, TH], reach=REACH, frame=h["frame"]), a.out)
    save(model, dict(chars=chars, keys=keys, cols=COLS, rows=ROWS, screen=SCREEN, tile=[TW, TH], reach=REACH, frame=h["frame"]), a.out); print("done")


def around(g, r, c, chars):
    out = []
    for i, y in enumerate((r - 1, r, r + 1)):
        for j in range(2 * REACH + 1):
            x = c - REACH + j; out.append((i * (2 * REACH + 1) + j) * chars + (int(g[y, x]) if 0 <= y < ROWS and 0 <= x < COLS else 0))
    return out


def save(model, head, path):
    torch.save(dict(model=model.state_dict(), chars=head["chars"]), path + ".pt"); parts, blob = [], []
    for name, w in model.named_parameters():
        w = w.detach().numpy().astype(np.float32); flat = w.reshape(-1, w.shape[-1]); scale = np.maximum(np.abs(flat).max(1), 1e-12) / 127
        parts.append(dict(name=name, shape=list(w.shape))); blob += [scale.astype("<f4").tobytes(), np.round(flat / scale[:, None]).astype(np.int8).tobytes()]
    with open(path, "wb") as f: f.write(json.dumps(dict(version=1, **head, parts=parts), ensure_ascii=False).encode() + b"\n" + b"".join(blob))


if __name__ == "__main__": main()
