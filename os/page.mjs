/** The glass: puts the picture the AI draws on the screen, and hands the AI every key, every tap and what the device says of itself. */
import { Model } from './model.mjs';
import { Mind, Sight } from './sight.mjs';
import { System } from './system.mjs';
import { browserStore, hear, memoryStore, tools } from './tools.mjs';

const $ = (id) => document.getElementById(id), glass = $('glass'), typing = $('typing'), said = $('said');

async function weights(name) {
  const r = await fetch(`ais/${name}`);
  if (!r.ok) throw new Error(`the model could not be loaded (${r.status})`);
  return new Uint8Array(await r.arrayBuffer());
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
          }, files: 0 };
      }
    }
  } catch { /* not there: use the browser */ }
  try { localStorage.setItem('ai-os?', ''); localStorage.removeItem('ai-os?'); return { store: browserStore(), files: 1 }; } catch { /* blocked */ }
  return { store: memoryStore(), files: 2 };
}

let os, mind;

// ── what the AI is told of the device ──
const night = matchMedia('(prefers-color-scheme: dark)');
let files, power;                                                     // power: the battery, where the browser tells of it
const device = () => ({ dark: (document.documentElement.dataset.theme ?? (night.matches ? 'dark' : 'light')) === 'dark', online: navigator.onLine, ram: navigator.deviceMemory && Math.max(1, navigator.deviceMemory), cores: navigator.hardwareConcurrency, files, battery: power?.level, charging: power?.charging });
navigator.getBattery?.().then((b) => { power = b; for (const e of ['levelchange', 'chargingchange']) b.addEventListener(e, changed); changed(); }).catch(() => {});

// ── the camera ── on only for as long as one picture takes, and only when the AI asks for it
async function look() {
  let from;
  try {
    from = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
    const film = Object.assign(document.createElement('video'), { srcObject: from, muted: true, playsInline: true });
    await film.play(); await new Promise((r) => setTimeout(r, 600));                       // the first ones are often dark
    const width = film.videoWidth, height = film.videoHeight, paper = new OffscreenCanvas(width, height).getContext('2d'); paper.drawImage(film, 0, 0);
    const { data } = paper.getImageData(0, 0, width, height);
    mind.see({ width, height, grey: Uint8Array.from({ length: width * height }, (_, i) => data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11) });
    return { keys: ['picture'] };
  } catch { return { keys: ['none'] }; } finally { from?.getTracks().forEach((t) => t.stop()); }
}

// ── the picture ──
let waiting = false;
function show() {
  if (waiting) return;                                               // many pictures may be drawn between two frames; show the last
  waiting = true;
  requestAnimationFrame(() => {
    waiting = false;
    glass.getContext('2d').putImageData(new ImageData(os.cells, mind.sight.WIDE, mind.sight.HIGH), 0, 0);
    glass.setAttribute('aria-label', os.rows.filter(Boolean).join('\n'));      // for people who listen to the screen: what the AI reads on it
  });
}
/** The device changed: the AI draws the same picture again with that in it. */
function changed() { if (os) os.queue = os.queue.then(() => { os.cells = mind.again(os.cells); show(); }); }
for (const e of ['online', 'offline']) addEventListener(e, changed);
night.addEventListener('change', changed); new MutationObserver(changed).observe(document.documentElement, { attributeFilter: ['data-theme'] });

// ── keys and taps ──
function send(key) { if (key) os?.key(key).catch(fail); }
function fail(e) { said.textContent = `That did not work: ${e.message}`; }
addEventListener('keydown', (e) => {
  if (e.isComposing || e.metaKey || e.altKey || e.key === 'Tab') return;
  const key = hear({ key: e.key, ctrl: e.ctrlKey });
  if (!key || (e.target === typing && key.length === 1)) return;      // letters in the typing box arrive below
  e.preventDefault();
  send(key);
});
glass.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') e.preventDefault(); });
glass.addEventListener('click', (e) => {
  if (!os) return;
  const box = glass.getBoundingClientRect(), key = mind.touch(os.cells, (e.clientX - box.left) / box.width * glass.width, (e.clientY - box.top) / box.height * glass.height);
  if (key) send(key);
  else if (matchMedia('(pointer: coarse)').matches && os.buttons.some((b) => b.key === 'type')) { reset(); typing.focus({ preventScroll: true }); }
});
// Phone keyboards send no useful keydown: letters are taken from a box nobody sees. It always holds a space, so deleting shows.
const reset = () => { typing.value = ' '; typing.setSelectionRange(1, 1); };
typing.addEventListener('input', () => {
  const v = typing.value;
  if (!v) send(hear({ key: 'Backspace' })); else for (const ch of v.slice(1)) send(hear({ key: ch }));
  reset();
});
addEventListener('paste', (e) => { e.preventDefault(); for (const ch of e.clipboardData.getData('text')) if (ch !== '\r') send(hear({ key: ch })); });

try {
  const [found, model, sight] = await Promise.all([findStore(), weights('ai-os.model'), weights('ai-os.sight')]);
  files = found.files; mind = new Mind(new Model(model), new Sight(sight), device);
  glass.width = mind.sight.WIDE; glass.height = mind.sight.HIGH;
  os = new System({ mind, tools: tools(found.store, { look }), show });
  await os.start();
  said.textContent = ''; glass.focus({ preventScroll: true });
} catch (e) { said.textContent = `AI-OS could not start: ${e.message}`; }
