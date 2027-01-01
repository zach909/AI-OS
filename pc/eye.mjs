/** For try.py: has the AI read a photo of the pretend PC's screen. A line with a .ppm file goes in, the lines on that screen come out, as JSON. */
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { Sight } from '../os/sight.mjs';

const sight = new Sight(new Uint8Array(readFileSync(new URL('../ais/ai-os.sight', import.meta.url)))), { WIDE, HIGH, cols, rows } = sight;
createInterface({ input: process.stdin }).on('line', (path) => {
  const file = readFileSync(path), [all, wide, high] = /^P6\s+(\d+)\s+(\d+)\s+255\s/.exec(file.subarray(0, 40).toString('latin1')), w = Number(wide), h = Number(high);
  const left = (w - WIDE) >> 1, top = (h - HIGH) >> 1;
  if (left < 0 || top < 0) return console.log('[]');                    // not the picture of the AI yet, or too small to read dot by dot
  const picture = new Uint8ClampedArray(WIDE * HIGH * 4).fill(255);
  for (let y = 0; y < HIGH; y++) for (let x = 0; x < WIDE; x++) for (let k = 0; k < 3; k++) picture[(y * WIDE + x) * 4 + k] = file[all.length + ((y + top) * w + x + left) * 3 + k];
  const known = sight.read(picture);
  console.log(JSON.stringify(Array.from({ length: rows }, (_, y) => Array.from({ length: cols }, (_, x) => sight.chars[known[y * cols + x]] ?? '?').join(''))));
});
