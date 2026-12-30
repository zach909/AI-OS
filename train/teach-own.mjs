/**
 * Teach the home, notes and files networks:  node train/teach-own.mjs notes [--minutes 10]      (--minutes 0: only the exam)
 * The exam is long sessions the network has to get through on its own drawings; the score is in ais/exams.json.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { World, same, toCells } from '../os/world.mjs';
import { Pupil, describe, rng } from './learn.mjs';
import * as teachers from './teachers.mjs';

const [name, ...rest] = process.argv.slice(2), opt = (k, d) => { const i = rest.indexOf(`--${k}`); return i < 0 ? d : +rest[i + 1]; };
const teacher = teachers[name], r = rng(1), minutes = opt('minutes', 10), BATCH = 12, RATE = 0.003;
const cells = (g) => toCells(g.map((x) => x.join('')));
const other = ['', 'enter', 'backspace', 'up', 'down', 'a', 'e', ' '];       // the key before says nothing here, and must learn to
function lesson(dice) {
  const { rows, key } = teacher.scene(dice), before = cells(rows);
  return { key, last: other[Math.floor(dice() * other.length)], before, next: cells(teacher.next(rows, key)) };
}
const file = fileURLToPath(new URL(`../ais/${name}.world`, import.meta.url));
if (minutes) teach();

function teach() {
  const some = Array.from({ length: 6000 }, () => lesson(r));
  const seen = [{ start: cells(teacher.start), steps: some }, ...some.map((x) => ({ start: x.before, steps: [] }))];
  const meta = describe(name, seen, teacher.hidden);
  meta.keys = [...new Set([...meta.keys, ...teachers.LETTERS, ...other.filter(Boolean)])].sort();
  if (teacher.little) meta.little = teacher.little;
  const pupil = new Pupil(meta, 1), began = Date.now(), until = began + minutes * 60_000;
  const probe = Array.from({ length: 400 }, () => lesson(rng(5000 + Math.floor(r() * 1e9))));
  let n = 0, told = began;
  while (Date.now() < until) {
    const done = (Date.now() - began) / (until - began);
    for (let i = 0; i < BATCH; i++) pupil.learn(lesson(r), 1, done > 0.8 ? 0.5 : 0.25);
    pupil.step(RATE * Math.max(0.02, Math.cos((done * Math.PI) / 2)), BATCH);
    n += BATCH;
    if (Date.now() - told > 30_000) { told = Date.now(); console.log(name, n, 'lessons, one key right', probe.filter((x) => same(pupil.next(x.before, x.key, x.last), x.next)).length, '/ 400'); }
  }
  pupil.save(file);
  console.log(name, n, 'lessons');
}

// The exam, on the network as it was saved: random sessions, never corrected. A session counts as right up to its first wrong screen.
const world = World.read(new Uint8Array(readFileSync(file))), dice = rng(777), m = { keys: 0, rightAlone: 0, sessions: 60, perfectSessions: 0 };
for (let s = 0; s < m.sessions; s++) {
  let rows = s % 2 ? teacher.scene(dice).rows : teacher.start.map((x) => [...x]), mine = cells(rows), last = '', ok = true;
  for (let k = 0; k < 150; k++) {
    const key = teacher.press(rows, dice);
    rows = teacher.next(rows, key); mine = world.next(mine, key, last) ?? mine; last = key;
    m.keys++; if (same(mine, cells(rows))) m.rightAlone++; else ok = false;
  }
  if (ok) m.perfectSessions++;
}
const book = fileURLToPath(new URL('../ais/exams.json', import.meta.url)), all = existsSync(book) ? JSON.parse(readFileSync(book, 'utf8')) : {};
all[name] = { from: 'AI-OS', ...m };
writeFileSync(book, JSON.stringify(all, null, 1) + '\n');
console.log(name, JSON.stringify(m));
