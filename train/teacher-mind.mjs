/** The teachers in the place of the AI: the same questions, the right answers. For the exam only. Knows home, notes and files. */
import { COLS, Model, ROWS } from '../os/model.mjs';
import * as T from './teachers.mjs';

export class TeacherMind {
  /** means(line) says which app a line on the home screen asks for, or 'unsure'. */
  constructor(chars, means = () => 'unsure', device = {}) { Object.assign(this, { chars, means, device, app: 'home', cursor: T.CURSOR, at: new Map(chars.map((c, i) => [c, i])) }); }
  toCells(rows) { const c = new Uint8Array(ROWS * COLS); rows.forEach((row, y) => [...row].forEach((ch, x) => { c[y * COLS + x] = this.at.get(ch) ?? 0; })); return c; }
  grid(cells) { return Array.from({ length: ROWS }, (_, y) => Array.from(cells.subarray(y * COLS, (y + 1) * COLS), (i) => this.chars[i])); }
  toRows(cells) { return this.grid(cells).map((row) => row.join('').trimEnd()); }
  point(cells, part) { return Model.prototype.point.call(this, cells, part); }
  next(cells, key, last) {
    const g = this.grid(cells);
    if (key === 'start') return { cells, act: 'open-home', part: null, buttons: [] };
    if (key === 'go') return this.answer(T.home.next(g, key), T.means(this.means(g[T.HOME.row].slice(T.HOME.left).join('').replace(T.CURSOR, '').trim())), [0, 0, 0, 0]);
    const was = key.startsWith('open-') ? key.slice(5) : this.app, [act, part = [0, 0, 0, 0]] = T[was].act(g, key, last, this.device), next = T[was].next(g, key, last, this.device);
    this.app = T.appAfter(this.app, key);
    return this.answer(next, act, part);
  }
  answer(g, act, part) { return { cells: this.toCells(g.map((row) => row.join(''))), act, part, buttons: T.BUTTONS.filter((_, i) => T.buttonsOf(this.app, g)[i]).map(([label, key]) => ({ label, key })) }; }
}
