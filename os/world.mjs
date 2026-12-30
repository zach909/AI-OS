/**
 * An app as an AI: a network that draws the next screen from the screen that is there and the key that was pressed.
 *
 *   screen (bits of every cell) + key + key before  ->  two layers of neurons  ->  for every cell, where it comes from:
 *     keep / left / right / above / below    what is there, or what is next to it
 *     key                                    the letter that was typed
 *     write                                  a character the network makes itself, bit by bit
 *
 * This file only runs networks, in a browser or in node. Teaching them is in train/learn.mjs.
 */
export const COLS = 80, ROWS = 23, CELLS = COLS * ROWS, BITS = 21;
export const KEEP = 0, LEFT = 1, RIGHT = 2, UP = 3, DOWN = 4, KEY = 5, WRITE = 6, WAYS = 7;
export const NEAR = [0, -1, 1, -2, 2, -COLS, COLS];    // the cells the small shared net looks at, seen from a cell
export const LITTLE = 24;                              // its neurons, unless the app says otherwise
export const VERSION = 1;
const SPACE = 32;

/** Text rows to cells. A blank cell is 0, so blanks cost nothing. */
export function toCells(rows) {
  const c = new Int32Array(CELLS);
  for (let r = 0; r < ROWS; r++) { let x = 0; for (const ch of rows[r] ?? '') { if (x >= COLS) break; c[r * COLS + x++] = ch.codePointAt(0) ^ SPACE; } }
  return c;
}
/** Cells back to text rows. Bits that make no character show as "?". */
export function toRows(cells) {
  const out = [];
  for (let r = 0; r < ROWS; r++) {
    let s = '';
    for (let x = 0; x < COLS; x++) { const v = cells[r * COLS + x] ^ SPACE; s += v < 32 || v > 0x10ffff || (v >= 0xd800 && v < 0xe000) ? '?' : String.fromCodePoint(v); }
    out.push(s.trimEnd());
  }
  return out;
}
export const same = (a, b) => { for (let i = 0; i < CELLS; i++) if (a[i] !== b[i]) return false; return true; };
export const cellAt = (cells, i, way) => {
  const x = i % COLS;
  if (way === KEEP) return cells[i];
  if (way === LEFT) return x > 0 ? cells[i - 1] : 0;
  if (way === RIGHT) return x < COLS - 1 ? cells[i + 1] : 0;
  if (way === UP) return i >= COLS ? cells[i - COLS] : 0;
  return i + COLS < CELLS ? cells[i + COLS] : 0;
};
export const typed = (key) => ([...key].length === 1 ? key.codePointAt(0) ^ SPACE : -1);


export class World {
  /** meta: { app, start, cells (the cells that ever change), inBits (cell*BITS+bit that ever vary), outBits, keys, hidden } */
  constructor(meta) {
    this.meta = meta;
    this.little = meta.little ?? LITTLE;
    const H = this.H = meta.hidden, n = meta.cells.length;
    this.slot = new Int32Array(CELLS).fill(-1); meta.cells.forEach((c, k) => { this.slot[c] = k; });
    this.inAt = new Int32Array(CELLS * BITS).fill(-1); meta.inBits.forEach((b, k) => { this.inAt[b] = k; });
    // for each changing cell, which of its bits it may write and where their weights are
    this.outFrom = new Int32Array(n + 1);
    this.outBit = new Uint8Array(meta.outBits.length);
    { const by = meta.cells.map(() => []); for (const b of meta.outBits) by[this.slot[Math.floor(b / BITS)]].push(b % BITS); let k = 0; by.forEach((l, i) => { this.outFrom[i] = k; for (const b of l) this.outBit[k++] = b; }); this.outFrom[n] = k; }
    this.keyAt = new Map(meta.keys.map((k, i) => [k, i + 1]));      // 0: a key it never met
    const K = meta.keys.length + 1, size = {
      see: meta.inBits.length * H, b1: H, key1: K * H, last1: K * H, mix: H * H, b2: H, turn: K * H, key2: K * H,
      way: n * WAYS * H, wayB: n * WAYS, bit: meta.outBits.length * H, bitB: meta.outBits.length,
      near: NEAR.length * BITS * this.little, nearKey: K * this.little, nearB: this.little, nearOut: this.little * WAYS, leave: H, leaveB: 1,
    };
    this.p = Object.fromEntries(Object.entries(size).map(([k, v]) => [k, { w: new Float32Array(v) }]));
    this.a1 = new Float32Array(H); this.h1 = new Float32Array(H); this.m2 = new Float32Array(H); this.h2 = new Float32Array(H);
    this.l1 = new Float32Array(this.little);
    this.s = new Float32Array(WAYS); this.on = []; this.lit = new Int32Array(H); this.lits = 0;
  }
  get size() { let n = 0; for (const k in this.p) n += this.p[k].w.length; return n; }

  /** The two big layers: fills h2, remembers what is needed to learn. */
  look(cells, key, last) {
    const { H, p, a1, h1, m2, h2 } = this, k = this.keyAt.get(key) ?? 0, l = this.keyAt.get(last) ?? 0;
    this.k = k; this.l = l; this.on.length = 0;
    for (let j = 0; j < H; j++) a1[j] = p.b1.w[j] + p.key1.w[k * H + j] + p.last1.w[l * H + j];
    const see = p.see.w;
    for (let i = 0; i < CELLS; i++) for (let v = cells[i], b = 0; v; v >>>= 1, b++) if (v & 1) {
      const at = this.inAt[i * BITS + b];
      if (at < 0) continue;
      this.on.push(at);
      for (let j = 0, q = at * H; j < H; j++, q++) a1[j] += see[q];
    }
    for (let j = 0; j < H; j++) h1[j] = a1[j] > 0 ? a1[j] : 0;
    for (let j = 0; j < H; j++) {
      let s = 0;
      for (let i = 0, q = j * H; i < H; i++, q++) s += p.mix.w[q] * h1[i];
      m2[j] = s;
      const a = s * (1 + p.turn.w[k * H + j]) + p.key2.w[k * H + j] + p.b2.w[j];
      h2[j] = a > 0 ? a : 0;
    }
    this.lits = 0;                                                 // the neurons that fire: the others add nothing below
    for (let j = 0; j < H; j++) if (h2[j] > 0) this.lit[this.lits++] = j;
  }

  /** The scores of the seven ways for changing cell number n. */
  ways(cells, n) {
    const { H, p, h2, l1, s, lit, lits, little } = this, i = this.meta.cells[n], k = this.k, way = p.way.w;
    for (let j = 0; j < little; j++) l1[j] = p.nearB.w[j] + p.nearKey.w[k * little + j];
    const near = p.near.w;
    for (let o = 0; o < NEAR.length; o++) {
      const at = i + NEAR[o];
      if (at < 0 || at >= CELLS) continue;
      for (let v = cells[at], b = 0; v; v >>>= 1, b++) if (v & 1) for (let j = 0, q = (o * BITS + b) * little; j < little; j++, q++) l1[j] += near[q];
    }
    for (let w = 0; w < WAYS; w++) {
      let x = p.wayB.w[n * WAYS + w];
      for (let a = 0, q = (n * WAYS + w) * H; a < lits; a++) x += way[q + lit[a]] * h2[lit[a]];
      for (let j = 0; j < little; j++) if (l1[j] > 0) x += p.nearOut.w[j * WAYS + w] * l1[j];
      s[w] = x;
    }
    if (this.typed < 0) s[KEY] = -1e9;
    let top = -Infinity, sum = 0;
    for (let w = 0; w < WAYS; w++) if (s[w] > top) top = s[w];
    for (let w = 0; w < WAYS; w++) sum += s[w] = Math.exp(s[w] - top);
    for (let w = 0; w < WAYS; w++) s[w] /= sum;
    return s;
  }
  bitScore(q) { const { H, p, h2, lit, lits } = this, w = p.bit.w; let x = p.bitB.w[q]; for (let a = 0, at = q * H; a < lits; a++) x += w[at + lit[a]] * h2[lit[a]]; return x; }

  /** The next screen, or null when the key leaves the app. */
  next(cells, key, last = '') {
    this.typed = typed(key);
    this.look(cells, key, last);
    let x = this.p.leaveB.w[0];
    for (let j = 0; j < this.H; j++) x += this.p.leave.w[j] * this.h2[j];
    if (x > 0) return null;
    const out = Int32Array.from(cells), base = this.meta.base;
    for (let n = 0; n < this.meta.cells.length; n++) {
      const i = this.meta.cells[n], s = this.ways(cells, n);
      // ways that would put the same character there count together
      let best = -1, bestV = 0;
      if (s[KEEP] > 0.5) continue;                                 // it stays: nothing can outvote it
      let wrote = base[n];
      for (let q = this.outFrom[n]; q < this.outFrom[n + 1]; q++) { const b = 1 << this.outBit[q]; wrote = this.bitScore(q) > 0 ? wrote | b : wrote & ~b; }
      const val = (w) => (w === WRITE ? wrote : w === KEY ? this.typed : cellAt(cells, i, w));
      for (let w = 0; w < WAYS; w++) {
        if (s[w] < 1e-6) continue;
        const v = val(w); let sum = 0;
        for (let u = 0; u < WAYS; u++) if (s[u] >= 1e-6 && val(u) === v) sum += s[u];
        if (sum > best) { best = sum; bestV = v; }
      }
      out[i] = bestV;
    }
    return out;
  }

  /** From the bytes of a .world file: a line of JSON, then the weights as 8-bit whole numbers, each row with its own scale. */
  static read(bytes) {
    const nl = bytes.indexOf(10), head = JSON.parse(new TextDecoder().decode(bytes.subarray(0, nl)));
    if (head.version !== VERSION) throw new Error('this app was made by another version');
    const { parts, version, ...rest } = head;
    const world = new World({ ...rest, start: toCells(rest.start), cells: ungaps(rest.cells), inBits: ungaps(rest.inBits), outBits: ungaps(rest.outBits) });
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let at = nl + 1;
    for (const { name, n, row } of parts) {
      const w = world.p[name]?.w, rows = Math.ceil(n / row);
      if (w?.length !== n || at + rows * 4 + n > bytes.length) throw new Error(`this app is damaged (${name})`);
      for (let r = 0; r < rows; r++) {
        const scale = view.getFloat32(at + r * 4, true);
        for (let i = r * row, end = Math.min(n, i + row); i < end; i++) w[i] = view.getInt8(at + rows * 4 + i) * scale;
      }
      at += rows * 4 + n;
    }
    return world;
  }
}
const ungaps = (a) => { let s = 0; return a.map((v) => (s += v)); };
