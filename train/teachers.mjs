/**
 * What the AI should do for every key: draw, act, and offer buttons. This is only the teacher: AI-OS never runs any of it.
 *
 * Everything a screen needs to know is ON the screen, because the screen is all the AI remembers. A key gets three answers:
 *   the next screen
 *   an act: '' (wait for the person), another key the AI gives itself, or something for the storage to do, with the part of the
 *   screen it is about. When the storage is done the AI gets the act back as a key (or `none`, `bad`), and any text is typed in
 *   the buttons a person can press now
 * A teacher is { start: rows, scene(random) -> { rows, key, last }, next(grid, key, last) -> grid, act(grid, key, last) -> [act, part] }.
 * A grid is 23 rows of 80 characters. A part is [first row, first column, last row, the row with its name].
 */
import { phrase } from './phrases.mjs';

export const CURSOR = '▌';
const W = 80, H = 23;
const grid = (rows) => Array.from({ length: H }, (_, r) => [...(rows[r] ?? '').padEnd(W)].slice(0, W));
const put = (g, r, c, text, width = text.length) => { [...text.padEnd(width)].forEach((ch, i) => { if (c + i < W) g[r][c + i] = ch; }); return g; };
const find = (g, ch) => { for (let r = 0; r < H; r++) { const c = g[r].indexOf(ch); if (c >= 0) return [r, c]; } return null; };
export const LETTERS = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));
const copy = (g) => g.map((row) => [...row]);
const isPressed = (k) => isLetter(k) || ['up', 'down', 'left', 'right', 'enter', 'backspace', 'delete', 'ctrl-s'].includes(k);
const isLetter = (k) => k.length === 1 && k >= ' ' && k <= '~';
const pick = (r, a) => a[Math.floor(r() * a.length)];

const WORDS = ('the a to and of my for buy milk eggs bread call mum dad at in on is it we you not with from dentist friday monday 9:30 12 2027 $4.50 $20 '
  + 'idea: remember pick up parcel birthday party holiday list todo - * work home school garden fix car email pay rent water plants project AI-OS notes '
  + 'I think that this one could be better than before, because every screen is made by a network. What? Yes! (maybe) 50% #1 a+b=c x/y "quote" it\'s').split(' ');
/** A line of up to `max` letters, mostly words, sometimes anything at all. */
export function line(r, max) {
  let s = '';
  if (r() < 0.06) return pick(r, LETTERS).repeat(max);                                    // a key held down
  // Names of apps too: the word sudoku on a line must not make it think that sudoku is open.
  if (r() < 0.35) while (s.length < max) s += phrase(r).words + ' ';
  else if (r() < 0.1) while (s.length < max) s += (r() < 0.5 ? pick(r, sayings()) : pick(r, aboutComputer(r).split('\n'))) + ' ';      // and what it says itself
  else if (r() < 0.35) while (s.length < max) s += pick(r, LETTERS);
  else while (s.length < max) { const w = pick(r, WORDS); s += (r() < 0.1 ? w.toUpperCase() : w) + ' '; }
  return s.slice(0, max);
}
/** What stands on the pages This computer and Wifi of a real computer, with other values every time. */
export function aboutComputer(r) {
  const n = (max) => Math.floor(r() * max), some = (x, y) => (r() < 0.6 ? [x] : y ? [y] : []);
  if (r() < 0.35) return [r() < 0.2 ? 'Wifi: off' : 'Wifi is on', '', ...Array.from({ length: n(9) }, () => `${line(r, 3 + n(18)).replace(/[^A-Za-z0-9 .-]/g, '').trim() || 'Home'}${pick(r, ['', '', ' 5G', '-2G', ' Guest'])}, ${n(101)}%`)].join('\n');
  return ['This computer', '', `CPU: ${1 + n(32)} cores, ${n(101)}% busy`, `  ${pick(r, ['Intel Core i', 'AMD Ryzen ', 'Intel Celeron N', 'QEMU Virtual CPU ', 'Intel Xeon E'])}${1 + n(9)}${pick(r, ['-', ' '])}${1000 + n(9000)}${pick(r, ['', 'U', 'G7', 'X'])}${pick(r, ['', ` CPU ${n(4)}.${10 + n(89)}GHz`, ' with Radeon Graphics'])}`,
    `RAM: ${n(16000)} of ${1000 + n(32000)} MB in use`, `Wifi: ${pick(r, ['on', 'off', 'none found', 'off by its switch'])}`, `Camera: ${pick(r, ['yes', 'none found'])}`, ...some(`Battery: ${n(101)}%, ${pick(r, ['charging', 'discharging', 'full'])}`),
    `Files: ${pick(r, ['kept on the AI-OS disk', 'lost when it is turned off'])}`, '', ...(r() < 0.85 ? ['You can say wifi on, wifi off, cpu fast,', 'cpu slow, restart or turn off.', 'Do:'] : [])].join('\n');
}
const sayings = () => [...Object.values(TELLS), ...Object.values(NUMBERS).map((x) => `64${x}`), ...Object.values(DEEDS).flat(), ...Object.values(PAGES).map((x) => `Opening ${x}`), 'I cannot do that here.', 'Enter look again   Esc home', 'Look again'];
/** Lessons only: now and then a line with wide gaps and rows of signs, as in a table. The exams use line. */
export function written(r, max) {
  if (r() > 0.08) return line(r, max);
  let s = '';
  while (s.length < max) s += r() < 0.4 ? ' '.repeat(1 + Math.floor(r() * 12)) : r() < 0.5 ? pick(r, [...'-=+*#.:|_~oO@']).repeat(1 + Math.floor(r() * 30)) : pick(r, WORDS);
  return s.slice(0, max);
}
const someLetter = (r) => (r() < 0.6 ? pick(r, [...pick(r, WORDS), ' ']) : pick(r, LETTERS));

// ── notes ── text in rows 2..20, columns 2..77; you write at the end. A dot in the margin marks the next line: a cell sees only a
// few cells around it, and the dot tells the first cell of that line that it is the one Enter goes to. For the same reason going back
// over the start of a line is two keys, join and slide (os/system.mjs sends them).
const NEXT = '·';
export const PAGE = { top: 2, bottom: 20, left: 2, right: 77 };
// Another dot shows right of the cursor when it stands in the last place of a line: the next letter makes the line full.
const bell = (g) => { for (let r = PAGE.top; r < PAGE.bottom; r++) g[r][PAGE.right + 1] = g[r][PAGE.right] === CURSOR ? NEXT : ' '; return g; };
const NOTE_SAYS = { save: 'Kept.', bad: 'This page is not what is in the file, so it was not kept.' };
const notesStart = grid(['Notes', '', '  ' + CURSOR, NEXT]); put(notesStart, 22, 0, 'Ctrl-S keep it   Ctrl-Q home');
export const notes = {
  start: notesStart,
  next(g, key, last) { return bell(notes.write(g, key, last)); },
  write(g, key, last = '') {
    const at = find(g, CURSOR), { top, bottom, left, right } = PAGE;
    if (key === 'read' || key === 'open-notes') return copy(notes.start);
    if (!isLetter(key) && !['enter', 'wrap', 'backspace', 'join', 'slide', 'save', 'bad'].includes(key)) return g;
    if (key === 'enter' && last === 'wrap') return g;                    // it went on by itself already
    put(g, 21, 2, '', 70);
    if (NOTE_SAYS[key]) return put(g, 21, 2, NOTE_SAYS[key]);
    const [r, c] = at ?? [g.findIndex((row) => row[0] === NEXT) - 1, right + 1];      // no cursor: the line is full
    const mark = (row) => { if (r < bottom) g[r + 1][0] = ' '; if (row < bottom) g[row + 1][0] = NEXT; };
    if (isLetter(key) && at && !(r === bottom && c === right)) { g[r][c] = key; if (c < right) g[r][c + 1] = CURSOR; }
    else if ((key === 'enter' || key === 'wrap') && r >= top && r < bottom) { if (at) g[r][c] = ' '; g[r + 1][left] = CURSOR; mark(r + 1); }
    else if (key === 'backspace' && at && c > left) { g[r][c] = ' '; g[r][c - 1] = CURSOR; }
    else if (key === 'join' && at && r > top) { mark(r - 1); g[r][c] = ' '; g[r - 1][right] = CURSOR; }         // to the far end of the line above
    else if (key === 'slide' && at && c > left && g[r][c - 1] === ' ') { g[r][c] = ' '; g[r][c - 1] = CURSOR; }   // and back to its last letter
    return g;
  },
  scene(r) { const x = notes.page(r); bell(x.rows); return x; },
  page(r) {
    const g = grid(notesStart.map((x) => x.join(''))), wide = PAGE.right - PAGE.left + 1, row = r() < 0.12 ? PAGE.bottom : PAGE.top + Math.floor(r() * 19), edge = r();
    g[2][2] = ' '; g[3][0] = ' ';
    const empty = r() < 0.2 ? 0.95 : 0.15;                                 // some pages are nearly all empty lines
    for (let y = PAGE.top; y < row; y++) { const x = r(); if (r() > empty) put(g, y, 2, written(r, x > 0.8 ? wide : 1 + Math.floor(r() * wide))); }
    const col = edge < 0.2 ? 0 : edge < 0.27 ? 1 + Math.floor(r() * 2) : edge < 0.47 ? wide - 1 - Math.floor(r() * r() * 4) : Math.floor(r() * wide);
    put(g, row, 2, written(r, col)); g[row][2 + col] = CURSOR; if (row < PAGE.bottom) g[row + 1][0] = NEXT;
    if (r() < 0.1) put(g, 21, 2, pick(r, Object.values(NOTE_SAYS)));
    const x = r(), last = r() < 0.6 ? pick(r, LETTERS) : pick(r, ['', 'enter', 'backspace', 'join', 'slide', 'wrap', 'read', 'save', 'bad', 'none', 'check']);
    if (r() < 0.14) {                                                    // the steps that follow each other when you stop writing
      const [key, was] = pick(r, [['save', 'escape'], ['save', 'ctrl-q'], ['save', 'ctrl-s'], ['bad', 'escape'], ['bad', 'ctrl-q'], ['bad', 'ctrl-s'], ['bad', 'ready'], ['none', 'escape'], ['none', 'ctrl-q'], ['none', 'ctrl-s'], ['none', 'ready'], ['check', 'ready'], ['new', 'open-notes']]);
      return { rows: g, key, last: was };
    }
    if (r() < 0.2) {                                                     // what is not writing
      const key = pick(r, ['ctrl-s', 'escape', 'ctrl-q', 'over', 'save', 'save', 'bad', 'bad', 'none', 'ready', 'check', 'new', 'left', 'right', 'up', 'down', 'delete', 'leave']);
      return { rows: g, key, last: r() < 0.7 ? pick(r, ['escape', 'ctrl-q', 'ctrl-s', 'check', 'ready']) : last };
    }
    if (x < (col ? 0.2 : 0.3)) {                                         // a cursor with empty places before it, down to the first one
      const gap = Math.floor(r() * (r() < 0.6 ? 4 : wide));
      g[row][2 + col] = ' '; g[row][2 + Math.min(wide - 1, col + gap)] = CURSOR;
      return { rows: g, key: 'slide', last: pick(r, ['join', 'slide']) };
    }
    if (col === 0) return x < 0.45 ? { rows: g, key: 'enter', last: 'wrap' } : { rows: g, key: x < 0.75 ? pick(r, ['join', 'backspace']) : x < 0.88 ? someLetter(r) : 'enter', last };
    if (col === wide - 1 && row < PAGE.bottom && x < 0.55) { g[row][PAGE.right] = someLetter(r); return { rows: g, key: 'wrap', last: g[row][PAGE.right] }; }     // a full line goes on by itself
    return { rows: g, key: x < 0.7 ? someLetter(r) : x < 0.82 ? 'enter' : 'backspace', last };
  },
  act(g, key, last) {
    const [r, c] = find(g, CURSOR) ?? [], written = g.findIndex((row, y) => y >= PAGE.top && y <= PAGE.bottom && row.slice(2, 78).some((ch) => ch !== ' ' && ch !== CURSOR));
    const page = [PAGE.top, PAGE.left, PAGE.bottom, Math.max(written, PAGE.top)];
    if (isLetter(key)) return [c === PAGE.right && r < PAGE.bottom ? 'wrap' : ''];
    if (key === 'backspace') return [c === PAGE.left && r > PAGE.top ? 'join' : ''];
    if (key === 'join' || key === 'slide') return ['slide'];                 // until it changes nothing
    if (['ctrl-s', 'escape', 'ctrl-q'].includes(key)) return ['save', page];
    if (['save', 'bad', 'none'].includes(key)) return [last === 'escape' || last === 'ctrl-q' ? 'open-home' : ''];
    return key === 'ready' ? ['check', page] : key === 'over' ? ['open-notes'] : key === 'open-notes' ? ['new'] : [''];
  },
  press(g, r) {
    const x = r(), c = (find(g, CURSOR) ?? [])[1];
    return x < 0.02 ? pick(r, ['ctrl-s', 'up', 'delete']) : x < 0.25 ? 'backspace' : x < (c > 60 ? 0.27 : 0.32) ? 'enter' : someLetter(r);
  },
};

// ── files ── names in rows 2..20; while they are being read in there is a cursor, then a marker you move
// Every name has a dot in front, so that the marker can see from where it stands whether there is a file above or below it.
const DOT = '·';
const ASK = 'Delete this file? y yes   n no', NONE = 'No files yet. Write a note and keep it with Ctrl-S.';
const filesStart = grid(['Files', '', '    ' + CURSOR, '   ' + NEXT]);       // while names are read in, a dot marks the next line, as in notes put(filesStart, 22, 0, 'up/down   Enter open   d delete   Ctrl-Q home');
export const NAME_LEFT = 4, NAME_WIDE = 60;
export const files = {
  start: filesStart,
  next(g, key) {
    if (key === 'remove' || key === 'open-files') return copy(files.start);
    if (key === 'read') return copy(notes.start);                      // the page the file is going to be typed on
    const at = find(g, CURSOR);
    if (at) {
      const [r, c] = at;
      if (isLetter(key) && c < NAME_LEFT + NAME_WIDE) { g[r][2] = DOT; g[r][c] = key; g[r][c + 1] = CURSOR; }
      else if (key === 'enter' && r < 20) { g[r][c] = ' '; g[r + 1][NAME_LEFT] = CURSOR; g[r + 1][3] = ' '; if (r < 19) g[r + 2][3] = NEXT; }
      else if (key === 'ready') { g[r][c] = ' '; if (r < 20) g[r + 1][3] = ' '; if (g[2][NAME_LEFT] === ' ') put(g, 21, 2, NONE); else g[2][2] = '>'; }
      return g;
    }
    const r = g.findIndex((row) => row[2] === '>' || row[2] === '?');
    if (r < 0 || !isPressed(key)) return g;
    if (g[r][2] === '?') { if (key !== 'y') { g[r][2] = '>'; put(g, 21, 2, '', 70); } return g; }       // anything but yes means no
    if (key === 'd' || key === 'delete') { g[r][2] = '?'; return put(g, 21, 2, ASK); }
    if (key === 'up' && r > 2) { g[r][2] = DOT; g[r - 1][2] = '>'; }
    else if (key === 'down' && r < 20 && g[r + 1][2] === DOT) { g[r][2] = DOT; g[r + 1][2] = '>'; }
    return g;
  },
  act(g, key) {
    const r = find(g, CURSOR) ? -1 : g.findIndex((row) => row[2] === '>' || row[2] === '?'), mark = g[r]?.[2];
    if (key === 'escape' || key === 'ctrl-q') return ['open-home'];
    if (key === 'open-files' || key === 'remove') return ['list'];
    if (key === 'over') return ['open-files'];
    if (mark === '>' && key === 'enter') return ['read', [r, NAME_LEFT, r, r]];
    if (mark === '?' && key === 'y') return ['remove', [r, NAME_LEFT, r, r]];
    return [''];
  },
  scene(r) {
    if (r() < 0.06) return { rows: copy(filesStart), ...pick(r, [{ key: 'list', last: 'open-files' }, { key: 'list', last: 'remove' }, { key: 'ready', last: 'list' }, { key: pick(r, LETTERS.slice(1)), last: 'list' }]) };
    const g = copy(filesStart), last = r() < 0.4 ? pick(r, LETTERS) : pick(r, ['', 'up', 'down', 'd', 'enter', 'list', 'n']), count = Math.floor(r() * (r() < 0.35 ? 3 : 20)), name = () => line(r, 1 + Math.floor(r() * NAME_WIDE)).trim() || 'x';
    g[2][NAME_LEFT] = ' '; g[3][3] = ' ';
    for (let i = 0; i < count; i++) { g[2 + i][2] = DOT; put(g, 2 + i, NAME_LEFT, name()); }
    if (r() < 0.5 && count < 19) {                                     // still being read in
      const x = r(), y = 2 + count, len = r() < 0.15 && x < 0.55 ? 0 : x < 0.55 ? Math.floor(r() * NAME_WIDE) : 1 + Math.floor(r() * NAME_WIDE);
      if (y < 20) g[y + 1][3] = NEXT;
      if (count === 0 && x > 0.8) { g[y][NAME_LEFT] = CURSOR; return { rows: g, key: 'ready', last: 'list' }; }      // no files at all
      put(g, y, NAME_LEFT, line(r, len).trimStart().padEnd(len, 'e')); g[y][NAME_LEFT + len] = CURSOR; if (len) g[y][2] = DOT;
      return { rows: g, key: x < 0.55 ? (r() < 0.3 ? pick(r, [...'ddyynn 0123456789h']) : someLetter(r)) : x < 0.78 && count < 18 ? 'enter' : 'ready', last };
    }
    if (!count) put(g, 21, 2, NONE);
    else { const m = 2 + Math.floor(r() * count); g[m][2] = '>'; if (r() < 0.4) { g[m][2] = '?'; put(g, 21, 2, ASK); } }
    return { rows: g, key: pick(r, ['up', 'up', 'down', 'down', 'down', 'd', 'd', 'delete', 'n', 'n', 'y', 'y', 'y', 'enter', 'enter', 'enter', 'enter', 'escape', 'ctrl-q', 'over', 'none', 'ctrl-s', 'left', 'backspace', 'remove', 'read', 'read', someLetter(r)]), last };
  },
  press(g, r) { return pick(r, ['up', 'up', 'down', 'down', 'down', 'd', 'delete', 'n', 'x', 'left']); },
};

// ── home ── one line to say what you want
export const UNSURE = 'I do not have an app for that yet.';
const ASK_LEFT = 4, ASK_WIDE = 60, ASK_ROW = 4;
/** What the AI can do to the computer: what it says first, and when it is done. Two of them it asks about, because it can have read you wrong. */
export const DEEDS = {
  'turn-off': ['Turning the computer off.', 'Goodbye.', 'Turn the computer off? y yes   n no'], restart: ['Starting the computer again.', 'Back in a moment.', 'Start the computer again? y yes   n no'],
  'wifi-on': ['Turning the wifi on.', 'The wifi is on now.'], 'wifi-off': ['Turning the wifi off.', 'The wifi is off now.'],
  'cpu-fast': ['Making it faster.', 'It runs at full speed now.'], 'cpu-slow': ['Saving power.', 'It saves power now.'],
};
export const PAGES = { 'this-computer': 'This computer', wifi: 'Wifi', camera: 'Camera' }, CANNOT = 'I cannot do that here.';
const UNSEEN = 'I cannot see that here.', share = (v) => Math.round(Math.min(1, v) * 100);
/** What it answers, from what the device says (os/model.mjs, told). */
export const ANSWERS = {
  'ask-battery': ({ battery }) => (battery === undefined ? 'tell-unseen' : `say-${share(battery)}`),
  'ask-charge': ({ battery, charging }) => (battery === undefined ? 'tell-unseen' : charging ? 'tell-charging' : share(battery) < 20 ? 'tell-charge-soon' : share(battery) < 50 ? 'tell-charge-later' : 'tell-charge-not'),
  'ask-ram': ({ ramUsed }) => (ramUsed !== undefined ? `say-${share(ramUsed)}` : 'tell-unseen'),
  'ask-ram-size': ({ ram }) => (ram ? `say-${ram}` : 'tell-unseen'),
  'ask-cpu': ({ cpuBusy }) => (cpuBusy !== undefined ? `say-${share(cpuBusy)}` : 'tell-unseen'),
  'ask-cores': ({ cores }) => (cores ? `say-${cores}` : 'tell-unseen'),
  'ask-slow': ({ ramUsed, cpuBusy }) => (cpuBusy >= 0 && share(cpuBusy) >= 80 ? 'tell-cpu-high' : ramUsed >= 0 && share(ramUsed) >= 90 ? 'tell-ram-high' : cpuBusy === undefined && ramUsed === undefined ? 'tell-unseen' : 'tell-fine'),
  'ask-online': ({ online, wifi }) => (online ? 'tell-online' : wifi === false ? 'tell-no-wifi' : online === false ? 'tell-offline' : 'tell-unseen'),
};
/** How it says each of those; after say- and a number it depends on what was asked. */
export const TELLS = {
  unseen: UNSEEN, charging: 'It is charging now.', 'charge-soon': 'Yes, plug it in soon.', 'charge-later': 'Not yet, but before long.', 'charge-not': 'No, there is plenty left.',
  'cpu-high': 'The processor is very busy.', 'ram-high': 'The RAM is nearly full.', fine: 'Nothing looks wrong to me.', online: 'Yes, you are online.', offline: 'No, you are offline.', 'no-wifi': 'No, the wifi is off.',
};
export const NUMBERS = { 'ask-battery': '% of the battery is left.', 'ask-ram': '% of the RAM is in use.', 'ask-ram-size': ' GB of RAM is in this computer.', 'ask-cpu': '% of the processor is in use.', 'ask-cores': ' is the number of processor cores.' };
const telling = (key) => /^(tell|say)-/.test(key);
/** Something it says. */
const spoken = (r) => (r() < 0.5 ? pick(r, Object.values(TELLS)) : says(`say-${Math.floor(r() * 101)}`, {}, pick(r, Object.keys(NUMBERS)))[0]);
/** A made-up device. */
export function someDevice(r) {
  const maybe = (v) => (r() < 0.75 ? v : undefined), part = () => { const x = r(); return maybe((x < 0.15 ? Math.floor(r() * 10) : x < 0.18 ? 100 : Math.floor(r() * 101)) / 100); }, battery = part();
  return { dark: r() < 0.5, online: maybe(r() < 0.5), ram: maybe(1 + Math.floor(r() * 64)), cores: maybe(1 + Math.floor(r() * 32)), files: maybe(Math.floor(r() * 3)), ramUsed: part(), cpuBusy: part(), battery, charging: battery === undefined ? undefined : r() < 0.4, wifi: maybe(r() < 0.5) };
}
/**
 * What you ask for on the home screen takes the AI two or three steps. First it reads your line and decides what you mean, and that is a key it
 * gives itself: open-sudoku, ask-battery, do-wifi-off, see-camera or unsure. Then it says or does that. To a question it first looks at the
 * readings and decides on an answer, which is a key too (tell-online, say-63), and then writes it.
 */
export const means = (app) => (app === 'unsure' || ANSWERS[app] ? app : DEEDS[app] ? `do-${app}` : PAGES[app] ? `see-${app}` : `open-${app}`);
export const MEANT = ['unsure', ...Object.keys(ANSWERS), ...Object.keys(DEEDS).map((d) => `do-${d}`), ...Object.keys(PAGES).map((p) => `see-${p}`)];
/** For one of MEANT, tell-... or say-...: [what it writes, what it does next, where]. */
export function says(key, device = {}, last = '') {
  const app = key.replace(/^(do|see)-/, '');
  if (key === 'unsure') return [UNSURE, ''];
  if (ANSWERS[key]) return ['', ANSWERS[key](device)];
  if (key.startsWith('tell-')) return [TELLS[key.slice(5)], ''];
  if (key.startsWith('say-')) return [`${key.slice(4).padStart(3)}${NUMBERS[last] ?? ''}`, ''];
  if (DEEDS[app]) return DEEDS[app][2] ? [DEEDS[app][2], ''] : [DEEDS[app][0], app];
  return [`Opening ${PAGES[app]}`, ...(app === 'camera' ? ['look'] : ['read', [SAYS, 10, SAYS, SAYS]])];
}
const SAYS = 6, asked = (g) => Object.keys(DEEDS).find((d) => DEEDS[d][2] && g[SAYS].join('').trim() === DEEDS[d][2]);
export const HOME = { row: ASK_ROW, left: ASK_LEFT, wide: ASK_WIDE };
const homeStart = grid(['AI-OS', '', '  Say what you want, then press Enter.', '', '  > ' + CURSOR, '', '', '', '  You could say', '',
  '    write a shopping list', '    show my files', '    play tic tac toe', '    give me a sudoku', '    mahjong']);
put(homeStart, 22, 0, 'Enter go');
export const home = {
  start: homeStart,
  next(g, key, last, device) {
    if (key === 'open-home') return copy(home.start);
    if (key === 'go') return put(g, SAYS, 2, '', 60);
    if (MEANT.includes(key) || telling(key)) return put(g, SAYS, 2, says(key, device, last)[0], 60);
    if (key === 'read') return copy(notes.start);                      // a page of the computer itself is going to be typed on it
    if (key === 'picture') return copy(camera.start);
    if (DEEDS[key] || key === 'none') return put(g, SAYS, 2, DEEDS[key]?.[1] ?? CANNOT, 60);
    const deed = asked(g);
    if (deed && key === 'y') return put(g, SAYS, 2, DEEDS[deed][0], 60);
    if (!isLetter(key) && key !== 'backspace' && key !== 'enter') return g;
    if (isLetter(key) && g[SAYS].join('').trim()) put(g, ASK_ROW, ASK_LEFT, CURSOR, W - ASK_LEFT);      // it has answered: what you type now is the next thing you ask
    put(g, SAYS, 2, '', 60);
    if (deed && key === 'n') return g;
    const c = g[ASK_ROW].indexOf(CURSOR);
    if (c < 0) return g;
    if (isLetter(key) && c < ASK_LEFT + ASK_WIDE) { g[ASK_ROW][c] = key; g[ASK_ROW][c + 1] = CURSOR; }
    else if (key === 'backspace' && c > ASK_LEFT) { g[ASK_ROW][c] = ' '; g[ASK_ROW][c - 1] = CURSOR; }
    return g;
  },
  scene(r) {
    const g = copy(homeStart), last = r() < 0.6 ? pick(r, LETTERS) : pick(r, ['', 'backspace', 'enter', 'open-home', 'open-home']), end = r(), len = end < 0.08 ? 0 : end > 0.86 ? ASK_WIDE - Math.floor(r() * r() * 4) : Math.floor(r() * (r() < 0.5 ? 30 : ASK_WIDE + 1));
    put(g, ASK_ROW, ASK_LEFT, line(r, len)); g[ASK_ROW][ASK_LEFT + len] = CURSOR;
    const which = r(), x = r();
    if (which < 0.08) put(g, SAYS, 2, UNSURE);
    else if (which < 0.16) put(g, SAYS, 2, spoken(r));
    else if (which < 0.34) {                                            // it asks, or is at work
      const deed = pick(r, Object.keys(DEEDS)), ask = DEEDS[deed][2];
      if (ask && r() < 0.8) { put(g, SAYS, 2, ask); return { rows: g, key: pick(r, ['y', 'y', 'n', 'n', 'enter', 'backspace', 'escape', someLetter(r)]), last }; }
      put(g, SAYS, 2, DEEDS[deed][0]); return { rows: g, key: r() < 0.6 ? deed : 'none', last: ask ? 'y' : `do-${deed}` };
    } else if (which < 0.4) { put(g, SAYS, 2, `Opening ${pick(r, Object.values(PAGES))}`); return { rows: g, key: pick(r, ['none', 'read', 'picture']), last: `see-${pick(r, Object.keys(PAGES))}` }; }
    return { rows: g, key: x < 0.65 ? someLetter(r) : x < 0.83 ? 'backspace' : x < 0.93 ? 'enter' : pick(r, ['escape', 'ctrl-q', 'ctrl-s', 'over', 'up', 'down', 'left', 'right', 'delete']), last };
  },
  act(g, key, last, device) {
    if (MEANT.includes(key) || telling(key)) return says(key, device).slice(1);
    if (key === 'escape' || key === 'ctrl-q' || key === 'over') return ['open-home'];
    if (key === 'y' && asked(g)) return [asked(g)];
    return [key === 'enter' && g[ASK_ROW].slice(ASK_LEFT).some((c) => c !== ' ' && c !== CURSOR) ? 'go' : ''];
  },
  press(g, r) { const x = r(); return x < 0.78 ? someLetter(r) : x < 0.98 ? 'backspace' : pick(r, ['up', 'over', 'ctrl-s']); },
};

/** Dice that fall the same way for the same seed. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ── games ── the KOS apps draw these; how you come and go is the same for all of them
export const GAMES = ['tic-tac-toe', 'mahjong', 'sudoku'];
export function gameAct(name, key, last) {
  if (key === 'escape' || key === 'ctrl-q') return ['leave', [0, 0, 22, 0]];
  if (key === `open-${name}`) return last === 'go' ? ['resume', [0, 0, 22, 0]] : [''];
  return [key === 'leave' ? 'open-home' : key === 'over' ? `open-${name}` : ''];
}

// ── camera ── the picture itself goes into the hand of the AI (os/sight.mjs). All that stands on the screen is where it belongs: a sign that means picture
export const PICTURE = '▒', FRAME = { left: 16, top: 2, cols: 48, rows: 18 };
const cameraStart = grid(['Camera']);
for (let y = 0; y < FRAME.rows; y++) put(cameraStart, FRAME.top + y, FRAME.left, PICTURE.repeat(FRAME.cols));
put(cameraStart, 22, 0, 'Enter look again   Esc home');
export const camera = {
  start: cameraStart,
  next: (g, key) => copy(key === 'picture' ? cameraStart : g),
  act: (g, key) => [['escape', 'ctrl-q', 'over'].includes(key) ? 'open-home' : key === 'enter' ? 'look' : ''],
};

// ── buttons ── for people without a keyboard. `type` is not a button: it says that letters can be typed now
export const BUTTONS = [['', 'type'], ['Go', 'enter'], ['←', 'left'], ['↑', 'up'], ['↓', 'down'], ['→', 'right'], ...[...'123456789'].map((k) => [k, k]), ['Pick', ' '], ['Clear', '0'], ['Hint', 'h'],
  ['Keep it', 'ctrl-s'], ['New line', 'enter'], ['Open', 'enter'], ['Delete', 'd'], ['Yes', 'y'], ['No', 'n'], ['⌫', 'backspace'], ['New game', 'n'], ['New deal', 'n'], ['Start over', 'over'], ['Home', 'escape'], ['Look again', 'enter']];
const arrows = ['←', '↑', '↓', '→'], digits = [...'123456789'], SHOWN = {
  camera: ['Look again', 'Home'], home: ['', 'Go', '⌫'], notes: ['', 'Keep it', 'New line', '⌫', 'Start over', 'Home'], 'tic-tac-toe': [...digits, 'New game', 'Start over', 'Home'],
  sudoku: [...arrows, ...digits, 'Clear', 'Hint', 'Start over', 'Home'], mahjong: [...arrows, 'Pick', 'Hint', 'New deal', 'Start over', 'Home'],
};
/** The app that is on the screen after a key. */
export const appAfter = (app, key) => (key === 'read' ? 'notes' : key === 'picture' ? 'camera' : key.startsWith('open-') ? key.slice(5) : app);
/** Which of BUTTONS belong under a screen of an app. */
export function buttonsOf(app, g) {
  const mark = app === 'files' && !find(g, CURSOR) && g.find((row) => row[2] === '>' || row[2] === '?')?.[2];
  const on = app === 'home' && g && asked(g) ? ['', 'Yes', 'No'] : app !== 'files' ? SHOWN[app] : mark === '?' ? ['Yes', 'No'] : mark ? ['↑', '↓', 'Open', 'Delete', 'Home'] : ['Home'];
  return BUTTONS.map(([label]) => on.includes(label));
}
