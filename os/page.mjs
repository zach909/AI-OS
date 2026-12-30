/** The glass and the keys: shows the screen the networks draw and hands them what you press. It decides nothing. */
import { APPS } from './apps.mjs';
import { Reader } from './reader.mjs';
import { Storage, browserStore, memoryStore } from './storage.mjs';
import { System } from './system.mjs';
import { CELLS, World } from './world.mjs';

const $ = (id) => document.getElementById(id), screen = $('screen'), typing = $('typing'), made = $('made'), touch = matchMedia('(pointer: coarse)').matches;
const NAMED = { Enter: 'enter', Backspace: 'backspace', Escape: 'escape', ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Delete: 'delete' };

// ── the networks, fetched when an app is first opened ──
const worlds = new Map();
async function get(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`${path} could not be loaded (${r.status})`);
  return r;
}
function load(name) {
  if (!worlds.has(name)) {
    const w = get(`ais/${name}.world`).then((r) => r.arrayBuffer()).then((b) => World.read(new Uint8Array(b)));
    w.catch(() => worlds.delete(name));
    worlds.set(name, w);
  }
  return worlds.get(name);
}

// ── where files are kept: on claude.ai in the person's own private rows, anywhere else in this browser ──
async function findStore() {
  const wait = (p) => Promise.race([p, new Promise((r) => setTimeout(r, 8000, null))]);
  try {
    if (globalThis.claude?.use) {
      const [db, user] = await wait(Promise.all([claude.use('db'), claude.use('user')])) ?? [], id = await user?.id();
      if (db && id) {
        const mine = db.collection(`data/users/${id}`);
        return {
          store: {
            get: async (k) => { const s = await mine.doc(k).get(); return s.exists ? s.data() : null; },
            set: (k, v) => mine.doc(k).set(v), remove: (k) => mine.doc(k).delete(),
            all: async () => (await mine.get()).docs.map((d) => ({ id: d.id, value: d.data() })),
          }, where: 'Files are kept in your Claude account.' };
      }
    }
  } catch { /* not there: use the browser */ }
  try { localStorage.setItem('ai-os?', ''); localStorage.removeItem('ai-os?'); return { store: browserStore(), where: 'Files are kept in this browser.' }; } catch { /* blocked */ }
  return { store: memoryStore(), where: 'This browser does not let AI-OS keep files: they are gone when you close the page.' };
}

// ── drawing ──
let app = null, waiting = false;
function paint(os) {
  if (waiting) return;                                               // many screens may be drawn between two frames; show the last
  waiting = true;
  requestAnimationFrame(() => { waiting = false; show(os); });
}
let shown = null;
function show(os) {
  const rows = os.rows, was = shown?.name === os.name ? shown.rows : null;
  let fresh = 0;
  screen.replaceChildren(...rows.map((row, y) => {
    const div = document.createElement('div'), old = [...(was?.[y] ?? row)];
    let run = '', isNew = false;
    const end = () => { if (!run) return; if (isNew) { const b = document.createElement('b'); b.textContent = run; div.append(b); } else div.append(run); run = ''; };
    [...row].forEach((ch, x) => { const n = was !== null && ch !== (old[x] ?? ' '); if (n) fresh++; if (n !== isNew) { end(); isNew = n; } run += ch; });
    end();
    return div;
  }));
  shown = { name: os.name, rows };
  if (app !== os.name) {
    app = os.name;
    const { keys, title } = APPS[app];
    $('keys').replaceChildren(...[...keys, ...(app === 'notes' || APPS[app].resumes ? [['Start over', 'over']] : []), ...(app === 'home' ? [] : [['Home', 'ctrl-q']])].map(([label, key]) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = label;
      b.onpointerdown = (e) => e.preventDefault();                  // keep the typing where it is
      b.onclick = () => send(key);
      return b;
    }));
    made.textContent = `${title} is a network with ${os.world.size.toLocaleString()} weights. ${where}`;
  } else if (fresh) made.textContent = `It drew ${fresh} of ${CELLS.toLocaleString()} characters differently.`;
}
function fit() { const w = screen.clientWidth; screen.style.fontSize = `${Math.max(11, Math.min(18, w / (w < 640 ? 42 : 80) / 0.605))}px`; }

// ── keys ──
let os, where = '';
function send(key) {
  if (!os) return;
  (key === 'over' ? os.over() : os.key(key)).catch(fail);
}
function fail(e) { made.textContent = `That did not work: ${e.message}`; }
addEventListener('keydown', (e) => {
  if (e.isComposing || e.metaKey || e.altKey || (e.target instanceof HTMLButtonElement && (e.key === 'Enter' || e.key === ' ')) || e.key === 'Tab') return;
  const key = e.ctrlKey ? { s: 'ctrl-s', q: 'ctrl-q' }[e.key.toLowerCase()] : NAMED[e.key] ?? ([...e.key].length === 1 ? e.key : null);
  if (!key || (e.target === typing && key.length === 1)) return;      // letters in the typing box arrive below
  e.preventDefault();
  send(key);
});
// Phone keyboards send no useful keydown: letters are taken from a box nobody sees. It always holds a space, so deleting shows.
const reset = () => { typing.value = ' '; typing.setSelectionRange(1, 1); };
typing.addEventListener('input', () => {
  const v = typing.value;
  if (!v) send('backspace'); else for (const ch of v.slice(1)) send(PLAIN[ch] ?? ch);
  reset();
});
const PLAIN = { '’': "'", '‘': "'", '“': '"', '”': '"', '–': '-', '—': '-', '\u00a0': ' ' };
addEventListener('paste', (e) => { e.preventDefault(); for (const ch of e.clipboardData.getData('text')) if (ch !== '\r') send(ch === '\n' ? 'enter' : PLAIN[ch] ?? ch); });
screen.addEventListener('click', () => { if (touch && APPS[app]?.types) { reset(); typing.focus(); } else screen.focus(); });

fit(); addEventListener('resize', fit);
try {
  const [found, net] = await Promise.all([findStore(), get('ais/reader.json').then((r) => r.json())]);
  where = found.where;
  os = new System({ load, reader: new Reader(net), storage: new Storage(found.store), onDraw: paint });
  await os.start();
  screen.focus({ preventScroll: true });
} catch (e) { screen.textContent = 'AI-OS could not start.'; fail(e); }
