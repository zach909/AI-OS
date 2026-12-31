/**
 * Storage for the person's files: it holds text exactly and does what the AI asks, one of VERBS. It decides nothing.
 * Each verb gets { text, name } from the part of the screen the AI points at, and answers with a key for the AI: the verb itself when
 * it is done, `none` when there is nothing to do it with, `bad` when the page is not what is in the file.
 * A store has { get(id), set(id, value), remove(id), all() }, all of them async; `value` is plain JSON.
 */
export function memoryStore(map = new Map()) {
  return {
    get: async (id) => map.get(id) ?? null, set: async (id, v) => { map.set(id, v); }, remove: async (id) => { map.delete(id); },
    all: async () => [...map].map(([id, value]) => ({ id, value })),
  };
}

/** Kept by this browser, on this device. */
export function browserStore(area = globalThis.localStorage, mark = 'ai-os:') {
  return {
    get: async (id) => JSON.parse(area.getItem(mark + id)), set: async (id, v) => area.setItem(mark + id, JSON.stringify(v)), remove: async (id) => area.removeItem(mark + id),
    all: async () => Object.keys(area).filter((k) => k.startsWith(mark)).map((k) => ({ id: k.slice(mark.length), value: JSON.parse(area.getItem(k)) })),
  };
}

export const VERBS = ['list', 'new', 'read', 'check', 'save', 'remove', 'leave', 'resume'];
const NEWEST = 19, UNDO = 20;                                          // names handed out by list; removed files that are kept back

export class Storage {
  constructor(store) { this.store = store; this.open = null; }

  async kept(mark) {
    const all = (await this.store.all()).filter(({ id }) => id.startsWith(mark)).map(({ id, value }) => ({ id, ...value }));
    return all.sort((a, b) => b.at - a.at);
  }
  /** Files, newest first. */
  files() { return this.kept('file-'); }
  async find(name) { return (await this.files()).find((f) => f.name === name); }

  async list() { return { key: 'list', text: (await this.files()).slice(0, NEWEST).map((f) => f.name).join('\n') }; }
  /** What is written from now on is a new file. */
  async new() { this.open = null; return { key: 'new' }; }
  async read({ name }) {
    const file = await this.find(name);
    if (!file) return { key: 'none' };
    this.open = { id: file.id, text: file.text, drawn: false };
    return { key: 'read', text: file.text };
  }
  /** Is the page what is in the file? Until it is, nothing is saved over the file. */
  async check({ text }) {
    if (!this.open) return { key: 'none' };
    this.open.drawn = text === this.open.text;
    return { key: this.open.drawn ? 'check' : 'bad' };
  }
  /** Save the page as the open file, or as a new one. No two files get the same name. */
  async save({ text, name }) {
    if (!text) return { key: 'none' };
    if (this.open && !this.open.drawn) return { key: 'bad' };
    if (this.open?.text === text) return { key: 'save' };
    const id = this.open?.id ?? `file-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, want = name.slice(0, 60).trim() || 'Untitled';
    const others = new Set((await this.files()).filter((f) => f.id !== id).map((f) => f.name));
    let free = want;
    for (let n = 2; others.has(free); n++) free = `${want.slice(0, 55)} ${n}`;
    await this.store.set(id, { name: free, text, at: Date.now() });
    this.open = { id, text, drawn: true };
    return { key: 'save' };
  }
  /** Take a file away. The AI can be wrong, so the newest ones taken away stay in the store as removed-... */
  async remove({ name }) {
    const file = await this.find(name);
    if (!file) return { key: 'none' };
    const { id, ...value } = file;
    await this.store.set(id.replace('file-', 'removed-'), { ...value, at: Date.now() }); await this.store.remove(id);
    for (const old of (await this.kept('removed-')).slice(UNDO)) await this.store.remove(old.id);
    return { key: 'remove' };
  }
  /** Keep a whole screen under its title, and get it back. */
  async leave({ text, name }) { await this.store.set(mark(name), { text }); return { key: 'leave' }; }
  async resume({ name }) { const was = await this.store.get(mark(name)); return was?.text ? { key: 'resume', screen: was.text } : { key: 'none' }; }
}
const mark = (title) => `screen-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
