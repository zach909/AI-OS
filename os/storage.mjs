/**
 * Storage for the person's files: the one part of AI-OS that is not a network. It holds text exactly and does nothing else.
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

export class Storage {
  constructor(store) { this.store = store; }

  /** Files, newest first. */
  async files() {
    const all = (await this.store.all()).filter(({ id }) => id.startsWith('file-')).map(({ id, value }) => ({ id, ...value }));
    return all.sort((a, b) => b.at - a.at);
  }
  /** Keep a file. Without an id it is a new one. The name is made different from every other file's. Gives back { id, name }. */
  async keep({ id, name, text }) {
    const others = new Set((await this.files()).filter((f) => f.id !== id).map((f) => f.name));
    let free = name;
    for (let n = 2; others.has(free); n++) free = `${name.slice(0, 55)} ${n}`;
    id ??= `file-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    await this.store.set(id, { name: free, text, at: Date.now() });
    return { id, name: free };
  }
  remove(id) { return this.store.remove(id); }

  /** The screen an app was left on. */
  async screen(app) { return (await this.store.get(`screen-${app}`))?.rows ?? null; }
  keepScreen(app, rows) { return this.store.set(`screen-${app}`, { rows }); }
}
