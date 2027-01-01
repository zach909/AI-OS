/** The AI runs the computer when it is asked to in words, and answers from what the computer says of itself. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Model } from '../os/model.mjs';
import { Mind, Sight } from '../os/sight.mjs';
import { System } from '../os/system.mjs';
import { memoryStore, tools } from '../os/tools.mjs';

const load = (n) => new Uint8Array(readFileSync(new URL(`../ais/${n}`, import.meta.url))), model = new Model(load('ai-os.model')), sight = new Sight(load('ai-os.sight'));
const NAMES = ['turn-off', 'restart', 'wifi-on', 'wifi-off', 'cpu-fast', 'cpu-slow'];
/** Ask for something on the home screen of a computer where everything can be done (or, with real = false, of a browser). */
async function ask(words, { device = {}, real = true, files = [] } = {}) {
  const done = [], deeds = real ? Object.fromEntries(NAMES.map((n) => [n, async () => { done.push(n); return { keys: [n] }; }])) : {};
  const os = new System({ mind: new Mind(model, sight, () => device), tools: tools(memoryStore(new Map(files.map((f, i) => [`file-${i}`, { ...f, at: i }]))), deeds) });
  await os.start(); for (const k of [...words, 'enter']) await os.key(k);
  return { os, done, says: () => os.rows[6].trim(), labels: () => os.buttons.map((b) => b.label).filter(Boolean).join(' ') };
}

test('it does what you ask of the computer', async () => {
  for (const [words, deed, says] of [['turn the wifi off', 'wifi-off', 'The wifi is off now.'], ['turn the wifi on', 'wifi-on', 'The wifi is on now.'], ['make it faster', 'cpu-fast', 'It runs at full speed now.'], ['save power', 'cpu-slow', 'It saves power now.']]) {
    const a = await ask(words); assert.deepEqual(a.done, [deed]); assert.equal(a.says(), says);
  }
});

test('it asks before it turns the computer off or starts it again', async () => {
  const a = await ask('turn off the computer'); assert.deepEqual(a.done, []); assert.match(a.says(), /^Turn the computer off\?/); assert.equal(a.labels(), 'Yes No');
  await a.os.key('n'); assert.deepEqual(a.done, []); assert.equal(a.says(), '');
  const b = await ask('restart'); await b.os.key('y'); assert.deepEqual(b.done, ['restart']);
});

test('after an answer, what you type is the next thing you ask', async () => {
  const a = await ask('am i online', { device: { online: true } }); assert.equal(a.says(), 'Yes, you are online.');
  for (const k of 'turn off the computer') await a.os.key(k);
  assert.equal(a.os.rows[4].trim(), '> turn off the computer▌'); assert.equal(a.says(), '');
  await a.os.key('enter'); assert.match(a.says(), /^Turn the computer off\?/); await a.os.key('n'); assert.equal(a.os.rows[4].trim(), '> ▌');
  for (const k of [...'turn the wifi off', 'enter']) await a.os.key(k); assert.deepEqual(a.done, ['wifi-off']);
});

test('in a browser it says that it cannot', async () => { const a = await ask('turn the wifi off', { real: false }); assert.equal(a.says(), 'I cannot do that here.'); });

test('it answers from the readings', async () => {
  for (const [words, device, says] of [
    ['do i need to charge', { battery: 0.08, charging: false }, 'Yes, plug it in soon.'], ['do i need to charge', { battery: 0.93, charging: false }, 'No, there is plenty left.'], ['do i need to charge', { battery: 0.08, charging: true }, 'It is charging now.'],
    ['how full is the battery', { battery: 0.64, charging: false }, '64% of the battery is left.'], ['why is it slow', { cpuBusy: 0.97, ramUsed: 0.3 }, 'The processor is very busy.'], ['why is it slow', { cpuBusy: 0.1, ramUsed: 0.96 }, 'The RAM is nearly full.'],
    ['am i online', { online: false, wifi: false }, 'No, the wifi is off.'], ['how full is the battery', {}, 'I cannot see that here.'],
  ]) assert.equal((await ask(words, { device })).says(), says, words);
});

test('it opens the pages of the computer from home', async () => {
  const a = await ask('how is my computer', { files: [{ name: 'This computer', text: 'CPU: 4 cores' }] }); assert.equal(a.os.rows[0], 'Notes'); assert.match(a.os.rows[2], /CPU: 4 cores/);
  const b = await ask('how is my computer'); assert.equal(b.says(), 'I cannot do that here.');
});

test('the picture of the camera goes into the AI, and the AI draws it', async () => {
  const width = 64, height = 48, shot = (light) => ({ width, height, grey: Uint8Array.from({ length: width * height }, (_, i) => (i % width < 32 ? light : 255 - light)) }), shots = [shot(20), shot(230)];
  const mind = new Mind(model, sight, () => ({ dark: true })), os = new System({ mind, tools: tools(memoryStore(), { look: async () => { mind.see(shots.shift()); return { keys: ['picture'] }; } }) });
  await os.start(); for (const k of [...'open the camera', 'enter']) await os.key(k);
  const light = (col) => { let sum = 0; for (let y = 0; y < sight.th; y++) for (let x = 0; x < sight.tw; x++) sum += os.cells[((10 * sight.th + y) * sight.WIDE + col * sight.tw + x) * 4 + 1]; return sum / sight.th / sight.tw; };
  assert.equal(os.rows[0], 'Camera'); assert.ok(light(55) > light(20) + 100, 'the right half was bright');
  await os.key('enter'); assert.ok(light(20) > light(55) + 100, 'now the left half is'); assert.equal(os.rows[0], 'Camera');
  await os.key('escape'); assert.equal(os.rows[0], 'AI-OS'); assert.ok(light(20) < 60, 'and it is gone');
  const none = await ask('open the camera'); assert.equal(none.says(), 'I cannot do that here.');
});
