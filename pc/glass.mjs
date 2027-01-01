/** The glass: puts the picture the AI drew on the screen of the computer as it is, as large as fits, with the mouse arrow on top. It draws nothing else. */
import { openSync, writeSync } from 'node:fs';

const ARROW = ['X', 'XX', 'XoX', 'XooX', 'XoooX', 'XooooX', 'XoooooX', 'XooooooX', 'XoooooooX', 'XooooXXXXX', 'XooXooX', 'XoXXooX', 'XX  XooX', 'X   XooX', '     XX'];

export class Glass {
  /** screen: what `hands` says about it. wide, high: the size of the AI's picture. */
  constructor({ width, height, stride, bits, shifts }, wide, high, path = '/dev/fb0') {
    const fit = Math.min(width / wide, height / high), scale = fit >= 1 && fit < 1.25 ? 1 : fit;      // a little larger is not worth losing sharp letters for
    Object.assign(this, { width, height, stride, bits, shifts, wide, high, scale, fd: openSync(path, 'r+'), mouse: null, was: null });
    this.size = bits / 8; this.dots = Buffer.alloc(stride * height);
    this.across = Math.min(width, Math.round(wide * scale)); this.down = Math.min(height, Math.round(high * scale));
    this.left = (width - this.across) >> 1; this.top = (height - this.down) >> 1;
    this.columns = this.steps(wide, this.across); this.lines = this.steps(high, this.down);
  }
  /** For every dot on the screen: the two dots of the picture it lies between, and how near the second is. */
  steps(from, to) {
    return Array.from({ length: to }, (_, i) => { const at = Math.max(0, Math.min(from - 1, (i + 0.5) * from / to - 0.5)), a = Math.floor(at); return [a, Math.min(from - 1, a + 1), at - a]; });
  }
  /** A colour as this screen wants it. */
  colour(r, g, b) {
    const [rs, gs, bs] = this.shifts;
    return this.bits === 16 ? ((r >> 3) << rs) | ((g >> 2) << gs) | ((b >> 3) << bs) : ((r << rs) | (g << gs) | (b << bs)) >>> 0;
  }
  put(x, y, colour) { this.dots.writeUIntLE(colour, y * this.stride + x * this.size, this.size); }

  /** A picture of wide by high dots, four bytes each. Only the lines and columns that changed are worked out again. */
  show(picture) {
    const { wide, high, left, top, across, down, columns, lines } = this, now = new Uint32Array(picture.buffer, picture.byteOffset, wide * high), was = this.was;
    let x0 = wide, x1 = -1, y0 = high, y1 = -1;
    for (let y = 0; y < high; y++) for (let x = 0, i = y * wide; x < wide; x++, i++) if (!was || now[i] !== was[i]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; }
    if (x1 < 0) return;
    if (!was) {                                                       // the rest of the screen gets the colour of the picture's corner
      const c = this.colour(picture[0], picture[1], picture[2]);
      for (let y = 0; y < this.height; y++) for (let x = 0; x < this.width; x++) this.put(x, y, c);
    }
    this.was = now.slice();
    let from = this.height, to = 0;
    for (let j = 0; j < down; j++) {
      const [a, b, v] = lines[j];
      if (b < y0 || a > y1) continue;
      from = Math.min(from, top + j); to = top + j + 1;
      for (let i = 0; i < across; i++) {
        const [c, d, u] = columns[i];
        if (d < x0 || c > x1) continue;
        const p = (a * wide + c) * 4, q = (a * wide + d) * 4, r = (b * wide + c) * 4, s = (b * wide + d) * 4, mix = (k) => (picture[p + k] * (1 - u) + picture[q + k] * u) * (1 - v) + (picture[r + k] * (1 - u) + picture[s + k] * u) * v + 0.5;
        this.put(left + i, top + j, this.colour(mix(0), mix(1), mix(2)));
      }
    }
    if (was) this.send(from, to); else this.send(0, this.height);
  }
  /** Lines of dots to the screen, with the mouse arrow on top. */
  send(from, to) {
    from = Math.max(0, from); to = Math.min(this.height, to);
    if (to <= from) return;
    let part = this.dots.subarray(from * this.stride, to * this.stride);
    if (this.mouse && this.mouse.y < to && this.mouse.y + ARROW.length > from) {
      const black = this.colour(0, 0, 0), white = this.colour(255, 255, 255);
      part = Buffer.from(part);
      ARROW.forEach((line, j) => [...line].forEach((c, i) => { const y = this.mouse.y + j, x = this.mouse.x + i; if (c !== ' ' && y >= from && y < to && x < this.width) part.writeUIntLE(c === 'X' ? black : white, (y - from) * this.stride + x * this.size, this.size); }));
    }
    for (let done = 0; done < part.length;) done += writeSync(this.fd, part, done, part.length - done, from * this.stride + done);
  }
  point(x, y) {
    const was = this.mouse;
    this.mouse = { x: Math.max(0, Math.min(this.width - 1, Math.round(x))), y: Math.max(0, Math.min(this.height - 1, Math.round(y))) };
    if (was) this.send(was.y, was.y + ARROW.length);
    this.send(this.mouse.y, this.mouse.y + ARROW.length);
  }
  /** The dot of the AI's picture under the mouse: [x, y], or null beside the picture. */
  get under() {
    if (!this.mouse) return null;
    const x = Math.floor((this.mouse.x - this.left) / this.across * this.wide), y = Math.floor((this.mouse.y - this.top) / this.down * this.high);
    return x >= 0 && y >= 0 && x < this.wide && y < this.high ? [x, y] : null;
  }
}
