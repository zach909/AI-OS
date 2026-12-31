/** Uses AI-OS the way a person does: keys in, the screen the AI drew out. Nothing is faked but the disk. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { APPS } from '../os/apps.mjs';
import { Model } from '../os/model.mjs';
import { Storage, memoryStore } from '../os/storage.mjs';
import { System } from '../os/system.mjs';

const bytes = new Uint8Array(readFileSync(process.env.MODEL ?? new URL('../ais/ai-os.model', import.meta.url))), model = new Model(bytes);
async function boot(map = new Map()) {
  const os = new System({ model, storage: new Storage(memoryStore(map)) });
  await os.start();
  return { os, map, screen: () => os.rows.join('\n'), type: async (s) => { for (const c of s) await os.key(c); }, press: async (...k) => { for (const x of k) await os.key(x); } };
}

test('the one AI draws every app, from whatever screen was there', async () => {
  const { os, screen } = await boot(), first = {};
  const title = { home: /^AI-OS\n/, notes: /^Notes\n/, files: /^Files\n/, 'tic-tac-toe': /^.*Tic-Tac-Toe/, sudoku: /^.*Sudoku/, mahjong: /^Mahjong/ };
  for (const a of Object.keys(APPS)) for (const b of Object.keys(APPS)) for (const n of [a, b]) {
    await os.do(() => os.open(n, false)); assert.match(screen(), title[n]); assert.equal(screen(), first[n] ??= screen(), n);
  }
});

test('home opens what you ask for, and says so when it cannot', async () => {
  const { os, type, press, screen } = await boot();
  await type('fly me to the moon'); await press('enter');
  assert.equal(os.name, 'home'); assert.match(screen(), /do not have an app for that/);
  for (let i = 0; i < 18; i++) await press('backspace');
  await type('play noughts and crosses'); assert.match(screen(), /> play noughts and crosses▌/);
  await press('enter'); assert.equal(os.name, 'tic-tac-toe');
  await press('escape'); assert.equal(os.name, 'home');
});

const LETTER = 'Shopping, Friday 9:30\n- milk (2%) & eggs\n\nBread = "brown"; ask Mum?\n' + 'a long line that has to go on to the next row because it does not fit on one row '.repeat(2).trim();
test('a note is kept, listed, opened, changed and deleted', async () => {
  const { os, map, type, press, screen } = await boot();
  await type('write a note'); await press('enter'); assert.equal(os.name, 'notes');
  for (const l of LETTER.split('\n').entries()) { if (l[0]) await press('enter'); await type(l[1]); }
  await press('ctrl-s'); assert.match(screen(), /Kept\./);
  const kept = [...map.values()].find((v) => v.text);
  assert.equal(kept.name, 'Shopping, Friday 9:30');
  assert.equal(kept.text.split('\n').slice(0, 4).join('\n'), LETTER.split('\n').slice(0, 4).join('\n'));

  await press('ctrl-q'); await type('show my files'); await press('enter');
  assert.match(screen(), /\n {2}> Shopping, Friday 9:30\n/);
  await press('enter'); assert.equal(os.name, 'notes'); assert.equal(os.spoiled, false); assert.equal(os.page().join('\n'), kept.text);
  await type(' END'); await press('ctrl-s');
  assert.equal([...map.values()].filter((v) => v.text).length, 1); assert.match([...map.values()].find((v) => v.text).text, / END$/);

  await press('ctrl-q'); await type('my files'); await press('enter', 'd'); assert.match(screen(), /Delete this file\?/);
  await press('n'); assert.equal([...map.values()].filter((v) => v.text).length, 1);
  await press('d', 'y'); assert.equal([...map.values()].filter((v) => v.text).length, 0); assert.match(screen(), /No files yet/);
});

test('backspace goes back over line starts, also over empty lines', async () => {
  const { os, type, press } = await boot();
  await type('new note'); await press('enter');
  await type('one'); await press('enter', 'enter', 'enter', 'backspace', 'backspace', 'backspace'); await type('!');
  assert.deepEqual(os.page(), ['one!']);
  for (let i = 0; i < 25; i++) await press('enter');
  for (let i = 0; i < 18; i++) await press('backspace');
  assert.deepEqual(os.page(), ['one!']);
  await press('enter'); await type('x'.repeat(80)); assert.deepEqual(os.page(), ['one!', 'x'.repeat(76), 'xxxx']);
  for (let i = 0; i < 81; i++) await press('backspace');
  assert.deepEqual(os.page(), ['one!']);
});

test('going home keeps a changed note, and starting over does not', async () => {
  const { os, map, type, press } = await boot(), texts = () => [...map.values()].map((v) => v.text).filter(Boolean);
  await type('new note'); await press('enter'); await type('hello'); await os.over(); await press('ctrl-q'); assert.deepEqual(texts(), []);
  await type('new note'); await press('enter'); await type('hello'); await press('ctrl-q'); assert.deepEqual(texts(), ['hello']);
});

test('two notes with the same first line both stay', async () => {
  const s = new Storage(memoryStore());
  await s.keep({ name: 'list', text: 'a' }); const b = await s.keep({ name: 'list', text: 'b' });
  assert.equal(b.name, 'list 2'); assert.equal((await s.files()).length, 2);
});

test('a page the AI drew wrongly is never kept over the file', async () => {
  const { os, map, press, type } = await boot(new Map([['file-1', { name: 'caf', text: 'café', at: 1 }]]));   // é is a letter it does not know
  await type('my files'); await press('enter', 'enter', 'ctrl-s');
  assert.equal(os.spoiled, true); assert.equal(map.get('file-1').text, 'café');
});

test('a game goes on where it was left', async () => {
  const { os, type, press, screen } = await boot();
  await type('tic tac toe'); await press('enter', '5'); const was = screen(); assert.match(was, /X/); assert.match(was, /O/);
  await press('ctrl-q'); await type('tic tac toe'); await press('enter'); assert.equal(screen(), was);
  await os.over(); assert.match(screen(), /1 2 3\n {3}4 5 6/);
});

test('a damaged model is refused', () => { assert.throws(() => new Model(bytes.subarray(0, bytes.length - 5000)), /damaged/); });
