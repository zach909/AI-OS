/**
 * Every lesson for the AI, in one place:  node train/lessons.mjs OUT --recordings DIR [--own 400000]
 * DIR holds what train/record.py wrote: tic-tac-toe-lessons.jsonl, mahjong-lessons.jsonl, sudoku-lessons.jsonl.
 * OUT gets lessons.json (the characters, the keys, the buttons) and plain files of bytes: before, next (screens), key, last, act (keys),
 * part (four numbers, 255 for none), buttons (one 0 or 1 for each) and told (what the device says, see os/model.mjs).
 */
import { mkdirSync, openSync, readFileSync, writeFileSync, writeSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { told } from '../os/model.mjs';
import * as teachers from './teachers.mjs';
import { BUTTONS, GAMES, appAfter, buttonsOf, gameAct, rng } from './teachers.mjs';
import { phrase } from './phrases.mjs';
import { day } from './walks.mjs';

const [out, ...rest] = process.argv.slice(2), opt = (k, d) => { const i = rest.indexOf(`--${k}`); return i < 0 ? d : rest[i + 1]; };
const dir = opt('recordings'), own = +opt('own', 400_000), COLS = 80, ROWS = 23, r = rng(+opt('seed', 11));
const SHARE = { notes: 0.55, files: 0.3, home: 0.15 };
const chars = [' '], at = new Map([[' ', 0]]), keys = [''], keyAt = new Map([['', 0]]);
const num = (list, map, x) => { if (!map.has(x)) { map.set(x, list.length); list.push(x); } return map.get(x); };
for (const c of teachers.LETTERS) { num(chars, at, c); num(keys, keyAt, c); }
const screen = (rows) => {
  const b = Buffer.alloc(COLS * ROWS);
  for (let y = 0; y < ROWS; y++) { let x = 0; for (const c of rows[y] ?? '') { if (x >= COLS) break; b[y * COLS + x++] = num(chars, at, c); } }
  return b;
};
mkdirSync(out, { recursive: true });
const files = Object.fromEntries(['before', 'next', 'key', 'last', 'act', 'part', 'buttons', 'told'].map((n) => [n, openSync(join(out, n), 'w')])), counts = {};
let kindNow;
function lesson(kind, before, key, last, next, [act, part = [255, 255, 255, 255]], buttons, device = pick(devices)) {
  if (kind !== kindNow && counts[kind]) throw new Error(`the lessons of ${kind} do not stand together`);
  kindNow = kind;
  const k = (x) => num(keys, keyAt, x), wide = (n) => [n & 255, n >> 8];
  writeSync(files.before, before); writeSync(files.next, next);
  for (const [n, x] of Object.entries({ key: wide(k(key)), last: wide(k(last)), act: wide(k(act)), part, buttons: buttons.map(Number), told: told(device) })) writeSync(files[n], Buffer.from(x));
  counts[kind] = (counts[kind] ?? 0) + 1;
}
const devices = Array.from({ length: 5000 }, () => teachers.someDevice(r)), pick = (a) => a[Math.floor(r() * a.length)], any = () => pick(keys);

// ── the games, as recorded; the same (screen, key) at most three times ──
const usedIn = {}, starts = {}, some = [], extra = [], text = (g) => g.map((x) => x.join(''));
for (const name of GAMES) {
  const seen = new Map();
  const buttons = buttonsOf(name), used = new Set();
  for (const line of readFileSync(join(dir, `${name}-lessons.jsonl`), 'utf8').split('\n').filter(Boolean)) {
    const s = JSON.parse(line);
    let before = screen(s.start), last = '';
    starts[name] ??= before;
    for (const [key, rows] of s.steps) {
      if (!rows) break;
      const next = screen(rows), id = createHash('md5').update(before).update(key).digest('base64'), n = seen.get(id) ?? 0;
      if (n < 3) { seen.set(id, n + 1); lesson(name, before, key, last, next, [''], buttons); if (r() < 0.05) some.push(before); if (r() < 0.3) extra.push([name, before, last]); }
      used.add(key);
      before = next; last = key;
    }
  }
  usedIn[name] = used;
}
// coming, going, and keys that mean nothing there
const RAW = [...teachers.LETTERS, 'enter', 'backspace', 'delete', 'ctrl-s', 'up', 'down', 'left', 'right', 'none', 'list', 'ready', 'check'];
for (const [name, before, was] of extra) {
  const x = r(), key = x < 0.25 ? pick(['escape', 'ctrl-q']) : x < 0.4 ? 'leave' : x < 0.5 ? 'over' : x < 0.55 ? 'none' : pick(RAW.filter((k) => !usedIn[name].has(k)));
  lesson('extra', before, key, key === 'leave' ? pick(['escape', 'ctrl-q']) : was, before, gameAct(name, key, was), buttonsOf(name));
}
// ── home, notes and files ──
for (const name of Object.keys(SHARE)) {
  const t = teachers[name];
  starts[name] = screen(text(t.start));
  for (let i = 0; i < own * SHARE[name]; i++) {
    const { rows, key, last } = t.scene(r), before = screen(text(rows)), act = t.act(rows, key, last), next = t.next(rows, key, last, {});
    lesson(name, before, key, last, screen(text(next)), act, buttonsOf(appAfter(name, key), next));
    if (r() < 0.05) some.push(before);
  }
}
// ── what you ask for on the home screen: it reads its own line and decides what you mean, and then it says or does that ──
const later = [], homeText = teachers.home.start.map((x) => x.join(''));
for (let i = 0; i < own * 0.7; i++) {
  const { app, words } = phrase(r), said = words.slice(0, teachers.HOME.wide), rows = [...homeText];
  rows[teachers.HOME.row] = `  > ${said}${teachers.CURSOR}`;
  const before = screen(rows), grid = () => rows.map((x) => [...x.padEnd(COLS)]);
  lesson('go', before, 'go', 'enter', before, [teachers.means(app)], buttonsOf('home'));
  if (r() < 0.05) some.push(before);
  if (i % 6 === 1) {                                                   // saying a number: the right reading, and both its digits
    const asked = pick(Object.keys(teachers.NUMBERS)); let device; do device = teachers.someDevice(r); while (teachers.ANSWERS[asked](device) === 'tell-unseen');
    const now = r() < 0.5, key = now ? asked : `say-${Math.floor(r() * 101)}`, last = now ? 'go' : asked;
    later.push(['number', before, key, last, screen(text(teachers.home.next(grid(), key, last, device))), teachers.home.act(grid(), key, last, device), buttonsOf('home'), device]);
  }
  if (i % 3) continue;
  const device = teachers.someDevice(r), asked = pick(Object.keys(teachers.ANSWERS)), x = r();
  const key = x < 0.3 ? asked : x < 0.7 ? teachers.ANSWERS[asked](device) : pick(teachers.MEANT), last = x >= 0.3 && x < 0.7 ? asked : 'go', after = teachers.home.next(grid(), key, last, device);
  later.push(['say', before, key, last, screen(text(after)), teachers.home.act(grid(), key, last, device), buttonsOf('home', after), device]);
}
for (const kind of ['say', 'number']) for (const l of later) if (l[0] === kind) lesson(...l);      // each kind has to stand together
// ── opening an app, from any screen ──
for (let i = 0; i < 40; i++) some.push(Buffer.alloc(COLS * ROWS));
for (let i = 0; i < some.length; i++) {
  const name = pick(Object.keys(starts)), key = `open-${name}`, last = r() < 0.5 ? 'go' : r() < 0.5 ? 'over' : pick(['leave', 'save', 'bad', 'none', 'escape', 'start']), t = teachers[name];
  lesson('open', pick(some), key, last, starts[name], t ? t.act(t.start, key, last) : gameAct(name, key, last), buttonsOf(name, t?.start));
}
for (let i = 0; i < 500; i++) lesson('open', Buffer.alloc(COLS * ROWS), 'start', '', Buffer.alloc(COLS * ROWS), ['open-home'], buttonsOf('home'));
// ── the camera ──
starts.camera = screen(text(teachers.camera.start));
for (let i = 0; i < own * 0.01 + 250; i++) {
  const x = r(), key = x < 0.25 ? 'enter' : x < 0.4 ? 'picture' : x < 0.5 ? 'escape' : x < 0.55 ? 'ctrl-q' : x < 0.6 ? 'none' : x < 0.75 ? 'open-home' : pick(RAW), last = pick(['picture', 'picture', 'enter', 'none', 'look', pick(RAW)]), home = key === 'open-home';
  const grid = teachers.camera.start, after = home ? teachers.home.start : teachers.camera.next(grid, key);
  lesson('camera', starts.camera, key, last, screen(text(after)), home ? [''] : teachers.camera.act(grid, key), buttonsOf(home ? 'home' : 'camera', after));
}
// ── whole days: the same rules, but the screens are the ones a person meets, plain letters half as often ──
for (let n = 0; n < +opt('walks', own);) await day(r, chars, (before, key, last, a, device) => { if (key.length === 1 && !a.act && r() < 0.5) return; n++; lesson('walk', before, key, last, a.cells, [a.act, a.part?.some((v) => v) ? a.part : undefined], BUTTONS.map(([label, k]) => a.buttons.some((b) => b.label === label && b.key === k)), device); });
if (chars.length > 255) throw new Error('too many characters for one byte');
writeFileSync(join(out, 'lessons.json'), JSON.stringify({ chars, keys, counts, buttons: BUTTONS, cursor: teachers.CURSOR }));
console.log(counts, chars.length, 'characters', keys.length, 'keys');
