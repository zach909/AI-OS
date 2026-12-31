/**
 * AI-OS. Everything goes in and out through the one AI:
 *   in    a key goes to the model, and to nothing else
 *   out   the screen is what the model draws; nothing here writes a character on it
 *   apps  the model opens them: it reads the line you typed off its own screen, writes down what it opens, and draws that
 *   files are typed into the model to be shown, and what is kept is read back off the screen it drew
 * What is left for this file is to carry things between the model and the storage.
 */
import { APPS } from './apps.mjs';
import { ROWS } from './model.mjs';

const SAYS = 6, PAGE = { top: 2, bottom: 20, left: 2, wide: 76 }, LIST = { mark: 2, left: 4, most: 19 };
const CURSOR = '▌';

export class System {
  /** model is the Model, storage a Storage; onDraw(system) is called after every new screen. */
  constructor({ model, storage, onDraw = () => {} }) {
    Object.assign(this, { model, storage, onDraw, cells: model.toCells([]), last: '' });
    this.queue = Promise.resolve();
  }
  start() { return this.do(() => this.open('home')); }
  /** One key. Keys wait for each other, so fast typing stays in order. */
  key(key) { return this.do(() => this.press(key)); }
  /** Throw the open app's screen away and have it drawn again. */
  over() { return this.do(async () => { await this.open(this.name, false); await this.leaveOff(); }); }
  do(what) { const done = this.queue.then(what); this.queue = done.catch(() => {}); return done; }

  get rows() { return this.model.toRows(this.cells); }

  /** Have the model draw an app: with `key` it is already on its way there (see go). A game goes on from the screen it was left on. */
  async open(name, resume = true, key = `open-${name}`) {
    const was = resume && APPS[name].resumes ? await this.storage.screen(name) : null;
    Object.assign(this, { name, file: null, spoiled: false });
    if (was?.length === ROWS) this.show(this.model.toCells(was)); else this.draw(key);
    if (name === 'files') await this.fillFiles();
  }
  show(cells, key = '') { this.cells = cells; this.last = key; this.onDraw(this); }

  /** Let the model draw what a key does. */
  draw(key) {
    if (!this.model.knows(this.name, key)) return;                    // a key it was never taught here: it would only guess
    this.show(this.model.next(this.cells, key, this.last), key);
  }
  /** Type text into the model. A full line goes on by itself. */
  async type(lines, wide) {
    const put = (key) => (this.name === 'notes' ? this.write(key) : this.draw(key));
    for (const [i, line] of lines.entries()) {
      for (const letter of line) put(letter);
      if (i < lines.length - 1 && line.length < wide) put('enter');
      await new Promise((r) => setTimeout(r));                        // let the page show it being drawn
    }
  }
  /** Remember where a game was left, and keep a note that was changed. */
  async leaveOff() {
    if (this.name === 'notes' && !this.spoiled && this.page().join('\n') !== (this.file?.text ?? '')) await this.keep();
    if (APPS[this.name].resumes) await this.storage.keepScreen(this.name, this.rows);
  }

  async press(key) {
    if (key === 'ctrl-q' || key === 'escape') { await this.leaveOff(); return this.open('home'); }
    if (this.name === 'home' && key === 'enter') return this.go();
    if (this.name === 'notes' && key === 'ctrl-s') return this.keep();
    if (this.name === 'files') {
      const on = this.marked();
      if (key === 'enter' && on?.mark === '>') return this.openFile(on.name);
      if (key === 'y' && on?.mark === '?') { const f = await this.find(on.name); if (f) await this.storage.remove(f.id); return this.open('files'); }
      // Letters are for the names being read in, so moving about has keys of its own.
      key = { up: 'up', down: 'down', d: 'delete', delete: 'delete' }[key] ?? 'no';
    }
    if (this.name === 'notes') return this.write(key);
    this.draw(key);
  }

  // ── home ──
  /** The model reads the line and writes under it what it opens, or that it has nothing for it. */
  async go() {
    if (/^\s*>\s*▌?$/.test(this.rows[4])) return;                    // nothing was said
    this.draw('go');
    const app = /^ *Opening (.+)\.$/.exec(this.rows[SAYS])?.[1];
    if (app && Object.hasOwn(APPS, app)) return this.open(app, true, 'then');
    this.draw('unsure');                                              // also when it wrote something half and half
  }

  // ── notes ──
  cursor() { for (const row of this.rows) { const c = row.indexOf(CURSOR); if (c >= 0) return c; } return -1; }
  /** One key on the page. What a person calls one key can be more than one step for the model, which only sees a few cells at a time. */
  write(key) {
    if (key === 'enter' && !this.rows.some((r) => r[0] === '·')) return;      // the dot marks the next line: on the last one there is none
    if (key !== 'backspace' || this.cursor() !== PAGE.left) {
      this.draw(key);
      if (this.cursor() < 0) this.write('enter');                     // the line is full: go on to the next
      return;
    }
    this.draw('join');                                                // to the far end of the line above, then to its last letter
    for (let was = -1; was !== this.cursor() && this.cursor() > PAGE.left;) { was = this.cursor(); this.draw('slide'); }
  }
  page() {
    const lines = this.rows.slice(PAGE.top, PAGE.bottom + 1).map((r) => r.slice(PAGE.left).replace(CURSOR, '').trimEnd());
    while (lines.length && !lines.at(-1)) lines.pop();
    return lines;
  }
  async keep() {
    const lines = this.page();
    if (!lines.length) return;
    if (this.spoiled) { this.draw('bad'); return; }
    const name = lines.find(Boolean).trim().slice(0, 60).trim();
    const text = lines.join('\n');
    this.file = { ...await this.storage.keep({ id: this.file?.id, name, text }), text };
    this.draw('kept');
  }
  async openFile(name) {
    const file = await this.find(name);
    if (!file) return;
    await this.open('notes');
    await this.type(file.text.split('\n'), PAGE.wide);
    this.file = file;
    if (this.page().join('\n') !== file.text) { this.spoiled = true; this.draw('bad'); }   // it drew something else: never keep that over the file
  }

  // ── files ──
  async fillFiles() {
    const names = (await this.storage.files()).slice(0, LIST.most).map((f) => f.name);
    await this.type(names, Infinity);
    this.draw('ready');
  }
  marked() {
    for (const row of this.rows) if (/^ {2}[>?] /.test(row)) return { mark: row[LIST.mark], name: row.slice(LIST.left) };
    return null;
  }
  async find(name) { return (await this.storage.files()).find((f) => f.name === name) ?? null; }
}
