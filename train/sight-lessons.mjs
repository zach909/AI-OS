/** What train/teach-sight.py needs to know:  node train/sight-lessons.mjs ais/ai-os.model > buttons.json */
import { readFileSync } from 'node:fs';
import { Model } from '../os/model.mjs';
import { BUTTONS, buttonsOf, DEEDS, files, FRAME, GAMES, home, PICTURE } from './teachers.mjs';

const mind = new Model(new Uint8Array(readFileSync(process.argv[2])));
const list = (mark) => files.start.map((row, y) => row.map((c, x) => (y === 2 && x === 2 ? mark : c === '▌' ? ' ' : c)));
const question = home.start.map((row, y) => (y === 6 ? [...`  ${DEEDS.restart[2]}`.padEnd(80)] : row));
const sets = [BUTTONS.map(() => false), buttonsOf('home'), buttonsOf('home', question), buttonsOf('notes'), buttonsOf('camera'), ...GAMES.map((g) => buttonsOf(g)), buttonsOf('files', files.start), buttonsOf('files', list('>')), buttonsOf('files', list('?'))];
console.log(JSON.stringify({ chars: mind.chars, buttons: BUTTONS, sets: sets.map((s) => s.map(Number)), frame: FRAME, picture: PICTURE }));
