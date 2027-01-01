/** AI-OS on a computer of its own: the first program Linux starts. It joins the AI to the screen, the keys, the files and the machine. */
import { spawn } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { Model } from '../os/model.mjs';
import { Mind, Sight } from '../os/sight.mjs';
import { System } from '../os/system.mjs';
import { hear, memoryStore } from '../os/tools.mjs';
import { Glass } from './glass.mjs';
import { deeds, device, facts, folderStore, machineTools } from './machine.mjs';

const here = (path) => readFileSync(new URL(path, import.meta.url)), log = (text) => { try { appendFileSync('/dev/kmsg', `ai-os: ${text}\n`); } catch { console.error(text); } };
const LETTERS = { 2: '1!', 3: '2@', 4: '3#', 5: '4$', 6: '5%', 7: '6^', 8: '7&', 9: '8*', 10: '9(', 11: '0)', 12: '-_', 13: '=+', 26: '[{', 27: ']}', 39: ';:', 40: '\'"', 41: '`~', 43: '\\|', 51: ',<', 52: '.>', 53: '/?', 57: '  ', 86: '\\|' };
[['qwertyuiop', 16], ['asdfghjkl', 30], ['zxcvbnm', 44]].forEach(([row, at]) => [...row].forEach((c, i) => { LETTERS[at + i] = c + c.toUpperCase(); }));
[...'789-456+1230.'].forEach((c, i) => { LETTERS[71 + i] = c + c; });
Object.assign(LETTERS, { 55: '**', 98: '//' });
const NAMED = { 1: 'Escape', 14: 'Backspace', 28: 'Enter', 96: 'Enter', 103: 'ArrowUp', 105: 'ArrowLeft', 106: 'ArrowRight', 108: 'ArrowDown', 111: 'Delete' }, SHIFT = [42, 54], CTRL = [29, 97], ALT = [56], CAPS = 58, POWER = [116, 142];

const files = process.env.AIOS_FILES, hands = spawn('hands', { stdio: ['pipe', 'pipe', 'inherit'] });
let os, mind, again, glass, caps = false, busy = 0, ending = false;
const down = new Set(), held = (codes) => codes.some((c) => down.has(c));

/** 0 turns the computer off, 3 starts it again; `init` does it. What is being written is kept first. */
async function stop(what, keep = false) {
  if (ending) return;
  ending = true;
  if (keep) await Promise.race([os?.key('ctrl-q').catch(() => {}), new Promise((r) => setTimeout(r, 20000))]);
  setTimeout(() => process.exit(what === 'restart' ? 3 : 0), 700);         // long enough to see the AI say it is done
}
function send(key) { if (!key || !os) return; busy++; os.key(key).catch((e) => { log(`${key}: ${e.message}`); return again(); }).finally(() => { busy--; }); }

function key(code, value) {
  if (value) down.add(code); else down.delete(code);
  if (!value || held(ALT)) return;
  if (value === 2 && busy) return;                                       // a held key goes on as fast as the AI draws, not faster
  if (POWER.includes(code)) return void stop('turn off', true);
  if (code === CAPS) { if (value === 1) caps = !caps; return; }
  const pair = LETTERS[code], letter = pair && /[a-z]/.test(pair[0]);
  const name = NAMED[code] ?? pair?.[Number(held(SHIFT) !== (caps && letter))];
  if (name) send(hear({ key: name, ctrl: held(CTRL) }));
}
const did = {
  screen(width, height, stride, bits, ...shifts) { start({ width, height, stride, bits, shifts }).catch((e) => { log(`could not start: ${e.stack}`); process.exit(1); }); },
  key,
  move(x, y) { const m = glass?.mouse ?? { x: glass?.width / 2, y: glass?.height / 2 }; glass?.point(m.x + x, m.y + y); },
  at(x, y) { glass?.point(x / 65536 * glass.width, y / 65536 * glass.height); },
  /** A click or a tap is a place on the AI's picture: what is there, and what it means, the AI says. */
  button(value) { const at = value && os && glass.under; if (at) send(mind.touch(os.cells, ...at)); },
};
async function start(screen) {
  const weights = (name) => new Uint8Array(here(`../ais/${name}`)), told = () => ({ dark: true, ...device(), ...(files ? {} : { files: 2 }) });
  mind = new Mind(new Model(weights('ai-os.model')), new Sight(weights('ai-os.sight')), told);
  glass = new Glass(screen, mind.sight.WIDE, mind.sight.HIGH);
  const where = files ? 'kept on the AI-OS disk' : 'lost when it is turned off';
  const tools = machineTools(files ? folderStore(files) : memoryStore(), { tell: () => facts({ where }), see: (shot) => mind.see(shot), deeds: deeds(stop) });
  const wake = async () => { const next = new System({ mind, tools, show: (s) => glass.show(s.cells) }); await next.start(); os = next; };
  again = wake; await wake();
  const near = () => JSON.stringify(told(), (_, v) => (typeof v === 'number' ? Math.round(v * 10) : v));
  let was = near();
  setInterval(() => {                                                  // the computer changed: the AI draws its picture again with that in it
    const now = near();
    if (now !== was && !busy) { was = now; os.queue = os.queue.then(() => { os.cells = mind.again(os.cells); glass.show(os.cells); }); }
  }, 5000);
  log(`ready, ${screen.width} by ${screen.height}, files ${where}`);
}
createInterface({ input: hands.stdout }).on('line', (line) => { const [what, ...n] = line.split(' '); if (Object.hasOwn(did, what)) did[what](...n.map(Number)); });
hands.on('exit', () => { if (!ending) { log('the keys and the screen are gone'); process.exit(1); } });
