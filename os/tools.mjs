/**
 * The tools the AI uses. This is all the code there is besides running the AI, and every tool can be taken out and an AI put in its place:
 *   tools(store, { sameText: another })
 * For that each one stands alone. It gets plain data and gives back plain data, it remembers nothing itself, and it may take its time.
 *
 * What the AI asks for by name. Each gets { text, name, open }: the part of the screen the AI points at, and the file that is open.
 * It answers { keys, open }: the keys for the AI to press next, and the file that is open now (left out: no change).
 *   list, read     type something in for the AI, then `ready`
 *   new, check, save, remove, leave     the same word back when it is done, `none` when there is nothing to do it with,
 *                                       `bad` when the page is not what is in the file
 *   resume         { screen }: a whole screen that was kept
 *   turn-off, restart, wifi-on, wifi-off, cpu-fast, cpu-slow     the computer itself; the same word back when it is done, or `none`
 *   look           have the camera take a picture, for the AI to see with its next key; `picture` when there is one, or `none`
 * What those use in turn, each a judgement that an AI could make instead:
 *   order          which files come first, and how many
 *   nameFor        a name no other file has
 *   sameText       is what the AI drew what is in the file?
 *   outdated       which removed files to let go of for good
 * A store has { get(id), set(id, value), remove(id), all() }, all async; `value` is plain JSON. It keeps the bytes and nothing else.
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

const type = (word, text) => [word, ...text.split('\n').flatMap((line, i) => (i ? ['enter', ...line] : [...line])), 'ready'];
const mark = (title) => `screen-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

/** store: where the bytes are. instead: tools to use in place of the ones here. */
export function tools(store, instead = {}) {
  const kept = async (kind) => (await store.all()).filter(({ id }) => id.startsWith(kind)).map(({ id, value }) => ({ id, ...value }));
  const find = async (name) => (await use.order({ files: await kept('file-') })).find((f) => f.name === name);
  const use = {
    list: async () => ({ keys: type('list', (await use.order({ files: await kept('file-'), most: 19 })).map((f) => f.name).join('\n')) }),
    /** What is written from now on is a new file. */
    new: async () => ({ keys: ['new'], open: null }),
    async read({ name }) {
      const file = await find(name);
      return file ? { keys: type('read', file.text), open: { id: file.id, text: file.text, drawn: false } } : { keys: ['none'] };
    },
    /** Until the page is what is in the file, nothing is saved over the file. */
    async check({ text, open }) {
      if (!open) return { keys: ['none'] };
      const drawn = await use.sameText({ page: text, file: open.text });
      return { keys: [drawn ? 'check' : 'bad'], open: { ...open, drawn } };
    },
    async save({ text, name, open }) {
      if (!text) return { keys: ['none'] };
      if (open && !open.drawn) return { keys: ['bad'] };
      if (open?.text === text) return { keys: ['save'] };
      const id = open?.id ?? `file-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      const free = await use.nameFor({ want: name, taken: (await kept('file-')).filter((f) => f.id !== id).map((f) => f.name) });
      await store.set(id, { name: free, text, at: Date.now() });
      return { keys: ['save'], open: { id, text, drawn: true } };
    },
    /** The AI can be wrong, so what it takes away stays in the store for a while as removed-... */
    async remove({ name }) {
      const file = await find(name);
      if (!file) return { keys: ['none'] };
      const { id, ...value } = file;
      await store.set(id.replace('file-', 'removed-'), { ...value, at: Date.now() }); await store.remove(id);
      for (const old of await use.outdated({ files: await kept('removed-') })) await store.remove(old.id);
      return { keys: ['remove'] };
    },
    /** Keep a whole screen under its title, and get it back. */
    async leave({ text, name }) { await store.set(mark(name), { text }); return { keys: ['leave'] }; },
    async resume({ name }) { const was = await store.get(mark(name)); return was?.text ? { screen: was.text } : { keys: ['none'] }; },

    // What only a computer of its own can do (pc/machine.mjs): not here.
    ...Object.fromEntries(['turn-off', 'restart', 'wifi-on', 'wifi-off', 'cpu-fast', 'cpu-slow'].map((deed) => [deed, async () => ({ keys: ['none'] })])),

    look: async () => ({ keys: ['none'] }),                            // no camera here; os/page.mjs and pc/ have one

    order: async ({ files, most }) => [...files].sort((a, b) => b.at - a.at).slice(0, most ?? files.length),
    async nameFor({ want, taken }) {
      const plain = want.slice(0, 60).trim() || 'Untitled';
      let free = plain;
      for (let n = 2; taken.includes(free); n++) free = `${plain.slice(0, 55)} ${n}`;
      return free;
    },
    sameText: async ({ page, file }) => page === file,
    outdated: async ({ files }) => (await use.order({ files })).slice(20),
    ...instead,
  };
  return use;
}

/** What a key press is called for the AI, or null when it is not for the AI. The browser wants the answer at once, so this one cannot wait. */
export function hear({ key, ctrl = false }) {
  if (ctrl) return { s: 'ctrl-s', q: 'ctrl-q' }[key.toLowerCase()] ?? null;
  return NAMED[key] ?? PLAIN[key] ?? ([...key].length === 1 ? key : null);
}
const NAMED = { Enter: 'enter', '\n': 'enter', Backspace: 'backspace', Escape: 'escape', ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Delete: 'delete' };
const PLAIN = { '’': "'", '‘': "'", '“': '"', '”': '"', '–': '-', '—': '-', '\u00a0': ' ' };
