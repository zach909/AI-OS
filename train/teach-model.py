#!/usr/bin/env python3
"""Teach the one model that draws every app.   python3 train/teach-model.py LESSONS OUT [--minutes 60] [--resume OUT.pt]

LESSONS is what train/lessons.mjs wrote. Needs PyTorch (only for teaching; the running AI-OS uses os/model.mjs).

    every row of the screen  ->  a reader that looks for pieces of words, wherever they stand in the row
    the whole screen + those pieces + key + key before  ->  two wide layers: what is going on (which app, whose turn, which puzzle)
    for every place: the 9 places around it + the key + where it is + what is going on  ->  one narrow layer, the same for all places
        ->  stay, move in from left / right / above / below, be the typed letter, or be written: then it says which character
    what is going on  ->  what to do next (wait, press a key itself, or ask the storage), about which part of the screen, and which buttons fit

The narrow layer hears what is going on, so one place can follow a different rule in each app. That is what lets one model be them all.
"""
import argparse
import copy
import json
import math
import time

import numpy as np
import torch
from torch import nn

COLS, ROWS = 80, 23
CELLS = COLS * ROWS
NEAR = [0, -1, 1, -2, 2, -COLS, COLS, -COLS - 1, -COLS + 1]
SPAN = 5                                  # letters the reader sees at a time
TOLD = 118                                # what the device says of itself: told() in os/model.mjs
WAYS = 7                                  # keep, left, right, above, below, key, write; after them the characters it can write


class Model(nn.Module):
    def __init__(self, chars, names, buttons, wide=512, narrow=112, place=40, read=160):
        super().__init__()
        keys = len(names)
        self.dims = dict(wide=wide, narrow=narrow, place=place, read=read)
        self.chars, self.keys = chars, keys
        self.bits = max(1, math.ceil(math.log2(chars)))
        self.register_buffer("code", torch.tensor([[(c >> b) & 1 for b in range(self.bits)] for c in range(chars)], dtype=torch.float32), persistent=False)
        small = lambda *s, k=0.05: nn.Parameter(torch.randn(*s) * k)
        self.see = small(CELLS * self.bits, wide, k=0.03)
        self.letter, self.pieces, self.br = small(SPAN, chars, read, k=0.15), small(ROWS * read, wide, k=0.02), nn.Parameter(torch.zeros(read))
        self.key1, self.last1, self.b1 = small(keys, wide, k=0.3), small(keys, wide, k=0.05), nn.Parameter(torch.full((wide,), 0.1))
        self.mix, self.turn, self.key2 = small(wide, wide, k=1 / math.sqrt(wide)), nn.Parameter(torch.zeros(keys, wide)), small(keys, wide, k=0.2)
        self.told2, self.heed = nn.Parameter(torch.zeros(TOLD, wide)), nn.Parameter(torch.full((keys, TOLD), 0.1))           # the readings, and which of them matter for a key
        self.b2 = nn.Parameter(torch.full((wide,), 0.1))
        # say-63 is learned as sixty and three, so that what is learned of one number helps the others. In the file they are one again.
        digits = torch.zeros(keys, 21)
        for i, k in enumerate(names):
            if k.startswith("say-"): digits[i, int(k[4:]) // 10] = digits[i, 11 + int(k[4:]) % 10] = 1
        self.register_buffer("digits", digits, persistent=False)
        self.more = nn.ParameterDict({"key1": small(21, wide, k=0.2), "key2": small(21, wide, k=0.2), "keyn": small(21, narrow, k=0.2), "act": small(wide, 21, k=0.01)})
        self.near = small(len(NEAR), chars, narrow, k=0.2)
        self.keyn, self.know = small(keys, narrow, k=0.2), small(wide, narrow, k=0.02)
        self.where, self.ask, self.tell = small(CELLS, place, k=0.3), small(wide, place, k=0.05), small(place, narrow, k=0.1)
        self.spot, self.bn = nn.Parameter(torch.zeros(CELLS, narrow)), nn.Parameter(torch.full((narrow,), 0.1))
        self.out = small(narrow, WAYS + chars, k=0.05)
        self.bo = nn.Parameter(torch.zeros(WAYS + chars))
        self.bo.data[0] = 4.0
        self.act, self.ba = small(wide, keys, k=0.01), nn.Parameter(torch.zeros(keys))
        self.part, self.bp = small(wide, 4 * COLS, k=0.01), nn.Parameter(torch.zeros(4 * COLS))
        self.offer, self.bf = small(wide, buttons, k=0.01), nn.Parameter(torch.zeros(buttons))

    def key(self, name, key): return getattr(self, name)[key] + self.digits[key] @ self.more[name]

    def does(self, z): return z @ self.act + z @ self.more["act"] @ self.digits.T + self.ba

    def think(self, x, key, last, told):
        chars, F = len(self.code), nn.functional
        rows = F.pad(x.view(-1, COLS), (SPAN - 1, 0)).unfold(1, SPAN, 1)                       # row, column, five letters
        used, n = (rows != 0).any(2), len(x)                                                   # empty places say nothing
        found = F.embedding_bag(rows[used] + torch.arange(SPAN) * chars, self.letter.flatten(0, 1), mode="sum") + self.br
        where = used.nonzero()[:, 0]
        read = torch.zeros(n * ROWS, found.shape[1]).scatter_reduce(0, where[:, None].expand_as(found), torch.relu(found), "amax", include_self=True)
        a = self.code[x].flatten(1) @ self.see + read.view(n, -1) @ self.pieces + self.key("key1", key) + self.last1[last] + self.b1
        m = torch.relu(a) @ self.mix + (told * self.heed[key]) @ self.told2
        return torch.relu(m * (1 + self.turn[key]) + self.key("key2", key) + self.b2)

    def draw(self, x, key, z, b, c):
        """Scores for the places c of the screens b (two lists of the same length)."""
        pad = torch.nn.functional.pad(x, (COLS + 1, COLS + 1))
        chars, F = len(self.code), nn.functional
        spots = c[:, None] + COLS + 1 + torch.tensor(NEAR)
        seen = pad[b[:, None], spots] + torch.arange(len(NEAR)) * chars
        n = F.embedding_bag(seen, self.near.flatten(0, 1), mode="sum") + F.embedding(c, self.spot)
        n = n + (self.key("keyn", key) + z @ self.know + self.bn).index_select(0, b)
        n = n + (F.embedding(c, self.where) * (z @ self.ask).index_select(0, b)) @ self.tell
        return torch.relu(n) @ self.out + self.bo


def sources(x, b, c, typed):
    """The character each of the ways but the last would bring to the place. -1: that way is shut."""
    col, row = c % COLS, c // COLS
    pick = lambda ok, d: torch.where(ok, x[b, (c + d).clamp(0, CELLS - 1)], 0)
    return torch.stack([x[b, c], pick(col > 0, -1), pick(col < COLS - 1, 1), pick(row > 0, -COLS), pick(row < ROWS - 1, COLS), typed[b]], 1)


def loss_of(model, x, y, key, last, typed, act, part, offer, told, share):
    z, F = model.think(x, key, last, told), nn.functional
    changed = x != y
    take = changed | (torch.rand(x.shape) < share)
    b, c = take.nonzero(as_tuple=True)
    s = model.draw(x, key, z, b, c)
    src, want = sources(x, b, c, typed), y[b, c]
    w = torch.cat([s[:, :5], s[:, 5:6].masked_fill(src[:, 5:6] < 0, -1e9), s[:, 6:7]], 1).log_softmax(1)
    written = w[:, 6:] + s[:, WAYS:].log_softmax(1).gather(1, want[:, None])
    good = torch.cat([torch.where(src == want[:, None], w[:, :6], torch.tensor(-1e9)), written], 1).logsumexp(1)
    many = 3 * (60 / changed.sum(1).clamp(min=60))               # a whole new screen is one lesson, not five hundred
    drawn = -(good * torch.where(changed[b, c], many[b], 1 / share)).sum() / len(x)
    does = F.cross_entropy(model.does(z), act, reduction="sum") * 4
    has = part[:, 0] < 255
    if has.any(): does = does + F.cross_entropy((z[has] @ model.part + model.bp).view(-1, COLS), part[has].flatten(), reduction="sum") * 3
    does = does + F.binary_cross_entropy_with_logits(z @ model.offer + model.bf, offer.float(), reduction="sum") * 0.3
    return drawn + does / len(x)


@torch.no_grad()
def right_of(model, x, y, key, last, typed, act, part, offer, told):
    """For every lesson: is all of it right, the screen, the act, its part and the buttons?"""
    z, has = model.think(x, key, last, told), part[:, 0] < 255
    ok = (step(model, x, key, last, typed, told) == y).all(1) & (model.does(z).argmax(1) == act) & (((z @ model.offer + model.bf) > 0) == (offer > 0)).all(1)
    return ok & (~has | ((z @ model.part + model.bp).view(-1, 4, COLS).argmax(2) == part).all(1))


@torch.no_grad()
def step(model, x, key, last, typed, told):
    """The next screens."""
    z = model.think(x, key, last, told)
    n = len(x)
    b, c = torch.arange(n).repeat_interleave(CELLS), torch.arange(CELLS).repeat(n)
    s, src = model.draw(x, key, z, b, c), sources(x, b, c, typed)
    s[:, 5] = s[:, 5].masked_fill(src[:, 5] < 0, -1e9)
    p = s[:, :WAYS].softmax(1)
    v = p[:, 6:] * s[:, WAYS:].softmax(1)
    v.scatter_add_(1, src.clamp(min=0), p[:, :6])          # ways that bring the same character count together
    return v.argmax(1).view(n, CELLS)


def save(model, head, path):
    parts, blob = [], []
    for name, w in model.named_parameters():
        if name.startswith("more."): continue
        if name in model.more: w = w + (model.more[name] @ model.digits.T if name == "act" else model.digits @ model.more[name])
        w = w.detach().numpy().astype(np.float32)
        flat = w.reshape(-1, w.shape[-1])
        scale = np.maximum(np.abs(flat).max(1), 1e-12) / 127
        parts.append(dict(name=name, shape=list(w.shape)))
        blob += [scale.astype("<f4").tobytes(), np.round(flat / scale[:, None]).astype(np.int8).tobytes()]
    line = json.dumps(dict(version=3, span=SPAN, **model.dims, near=NEAR, chars=head["chars"], keys=head["keys"], buttons=head["buttons"], cursor=head["cursor"], parts=parts), ensure_ascii=False)
    with open(path, "wb") as f:
        f.write(line.encode() + b"\n" + b"".join(blob))


def take_over(model, was, chars, keys):
    """Go on from a model that knew other keys or characters: what both know is kept, row by row."""
    rows = {"key1": keys, "last1": keys, "turn": keys, "key2": keys, "keyn": keys, "heed": keys}
    known = [chars.index(c) for c in was["chars"]]
    with torch.no_grad():
        for name, w in model.named_parameters():
            old = was["model"].get(name)
            if name in rows and old is not None:
                for i, k in enumerate(keys):
                    if k in was["keys"]: w[i] = old[was["keys"].index(k)]
            elif name in ("act", "ba") and old is not None:
                for i, k in enumerate(keys):
                    if k in was["keys"]: w[..., i] = old[..., was["keys"].index(k)]
            elif name in ("letter", "near"): w[:, known] = old
            elif name in ("out", "bo"): w[..., :WAYS] = old[..., :WAYS]; w[..., [WAYS + i for i in known]] = old[..., WAYS:]
            elif name in ("offer", "bf"): w[..., :old.shape[-1]] = old                                    # new buttons stand at the end
            elif old is not None and old.shape == w.shape: w.copy_(old)
            else: print("new:", name)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("lessons"), ap.add_argument("out")
    ap.add_argument("--minutes", type=float, default=60), ap.add_argument("--batch", type=int, default=96)
    ap.add_argument("--rate", type=float, default=0.001), ap.add_argument("--quick", type=float, default=1, help="how much faster what is said of the device is learned"), ap.add_argument("--share", type=float, default=0.12)
    ap.add_argument("--wide", type=int, default=512), ap.add_argument("--narrow", type=int, default=112)
    ap.add_argument("--resume", default=""), ap.add_argument("--more", nargs="*", default=[], help="how often a kind of lesson comes up, such as sudoku=0.3")
    a = ap.parse_args()
    torch.manual_seed(1); torch.set_flush_denormal(True)               # numbers next to nothing make a processor crawl
    head = json.load(open(f"{a.lessons}/lessons.json"))
    before, nxt = (np.memmap(f"{a.lessons}/{n}", np.uint8, "r").reshape(-1, CELLS) for n in ("before", "next"))
    key, last, act = (np.fromfile(f"{a.lessons}/{n}", "<u2") for n in ("key", "last", "act"))
    part, offer, about = (np.fromfile(f"{a.lessons}/{n}", np.uint8).reshape(len(key), -1) for n in ("part", "buttons", "told"))
    chars, keys = head["chars"], head["keys"]
    typed_of = np.array([chars.index(k) if len(k) == 1 else -1 for k in keys])
    kinds, at = {}, 0
    for k, n in head["counts"].items():
        kinds[k] = (at, at + n - 200); at += n                # the last 200 of each kind are only for looking how it goes
    want = {"walk": 0.36, "notes": 0.14, "files": 0.17, "home": 0.05, "open": 0.03, "go": 0.09, "say": 0.025, "number": 0.025, "camera": 0.005, "extra": 0.04, "tic-tac-toe": 0.07, "mahjong": 0.10, "sudoku": 0.10}
    want.update((k, float(v)) for k, v in (x.split("=") for x in a.more))
    names = list(kinds)
    game, none = np.array([k in ("tic-tac-toe", "mahjong", "sudoku") for k in names]), keys.index("none")      # in a game the key before may be anything
    share = np.array([want[k] for k in names]); share /= share.sum()
    model = Model(len(chars), keys, len(head["buttons"]), a.wide, a.narrow)
    print("weights", sum(p.numel() for p in model.parameters()), flush=True)
    quick = [p for n, p in model.named_parameters() if n.startswith(("more.", "told", "heed"))]; slow = [p for p in model.parameters() if all(p is not q for q in quick)]
    opt = torch.optim.Adam([dict(params=slow, times=1), dict(params=quick, times=a.quick)], lr=a.rate, betas=(0.9, 0.99), eps=1e-7, fused=True)
    if a.resume:
        was = torch.load(a.resume)
        if was["keys"] == keys and was["chars"] == chars and "heed" in was["model"] and "told1" not in was["model"] and was["model"]["bf"].shape == model.bf.shape: model.load_state_dict(was["model"]); opt.load_state_dict(was["opt"])
        else: take_over(model, was, chars, keys)
    # A key that turned out not to need the readings lets go of them for good: otherwise the battery would disturb the games.
    most = model.heed.detach().abs().amax(1, keepdim=True)
    kept = (most > 0.02 * most.max()).float() if a.resume and "heed" in was["model"] else torch.ones_like(most)
    with torch.no_grad(): model.heed.mul_(kept)
    dice = np.random.default_rng(3 + int(time.time()) * bool(a.resume))

    def get(ids):
        t = lambda v: torch.from_numpy(np.asarray(v).astype(np.int64))
        return t(before[ids]), t(nxt[ids]), t(key[ids]), t(last[ids]), t(typed_of[key[ids]]), t(act[ids]), t(part[ids]), t(offer[ids]), t(about[ids]).float()

    # What is kept is a blend of the last few thousand steps: a slip that only one of them makes does not get through.
    blend = copy.deepcopy(model)
    began = told = time.time(); n = seen = 0; run = 0.0; end = began + a.minutes * 60
    while time.time() < end:
        done = (time.time() - began) / (end - began)
        for g in opt.param_groups: g["lr"] = a.rate * g["times"] * min(1, (n + 1) / 300) * max(0.02, math.cos(done * math.pi / 2))
        k = dice.choice(len(names), a.batch, p=share)
        ids = np.array([dice.integers(*kinds[names[i]]) for i in k])
        x, y, ke, la, *rest = get(ids)
        la = torch.where((torch.rand(len(la)) < 0.3) & torch.from_numpy(game[k]), torch.where(torch.rand(len(la)) < 0.8, 0, none), la)
        loss = loss_of(model, x, y, ke, la, *rest, a.share)
        opt.zero_grad(); loss.backward()
        nn.utils.clip_grad_norm_(model.parameters(), 5.0)
        opt.step(); n += 1; run += loss.item()
        with torch.no_grad(): model.heed.mul_(kept)
        if n % 5 == 0: torch._foreach_lerp_([p.data for p in blend.parameters()], [p.data for p in model.parameters()], max(0.002, 1 / (n / 5 + 1)))
        if time.time() - told > 60 or time.time() >= end:
            told = time.time(); right = {}
            for name in names:
                ids = np.arange(kinds[name][1], kinds[name][1] + 200)
                all_ = get(ids)
                right[name] = int(sum(right_of(blend, *(v[i:i + 25] for v in all_)).sum() for i in range(0, 200, 25)))
            print(f"{(told - began) / 60:.1f} min, {n * a.batch} lessons, loss {run / max(1, n - seen):.3f}, right of 200:", right, flush=True)
            torch.save({"model": blend.state_dict(), "opt": opt.state_dict(), "keys": keys, "chars": chars}, a.out + ".pt"); save(blend, head, a.out); run, seen = 0.0, n
    print("done", flush=True)


if __name__ == "__main__":
    main()
