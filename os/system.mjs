/**
 * The carrier. The AI decides; this file has no rule about any app, key or file in it. For every key it asks the AI, shows the
 * screen the AI drew, and does the one thing the AI says next:
 *   ''                 wait for the person
 *   another key        give the AI that key
 *   a storage word     have the storage do it, with the part of the screen the AI points at, and give the AI the answer
 */
import { ROWS } from './model.mjs';
import { VERBS } from './storage.mjs';

export class System {
  /** mind is the AI, storage a Storage; onDraw(system) is called after every new screen. */
  constructor({ mind, storage, onDraw = () => {} }) {
    Object.assign(this, { mind, storage, onDraw, cells: mind.toCells([]), last: '', buttons: [] });
    this.queue = Promise.resolve();
  }
  start() { return this.key('start'); }
  /** One key. Keys wait for each other, so fast typing stays in order. */
  key(key) { const done = this.queue.then(() => this.give(key)); this.queue = done.catch(() => {}); return done; }
  get rows() { return this.mind.toRows(this.cells); }

  async give(key) {
    for (let steps = 0; key; steps++) {
      if (steps > 200) throw new Error('the AI went round in circles');
      const { cells, act, part, buttons } = this.mind.next(this.cells, key, this.last), still = cells.every((c, i) => c === this.cells[i]);
      Object.assign(this, { cells, buttons, last: key });
      this.onDraw(this);
      if (act === key && still) return;                               // it repeats itself and nothing comes of it
      key = VERBS.includes(act) ? await this.carry(act, part) : act;
    }
  }
  /** Have the storage do something. Its answer is a key for the AI, sometimes with a text to type or a screen that was kept. */
  async carry(verb, [top, left, bottom, name]) {
    const rows = this.rows.map((row) => row.split(this.mind.cursor)[0].trimEnd());                 // writing ends at the cursor
    const { key, text, screen } = await this.storage[verb]({ text: rows.slice(top, bottom + 1).map((row) => row.slice(left)).join('\n').trimEnd(), name: rows[name].slice(left).trim() });
    if (screen) { this.cells = this.mind.toCells(screen.split('\n').slice(0, ROWS)); this.last = ''; this.onDraw(this); return ''; }
    if (text === undefined) return key;
    await this.give(key);
    for (const [i, line] of text.split('\n').entries()) {
      if (i) await this.give('enter');
      for (const letter of line) await this.give(letter);
      await new Promise((r) => setTimeout(r));                        // let the page show it being drawn
    }
    return 'ready';
  }
}
