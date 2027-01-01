/** The AI draws every dot itself and remembers nothing but that picture. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Model, told } from '../os/model.mjs';
import { Mind, Sight } from '../os/sight.mjs';
import { System } from '../os/system.mjs';
import { memoryStore, tools } from '../os/tools.mjs';

const load = (n) => new Uint8Array(readFileSync(new URL(`../ais/${n}`, import.meta.url))), model = new Model(load('ai-os.model')), sight = new Sight(load('ai-os.sight'));
let device = { online: true, ram: 8, cores: 4, files: 1 };
const lines = (picture) => { const k = sight.read(picture); return Array.from({ length: sight.rows }, (_, y) => Array.from(k.subarray(y * sight.cols, (y + 1) * sight.cols), (i) => sight.chars[i]).join('').trimEnd()); };
async function boot(map = new Map()) {
  const mind = new Mind(model, sight, () => device), os = new System({ mind, tools: tools(memoryStore(map)) }); await os.start();
  const tap = async (label) => { const l = lines(os.cells), y = l.findIndex((s, i) => i >= sight.screen && s.includes(label)); assert.ok(y > 0, `${label} is not on the picture`); const key = mind.touch(os.cells, (l[y].indexOf(label) + 0.5) * sight.tw, (y + 0.5) * sight.th); await os.key(key); return key; };
  return { os, mind, map, tap, type: async (s) => { for (const c of s) await os.key(c); } };
}

test('it reads back every letter it draws, by day and by night', () => {
  for (const dark of [false, true]) for (let shift = 0; shift < 4; shift++) {
    const cells = Uint8Array.from({ length: sight.cols * sight.screen }, (_, i) => (i * 31 + shift * 13) % model.chars.length), picture = sight.draw(null, cells, model.buttons.map(() => 0), told({ dark }));
    assert.deepEqual(sight.read(picture).slice(0, cells.length), cells);
  }
});

test('a note is written, kept, opened and deleted with only the picture as memory, by tapping what it drew', async () => {
  const { os, map, tap, type } = await boot(), kept = () => [...map].filter(([id]) => id.startsWith('file-')).map(([, v]) => v.text);
  await type('write a note'); await tap('Go'); await type('Milk & eggs'); await tap('New line'); await type('bread'); await tap('Keep it');
  assert.deepEqual(kept(), ['Milk & eggs\nbread']); await tap('Home'); await type('my files'); await tap('Go'); await tap('Open'); assert.match(os.rows[3], /bread/);
  await tap('Home'); await type('my files'); await tap('Go'); await tap('Delete'); assert.equal(await tap('Yes'), 'y'); assert.deepEqual(kept(), []);
});

test('it is told about the device and shows it', async () => {
  const { os, mind } = await boot(); assert.equal(lines(os.cells).at(-1), 'online   RAM  8 GB       CPU  4 cores                     files: this browser');
  const had = device; device = { online: false, wifi: false, cores: 16, cpuBusy: 0.07, ram: 8, ramUsed: 0.95, battery: 0.12, charging: false }; const off = mind.again(os.cells); device = had;
  assert.deepEqual(lines(off).slice(-2), ['Battery is low: plug it in    RAM is nearly full    Wifi is off', 'offline  RAM  8 GB  95%  CPU 16 cores  7%  battery  12%']);
  assert.deepEqual(mind.toRows(off), os.rows);
});

test('a tap beside the buttons means nothing', async () => { const { os, mind } = await boot(); assert.equal(mind.touch(os.cells, 600, 250), ''); assert.equal(mind.touch(os.cells, 900, 620), ''); });
