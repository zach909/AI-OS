/** Makes os/places.mjs from os/places.c with clang. */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const os = fileURLToPath(new URL('../os/', import.meta.url)), wasm = join(mkdtempSync(join(tmpdir(), 'places-')), 'places.wasm');
execFileSync('clang', ['--target=wasm32', '-O3', '-msimd128', '-nostdlib', '-Wl,--no-entry', '-Wl,--import-memory', '-Wl,--strip-all', '-o', wasm, join(os, 'places.c')], { stdio: 'inherit' });
writeFileSync(join(os, 'places.mjs'), `/** Made from places.c by train/make-places.mjs. */\nexport const PLACES = '${readFileSync(wasm).toString('base64')}';\n`);
