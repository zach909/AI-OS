/**
 * The exam of the AI:  node train/exam-model.mjs ais/ai-os.model --recordings DIR [--part notes] [--sessions 60] [--book ais/exams.json]
 * With --sight ais/ai-os.sight, home, notes, files, days and prose go through the picture it draws.
 * In every part the AI only sees its own drawings. A screen is right when all 1,840 characters are, and the buttons too.
 *   home, notes, files  a person's keys go to two whole systems, one with the AI in it and one with the teacher; their screens are compared
 *   days                the same with everything in one go: asking, writing, keeping, opening, deleting; the storage has to end the same too
 *   prose               with --text FILE: real writing, typed page by page, kept, opened again and kept once more; the note has to be right
 *   the games           recorded games of the real KOS apps
 *   phrases             requests that were never taught
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Model, told } from '../os/model.mjs';
import { Mind, Sight } from '../os/sight.mjs';
import { System } from '../os/system.mjs';
import { memoryStore, tools } from '../os/tools.mjs';
import { TeacherMind } from './teacher-mind.mjs';
import * as teachers from './teachers.mjs';

const [file, ...rest] = process.argv.slice(2), opt = (k, d) => { const i = rest.indexOf(`--${k}`); return i < 0 ? d : rest[i + 1]; };
const mind = new Model(new Uint8Array(readFileSync(file))), empty = mind.toCells([]), show = +opt('show', 0), result = {}, { rng, line } = teachers;
const same = (a, b) => a.every((v, i) => v === b[i]), pick = (r, a) => a[Math.floor(r() * a.length)];
// Every part is done on a computer that says something of itself, as real ones do; another one for every session.
const some = rng(99); let device = teachers.someDevice(some); const bare = mind.next.bind(mind);
mind.next = (cells, key, last, about = told(device)) => bare(cells, key, last, about);
const through = opt('sight') ? new Mind(mind, new Sight(new Uint8Array(readFileSync(opt('sight')))), () => device) : mind;      // --sight: it only sees the pictures it drew
const ask = { 'tic-tac-toe': 'play tic tac toe', mahjong: 'mahjong', sudoku: 'give me a sudoku' };
let shown = 0;
function wrong(part, key, was, got, want) {
  if (shown++ >= show) return;
  const y = got.findIndex((x, i) => x !== want[i]);
  console.log(`${part} "${key}" row ${y}\n  was  |${was[y]}\n  drew |${got[y]}\n  want |${want[y]}`);
}
const buttons = (os) => os.buttons.map((b) => b.label).join();
/** Two systems side by side. */
async function pair(files, means) {
  device = teachers.someDevice(some);
  const make = (m) => { const map = new Map(files.map((f, i) => [`file-${i}`, { ...f, at: i }])); return { os: new System({ mind: m, tools: tools(memoryStore(map)) }), map }; };
  const ai = make(through), right = make(new TeacherMind(mind.chars, means, device));
  await ai.os.start(); await right.os.start();
  return { ai, right, held: ({ map }) => [...map].filter(([id]) => !id.startsWith('removed-')).map(([, v]) => `${v.name}\n${v.text}`).sort().join('\n\n') };
}
async function press(p, part, key, m) {
  const was = p.ai.os.rows;
  await p.right.os.key(key);
  await p.ai.os.key(key).catch(() => {});
  const got = p.ai.os.rows, want = p.right.os.rows, ok = got.every((x, i) => x === want[i]) && buttons(p.ai.os) === buttons(p.right.os);
  m.screens++; if (ok) m.right++; else { if (p.ok !== false) wrong(part, key, was, got, want); p.ok = false; }
}
const parts = {
  async own(name) {
    const t = teachers[name], dice = rng(777), m = { screens: 0, right: 0, sessions: +opt('sessions', 60), perfect: 0 };
    for (let s = 0; s < m.sessions; s++) {
      const names = Array.from({ length: Math.floor(dice() * 20) }, (_, i) => ({ name: `${i} ${line(dice, Math.floor(dice() * 50))}`.trim(), text: 'x' })), p = await pair(name === 'files' ? names : []);
      await press(p, name, `open-${name}`, m);
      for (let i = 0; i < 150; i++) await press(p, name, t.press(p.right.os.rows.map((row) => [...row.padEnd(80)]), dice), m);
      if (p.ok !== false) m.perfect++;
    }
    return m;
  },
  async days() {
    const ask = { notes: 'write a note', files: 'show my files' }, dice = rng(+opt('seed', 55)), m = { screens: 0, right: 0, sessions: +opt('sessions', 60), perfect: 0, storageRight: 0 };
    for (let s = 0; s < m.sessions; s++) {
      const p = await pair([], (said) => Object.keys(ask).find((a) => ask[a] === said) ?? 'unsure'), go = async (...keys) => { for (const k of keys) await press(p, 'days', k, m); };
      for (let i = 0; i < 5; i++) {
        const app = i === 0 ? 'notes' : pick(dice, ['notes', 'files', 'files']);
        await go(...ask[app], 'enter');
        if (app === 'files') await go(...pick(dice, [['enter'], ['down', 'enter'], ['down', 'down', 'up', 'enter'], ['d', 'y'], ['down', 'd', 'n'], ['down', 'd', 'y', 'enter']]));
        if (p.right.os.rows[0] === 'Notes') for (let l = Math.floor(dice() * 4); l >= 0; l--) await go(...line(dice, Math.floor(dice() * 100)), ...(l ? ['enter'] : []), ...(dice() < 0.3 ? Array(Math.floor(dice() * 40)).fill('backspace') : []));
        if (dice() < 0.4) await go('ctrl-s');
        await go(pick(dice, ['escape', 'ctrl-q']));
      }
      if (p.held(p.ai) === p.held(p.right)) m.storageRight++;
      if (p.ok !== false) m.perfect++;
    }
    return m;
  },
  async prose() {
    const text = readFileSync(opt('text'), 'utf8').replace(/[^ -~\n]/g, '').replace(/[ \n]+/g, ' ').trim(), m = { notes: +opt('sessions', 60), right: 0, keys: 0 };
    for (let s = 0, at = 0; s < m.notes; s++) {
      const { ai, right, held } = await pair([], (said) => (said === 'my files' ? 'files' : 'notes')), want = 200 + (s * 97) % 1000, page = text.slice(at, at += want);
      const all = [...'new note', 'enter', ...page.replace(/([.;]) /g, '$1\n').split('').map((c) => (c === '\n' ? 'enter' : c)), 'ctrl-q', ...'my files', 'enter', 'enter', ...' The end', 'ctrl-q'];
      for (const k of all) { await right.os.key(k); await ai.os.key(k).catch(() => {}); m.keys++; }
      if (held(ai) === held(right)) m.right++; else if (show) console.log(`${held(ai)}\n--- should be\n${held(right)}\n`);
    }
    return m;
  },
  /** The pages of a computer of its own, opened by asking for them. */
  async pages() {
    const dice = rng(4242), m = { pages: +opt('sessions', 100), right: 0 };
    for (let i = 0; i < m.pages; i++) {
      const text = teachers.aboutComputer(dice).trimEnd(), p = await pair([{ name: 'This computer', text }], () => 'this-computer');
      for (const k of [...'about this computer', 'enter']) await p.ai.os.key(k).catch(() => {});
      const got = p.ai.os.rows.slice(2, 21).map((r) => r.slice(2).split('▌')[0].trimEnd()).join('\n').trimEnd();
      if (got === text) m.right++; else if (shown++ < show) console.log(text, '\n---\n', got);
    }
    return m;
  },
  async game(name) {
    // Opened as a person does it, from home. (From a blank screen, which nobody can be on, it can draw a stray mark that then stays.)
    let asked = mind.next(empty, 'open-home', 'start').cells;
    for (const k of ask[name]) asked = mind.next(asked, k).cells;
    asked = mind.next(asked, 'go', 'enter').cells;
    const m = { screens: 0, right: 0, sessions: 0, perfect: 0 };
    for (const row of readFileSync(join(opt('recordings'), `${name}-exam.jsonl`), 'utf8').split('\n').filter(Boolean)) {
      const s = JSON.parse(row); let mine = mind.next(asked, `open-${name}`, 'go').cells, last = '', ok = same(mine, mind.toCells(s.start));
      for (const [key, rows] of s.steps) {
        const was = mine, want = mind.toCells(rows), a = mind.next(mine, key, last); mine = a.cells; last = key;
        m.screens++; if (same(mine, want) && !a.act) m.right++; else { if (ok) wrong(name, key, mind.toRows(was), mind.toRows(mine), mind.toRows(want)); ok = false; }
      }
      m.sessions++; if (ok) m.perfect++;
    }
    return m;
  },
  async phrases(name) {
    const exam = JSON.parse(readFileSync(new URL('phrases.json', import.meta.url), 'utf8'))[name === 'fresh' ? 'fresh' : 'exam'], m = { phrases: 0, right: 0, misread: [] }, r = rng(5);
    const named = (app) => (['notes', 'files', 'tic-tac-toe', 'mahjong', 'sudoku', 'unsure'].includes(app) ? 'apps' : app.startsWith('ask-') ? 'answers' : 'computer');
    for (const app in exam) for (const p of exam[app]) {
      const device = teachers.someDevice(r), about = told(device), means = teachers.means(app), kind = named(app);      // it has to understand, and to answer from the readings
      let cells = mind.next(empty, 'open-home', 'start', about).cells, last = '';
      for (const k of [...p, 'enter']) { cells = mind.next(cells, k, last, about).cells; last = k; }
      let a = mind.next(cells, 'go', 'enter', about), was = 'go'; const meant = a.act;
      for (let key = a.act, n = 0; n < 3 && (teachers.MEANT.includes(key) || /^(tell|say)-/.test(key)); n++) { a = mind.next(a.cells, key, was, about); was = key; key = a.act; }
      const said = mind.toRows(a.cells)[6].trim(), tell = teachers.ANSWERS[means]?.(device);
      const ok = meant === means && (means.startsWith('open-') || said === teachers.says(tell ?? means, device, means)[0].trim());
      m.phrases++; (m[kind] ??= [0, 0])[1]++;
      if (ok) { m.right++; m[kind][0]++; } else m.misread.push(`${p}: ${meant === means ? `says ${said}` : meant}`);
    }
    return m;
  },
};
const all = { home: 'own', notes: 'own', files: 'own', days: 'days', ...(opt('text') && { prose: 'prose' }), 'tic-tac-toe': 'game', mahjong: 'game', sudoku: 'game', phrases: 'phrases', fresh: 'phrases', pages: 'pages' };
for (const name of opt('part') ? [opt('part')] : Object.keys(all)) { result[name] = await parts[all[name]](name); console.log(name, JSON.stringify(result[name])); }
const book = opt('book');                                    // where the results are kept, together with those of the other parts
if (book) writeFileSync(book, JSON.stringify({ ...(existsSync(book) ? JSON.parse(readFileSync(book, 'utf8')) : {}), ...result }, null, 1) + '\n');
