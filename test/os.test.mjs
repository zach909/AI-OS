/** Uses AI-OS the way a person does: keys in, the screen the AI drew out. Nothing is faked but the disk. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Model } from '../os/model.mjs';
import { Storage, memoryStore } from '../os/storage.mjs';
import { System } from '../os/system.mjs';

const bytes = new Uint8Array(readFileSync(process.env.MODEL ?? new URL('../ais/ai-os.model', import.meta.url))), mind = new Model(bytes);
const files = (map) => [...map].filter(([id]) => id.startsWith('file-')).map(([, v]) => v);
async function boot(map = new Map()) {
  const os = new System({ mind, storage: new Storage(memoryStore(map)) });
  await os.start();
  const labels = () => os.buttons.map((b) => b.label).filter(Boolean).join(' ');
  return { os, map, labels, title: () => os.rows[0], page: () => { const p = os.rows.slice(2, 21).map((r) => r.slice(2).split('▌')[0].trimEnd()); while (p.length && !p.at(-1)) p.pop(); return p; }, screen: () => os.rows.join('\n'), type: async (s) => { for (const c of s) await os.key(c); }, press: async (...k) => { for (const x of k) await os.key(x); } };
}

test('the one AI draws every app, after whatever was there, and offers its buttons', async () => {
  const { type, press, title, screen, labels } = await boot(), first = {};
  const ask = { 'new note': [/^Notes$/, /Keep it/], 'my files': [/^Files$/, /Home/], 'tic tac toe': [/Tic-Tac-Toe$/, /1 2 3 .*New game/], 'play sudoku': [/Sudoku$/, /↑ .*Clear Hint/], mahjong: [/^Mahjong/, /Pick Hint New deal/] };
  for (const a in ask) for (const b in ask) for (const n of [a, b]) {
    await type(n); await press('enter'); assert.match(title(), ask[n][0]); assert.match(labels(), ask[n][1]); assert.equal(screen(), first[n] ??= screen(), n);
    await press('escape'); assert.equal(screen(), first.home ??= screen()); assert.equal(labels(), 'Go ⌫');
  }
});

test('the carrier has no rule about any app in it', () => {
  const code = ['system', 'page', 'storage'].map((n) => readFileSync(new URL(`../os/${n}.mjs`, import.meta.url), 'utf8')).join();
  assert.doesNotMatch(code, /sudoku|mahjong|tic-tac|'notes'|'files'|'home'|open-|ctrl-q'\)|join'|slide|wrap/i);
});

test('home opens what you ask for, and says so when it cannot', async () => {
  const { type, press, screen, title } = await boot();
  await type('fly me to the moon'); await press('enter');
  assert.equal(title(), 'AI-OS'); assert.match(screen(), /do not have an app for that/);
  for (let i = 0; i < 18; i++) await press('backspace');
  await type('play noughts and crosses'); assert.match(screen(), /> play noughts and crosses▌/);
  await press('enter'); assert.match(title(), /Tic-Tac-Toe/);
  await press('escape'); assert.equal(title(), 'AI-OS');
});

const LETTER = 'Shopping, Friday 9:30\n- milk (2%) & eggs\n\nBread = "brown"; ask Mum?\n' + 'a long line that has to go on to the next row because it does not fit on one row '.repeat(2).trim();
test('a note is kept, listed, opened, changed and deleted', async () => {
  const { map, type, press, screen, title, page, labels } = await boot();
  await type('write a note'); await press('enter'); assert.equal(title(), 'Notes');
  for (const l of LETTER.split('\n').entries()) { if (l[0]) await press('enter'); await type(l[1]); }
  await press('ctrl-s'); assert.match(screen(), /Kept\./);
  const kept = files(map)[0];
  assert.equal(kept.name, 'Shopping, Friday 9:30');
  assert.equal(kept.text.split('\n').slice(0, 4).join('\n'), LETTER.split('\n').slice(0, 4).join('\n'));

  await press('ctrl-q'); await type('show my files'); await press('enter');
  assert.match(screen(), /\n {2}> Shopping, Friday 9:30\n/);
  await press('enter'); assert.equal(title(), 'Notes'); assert.equal(page().join('\n'), kept.text);
  await type(' END'); await press('ctrl-s');
  assert.equal(files(map).length, 1); assert.match(files(map)[0].text, / END$/);

  await press('ctrl-q'); await type('my files'); await press('enter', 'd'); assert.match(screen(), /Delete this file\?/); assert.equal(labels(), 'Yes No');
  await press('n'); assert.equal(files(map).length, 1);
  await press('d', 'y'); assert.equal(files(map).length, 0); assert.match(screen(), /No files yet/);
});

test('backspace goes back over line starts, also over empty lines', async () => {
  const { type, press, page } = await boot();
  await type('new note'); await press('enter');
  await type('one'); await press('enter', 'enter', 'enter', 'backspace', 'backspace', 'backspace'); await type('!');
  assert.deepEqual(page(), ['one!']);
  for (let i = 0; i < 25; i++) await press('enter');
  for (let i = 0; i < 18; i++) await press('backspace');
  assert.deepEqual(page(), ['one!']);
  await press('enter'); await type('x'.repeat(80)); assert.deepEqual(page(), ['one!', 'x'.repeat(76), 'xxxx']);
  for (let i = 0; i < 81; i++) await press('backspace');
  assert.deepEqual(page(), ['one!']);
});

test('going home keeps a changed note, and starting over does not', async () => {
  const { map, type, press } = await boot(), texts = () => files(map).map((v) => v.text);
  await type('new note'); await press('enter'); await type('hello'); await press('over'); await press('ctrl-q'); assert.deepEqual(texts(), []);
  await type('new note'); await press('enter'); await type('hello'); await press('ctrl-q'); assert.deepEqual(texts(), ['hello']);
});

test('two notes with the same first line both stay, and what is taken away can still be found', async () => {
  const map = new Map(), s = new Storage(memoryStore(map));
  await s.save({ name: 'list', text: 'a' }); await s.new(); await s.save({ name: 'list', text: 'b' });
  assert.deepEqual((await s.files()).map((f) => f.name).sort(), ['list', 'list 2']);
  await s.remove({ name: 'list' }); assert.equal(files(map).length, 1); assert.equal([...map].find(([id]) => id.startsWith('removed-'))[1].text, 'a');
});

test('a line that is just full is not followed by an empty one when the note is opened again', async () => {
  const text = `${'word '.repeat(15)}x\nnext`, { type, press, page } = await boot(new Map([['file-1', { name: 'full', text, at: 1 }]]));
  await type('my files'); await press('enter', 'enter'); assert.equal(page().join('\n'), text);
});

test('a page the AI drew wrongly is never kept over the file', async () => {
  const { map, press, type, screen } = await boot(new Map([['file-1', { name: 'caf', text: 'café', at: 1 }]]));   // é is a letter it does not know
  await type('my files'); await press('enter', 'enter', 'ctrl-s');
  assert.match(screen(), /not what is in the file/); assert.equal(map.get('file-1').text, 'café');
});

test('a game goes on where it was left', async () => {
  const { type, press, screen } = await boot();
  await type('tic tac toe'); await press('enter', '5'); const was = screen(); assert.match(was, /X/); assert.match(was, /O/);
  await press('ctrl-q'); await type('tic tac toe'); await press('enter'); assert.equal(screen(), was);
  await press('over'); assert.match(screen(), /1 2 3\n {3}4 5 6/);
});

test('a damaged model is refused', () => { assert.throws(() => new Model(bytes.subarray(0, bytes.length - 5000)), /damaged/); });
