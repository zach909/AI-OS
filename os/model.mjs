/**
 * The AI. One network draws every screen of AI-OS: it is shown the screen that is there and a key, and draws the next one.
 * Which app is open is nothing it is told: it sees that on the screen.
 *
 *   every row  ->  a reader that looks for pieces of words
 *   the whole screen + those pieces + key + key before  ->  two wide layers: what is going on
 *   every place: the places around it + the key + where it is + what is going on  ->  one narrow layer
 *       ->  stay, move in from left / right / above / below, be the typed letter, or be a character it writes itself
 *
 * This file only runs it, in a browser or in node. train/teach-model.py teaches it.
 */
export const COLS = 80, ROWS = 23, CELLS = COLS * ROWS;
const WAYS = 7, KEY = 5, WRITE = 6;

export class Model {
  /** From the bytes of ais/ai-os.model: a line of JSON, then the weights as 8-bit whole numbers, each row with its own scale. */
  constructor(bytes) {
    const nl = bytes.indexOf(10), head = JSON.parse(new TextDecoder().decode(bytes.subarray(0, nl)));
    if (head.version !== 2) throw new Error('this model was made by another version');
    Object.assign(this, { H: head.wide, L: head.narrow, P: head.place, R: head.read, span: head.span, near: head.near, chars: head.chars, uses: head.uses ?? {} });
    this.charAt = new Map(head.chars.map((c, i) => [c, i])); this.keyAt = new Map(head.keys.map((k, i) => [k, i]));
    this.w = {}; this.size = 0;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let at = nl + 1;
    for (const { name, shape } of head.parts) {
      const n = shape.reduce((a, b) => a * b, 1), row = shape.at(-1), rows = n / row, w = this.w[name] = new Float32Array(n);
      if (at + rows * 4 + n > bytes.length) throw new Error(`the model is damaged (${name})`);
      for (let r = 0; r < rows; r++) { const scale = view.getFloat32(at + r * 4, true); for (let i = r * row; i < (r + 1) * row; i++) w[i] = view.getInt8(at + rows * 4 + i) * scale; }
      at += rows * 4 + n; this.size += n;
    }
    this.bits = this.w.see.length / this.H / CELLS;
    // What was worked out for the last screen, place by place: most of a screen stays, and only what changed is looked at again.
    this.pad = new Uint8Array(CELLS + 2 * (COLS + 1)); this.pieces = new Float32Array(ROWS * this.R); this.around = new Float32Array(CELLS * this.L);
    for (let y = 0; y < ROWS; y++) this.readRow(y);
    for (let c = 0; c < CELLS; c++) this.lookAround(c);
  }
  /** The pieces of words in one row, wherever they stand. */
  readRow(y) {
    const { R, w, pad, span } = this, C = this.chars.length, found = new Float32Array(R), read = this.pieces.subarray(y * R, (y + 1) * R).fill(0);
    for (let x = 0; x < COLS; x++) {
      found.set(w.br); let used = false;
      for (let d = 0; d < span; d++) {
        const p = x - span + 1 + d, ch = p < 0 ? 0 : pad[(y + 1) * COLS + 1 + p];
        if (ch) used = true;
        for (let j = 0, q = (d * C + ch) * R; j < R; j++, q++) found[j] += w.letter[q];
      }
      if (used) for (let j = 0; j < R; j++) if (found[j] > read[j]) read[j] = found[j];
    }
  }
  /** What stands in a place and in the eight around it. */
  lookAround(c) {
    const { L, w, pad, near, around } = this, C = this.chars.length, at = c * L;
    for (let j = 0; j < L; j++) around[at + j] = w.spot[at + j] + w.bn[j];
    for (let d = 0; d < near.length; d++) for (let j = 0, q = (d * C + pad[c + COLS + 1 + near[d]]) * L; j < L; j++, q++) around[at + j] += w.near[q];
  }
  look(cells) {
    const { pad, near } = this, rows = new Set(), places = new Set();
    for (let c = 0; c < CELLS; c++) if (cells[c] !== pad[c + COLS + 1]) {
      pad[c + COLS + 1] = cells[c]; rows.add(Math.floor(c / COLS));
      for (const d of near) if (c - d >= 0 && c - d < CELLS) places.add(c - d);
    }
    for (const y of rows) this.readRow(y);
    for (const c of places) this.lookAround(c);
  }

  /** Was it taught what this key does in this app? */
  knows(app, key) { return key.startsWith('open-') || key === 'then' || (this.uses[app] ?? []).includes(key); }

  // A screen inside the model is one number for each place: which character. 0 is empty.
  toCells(rows) {
    const c = new Uint8Array(CELLS);
    for (let y = 0; y < ROWS; y++) { let x = 0; for (const ch of rows[y] ?? '') { if (x >= COLS) break; c[y * COLS + x++] = this.charAt.get(ch) ?? 0; } }
    return c;
  }
  toRows(cells) { return Array.from({ length: ROWS }, (_, y) => { let s = ''; for (let x = 0; x < COLS; x++) s += this.chars[cells[y * COLS + x]]; return s.trimEnd(); }); }

  /** What is going on: the two wide layers. */
  think(cells, k, l) {
    const { H, bits, w } = this, a = new Float32Array(H), z = new Float32Array(H);
    for (let j = 0; j < H; j++) a[j] = w.b1[j] + w.key1[k * H + j] + w.last1[l * H + j];
    for (let i = 0; i < CELLS; i++) for (let v = cells[i], b = 0; v; v >>= 1, b++) if (v & 1) for (let j = 0, q = (i * bits + b) * H; j < H; j++, q++) a[j] += w.see[q];
    for (let i = 0; i < this.pieces.length; i++) if (this.pieces[i] > 0) for (let j = 0, q = i * H, v = this.pieces[i]; j < H; j++, q++) a[j] += v * w.pieces[q];
    for (let i = 0; i < H; i++) if (a[i] > 0) for (let j = 0, q = i * H, v = a[i]; j < H; j++, q++) z[j] += v * w.mix[q];
    for (let j = 0; j < H; j++) z[j] = Math.max(0, z[j] * (1 + w.turn[k * H + j]) + w.key2[k * H + j] + w.b2[j]);
    return z;
  }

  /** The next screen. */
  next(cells, key, last = '') {
    const { H, L, P, w, around, chars } = this, k = this.keyAt.get(key), l = this.keyAt.get(last) ?? 0, C = chars.length;
    if (k === undefined) return cells;                                // a key it was never taught
    this.look(cells);
    const typed = key.length === 1 ? this.charAt.get(key) ?? -1 : -1, z = this.think(cells, k, l), out = Uint8Array.from(cells);
    const all = new Float32Array(L), ask = new Float32Array(P), n = new Float32Array(L), s = new Float32Array(WAYS), o = WAYS + C;
    for (let j = 0; j < L; j++) all[j] = w.keyn[k * L + j];
    for (let i = 0; i < H; i++) if (z[i] > 0) { for (let j = 0; j < L; j++) all[j] += z[i] * w.know[i * L + j]; for (let j = 0; j < P; j++) ask[j] += z[i] * w.ask[i * P + j]; }
    const tell = new Float32Array(P * L);
    for (let p = 0; p < P; p++) for (let j = 0; j < L; j++) tell[p * L + j] = ask[p] * w.tell[p * L + j];
    for (let c = 0; c < CELLS; c++) {
      for (let j = 0, q = c * L; j < L; j++, q++) n[j] = all[j] + around[q];
      for (let p = 0; p < P; p++) { const v = w.where[c * P + p]; for (let j = 0, q = p * L; j < L; j++, q++) n[j] += v * tell[q]; }
      for (let a = 0; a < WAYS; a++) s[a] = w.bo[a];
      for (let j = 0; j < L; j++) if (n[j] > 0) for (let a = 0, q = j * o, v = n[j]; a < WAYS; a++, q++) s[a] += v * w.out[q];
      if (typed < 0) s[KEY] = -1e9;
      softmax(s);
      if (s[0] > 0.5) continue;                                       // it stays: nothing can outvote it
      const v = w.bo.slice(WAYS), x = c % COLS;
      for (let j = 0; j < L; j++) if (n[j] > 0) for (let a = 0, q = j * o + WAYS; a < C; a++, q++) v[a] += n[j] * w.out[q];
      softmax(v);
      for (let a = 0; a < C; a++) v[a] *= s[WRITE];                   // ways that bring the same character count together
      v[cells[c]] += s[0];
      v[x > 0 ? cells[c - 1] : 0] += s[1]; v[x < COLS - 1 ? cells[c + 1] : 0] += s[2];
      v[c >= COLS ? cells[c - COLS] : 0] += s[3]; v[c + COLS < CELLS ? cells[c + COLS] : 0] += s[4];
      if (typed >= 0) v[typed] += s[KEY];
      let best = 0;
      for (let a = 1; a < C; a++) if (v[a] > v[best]) best = a;
      out[c] = best;
    }
    return out;
  }
}
function softmax(s) { let top = -Infinity, sum = 0; for (const x of s) if (x > top) top = x; for (let i = 0; i < s.length; i++) sum += s[i] = Math.exp(s[i] - top); for (let i = 0; i < s.length; i++) s[i] /= sum; }
