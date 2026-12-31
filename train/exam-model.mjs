/**
 * The exam of the one model:  node train/exam-model.mjs ais/ai-os.model --recordings DIR [--part notes] [--sessions 60] [--book ais/exams.json]
 * In every part the model only sees its own drawings. A screen is right when all 1,840 characters are.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Model } from '../os/model.mjs';
import * as teachers from './teachers.mjs';
import { rng } from './teachers.mjs';

const [file, ...rest] = process.argv.slice(2), opt = (k, d) => { const i = rest.indexOf(`--${k}`); return i < 0 ? d : rest[i + 1]; };
const model = new Model(new Uint8Array(readFileSync(file))), text = (g) => g.map((x) => x.join('').trimEnd()), empty = model.toCells([]);
const same = (a, b) => a.every((v, i) => v === b[i]), show = +opt('show', 0), result = {};
let shown = 0;
function wrong(part, key, was, got, want) {
  if (shown++ >= show) return;
  const a = model.toRows(was), b = model.toRows(got), c = model.toRows(want), y = b.findIndex((x, i) => x !== c[i]);
  console.log(`${part} "${key}" row ${y}\n  was  |${a[y]}\n  drew |${b[y]}\n  want |${c[y]}`);
}
const all = { home: 'own', notes: 'own', files: 'own', 'tic-tac-toe': 'game', mahjong: 'game', sudoku: 'game', phrases: 'phrases' };
const parts = {
  own(name) {
    const t = teachers[name], dice = rng(777), m = { screens: 0, right: 0, sessions: +opt('sessions', 60), perfect: 0 };
    for (let s = 0; s < m.sessions; s++) {
      let rows = s % 2 ? t.scene(dice).rows : t.start.map((x) => [...x]), mine = s % 2 ? model.toCells(text(rows)) : model.next(empty, `open-${name}`), last = '', ok = true;
      for (let i = 0; i < 150; i++) {
        const key = t.press(rows, dice), was = mine;
        rows = t.next(rows, key); mine = model.next(mine, key, last); last = key;
        const want = model.toCells(text(rows));
        m.screens++;
        if (same(mine, want)) m.right++; else { if (ok) wrong(name, key, was, mine, want); ok = false; }
      }
      if (ok) m.perfect++;
    }
    return m;
  },
  game(name) {
    const m = { screens: 0, right: 0, sessions: 0, perfect: 0 };
    for (const line of readFileSync(join(opt('recordings'), `${name}-exam.jsonl`), 'utf8').split('\n').filter(Boolean)) {
      const s = JSON.parse(line); let mine = model.next(empty, `open-${name}`), last = '', ok = same(mine, model.toCells(s.start));
      for (const [key, rows] of s.steps) {
        const was = mine, want = model.toCells(rows); mine = model.next(mine, key, last); last = key;
        m.screens++; if (same(mine, want)) m.right++; else { if (ok) wrong(name, key, was, mine, want); ok = false; }
      }
      m.sessions++; if (ok) m.perfect++;
    }
    return m;
  },
  phrases() {
    const { exam } = JSON.parse(readFileSync(new URL('phrases.json', import.meta.url), 'utf8')), m = { phrases: 0, right: 0, misread: [] };
    for (const app in exam) for (const p of exam[app]) {
      let mine = model.next(empty, 'open-home'); for (const c of p) mine = model.next(mine, c);
      // As os/system.mjs does it: anything but a clean "Opening NAME." counts as: I do not have an app for that.
      const wrote = model.next(mine, 'go', p.at(-1)), name = /^ *Opening (.+)\.$/.exec(model.toRows(wrote)[6])?.[1], drawn = name && model.next(wrote, 'then', 'go');
      const got = !Object.hasOwn(all, name ?? '') ? 'unsure' : same(drawn, model.next(empty, `open-${name}`)) ? name : `a broken ${name}`;
      m.phrases++; if (got === app) m.right++; else m.misread.push(`${p}: ${got}`);
    }
    return m;
  },
};
for (const name of opt('part') ? [opt('part')] : Object.keys(all)) { result[name] = parts[all[name]](name); console.log(name, JSON.stringify(result[name])); }
const book = opt('book');                                    // where the results are kept, together with those of the other parts
if (book) writeFileSync(book, JSON.stringify({ ...(existsSync(book) ? JSON.parse(readFileSync(book, 'utf8')) : {}), ...result }, null, 1) + '\n');
