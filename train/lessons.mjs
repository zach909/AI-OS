/**
 * Every lesson for the one model, in one place:  node train/lessons.mjs OUT --recordings DIR [--own 400000]
 * DIR holds what train/record.py wrote: tic-tac-toe-lessons.jsonl, mahjong-lessons.jsonl, sudoku-lessons.jsonl.
 * OUT gets lessons.json (the characters, the keys, which keys each app uses) and four plain files of bytes: before, next, key, last.
 */
import { mkdirSync, openSync, readFileSync, writeFileSync, writeSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import * as teachers from './teachers.mjs';
import { rng } from './teachers.mjs';
import { phrase } from './phrases.mjs';

const [out, ...rest] = process.argv.slice(2), opt = (k, d) => { const i = rest.indexOf(`--${k}`); return i < 0 ? d : rest[i + 1]; };
const dir = opt('recordings'), own = +opt('own', 400_000), COLS = 80, ROWS = 23, r = rng(+opt('seed', 11));
const GAMES = ['tic-tac-toe', 'mahjong', 'sudoku'], SHARE = { notes: 0.55, files: 0.3, home: 0.15 };
const chars = [' '], at = new Map([[' ', 0]]), keys = [''], keyAt = new Map([['', 0]]);
const num = (list, map, x) => { if (!map.has(x)) { map.set(x, list.length); list.push(x); } return map.get(x); };
for (const c of teachers.LETTERS) { num(chars, at, c); num(keys, keyAt, c); }
const screen = (rows) => {
  const b = Buffer.alloc(COLS * ROWS);
  for (let y = 0; y < ROWS; y++) { let x = 0; for (const c of rows[y] ?? '') { if (x >= COLS) break; b[y * COLS + x++] = num(chars, at, c); } }
  return b;
};
mkdirSync(out, { recursive: true });
const files = Object.fromEntries(['before', 'next', 'key', 'last'].map((n) => [n, openSync(join(out, n), 'w')])), counts = {}, uses = {};
function lesson(kind, before, key, last, next) {
  writeSync(files.before, before); writeSync(files.next, next);
  writeSync(files.key, Buffer.from([num(keys, keyAt, key)])); writeSync(files.last, Buffer.from([num(keys, keyAt, last)]));
  counts[kind] = (counts[kind] ?? 0) + 1;
  if (kind !== 'open' && kind !== 'then') (uses[kind === 'go' ? 'home' : kind] ??= new Set()).add(key);
}

// ── the games, as recorded; the same (screen, key) at most three times ──
const starts = {}, some = [], text = (g) => g.map((x) => x.join(''));
for (const name of GAMES) {
  const seen = new Map();
  for (const line of readFileSync(join(dir, `${name}-lessons.jsonl`), 'utf8').split('\n').filter(Boolean)) {
    const s = JSON.parse(line);
    let before = screen(s.start), last = '';
    starts[name] ??= before;
    for (const [key, rows] of s.steps) {
      if (!rows) break;
      const next = screen(rows), id = createHash('md5').update(before).update(key).digest('base64'), n = seen.get(id) ?? 0;
      if (n < 3) { seen.set(id, n + 1); lesson(name, before, key, last, next); if (r() < 0.05) some.push(before); }
      before = next; last = key;
    }
  }
}
// ── home, notes and files ──
for (const name of Object.keys(SHARE)) {
  const t = teachers[name];
  starts[name] = screen(text(t.start));
  for (let i = 0; i < own * SHARE[name]; i++) {
    const { rows, key } = t.scene(r), before = screen(text(rows));
    lesson(name, before, key, keys[Math.floor(r() * keys.length)], screen(text(t.next(rows, key))));
    if (r() < 0.05) some.push(before);
  }
}
// ── what you ask for on the home screen, and Enter: the model reads its own line and writes down what it will
// open, or that it has nothing for it (go); then it draws what it wrote it would open (then) ──
const later = [], homeText = teachers.home.start.map((x) => x.join(''));
for (let i = 0; i < own * 0.4; i++) {
  const { app, words } = phrase(r), said = words.slice(0, teachers.HOME.wide), rows = [...homeText];
  rows[teachers.HOME.row] = `  > ${said}${teachers.CURSOR}`;
  if (r() < 0.1) rows[6] = `  ${teachers.UNSURE}`;
  const before = screen(rows), any = () => keys[Math.floor(r() * keys.length)];
  rows[6] = `  ${app === 'unsure' ? teachers.UNSURE : teachers.OPENING(app)}`;
  const wrote = screen(rows);
  lesson('go', before, 'go', any(), wrote);
  if (r() < 0.2) later.push([wrote, 'then', 'go', app === 'unsure' ? wrote : starts[app]]);
}
for (const x of later) lesson('then', ...x);
// ── opening an app, from any screen: the model draws that too ──
for (let i = 0; i < 40; i++) some.push(Buffer.alloc(COLS * ROWS));
for (let i = 0; i < some.length * 0.8; i++) {
  const name = Object.keys(starts)[Math.floor(r() * 6)];
  lesson('open', some[Math.floor(r() * some.length)], `open-${name}`, keys[Math.floor(r() * keys.length)], starts[name]);
}
if (chars.length > 255 || keys.length > 255) throw new Error('too many characters or keys for one byte');
writeFileSync(join(out, 'lessons.json'), JSON.stringify({ chars, keys, counts, uses: Object.fromEntries(Object.entries(uses).map(([k, v]) => [k, [...v]])) }));
console.log(counts, chars.length, 'characters', keys.length, 'keys');
