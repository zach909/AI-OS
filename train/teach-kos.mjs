/**
 * Turn a KOS app into an AI:  node train/teach-kos.mjs tic-tac-toe --kos ../kernal-os [--minutes 10] [--sessions 300] [--neurons 128] [--rounds 60] [--rate 0.003]
 * Records it (train/record.py), teaches a network, then examines it on sessions it never saw. The network goes to ais/NAME.world and
 * the exam to ais/exams.json, whatever the score: read the score before you put it on the home screen (os/apps.mjs).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { World } from '../os/world.mjs';
import { measure, readSessions, teach } from './learn.mjs';

const here = fileURLToPath(new URL('.', import.meta.url)), ais = join(here, '..', 'ais');
const [name, ...rest] = process.argv.slice(2), opt = (k, d) => { const i = rest.indexOf(`--${k}`); return i < 0 ? d : rest[i + 1]; };
const dir = opt('recordings', mkdtempSync(join(tmpdir(), 'aios-')));
function sessions(part, count, seed) {
  const file = join(dir, `${name}-${part}.jsonl`);
  if (!existsSync(file)) {
    const r = spawnSync('python3', [join(here, 'record.py'), name, file, '--kos', opt('kos'), '--sessions', String(count), '--seed', String(seed), '--keys', opt('keys', '100')], { encoding: 'utf8' });
    if (r.status) throw new Error(r.stderr);
  }
  return readSessions(file);
}
const lessons = sessions('lessons', +opt('sessions', 300), 1), check = sessions('check', 20, 2), exam = sessions('exam', 40, 3);
const { world, round } = teach(name, lessons, check, { minutes: +opt('minutes', 10), hidden: +opt('neurons', 128), rounds: +opt('rounds', 60), lr: +opt('rate', 0.003), log: (s) => console.log(name, s) });
world.save(join(ais, `${name}.world`));

const m = measure(World.read(new Uint8Array(readFileSync(join(ais, `${name}.world`)))), exam, lessons);     // the network as it was saved
const book = join(ais, 'exams.json'), all = existsSync(book) ? JSON.parse(readFileSync(book, 'utf8')) : {};
all[name] = { from: 'KOS', keys: m.steps, rightGivenRealScreen: m.screens, rightAlone: m.live, nothingChanges: m.still, unseen: m.freshOf, unseenRight: m.fresh };
writeFileSync(book, JSON.stringify(all, null, 1) + '\n');
console.log(name, 'round', round, JSON.stringify(all[name]));
