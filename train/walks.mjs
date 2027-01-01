/** Whole days of a made-up person, lived with the teacher in the place of the AI: every key and screen as they really follow each other. */
import { System } from '../os/system.mjs';
import { memoryStore, tools } from '../os/tools.mjs';
import { phrase } from './phrases.mjs';
import { TeacherMind } from './teacher-mind.mjs';
import { aboutComputer, DEEDS, line, PAGES, someDevice, written } from './teachers.mjs';

/** tell(before, key, last, { cells, act, part, buttons }, device) gets every step. */
export async function day(r, chars, tell) {
  let wants = '';
  const device = someDevice(r), mind = new TeacherMind(chars, () => wants, device), next = mind.next.bind(mind), pick = (a) => a[Math.floor(r() * a.length)];
  mind.next = (cells, key, last) => { const before = cells.slice(), a = next(cells, key, last); if (key !== 'start') tell(before, key, last, a, device); return a; };
  const had = r() < 0.6 ? 0 : Math.floor(r() * 21), text = () => Array.from({ length: 1 + Math.floor(r() * 4) }, () => written(r, 1 + Math.floor(r() * 76)).trimEnd() || 'x').join('\n');      // files from before
  const map = new Map(Array.from({ length: had }, (_, i) => [`file-${i}`, { name: line(r, 1 + Math.floor(r() * 60)).trim() || 'x', text: text(), at: i }]));
  const real = r() < 0.5;                                              // a computer of its own, or a page in a browser
  if (real) for (const name of Object.values(PAGES)) map.set(`file-${name}`, { name, text: r() < 0.8 ? aboutComputer(r) : text(), at: 1e15 });
  const deeds = real ? Object.fromEntries(Object.keys(DEEDS).map((d) => [d, async () => ({ keys: [r() < 0.8 ? d : 'none'] })])) : {};
  if (real) deeds.look = async () => ({ keys: [r() < 0.8 ? 'picture' : 'none'] });
  const os = new System({ mind, tools: tools(memoryStore(map), deeds) }), go = async (...keys) => { for (const k of keys) await os.key(k); };
  const some = (n, ...key) => Array(Math.floor(r() * n)).fill(key).flat();
  await os.start();
  for (let i = 0, visits = 2 + Math.floor(r() * 5); i < visits; i++) {
    let p; do p = phrase(r); while ((!['notes', 'files'].includes(p.app) && (['tic-tac-toe', 'mahjong', 'sudoku'].includes(p.app) || r() > (real && PAGES[p.app] ? 0.5 : 0.05))) || (i === 0 && !had && p.app !== 'notes'));
    wants = p.app; await go(...p.words.slice(0, 60), 'enter');
    if (os.rows[0] === 'AI-OS') {                                       // it answered, asked, or could not
      const then = DEEDS[wants]?.[2] ? (r() < 0.5 ? 'y' : pick(['n', 'n', 'x'])) : ''; if (then) await go(then);
      if (then === 'x' || r() < 0.5) await go(...(r() < 0.5 ? ['escape'] : Array(62).fill('backspace')));      // and otherwise it types on: that is a new line
      continue;
    }
    if (os.rows[0] === 'Camera') { await go(...some(3, 'enter'), ...some(2, 'x'), pick(['escape', 'ctrl-q'])); continue; }
    if (wants === 'files') await go(...some(had ? 20 : 5, 'down'), ...some(had ? 9 : 3, 'up'), ...pick([['enter'], ['enter'], ['enter'], ['d', 'y'], ['d', 'y', 'enter'], ['d', 'n', 'enter']]));
    if (os.rows[0] === 'Notes') for (let l = Math.floor(r() * (r() < 0.2 ? 16 : 7)); l >= 0; l--) {
      for (const k of written(r, Math.floor(r() * (r() < 0.2 ? 240 : 90)))) { await go(k); if (r() < 0.01) await go(...some(6, 'backspace')); }      // and typing mistakes
      if (r() < 0.25) await go(...some(r() < 0.2 ? 120 : 30, 'backspace'));
      if (r() < 0.05) await go('ctrl-s');
      if (l) await go('enter', ...some(r() < 0.2 ? 4 : 1, 'enter'));
    }
    if (r() < 0.4) await go('ctrl-s');
    await go(pick(['escape', 'ctrl-q']));
  }
}
