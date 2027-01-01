/**
 * The carrier. The AI decides and the tools do; this file has no rule about any app, key, file or tool in it. For every key it asks
 * the AI, shows the screen the AI drew, and does the one thing the AI says next:
 *   ''                 wait for the person
 *   the name of a tool have it work on the part of the screen the AI points at, and give the AI the keys it answers with
 *   any other key      give the AI that key
 */
export class System {
  /** mind is the AI, tools a table of functions (tools.mjs); show(system) is called after every new screen. */
  constructor({ mind, tools, show = () => {} }) {
    Object.assign(this, { mind, tools, show, cells: mind.toCells([]), last: '', buttons: [], open: null });
    this.queue = Promise.resolve();
  }
  start() { return this.key('start'); }
  /** One key. Keys wait for each other, so fast typing stays in order. */
  key(key) { const done = this.queue.then(() => { this.steps = 0; return this.give(key); }); this.queue = done.catch(() => {}); return done; }
  get rows() { return this.mind.toRows(this.cells); }

  async give(key) {
    while (key) {
      if (++this.steps > 5000) throw new Error('the AI went round in circles');
      const was = this.cells, { cells, act, part, buttons } = this.mind.next(was, key, this.last);
      Object.assign(this, { cells, buttons, last: key });
      this.show(this);
      if (act === key && cells.every((c, i) => c === was[i])) return;                               // it repeats itself and nothing comes of it
      key = Object.hasOwn(this.tools, act) ? await this.use(act, part) : act;
    }
  }
  /** Have a tool do something. Gives back the last key it answers with; those before it are pressed here. */
  async use(tool, part) {
    const { keys = [], screen, open = this.open } = await this.tools[tool]({ ...this.mind.point(this.cells, part), open: this.open });
    this.open = open;
    if (screen) { this.cells = this.mind.toCells(screen.split('\n')); this.last = ''; this.show(this); }
    let rest = Date.now();
    for (const key of keys.slice(0, -1)) {
      await this.give(key);
      if (Date.now() - rest > 12) { await new Promise((r) => setTimeout(r)); rest = Date.now(); }      // let the page show it being drawn
    }
    return keys.at(-1) ?? '';
  }
}
