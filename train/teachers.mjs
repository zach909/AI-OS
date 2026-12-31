/**
 * AI-OS's own three screens: home, notes and files. KOS has no app that fits, so a small program shows the network what each
 * key should do. The program is only the teacher: AI-OS never runs it, the network it taught draws every screen.
 *
 * Everything a screen needs to know is ON the screen, because the screen is all a network remembers.
 * A teacher is { start: rows, scene(random) -> { rows, key }, next(grid, key) -> grid, press(grid, random) -> key }: a scene is one
 * lesson, press is a key that can come next on that screen (for the exam).  A grid is 23 rows of 80 characters.
 */
import { phrase } from './phrases.mjs';

export const CURSOR = '▌';
const W = 80, H = 23;
const grid = (rows) => Array.from({ length: H }, (_, r) => [...(rows[r] ?? '').padEnd(W)].slice(0, W));
const put = (g, r, c, text, width = text.length) => { [...text.padEnd(width)].forEach((ch, i) => { if (c + i < W) g[r][c + i] = ch; }); return g; };
const find = (g, ch) => { for (let r = 0; r < H; r++) { const c = g[r].indexOf(ch); if (c >= 0) return [r, c]; } return null; };
export const LETTERS = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));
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
  else if (r() < 0.35) while (s.length < max) s += pick(r, LETTERS);
  else while (s.length < max) { const w = pick(r, WORDS); s += (r() < 0.1 ? w.toUpperCase() : w) + ' '; }
  return s.slice(0, max);
}
const someLetter = (r) => (r() < 0.6 ? pick(r, [...pick(r, WORDS), ' ']) : pick(r, LETTERS));

// ── notes ── text in rows 2..20, columns 2..77; you write at the end. A dot in the margin marks the next line: a cell sees only a
// few cells around it, and the dot tells the first cell of that line that it is the one Enter goes to. For the same reason going back
// over the start of a line is two keys, join and slide (os/system.mjs sends them).
const NEXT = '·';
export const PAGE = { top: 2, bottom: 20, left: 2, right: 77 };
const NOTE_SAYS = { kept: 'Kept.', bad: 'This page is not what is in the file, so it was not kept.' };
const notesStart = grid(['Notes', '', '  ' + CURSOR, NEXT]); put(notesStart, 22, 0, 'Ctrl-S keep it   Ctrl-Q home');
export const notes = {
  hidden: 96, little: 64, start: notesStart,
  next(g, key) {
    const at = find(g, CURSOR), { top, bottom, left, right } = PAGE;
    put(g, 21, 2, '', 70);
    if (NOTE_SAYS[key]) return put(g, 21, 2, NOTE_SAYS[key]);
    const [r, c] = at ?? [g.findIndex((row) => row[0] === NEXT) - 1, right + 1];      // no cursor: the line is full
    const mark = (row) => { if (r < bottom) g[r + 1][0] = ' '; if (row < bottom) g[row + 1][0] = NEXT; };
    if (isLetter(key) && at && !(r === bottom && c === right)) { g[r][c] = key; if (c < right) g[r][c + 1] = CURSOR; }
    else if (key === 'enter' && r >= top && r < bottom) { if (at) g[r][c] = ' '; g[r + 1][left] = CURSOR; mark(r + 1); }
    else if (key === 'backspace' && at && c > left) { g[r][c] = ' '; g[r][c - 1] = CURSOR; }
    else if (key === 'join' && at && r > top) { mark(r - 1); g[r][c] = ' '; g[r - 1][right] = CURSOR; }         // to the far end of the line above
    else if (key === 'slide' && at && c > left && g[r][c - 1] === ' ') { g[r][c] = ' '; g[r][c - 1] = CURSOR; }   // and back to its last letter
    return g;
  },
  scene(r) {
    const g = grid(notesStart.map((x) => x.join(''))), wide = PAGE.right - PAGE.left + 1, row = PAGE.top + Math.floor(r() * 19), edge = r();
    g[2][2] = ' '; g[3][0] = ' ';
    const empty = r() < 0.2 ? 0.95 : 0.15;                                 // some pages are nearly all empty lines
    for (let y = PAGE.top; y < row; y++) { const x = r(); if (r() > empty) put(g, y, 2, line(r, x > 0.8 ? wide : 1 + Math.floor(r() * wide))); }
    const col = edge < 0.22 ? 0 : edge < 0.32 ? wide - 1 - Math.floor(r() * 2) : Math.floor(r() * wide);
    put(g, row, 2, line(r, col)); g[row][2 + col] = CURSOR; if (row < PAGE.bottom) g[row + 1][0] = NEXT;
    if (r() < 0.1) put(g, 21, 2, pick(r, Object.values(NOTE_SAYS)));
    const x = r();
    if (x < (col ? 0.2 : 0.3)) {                                         // a cursor with empty places before it, down to the first one
      const gap = Math.floor(r() * (r() < 0.6 ? 4 : wide));
      g[row][2 + col] = ' '; g[row][2 + Math.min(wide - 1, col + gap)] = CURSOR;
      return { rows: g, key: 'slide' };
    }
    if (col === 0) return { rows: g, key: x < 0.7 && row > PAGE.top ? 'join' : x < 0.85 || row === PAGE.bottom ? someLetter(r) : 'enter' };
    if (col === wide - 1 && row < PAGE.bottom && x < 0.5) { g[row][PAGE.right] = 'e'; return { rows: g, key: 'enter' }; }     // a full line goes on by itself
    return { rows: g, key: x < 0.62 ? someLetter(r) : x < 0.77 && row < PAGE.bottom ? 'enter' : x < 0.96 ? 'backspace' : pick(r, Object.keys(NOTE_SAYS)) };
  },
  press(g, r) {
    const [row, c] = find(g, CURSOR) ?? [], x = r();
    if (row === undefined) return 'enter';
    if (c > PAGE.left && g[row][c - 1] === ' ' && (c === PAGE.right || g[row][c - 2] === ' ')) return 'slide';
    if (x < 0.02) return pick(r, Object.keys(NOTE_SAYS));
    if (x < 0.25) return c > PAGE.left ? 'backspace' : row > PAGE.top ? 'join' : 'a';
    return x < 0.32 && row < PAGE.bottom ? 'enter' : someLetter(r);
  },
};

// ── files ── names in rows 2..20; while they are being read in there is a cursor, then a marker you move
// Every name has a dot in front, so that the marker can see from where it stands whether there is a file above or below it.
const DOT = '·';
const ASK = 'Delete this file? y yes   n no', NONE = 'No files yet. Write a note and keep it with Ctrl-S.';
const filesStart = grid(['Files', '', '    ' + CURSOR]); put(filesStart, 22, 0, 'up/down   Enter open   d delete   Ctrl-Q home');
export const NAME_LEFT = 4, NAME_WIDE = 60;
export const files = {
  hidden: 64, little: 64, start: filesStart,
  next(g, key) {
    const at = find(g, CURSOR);
    if (at) {
      const [r, c] = at;
      if (isLetter(key) && c < NAME_LEFT + NAME_WIDE) { g[r][2] = DOT; g[r][c] = key; g[r][c + 1] = CURSOR; }
      else if (key === 'enter' && r < 20) { g[r][c] = ' '; g[r + 1][NAME_LEFT] = CURSOR; }
      else if (key === 'ready') { g[r][c] = ' '; if (g[2][NAME_LEFT] === ' ') put(g, 21, 2, NONE); else g[2][2] = '>'; }
      return g;
    }
    let r = 2; while (r < 21 && g[r][2] !== '>' && g[r][2] !== '?') r++;
    if (r === 21) return g;
    if (key === 'delete') { g[r][2] = '?'; return put(g, 21, 2, ASK); }
    put(g, 21, 2, '', 70);
    if (g[r][2] === '?') { g[r][2] = '>'; return g; }                 // yes is carried out by the storage; anything else means no
    if (key === 'up' && r > 2) { g[r][2] = DOT; g[r - 1][2] = '>'; }
    else if (key === 'down' && r < 20 && g[r + 1][2] === DOT) { g[r][2] = DOT; g[r + 1][2] = '>'; }
    return g;
  },
  scene(r) {
    const g = grid(filesStart.map((x) => x.join(''))), count = Math.floor(r() * 20), name = () => line(r, 1 + Math.floor(r() * NAME_WIDE)).trim() || 'x';
    g[2][NAME_LEFT] = ' ';
    for (let i = 0; i < count; i++) { g[2 + i][2] = DOT; put(g, 2 + i, NAME_LEFT, name()); }
    if (r() < 0.55 && count < 19) {                                     // still being read in
      const x = r(), len = x < 0.6 ? Math.floor(r() * NAME_WIDE) : 1 + Math.floor(r() * NAME_WIDE), y = 2 + count;
      if (count === 0 && x > 0.95) { g[y][NAME_LEFT] = CURSOR; return { rows: g, key: 'ready' }; }      // no files at all
      put(g, y, NAME_LEFT, line(r, len).trimStart().padEnd(len, 'e')); g[y][NAME_LEFT + len] = CURSOR; if (len) g[y][2] = DOT;
      return { rows: g, key: x < 0.6 ? someLetter(r) : x < 0.8 && count < 18 ? 'enter' : 'ready' };
    }
    if (!count) put(g, 21, 2, NONE);
    else { const m = 2 + Math.floor(r() * count); g[m][2] = '>'; if (r() < 0.4) { g[m][2] = '?'; put(g, 21, 2, ASK); } }
    return { rows: g, key: pick(r, ['up', 'up', 'down', 'down', 'down', 'delete', 'delete', 'no']) };
  },
  press(g, r) {
    const [row, c] = find(g, CURSOR) ?? [], x = r();
    if (row === undefined) return pick(r, ['up', 'up', 'down', 'down', 'down', 'delete', 'no']);
    if (c > NAME_LEFT && (x < 0.1 || c === NAME_LEFT + NAME_WIDE)) return row < 20 && r() < 0.8 ? 'enter' : 'ready';
    return c === NAME_LEFT ? pick(r, LETTERS.slice(1)) : someLetter(r);
  },
};

// ── home ── one line to say what you want
export const UNSURE = 'I do not have an app for that yet.', OPENING = (name) => `Opening ${name}.`;
const ASK_LEFT = 4, ASK_WIDE = 60, ASK_ROW = 4;
export const HOME = { row: ASK_ROW, left: ASK_LEFT, wide: ASK_WIDE };
const homeStart = grid(['AI-OS', '', '  Say what you want, then press Enter.', '', '  > ' + CURSOR, '', '', '', '  You could say', '',
  '    write a shopping list', '    show my files', '    play tic tac toe', '    give me a sudoku', '    mahjong']);
put(homeStart, 22, 0, 'Enter go');
export const home = {
  hidden: 64, start: homeStart,
  next(g, key) {
    put(g, 6, 2, '', 60);
    if (key === 'unsure') return put(g, 6, 2, UNSURE);
    const c = g[ASK_ROW].indexOf(CURSOR);
    if (c < 0) return g;
    if (isLetter(key) && c < ASK_LEFT + ASK_WIDE) { g[ASK_ROW][c] = key; g[ASK_ROW][c + 1] = CURSOR; }
    else if (key === 'backspace' && c > ASK_LEFT) { g[ASK_ROW][c] = ' '; g[ASK_ROW][c - 1] = CURSOR; }
    return g;
  },
  scene(r) {
    const g = grid(homeStart.map((x) => x.join(''))), end = r(), len = end < 0.08 ? 0 : end > 0.86 ? ASK_WIDE - Math.floor(r() * r() * 4) : Math.floor(r() * (r() < 0.5 ? 30 : ASK_WIDE + 1));
    put(g, ASK_ROW, ASK_LEFT, line(r, len)); g[ASK_ROW][ASK_LEFT + len] = CURSOR;
    if (r() < 0.15) put(g, 6, 2, UNSURE);
    const x = r();
    return { rows: g, key: x < 0.68 ? someLetter(r) : x < 0.88 ? 'backspace' : x < 0.94 ? 'enter' : 'unsure' };
  },
  press(g, r) { return home.scene(r).key; },
};

/** Dice that fall the same way for the same seed. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
