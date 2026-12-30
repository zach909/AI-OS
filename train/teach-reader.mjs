/** Teach the AI that reads what you ask for:  node train/teach-reader.mjs   (phrases and exam: train/phrases.json) */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { PIECES, Reader, pieces } from '../os/reader.mjs';
import { rng } from './learn.mjs';

const file = (f) => new URL(f, import.meta.url), { teach, exam, otherWords } = JSON.parse(readFileSync(file('phrases.json'), 'utf8'));
const names = Object.keys(teach), H = 32, r = rng(3), N = names.length, STEPS = 60_000;
const see = new Float32Array(PIECES * H).map(() => (r() - 0.5) * 0.2), say = new Float32Array((H + 1) * N).map(() => (r() - 0.5) * 0.2);
const pick = (a) => a[Math.floor(r() * a.length)], around = ['please', 'can you', 'i want to', 'could you', 'now', 'hey', 'for me', 'open', 'the', 'a'];

/** A phrase the way it may be typed: extra words, a wrong, missing, doubled or swapped letter. */
function typed(s) {
  if (r() < 0.25) s = r() < 0.5 ? `${pick(around)} ${s}` : `${s} ${pick(around)}`;
  if (r() < 0.35 && s.length > 4) {
    const i = 1 + Math.floor(r() * (s.length - 2)), x = r();
    s = s.slice(0, i) + (x < 0.25 ? '' : x < 0.5 ? s[i] + s[i] : x < 0.75 ? s[i + 1] + s[i] : pick([...'abcdefghijklmnopqrstuvwxyz'])) + s.slice(i + (x >= 0.5 && x < 0.75 ? 2 : 1));
  }
  return s;
}
/** Anything at all: a few everyday words, so that it learns to say it does not know. */
const anything = () => Array.from({ length: 1 + Math.floor(r() * 6) }, () => pick(otherWords)).join(' ');
for (let t = 0; t < STEPS; t++) {
  const k = r() < 0.35 ? names.indexOf('unsure') : Math.floor(r() * N);
  const on = pieces(names[k] === 'unsure' && r() < 0.5 ? anything() : typed(pick(teach[names[k]]))), rate = 0.15 * (1 - t / STEPS), scale = 1 / Math.sqrt(on.length || 1);
  const h = new Float32Array(H + 1), back = new Float32Array(H);
  for (const p of on) for (let j = 0; j < H; j++) h[j] += see[p * H + j] * scale;
  for (let j = 0; j < H; j++) h[j] = Math.tanh(h[j]);
  h[H] = 1;
  const s = names.map((_, n) => { let x = 0; for (let j = 0; j <= H; j++) x += say[j * N + n] * h[j]; return x; });
  const top = Math.max(...s), e = s.map((x) => Math.exp(x - top)), sum = e.reduce((a, b) => a + b);
  for (let n = 0; n < N; n++) { const d = e[n] / sum - (n === k); for (let j = 0; j <= H; j++) { if (j < H) back[j] += d * say[j * N + n]; say[j * N + n] -= rate * d * h[j]; } }
  for (const p of on) for (let j = 0; j < H; j++) see[p * H + j] -= rate * back[j] * (1 - h[j] * h[j]) * scale;
}
const round = (a) => Array.from(a, (x) => +x.toFixed(3));
writeFileSync(file('../ais/reader.json'), JSON.stringify({ names, hidden: H, see: round(see), say: round(say) }) + '\n');

const reader = new Reader(JSON.parse(readFileSync(file('../ais/reader.json'), 'utf8'))), m = { from: 'AI-OS', phrases: 0, right: 0, wrongApp: 0, saidUnsure: 0 };
for (const name of names) for (const phrase of exam[name]) {
  const got = reader.choose(phrase) ?? 'unsure';
  m.phrases++;
  if (got === name) m.right++; else { if (got === 'unsure') m.saidUnsure++; else m.wrongApp++; console.log(`"${phrase}" is ${name}, it said ${got}`); }
}
const book = file('../ais/exams.json'), all = existsSync(book) ? JSON.parse(readFileSync(book, 'utf8')) : {};
all.reader = m;
writeFileSync(book, JSON.stringify(all, null, 1) + '\n');
console.log(JSON.stringify(m));
