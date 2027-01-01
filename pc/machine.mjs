/**
 * The computer as the AI gets it: RAM, CPU, wifi and camera are typed into the AI as pages among the files, and what is written under
 * the first page comes back out of the AI and is done. Nothing here is shown to the person any other way.
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, openSync, closeSync, fsyncSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, freemem, totalmem } from 'node:os';
import { promisify } from 'node:util';
import { tools } from '../os/tools.mjs';

const run = promisify(execFile), COMPUTER = 'file-this-computer', WIFI = 'file-wifi', CAMERA = 'file-camera';
const read = (path) => { try { return readFileSync(path, 'utf8').trim(); } catch { return ''; } };
const list = (path) => { try { return readdirSync(path); } catch { return []; } };
/** Words the AI copies without a mistake: signs it was never taught can make it lose its place, and anyone near can name their wifi anything. */
const plain = (text) => text.replace(/\\x[0-9a-f]{2}/gi, '').replace(/\((R|TM)\)/g, '').replace(/[^A-Za-z0-9.-]+/g, ' ').trim();

/** Files as files: one for each, in a folder. A file is either the old one or the new one, also when the power goes. */
export function folderStore(folder) {
  mkdirSync(folder, { recursive: true });
  const path = (id) => { if (!/^[a-z0-9-]+$/.test(id)) throw new Error(`not a file name: ${id}`); return `${folder}/${id}.json`; };
  const flush = (p) => { const fd = openSync(p, 'r'); try { fsyncSync(fd); } finally { closeSync(fd); } };
  const get = async (id) => { try { return JSON.parse(readFileSync(path(id), 'utf8')); } catch { return null; } };
  return {
    get,
    async set(id, value) { const p = path(id); writeFileSync(`${p}.new`, JSON.stringify(value)); flush(`${p}.new`); renameSync(`${p}.new`, p); flush(folder); },
    async remove(id) { rmSync(path(id), { force: true }); flush(folder); },
    async all() {
      const ids = readdirSync(folder).filter((n) => n.endsWith('.json')).map((n) => n.slice(0, -5));
      return (await Promise.all(ids.map(async (id) => ({ id, value: await get(id) })))).filter((f) => f.value);
    },
  };
}

// ── what goes in ──
async function busy() {
  const count = () => read('/proc/stat').split('\n')[0].split(/\s+/).slice(1).map(Number), idle = (c) => c[3] + c[4], sum = (c) => c.slice(0, 8).reduce((a, b) => a + b, 0);
  const a = count(); await new Promise((r) => setTimeout(r, 250)); const b = count();
  return Math.round(100 * (1 - (idle(b) - idle(a)) / Math.max(1, sum(b) - sum(a))));
}
const cards = () => list('/sys/class/net').filter((n) => existsSync(`/sys/class/net/${n}/wireless`) || existsSync(`/sys/class/net/${n}/phy80211`));
const switches = () => list('/sys/class/rfkill').map((n) => `/sys/class/rfkill/${n}`).filter((p) => read(`${p}/type`) === 'wlan');
/** What `iw scan` prints, strongest first, each name once. signal: 0 to 100. */
export function networks(text) {
  const found = new Map();
  for (const part of text.split(/^BSS /m).slice(1)) {
    const name = plain(/^\s*SSID: (.*)$/m.exec(part)?.[1] ?? '').slice(0, 24).trim(), signal = Math.max(0, Math.min(100, Math.round(2 * (Number(/signal: (-?[\d.]+)/.exec(part)?.[1] ?? -100) + 100))));
    if (name && signal > (found.get(name) ?? -1)) found.set(name, signal);
  }
  return [...found].map(([name, signal]) => ({ name, signal })).sort((a, b) => b.signal - a.signal);
}
const radioState = () => (!cards().length ? 'none found' : switches().some((p) => read(`${p}/soft`) === '1') ? 'off' : switches().some((p) => read(`${p}/hard`) === '1') ? 'off by its switch' : 'on');
export async function wifi() {
  const [card] = cards(), state = radioState();
  if (state !== 'on') return `Wifi: ${state}`;
  try {
    await run('ip', ['link', 'set', card, 'up']);
    const near = networks((await run('iw', ['dev', card, 'scan'], { timeout: 15000 })).stdout);
    return near.length ? ['Wifi is on', '', ...near.slice(0, 8).map((n) => `${n.name}, ${n.signal}%`)].join('\n') : 'Wifi is on\n\nNothing near';
  } catch { return 'Wifi is on\n\nIt did not answer'; }
}
/** One picture: { width, height, grey }, a byte for every dot. null when there is no camera. */
export async function camera() {
  try {
    const { stdout } = await run('hands', ['camera'], { encoding: 'buffer', maxBuffer: 1 << 26, timeout: 20000 }), nl = stdout.indexOf(10), [width, height] = stdout.subarray(0, nl).toString().split(' ').map(Number);
    return { width, height, grey: new Uint8Array(stdout.subarray(nl + 1)) };
  } catch { return null; }
}
const battery = (what) => { const name = list('/sys/class/power_supply').find((n) => /^BAT/.test(n)); return name ? read(`/sys/class/power_supply/${name}/${what}`) : ''; };
const memory = (what) => Number(new RegExp(`^${what}: +(\\d+)`, 'm').exec(read('/proc/meminfo'))?.[1]);
let counted = { at: 0, idle: 0, sum: 0 }, load;
/** What the AI is told with every key, as plain numbers: shares are 0 to 1, and what cannot be read is left out. */
export function device() {
  const now = Date.now();
  if (now - counted.at > 1000) {                                        // how busy the CPU was since the last look
    const c = read('/proc/stat').split('\n')[0].split(/\s+/).slice(1, 9).map(Number), idle = c[3] + c[4], sum = c.reduce((a, b) => a + b, 0);
    if (counted.at && sum > counted.sum) load = Math.max(0, Math.min(1, 1 - (idle - counted.idle) / (sum - counted.sum)));
    counted = { at: now, idle, sum };
  }
  const state = radioState(), full = battery('capacity');
  const all = {
    online: list('/sys/class/net').some((n) => n !== 'lo' && read(`/sys/class/net/${n}/carrier`) === '1'), ram: Math.round(totalmem() / 2 ** 30), cores: cpus().length,
    ramUsed: 1 - memory('MemAvailable') / memory('MemTotal'), cpuBusy: load, wifi: state === 'none found' ? undefined : state === 'on',
    battery: full === '' ? undefined : Number(full) / 100, charging: full === '' ? undefined : battery('status') !== 'Discharging',
  };
  return Object.fromEntries(Object.entries(all).filter(([, v]) => v !== undefined && !Number.isNaN(v)));
}

/** A picture as rows of characters, dark to light. They are letters because the AI was taught to write words: dots and signs in long rows make it lose its place. */
export function sketch({ width, height, grey }, cols = 48, rows = 18, ramp = 'icoem') {
  const cells = Array.from({ length: cols * rows }, (_, c) => {
    const x0 = Math.floor((c % cols) * width / cols), x1 = Math.floor((c % cols + 1) * width / cols), y0 = Math.floor(Math.floor(c / cols) * height / rows), y1 = Math.floor((Math.floor(c / cols) + 1) * height / rows);
    let sum = 0, n = 0;
    for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2, n++) sum += grey[y * width + x];
    return sum / n;
  });
  const sorted = [...cells].sort((a, b) => a - b), low = sorted[Math.floor(cells.length * 0.02)], high = Math.max(low + 1, sorted[Math.floor(cells.length * 0.98)]);
  const marks = cells.map((v) => ramp[Math.max(0, Math.min(ramp.length - 1, Math.floor((v - low) / (high - low) * ramp.length)))]);
  return Array.from({ length: rows }, (_, y) => marks.slice(y * cols, (y + 1) * cols).join('')).join('\n');
}

export async function facts({ where }) {
  const cpu = await busy(), mb = (n) => Math.round(n / 2 ** 20), power = battery('capacity');
  return [
    'This computer', '',
    `CPU: ${cpus().length} cores, ${cpu}% busy`, `  ${plain(cpus()[0]?.model ?? 'not known').slice(0, 50).trim()}`,
    `RAM: ${mb(totalmem() - freemem())} of ${mb(totalmem())} MB in use`,
    `Wifi: ${radioState()}`, `Camera: ${list('/dev').some((n) => /^video\d/.test(n)) ? 'yes' : 'none found'}`,
    ...(power ? [`Battery: ${power}%, ${battery('status').toLowerCase()}`] : []),
    `Files: ${where}`, '',
    'You can say wifi on, wifi off, cpu fast,', 'cpu slow, restart or turn off.', 'Do:',
  ].join('\n');
}

// ── what comes out ──
const governor = (want) => { const all = list('/sys/devices/system/cpu').filter((n) => /^cpu\d+$/.test(n)).map((n) => `/sys/devices/system/cpu/${n}/cpufreq/scaling_governor`).filter(existsSync); all.forEach((p) => writeFileSync(p, want)); return all.length > 0; };
const radio = (off) => { switches().forEach((p) => writeFileSync(`${p}/soft`, off)); return switches().length > 0; };

/** What can be done to this computer, by the names the AI calls it. Each says whether it was done. stop(what) ends AI-OS. */
export const deeds = (stop) => ({
  'wifi-on': () => radio('0'), 'wifi-off': () => radio('1'), 'cpu-fast': () => governor('performance'), 'cpu-slow': () => governor('powersave'),
  restart: () => { stop('restart'); return true; }, 'turn-off': () => { stop('turn off'); return true; },
});

/** The tools of os/tools.mjs with the computer among the files. Each page is read from the computer at the moment it is opened: the camera is on for no other reason. */
export function machineTools(store, { tell, air = wifi, look = camera, deeds }) {
  const see = { [COMPUTER]: tell, [WIFI]: air, [CAMERA]: async () => { const shot = await look(); return shot ? sketch(shot) : 'No camera found.'; } };
  const names = { [COMPUTER]: 'This computer', [WIFI]: 'Wifi', [CAMERA]: 'Camera' }, pages = {}, mine = (id) => Object.hasOwn(names, id.replace(/^removed-/, 'file-'));
  Object.keys(names).forEach((id, i) => { pages[id] = { name: names[id], text: '', at: 9e15 - i }; });       // before every other file
  const use = tools({
    get: async (id) => pages[id] ?? store.get(id),
    set: async (id, value) => { if (!mine(id)) await store.set(id, value); },                    // these pages are not kept, so not removed either
    remove: async (id) => { if (!mine(id)) await store.remove(id); },
    all: async () => [...Object.entries(pages).map(([id, value]) => ({ id, value })), ...(await store.all())],
  }), { read: open, save, nameFor } = use;
  for (const name in deeds) use[name] = async () => ({ keys: [await deeds[name]() ? name : 'none'] });     // the AI can also do them without a page
  use.read = async (asked) => {
    const id = Object.keys(names).find((n) => names[n] === asked.name);
    if (id) pages[id].text = await see[id]();
    return open(asked);
  };
  use.save = async (asked) => {
    const { open: page, text } = asked;
    if (!page?.drawn || page.text === text || !mine(page.id)) return save(asked);
    if (page.id === CAMERA) {                                            // a picture with words under it is a note like any other
      const id = `file-${Date.now().toString(36)}-picture`, taken = (await store.all()).map((f) => f.value.name);
      await store.set(id, { name: await nameFor({ want: 'Picture', taken: [...taken, 'Picture'] }), text, at: Date.now() });
      return { keys: ['save'], open: { id, text, drawn: true } };
    }
    const asks = page.id === COMPUTER && text.startsWith(page.text) ? text.slice(page.text.length).split('\n').map((l) => l.trim().toLowerCase().replaceAll(' ', '-')).filter(Boolean) : [];
    if (!asks.length || !asks.every((a) => Object.hasOwn(deeds, a))) return { keys: ['bad'] };
    for (const a of asks) if (!await deeds[a]()) return { keys: ['bad'] };
    return { keys: ['save'], open: { ...page, text } };
  };
  return use;
}
