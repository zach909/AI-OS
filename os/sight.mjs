/**
 * The eye and the hand of the AI: it draws every dot of the picture, and its own picture is all it remembers.
 *   hand    what stands in a place + which place + the buttons that fit + what it is told of the device  ->  the dots of that tile
 *           and, where the AI put a sign that means picture, what the camera sees there
 *   eye     the dots of a tile  ->  what stands there
 *   touch   what the eye reads around a place that was tapped  ->  the key that means
 * There is no font here and no drawing: the shapes, the colours and where the buttons are come out of the weights.
 * train/teach-sight.py teaches it. This file only runs it, in a browser or without one.
 *
 * A picture is WIDE x HIGH dots, four bytes each (red, green, blue, 255).
 */
import { told, unpack } from './model.mjs';

export class Sight {
  constructor(bytes) {
    const { head, w, size } = unpack(bytes, 1);
    Object.assign(this, { w, size, chars: head.chars, keys: head.keys, cols: head.cols, rows: head.rows, screen: head.screen, tw: head.tile[0], th: head.tile[1], reach: head.reach, frame: head.frame });
    this.WIDE = this.cols * this.tw; this.HIGH = this.rows * this.th; this.places = this.cols * this.rows;
    this.seen = new Uint32Array(this.WIDE * this.HIGH); this.known = new Uint8Array(this.places).fill(255);      // read before, and still the same dots
    this.given = null;
  }
  /** The next picture: `was` with the places drawn again that have something else in them now. */
  draw(was, cells, offers, facts, view = null) {
    const { cols, places, rows, screen, w } = this, low = screen * cols, readings = (rows - 2) * cols, P = w.bm.length, m = Float32Array.from(w.bm), fits = offers.join(), said = facts.join(), out = was ? was.slice() : new Uint8ClampedArray(this.WIDE * this.HIGH * 4);
    offers.forEach((v, i) => { if (v) for (let j = 0; j < P; j++) m[j] += w.fits[i * P + j]; });
    facts.forEach((v, i) => { if (v) for (let j = 0; j < P; j++) m[j] += v * w.facts[i * P + j]; });
    for (let j = 0; j < P; j++) m[j] = Math.max(0, m[j]);
    const old = this.given?.picture === was ? this.given : null, turned = old && old.view !== view, all = !old || old.dark !== facts[0];
    for (let p = 0; p < places; p++) if (all || (turned && this.inFrame(p)) || (p < low ? cells[p] !== old.cells[p] : p < readings ? fits !== old.fits : said !== old.said)) this.tile(out, p, p < low ? cells[p] : 0, m, facts[0], view && this.inFrame(p) ? view : null);
    this.given = { picture: out, cells: cells.slice(), fits, said, view, dark: facts[0] };
    return out;
  }
  inFrame(p) { const { left, top, cols, rows } = this.frame, r = Math.floor(p / this.cols) - top, c = p % this.cols - left; return r >= 0 && r < rows && c >= 0 && c < cols; }
  /** view: what the camera sees, a number from 0 to 1 for every two by two dots of the frame. How much of it goes into a tile the letter there decides. */
  tile(out, p, ch, m, dark, view) {
    const { w, cols, tw, th, WIDE } = this, H = w.h1.length, P = m.length, D = w.h3.length, row = Math.floor(p / cols), n = Float32Array.from(w.h1), n2 = Float32Array.from(w.h2), d = Float32Array.from(w.h3);
    for (let j = 0; j < H; j++) n[j] += w.letter[ch * H + j] + w.row[row * H + j] + dark * w.theme[j];
    for (let i = 0; i < P; i++) { const v = m[i] * w.place[p * P + i]; if (v) for (let j = 0, q = i * H; j < H; j++, q++) n[j] += v * w.tell[q]; }
    for (let i = 0; i < H; i++) if (n[i] > 0) for (let j = 0, q = i * H, v = n[i]; j < H; j++, q++) n2[j] += v * w.mix[q];
    for (let i = 0; i < H; i++) if (n2[i] > 0) for (let j = 0, q = i * D, v = n2[i]; j < D; j++, q++) d[j] += v * w.dots[q];
    const open = view ? w.open[ch] : 0;
    if (open) {
      const { left, top, cols: wide } = this.frame, a = tw / 2, b = th / 2, from = (row - top) * b * wide * a + (p % cols - left) * a;
      for (let y = 0, k = 0; y < b; y++) for (let x = 0; x < a; x++, k++) { const v = view[from + y * wide * a + x] * open; if (v) for (let j = 0, q = k * D; j < D; j++, q++) d[j] += v * w.shown[q]; }
    }
    for (let y = 0, q = 0; y < th; y++) for (let x = 0, at = ((row * th + y) * WIDE + (p % cols) * tw) * 4; x < tw; x++, at += 4) { out[at] = d[q++] * 255; out[at + 1] = d[q++] * 255; out[at + 2] = d[q++] * 255; out[at + 3] = 255; }
  }
  /** What stands in every place. Only tiles with other dots than last time are looked at again. */
  read(picture) {
    const { w, cols, places, tw, th, WIDE, seen, known } = this, dots = new Uint32Array(picture.buffer, picture.byteOffset, WIDE * this.HIGH), E = w.e1.length, C = w.e2.length;
    for (let p = 0; p < places; p++) {
      const start = Math.floor(p / cols) * th * WIDE + (p % cols) * tw;
      let same = known[p] !== 255;
      for (let y = 0; y < th && same; y++) for (let x = 0, q = start + y * WIDE; x < tw; x++, q++) if (seen[q] !== dots[q]) { same = false; break; }
      if (same) continue;
      const a = Float32Array.from(w.e1), b = Float32Array.from(w.e2);
      for (let y = 0, i = 0; y < th; y++) for (let x = 0, q = start + y * WIDE; x < tw; x++, q++) { seen[q] = dots[q]; for (let k = 0; k < 3; k++, i++) { const v = picture[q * 4 + k] / 255 - 0.5; for (let j = 0, z = i * E; j < E; j++, z++) a[j] += v * w.look[z]; } }
      for (let i = 0; i < E; i++) if (a[i] > 0) for (let j = 0, z = i * C; j < C; j++, z++) b[j] += a[i] * w.name[z];
      known[p] = best(b);
    }
    return known;
  }
  /** The key that a tap on dot x, y of the picture means, or ''. */
  touch(picture, x, y) {
    const { w, cols, rows, reach, chars } = this, known = this.read(picture), T = w.t1.length, K = w.t2.length, a = Float32Array.from(w.t1), b = Float32Array.from(w.t2), row = Math.floor(y / this.th), col = Math.floor(x / this.tw);
    for (let i = 0, at = 0; i < 3; i++) for (let j = -reach; j <= reach; j++, at++) {
      const r = row - 1 + i, c = col + j, ch = r >= 0 && r < rows && c >= 0 && c < cols ? known[r * cols + c] : 0;
      for (let t = 0, q = (at * chars.length + ch) * T; t < T; t++, q++) a[t] += w.feel[q];
    }
    for (let i = 0; i < T; i++) if (a[i] > 0) for (let j = 0, q = i * K; j < K; j++, q++) b[j] += a[i] * w.means[q];
    return this.keys[best(b)];
  }
}
function best(v) { let b = 0; for (let i = 1; i < v.length; i++) if (v[i] > v[b]) b = i; return b; }

/** A picture made wide by high numbers from 0 to 1, each the middle of the dots it stands for. */
function fit({ width, height, grey }, wide, high) {
  const out = new Float32Array(wide * high);
  for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) {
    const x0 = Math.floor(x * width / wide), x1 = Math.max(x0 + 1, Math.floor((x + 1) * width / wide)), y0 = Math.floor(y * height / high), y1 = Math.max(y0 + 1, Math.floor((y + 1) * height / high));
    let sum = 0;
    for (let b = y0; b < y1; b++) for (let a = x0; a < x1; a++) sum += grey[b * width + a];
    out[y * wide + x] = sum / (x1 - x0) / (y1 - y0) / 255;
  }
  return out;
}

/** The whole AI: a picture and a key go in, the next picture comes out. It stands where the Model stood in System. */
export class Mind {
  constructor(model, sight, device = () => ({})) { Object.assign(this, { model, sight, device, cursor: model.cursor, size: model.size + sight.size, offers: model.buttons.map(() => 0), view: null }); }
  /** What the camera saw goes in: { width, height, grey }, a byte for every dot. */
  see(shot) { this.view = shot && fit(shot, this.sight.frame.cols * this.sight.tw / 2, this.sight.frame.rows * this.sight.th / 2); }
  letters(picture) { return this.sight.read(picture).slice(0, this.sight.screen * this.sight.cols); }
  paint(was, cells) { return this.sight.draw(was, cells, this.offers, told(this.device()), this.view); }
  next(picture, key, last) {
    const a = this.model.next(this.letters(picture), key, last, told(this.device()));
    this.offers = this.model.buttons.map(([label, k]) => +a.buttons.some((b) => b.label === label && b.key === k));
    return { ...a, cells: this.paint(picture, a.cells) };
  }
  /** The same picture with what the device says now. */
  again(picture) { return this.paint(picture, this.letters(picture)); }
  touch(picture, x, y) { return this.sight.touch(picture, x, y); }
  toCells(rows) { return this.paint(null, this.model.toCells(rows)); }
  toRows(picture) { return this.model.toRows(this.letters(picture)); }
  point(picture, part) { return this.model.point(this.letters(picture), part); }
}
