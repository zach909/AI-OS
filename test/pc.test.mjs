/** AI-OS on a computer of its own, without the computer: the pages about the machine, what is done with what is written there, and the files. */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { test } from 'node:test';
import { Glass } from '../pc/glass.mjs';
import { device, facts, folderStore, machineTools, networks } from '../pc/machine.mjs';
import { Model } from '../os/model.mjs';
import { Mind, Sight } from '../os/sight.mjs';
import { System } from '../os/system.mjs';
import { memoryStore } from '../os/tools.mjs';

const weights = (name) => new Uint8Array(readFileSync(new URL(`../ais/${name}`, import.meta.url))), mind = new Mind(new Model(weights('ai-os.model')), new Sight(weights('ai-os.sight')), () => ({ dark: true, ...device() }));
const PAGE = 'This computer\n\nCPU: 4 cores, 23% busy\n  Intel Core i5-8250U CPU 1.60GHz\nRAM: 1532 of 7842 MB in use\nWifi: on\nCamera: yes\nBattery: 81%, charging\nFiles: kept on the AI-OS disk\n\nYou can say wifi on, wifi off, cpu fast,\ncpu slow, restart or turn off.\nDo:';
const AIR = 'Wifi is on\n\nHomeNet, 90%\nCafe Guest 5G, 58%\nDIRECT-86-HP OfficeJet 38, 30%';
const shot = { width: 640, height: 480, grey: Uint8Array.from({ length: 640 * 480 }, (_, i) => { const x = i % 640 - 320, y = Math.floor(i / 640) - 240; return Math.max(20, 235 - Math.hypot(x, y) / 1.6); }) };

async function boot(change = {}) {
  const map = new Map(), done = [], looks = [], deed = (name) => () => { done.push(name); return true; };
  const tools = machineTools(memoryStore(map), { tell: async () => PAGE, air: async () => AIR, look: async () => { looks.push(1); return shot; }, deeds: { 'wifi-off': deed('wifi off'), 'turn-off': deed('turn off'), 'cpu-slow': () => false }, ...change });
  const os = new System({ mind, tools }); await os.start();
  const press = async (...keys) => { for (const k of keys) await os.key(k); }, type = (text) => press(...text);
  return { os, map, done, looks, press, type, screen: () => os.rows.join('\n'), page: () => os.rows.slice(2, 21).map((r) => r.slice(2).split('▌')[0].trimEnd()).join('\n').trimEnd(), files: async () => { await type('my files'); await press('enter'); } };
}

test('RAM, CPU and wifi go into the AI, and what is written under them is done', async () => {
  const { os, map, done, looks, press, type, screen, page, files } = await boot();
  await files(); assert.match(screen(), /> This computer\n[ ·]+Wifi\n/);
  await press('enter'); assert.equal(page(), PAGE); assert.equal(os.open.drawn, true);
  await type(' WiFi off'); await press('ctrl-s'); assert.match(screen(), /Kept\./); assert.deepEqual(done, ['wifi off']);
  await press('ctrl-s', 'ctrl-q'); assert.equal(os.rows[0], 'AI-OS'); assert.deepEqual(done, ['wifi off'], 'only once');
  await files(); await press('enter'); assert.equal(page(), PAGE, 'the page is read anew');
  await press('ctrl-q'); assert.deepEqual([map.size, looks.length], [0, 0], 'nothing was written, and the camera was never on');
});

test('the wifi around goes into the AI', async () => {
  const { os, press, type, screen, page, files } = await boot();
  await files(); await press('down', 'enter'); assert.equal(page(), AIR); await type(' wifi off'); await press('ctrl-s'); assert.match(screen(), /not kept/);
  await press('ctrl-q'); assert.equal(os.rows[0], 'AI-OS');
});

test('it does nothing it does not know, and says so', async () => {
  for (const words of [' make tea', ' wifi off now', ' cpu slow']) {
    const { os, done, press, type, screen, files } = await boot();
    await files(); await press('enter'); await type(words); await press('ctrl-s');
    assert.match(screen(), /not kept/, words); assert.deepEqual(done, []);
    await press('ctrl-q'); await press('ctrl-q'); assert.equal(os.rows[0], 'AI-OS', words);
  }
});

test('the camera takes one picture when the AI asks for it, and the AI draws it', async () => {
  const { os, looks, map, press, type, screen } = await boot({ see: (s) => mind.see(s) });
  await type('open the camera'); assert.equal(looks.length, 0); await press('enter'); assert.equal(os.rows[0], 'Camera'); assert.equal(looks.length, 1);
  const light = (col, row) => { let sum = 0; for (let y = 0; y < 24; y++) for (let x = 0; x < 12; x++) sum += os.cells[((row * 24 + y) * 960 + col * 12 + x) * 4 + 1]; return sum / 288; };
  assert.ok(light(40, 11) > light(18, 3) + 60, 'the lamp in the middle is brighter than the corner');
  await press('enter'); assert.equal(looks.length, 2); await press('escape'); assert.equal(os.rows[0], 'AI-OS'); assert.equal(map.size, 0);
  const none = await boot({ look: async () => null }); await none.type('open the camera'); await none.press('enter'); assert.match(none.screen(), /I cannot do that here/); assert.match(screen(), /AI-OS/);
});

test('asked from home, the AI does it to the computer, and opens its pages', async () => {
  const { done, page, press, type, screen } = await boot();
  await type('turn the wifi off'); await press('enter'); assert.deepEqual(done, ['wifi off']); await press('escape');
  await type('save power'); await press('enter'); assert.match(screen(), /I cannot do that here/); await press('escape');
  await type('turn off the computer'); await press('enter'); assert.deepEqual(done, ['wifi off']); await press('y'); assert.deepEqual(done, ['wifi off', 'turn off']); await press('escape');
  await type('how is my computer'); await press('enter'); assert.equal(page(), PAGE); await press('ctrl-q');
  await type('what wifi is there'); await press('enter'); assert.equal(page(), AIR);
});

test('the pages cannot be deleted, and notes work as before', async () => {
  const { map, press, type, screen, files } = await boot();
  await type('new note'); await press('enter'); await type('Milk'); await press('ctrl-q');
  assert.equal([...map.values()][0].text, 'Milk');
  await files(); await press('d', 'y'); await press('ctrl-q'); await files(); assert.match(screen(), /This computer\n[ ·]+Wifi\n[ ·]+Milk/); assert.equal(map.size, 1);
});

test('the AI can do things to the computer by name, and is told the computer with every key', async () => {
  const done = [], use = machineTools(memoryStore(), { deeds: { 'turn-off': () => done.push(1), 'cpu-slow': () => false } });
  assert.deepEqual([await use['turn-off']({}), await use['cpu-slow']({}), done.length], [{ keys: ['turn-off'] }, { keys: ['none'] }, 1]);
  device(); await new Promise((r) => setTimeout(r, 1100));
  const { online, ram, cores, ramUsed, cpuBusy } = device(); assert.equal(typeof online, 'boolean'); assert.ok(ram > 0 && cores > 0 && ramUsed > 0 && ramUsed < 1 && cpuBusy >= 0 && cpuBusy <= 1);
  const a = device(), hog = Buffer.alloc(1 << 26, 1); for (let i = 0; i < 3e7; i++) hog[i & 1023]++; assert.deepEqual(device(), a, 'steady while somebody types');
});

test('files are whole files in a folder', async () => {
  const folder = `${mkdtempSync(`${tmpdir()}/ai-os-`)}/kept`, store = folderStore(folder);
  await store.set('file-1', { name: 'a', text: 'b' }); await store.set('file-2', { name: 'c', text: '' }); await store.remove('file-2');
  writeFileSync(`${folder}/file-3.json.new`, '{"half'); writeFileSync(`${folder}/file-4.json`, '{"torn');
  assert.deepEqual(await folderStore(folder).all(), [{ id: 'file-1', value: { name: 'a', text: 'b' } }]);
  assert.equal(await store.get('nothing'), null); await assert.rejects(store.set('../out', {}), /not a file name/); assert.equal(readdirSync(folder).length, 3);
});

test('wifi names are put in plain letters, each once, strongest first', () => {
  const net = (signal, name) => `BSS 02:00:00:00:01:00(on wlan0)\n\tsignal: ${signal}.00 dBm\n\tSSID: ${name}\n`;
  assert.deepEqual(networks(net(-71, 'Cafe') + net(-30, 'Caf\\xc3\\xa9  [5G]*') + net(-55, 'Cafe') + net(-20, '') + net(-20, '~~~')), [{ name: 'Caf 5G', signal: 100 }, { name: 'Cafe', signal: 90 }]);
});

test('the real facts of this computer fit on a page', async () => { const page = await facts({ where: 'kept on the AI-OS disk' }); assert.match(page, /CPU: \d+ cores, \d+% busy\n.*\nRAM: \d+ of \d+ MB in use\nWifi: /); assert.ok(page.split('\n').length <= 19); assert.ok(page.split('\n').every((l) => l.length < 78)); });

test('the glass shows the picture of the AI as it is, in the colours of the screen, and says which dot is under the mouse', () => {
  const wide = 8, high = 6, picture = new Uint8ClampedArray(wide * high * 4).fill(255), dot = (x, y, r, g, b) => picture.set([r, g, b, 255], (y * wide + x) * 4);
  for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) dot(x, y, 16, 24, 32);
  dot(3, 2, 200, 100, 48);
  for (const [bits, shifts, ink, back] of [[32, [16, 8, 0], 0xc86430, 0x101820], [16, [11, 5, 0], (200 >> 3) << 11 | (100 >> 2) << 5 | 48 >> 3, (16 >> 3) << 11 | (24 >> 2) << 5 | 32 >> 3]]) for (const scale of [1, 3]) {
    const path = `${mkdtempSync(`${tmpdir()}/glass-`)}/fb`, width = wide * scale + 2 * (scale > 1), height = high * scale, stride = width * bits / 8 + 16; writeFileSync(path, '');
    const glass = new Glass({ width, height, stride, bits, shifts }, wide, high, path), at = (x, y) => readFileSync(path).readUIntLE(y * stride + x * bits / 8, bits / 8), X = glass.left + 3 * scale + (scale >> 1), Y = 2 * scale + (scale >> 1);
    glass.show(picture); assert.equal(at(X, Y), ink); assert.equal(at(0, 0), back); assert.equal(readFileSync(path).length, stride * height);
    glass.point(X, Y); assert.deepEqual(glass.under, [3, 2]); assert.equal(at(X, Y), 0);
    dot(3, 2, 16, 24, 32); glass.show(picture); glass.point(0, 0); assert.equal(at(X, Y), back); dot(3, 2, 200, 100, 48);
    if (scale > 1) assert.equal(glass.under, null);
  }
});
