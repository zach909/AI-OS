/** The glass: puts the characters and buttons the AI chose on the screen of the computer, dot by dot, and says what is under the mouse. */
import { openSync, writeSync } from 'node:fs';

const BACK = [16, 18, 24], INK = [226, 230, 238], KEY = [44, 50, 66], COLS = 80, ROWS = 23, UNDER = 7;
const ARROW = ['X', 'XX', 'XoX', 'XooX', 'XoooX', 'XooooX', 'XoooooX', 'XooooooX', 'XoooooooX', 'XooooXXXXX', 'XooXooX', 'XoXXooX', 'XX  XooX', 'X   XooX', '     XX'];

export class Glass {
  /** screen: what `hands` says about it. font: the bytes font.py made. */
  constructor({ width, height, stride, bits, shifts }, font, path = '/dev/fb0') {
    const nl = font.indexOf(10), head = JSON.parse(font.subarray(0, nl)), fits = head.widths.filter((w) => w * COLS <= width && w * 2 * (ROWS + UNDER) <= height), w = fits.at(-1) ?? head.widths[0];
    Object.assign(this, { width, height, stride, bits, shifts, w, h: 2 * w, fd: openSync(path, 'r+'), buttons: [], mouse: null });
    this.size = bits / 8; this.dots = Buffer.alloc(stride * height);
    this.left = Math.max(0, (width - w * COLS) >> 1); this.top = Math.max(0, (height - this.h * (ROWS + UNDER)) >> 1);
    let at = nl + 1;
    for (const each of head.widths) { if (each === w) break; at += each * each * 2 * [...head.chars].length; }
    this.shapes = new Map([...head.chars].map((c, i) => [c, font.subarray(at + i * w * w * 2, at + (i + 1) * w * w * 2)]));
    this.shades = new Map();
    this.fill(0, 0, width, height, BACK); this.send(0, height);
    this.rows = []; this.offered = '';
  }
  /** A colour as this screen wants it. */
  colour([r, g, b]) {
    const [rs, gs, bs] = this.shifts;
    return this.bits === 16 ? ((r >> 3) << rs) | ((g >> 2) << gs) | ((b >> 3) << bs) : ((r << rs) | (g << gs) | (b << bs)) >>> 0;
  }
  dot(buffer, x, y, colour) { if (x >= 0 && y >= 0 && x < this.width && y < this.height) buffer.writeUIntLE(colour, y * this.stride + x * this.size, this.size); }
  fill(x, y, w, h, colour) { const c = this.colour(colour); for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.dot(this.dots, i, j, c); }
  letter(c, x, y, back) {
    const shape = this.shapes.get(c), { w, h } = this;
    if (!shape || c === ' ') return this.fill(x, y, w, h, back);
    let shades = this.shades.get(back);
    if (!shades) this.shades.set(back, shades = Uint32Array.from({ length: 256 }, (_, v) => this.colour(back.map((b, i) => Math.round(b + (INK[i] - b) * v / 255)))));
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.dot(this.dots, x + i, y + j, shades[shape[j * w + i]]);
  }
  /** Lines of dots to the screen, with the mouse arrow on top. */
  send(from, to) {
    from = Math.max(0, from); to = Math.min(this.height, to);
    if (to <= from) return;
    let part = this.dots.subarray(from * this.stride, to * this.stride);
    if (this.mouse && this.mouse.y < to && this.mouse.y + ARROW.length > from) {
      const black = this.colour([0, 0, 0]), white = this.colour([255, 255, 255]);
      part = Buffer.from(part);
      ARROW.forEach((line, j) => [...line].forEach((c, i) => { const y = this.mouse.y + j, x = this.mouse.x + i; if (c !== ' ' && y >= from && y < to && x < this.width) part.writeUIntLE(c === 'X' ? black : white, (y - from) * this.stride + x * this.size, this.size); }));
    }
    for (let done = 0; done < part.length;) done += writeSync(this.fd, part, done, part.length - done, from * this.stride + done);
  }

  /** The screen the AI drew. Only what is different is drawn again. */
  show({ rows, buttons }) {
    rows.forEach((row, y) => {
      const was = this.rows[y] ?? '';
      if (row === was) return;
      for (let x = 0; x < COLS; x++) if ((row[x] ?? ' ') !== (was[x] ?? ' ')) this.letter(row[x] ?? ' ', this.left + x * this.w, this.top + y * this.h, BACK);
      this.send(this.top + y * this.h, this.top + (y + 1) * this.h);
    });
    this.rows = rows;
    const now = JSON.stringify(buttons);
    if (now === this.offered) return;
    this.offered = now; this.buttons = [];
    const top = this.top + ROWS * this.h, { w, h } = this, tall = Math.round(1.5 * h);
    this.fill(0, top, this.width, UNDER * h, BACK);
    let x = this.left, y = top + (h >> 1);
    for (const { label, key } of buttons.filter((b) => b.label)) {
      const wide = ([...label].length + 2) * w;
      if (x + wide > this.left + COLS * w) { x = this.left; y += tall + (h >> 1); }
      this.fill(x, y, wide, tall, KEY);
      [...label].forEach((c, i) => this.letter(c, x + (i + 1) * w, y + (h >> 2), KEY));
      this.buttons.push({ x, y, wide, tall, key });
      x += wide + w;
    }
    this.send(top, top + UNDER * h);
  }
  point(x, y) {
    const was = this.mouse;
    this.mouse = { x: Math.max(0, Math.min(this.width - 1, Math.round(x))), y: Math.max(0, Math.min(this.height - 1, Math.round(y))) };
    if (was) this.send(was.y, was.y + ARROW.length);
    this.send(this.mouse.y, this.mouse.y + ARROW.length);
  }
  /** The key of the button under the mouse, if there is one. */
  get under() { const m = this.mouse; return m && this.buttons.find((b) => m.x >= b.x && m.x < b.x + b.wide && m.y >= b.y && m.y < b.y + b.tall)?.key; }
}
