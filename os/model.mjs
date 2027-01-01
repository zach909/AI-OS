/**
 * The AI. One network draws every screen of AI-OS: it is shown the screen that is there and a key, and draws the next one.
 * Which app is open is nothing it is told: it sees that on the screen.
 *
 *   every row  ->  a reader that looks for pieces of words
 *   the whole screen + those pieces + key + key before  ->  two wide layers: what is going on
 *   every place: the places around it + the key + where it is + what is going on  ->  one narrow layer
 *       ->  stay, move in from left / right / above / below, be the typed letter, or be a character it writes itself
 *   what is going on  ->  what to do next, about which part of the screen, and which buttons fit
 *
 * This file only runs it, in a browser or in node. train/teach-model.py teaches it.
 */
import { PLACES } from './places.mjs';

export const COLS = 80, ROWS = 23, CELLS = COLS * ROWS;
const WAYS = 7, KEY = 5, WRITE = 6;

/** The weights in a file: a line of JSON, then every part as 8-bit whole numbers, each row with its own scale. */
export function unpack(bytes, version) {
  const nl = bytes.indexOf(10), head = JSON.parse(new TextDecoder().decode(bytes.subarray(0, nl))), view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), parts = {};
  if (head.version !== version) throw new Error('this model was made by another version');
  let at = nl + 1, size = 0;
  for (const { name, shape } of head.parts) {
    const n = shape.reduce((a, b) => a * b, 1), row = shape.at(-1), rows = n / row, w = parts[name] = new Float32Array(n);
    if (at + rows * 4 + n > bytes.length) throw new Error(`the model is damaged (${name})`);
    for (let r = 0; r < rows; r++) { const scale = view.getFloat32(at + r * 4, true); for (let i = r * row; i < (r + 1) * row; i++) w[i] = view.getInt8(at + rows * 4 + i) * scale; }
    at += rows * 4 + n; size += n;
  }
  return { head, w: parts, size };
}

const TOLD = 118;
/**
 * What the device says of itself, as numbers for the AI, of { dark, online, ram (GB), cores, files (0 in the person's account, 1 in this browser,
 * 2 not kept), ramUsed, cpuBusy, battery (0 to 1), charging, wifi }. What is left out is not known.
 */
export function told({ dark, online, ram, cores, files, ramUsed, cpuBusy, battery, charging, wifi } = {}) {
  const t = new Float32Array(TOLD);
  const number = (at, v, tens = 10) => { if (!(v >= 0)) return; const n = Math.min(tens * 10 - 1, Math.round(v)); t[at] = 1; t[at + 1 + Math.floor(n / 10)] = 1; t[at + 1 + tens + n % 10] = 1; };
  t[0] = +!!dark;
  for (const [at, v] of [[1, online], [114, charging], [116, wifi]]) if (v !== undefined) t[v ? at : at + 1] = 1;
  number(3, ram); number(24, cores);
  for (const [at, v] of [[48, ramUsed], [70, cpuBusy], [92, battery]]) number(at, Math.min(1, v) * 100, 11);
  if (files >= 0) t[45 + files] = 1;
  return t;
}

export class Model {
  /** From the bytes of ais/ai-os.model. */
  constructor(bytes) {
    const { head, w, size } = unpack(bytes, 3);
    Object.assign(this, { w, size, H: head.wide, L: head.narrow, P: head.place, R: head.read, span: head.span, near: head.near, chars: head.chars, keys: head.keys, buttons: head.buttons, cursor: head.cursor });
    this.charAt = new Map(head.chars.map((c, i) => [c, i])); this.keyAt = new Map(head.keys.map((k, i) => [k, i]));
    this.bits = this.w.see.length / this.H / CELLS;
    this.engine();
    // What was worked out for the last screen: most of a screen stays, and only what changed is looked at again.
    this.pad = new Uint8Array(CELLS + 2 * (COLS + 1)); this.pieces = new Float32Array(ROWS * this.R); this.saw = Float32Array.from(this.w.b1);
    for (let y = 0; y < ROWS; y++) this.readRow(y);
    for (let c = 0; c < CELLS; c++) this.lookAround(c);
  }
  /** Room for the numbers of all places, and the function that works them out: in WebAssembly, or in JavaScript where that is not allowed. */
  engine() {
    const { L, P, w } = this, sizes = { all: L, around: CELLS * L, where: CELLS * P, tell: P * L, ways: L * 8, bias: 8, n: CELLS * L, s: CELLS * 8 }, at = {}, base = 65536 * 2;
    let end = base;
    for (const k in sizes) { at[k] = end; end += (sizes[k] * 4 + 15) & ~15; }
    let memory;
    try {
      if (L % 16) throw 0;
      memory = new WebAssembly.Memory({ initial: Math.ceil(end / 65536) });
      const run = new WebAssembly.Instance(new WebAssembly.Module(Uint8Array.from(atob(PLACES), (c) => c.charCodeAt(0))), { env: { memory } }).exports.places;
      this.places = () => run(CELLS, L, P, at.all, at.around, at.where, at.tell, at.ways, at.bias, at.n, at.s);
    } catch { memory = { buffer: new ArrayBuffer(end) }; this.places = () => placesInScript(L, P, this.m); }
    this.m = {};
    for (const k in sizes) this.m[k] = new Float32Array(memory.buffer, at[k], sizes[k]);
    this.m.where.set(w.where);
    for (let a = 0; a < WAYS; a++) { this.m.bias[a] = w.bo[a]; for (let j = 0; j < L; j++) this.m.ways[j * 8 + a] = w.out[j * (WAYS + this.chars.length) + a]; }
  }
  /** The pieces of words in one row, wherever they stand. */
  readRow(y) {
    const { H, R, w, pad, span, saw } = this, C = this.chars.length, found = new Float32Array(R), read = new Float32Array(R);
    for (let x = 0; x < COLS; x++) {
      found.set(w.br); let used = false;
      for (let d = 0; d < span; d++) {
        const p = x - span + 1 + d, ch = p < 0 ? 0 : pad[(y + 1) * COLS + 1 + p];
        if (ch) used = true;
        for (let j = 0, q = (d * C + ch) * R; j < R; j++, q++) found[j] += w.letter[q];
      }
      if (used) for (let j = 0; j < R; j++) if (found[j] > read[j]) read[j] = found[j];
    }
    for (let i = 0, at = y * R; i < R; i++, at++) {
      const v = read[i] - this.pieces[at];
      if (v) { this.pieces[at] = read[i]; for (let j = 0, q = at * H; j < H; j++, q++) saw[j] += v * w.pieces[q]; }
    }
  }
  /** What stands in a place and in the eight around it. */
  lookAround(c) {
    const { L, w, pad, near, m: { around } } = this, C = this.chars.length, at = c * L;
    for (let j = 0; j < L; j++) around[at + j] = w.spot[at + j] + w.bn[j];
    for (let d = 0; d < near.length; d++) for (let j = 0, q = (d * C + pad[c + COLS + 1 + near[d]]) * L; j < L; j++, q++) around[at + j] += w.near[q];
  }
  look(cells) {
    const { H, bits, w, pad, near, saw } = this, rows = new Set(), places = new Set();
    for (let c = 0; c < CELLS; c++) if (cells[c] !== pad[c + COLS + 1]) {
      for (let was = pad[c + COLS + 1], b = 0; b < bits; b++) {
        const v = ((cells[c] >> b) & 1) - ((was >> b) & 1);
        if (v) for (let j = 0, q = (c * bits + b) * H; j < H; j++, q++) saw[j] += v * w.see[q];
      }
      pad[c + COLS + 1] = cells[c]; rows.add(Math.floor(c / COLS));
      for (const d of near) if (c - d >= 0 && c - d < CELLS) places.add(c - d);
    }
    for (const y of rows) this.readRow(y);
    for (const c of places) this.lookAround(c);
  }

  // A screen inside the model is one number for each place: which character. 0 is empty.
  toCells(rows) {
    const c = new Uint8Array(CELLS);
    for (let y = 0; y < ROWS; y++) { let x = 0; for (const ch of rows[y] ?? '') { if (x >= COLS) break; c[y * COLS + x++] = this.charAt.get(ch) ?? 0; } }
    return c;
  }
  toRows(cells) { return Array.from({ length: ROWS }, (_, y) => { let s = ''; for (let x = 0; x < COLS; x++) s += this.chars[cells[y * COLS + x]]; return s.trimEnd(); }); }

  /** What the AI points at with `part`: the text in it, up to the cursor, and the name. */
  point(cells, [top, left, bottom, name]) {
    const rows = this.toRows(cells).map((row) => row.split(this.cursor)[0].trimEnd());
    return { text: rows.slice(top, bottom + 1).map((row) => row.slice(left)).join('\n').trimEnd(), name: rows[name].slice(left).trim() };
  }

  /** What is going on: the two wide layers. */
  think(k, l, t) {
    const { H, w, saw } = this, a = new Float32Array(H), z = new Float32Array(H);
    for (let j = 0; j < H; j++) a[j] = saw[j] + w.key1[k * H + j] + w.last1[l * H + j];
    t?.forEach((v, i) => { const x = v * w.heed[k * t.length + i]; if (x) for (let j = 0, q = i * H; j < H; j++, q++) z[j] += x * w.told2[q]; });      // only the readings that matter for this key
    for (let i = 0; i < H; i++) if (a[i] > 0) for (let j = 0, q = i * H, v = a[i]; j < H; j++, q++) z[j] += v * w.mix[q];
    for (let j = 0; j < H; j++) z[j] = Math.max(0, z[j] * (1 + w.turn[k * H + j]) + w.key2[k * H + j] + w.b2[j]);
    return z;
  }

  /** One key, and what the device says (told): { cells: the next screen, act: what to do next, part: [first row, first column, last row, row of the name], buttons }. */
  next(cells, key, last = '', about = null) {
    const { H, L, P, w, m, chars } = this, k = this.keyAt.get(key), l = this.keyAt.get(last) ?? 0, C = chars.length, o = WAYS + C;
    if (k === undefined) return { cells, act: '', part: null, buttons: this.offered ?? [] };      // a key it does not know
    this.look(cells);
    const typed = key.length === 1 ? this.charAt.get(key) ?? -1 : -1, z = this.think(k, l, about), out = Uint8Array.from(cells), ask = new Float32Array(P), s = new Float32Array(WAYS);
    for (let j = 0; j < L; j++) m.all[j] = w.keyn[k * L + j];
    for (let i = 0; i < H; i++) if (z[i] > 0) { for (let j = 0; j < L; j++) m.all[j] += z[i] * w.know[i * L + j]; for (let j = 0; j < P; j++) ask[j] += z[i] * w.ask[i * P + j]; }
    for (let p = 0; p < P; p++) for (let j = 0; j < L; j++) m.tell[p * L + j] = ask[p] * w.tell[p * L + j];
    this.places();
    for (let c = 0; c < CELLS; c++) {
      for (let a = 0; a < WAYS; a++) s[a] = m.s[c * 8 + a];
      if (typed < 0) s[KEY] = -1e9;
      let others = 0;
      for (let a = 1; a < WAYS; a++) others += Math.exp(s[a] - s[0]);
      if (others < 0.999) continue;                                   // it stays: nothing can outvote it
      const n = m.n.subarray(c * L, (c + 1) * L);
      softmax(s);
      const v = w.bo.slice(WAYS), x = c % COLS;
      for (let j = 0; j < L; j++) if (n[j] > 0) for (let a = 0, q = j * o + WAYS; a < C; a++, q++) v[a] += n[j] * w.out[q];
      softmax(v);
      for (let a = 0; a < C; a++) v[a] *= s[WRITE];                   // ways that bring the same character count together
      v[cells[c]] += s[0];
      v[x > 0 ? cells[c - 1] : 0] += s[1]; v[x < COLS - 1 ? cells[c + 1] : 0] += s[2];
      v[c >= COLS ? cells[c - COLS] : 0] += s[3]; v[c + COLS < CELLS ? cells[c + COLS] : 0] += s[4];
      if (typed >= 0) v[typed] += s[KEY];
      out[c] = best(v);
    }
    const part = this.head(z, w.part, w.bp), row = (i) => best(part.subarray(i * COLS, (i + 1) * COLS)), offer = this.head(z, w.offer, w.bf);
    this.offered = this.buttons.filter((_, i) => offer[i] > 0).map(([label, key]) => ({ label, key }));
    return { cells: out, act: this.keys[best(this.head(z, w.act, w.ba))], part: [Math.min(row(0), ROWS - 1), row(1), Math.min(row(2), ROWS - 1), Math.min(row(3), ROWS - 1)], buttons: this.offered };
  }
  head(z, weights, bias) {
    const n = bias.length, y = Float32Array.from(bias);
    for (let i = 0; i < z.length; i++) if (z[i] > 0) for (let j = 0, q = i * n; j < n; j++, q++) y[j] += z[i] * weights[q];
    return y;
  }
}
function softmax(s) { let top = -Infinity, sum = 0; for (const x of s) if (x > top) top = x; for (let i = 0; i < s.length; i++) sum += s[i] = Math.exp(s[i] - top); for (let i = 0; i < s.length; i++) s[i] /= sum; }

function best(v) { let b = 0; for (let i = 1; i < v.length; i++) if (v[i] > v[b]) b = i; return b; }
/** places.c again, for where WebAssembly is not allowed. */
function placesInScript(L, P, { all, around, where, tell, ways, bias, n, s }) {
  for (let c = 0; c < CELLS; c++) {
    const at = c * L;
    for (let j = 0; j < L; j++) n[at + j] = all[j] + around[at + j];
    for (let p = 0; p < P; p++) for (let j = 0, q = p * L, x = where[c * P + p]; j < L; j++, q++) n[at + j] += x * tell[q];
    for (let a = 0; a < 8; a++) s[c * 8 + a] = bias[a];
    for (let j = 0; j < L; j++) { const x = n[at + j] = Math.max(0, n[at + j]); if (x) for (let a = 0; a < WAYS; a++) s[c * 8 + a] += x * ways[j * 8 + a]; }
  }
}
