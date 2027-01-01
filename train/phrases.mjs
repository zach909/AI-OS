/** What people may type on the home screen, from phrases.json: said politely, with spelling mistakes, or about something else entirely. */
import { readFileSync } from 'node:fs';
const { teach, otherWords, things, about } = JSON.parse(readFileSync(new URL('phrases.json', import.meta.url), 'utf8')), names = Object.keys(teach);
const around = ['please', 'can you', 'i want to', 'could you', 'now', 'hey', 'for me', 'open', 'the', 'a', 'can i', 'lets', 'show me', 'start', 'new', 'i need to', 'ok'];
const pick = (r, a) => a[Math.floor(r() * a.length)];
function typed(r, s) {
  // Words before it move the phrase along the line, so that it is known by its letters and not by where it stands.
  for (let n = r() < 0.3 ? 0 : 1 + Math.floor(r() * 3); n > 0; n--) { const w = pick(r, r() < 0.7 ? around : otherWords); s = r() < 0.65 ? `${w} ${s}` : `${s} ${w}`; }
  if (r() < 0.3 && s.length > 4) {
    const i = 1 + Math.floor(r() * (s.length - 2)), x = r();
    s = s.slice(0, i) + (x < 0.25 ? '' : x < 0.5 ? s[i] + s[i] : x < 0.75 ? s[i + 1] + s[i] : pick(r, 'abcdefghijklmnopqrstuvwxyz')) + s.slice(i + (x >= 0.5 && x < 0.75 ? 2 : 1));
  }
  return r() < 0.1 ? s[0].toUpperCase() + s.slice(1) : r() < 0.03 ? s.toUpperCase() : s;
}
/** { app, words }; app is 'unsure' when AI-OS has nothing for it. */
export function phrase(r) {
  const app = r() < 0.35 ? 'unsure' : pick(r, names);
  const x = app === 'unsure' ? r() : 1;
  if (x < 0.3) return { app, words: typed(r, pick(r, about).replace('{}', pick(r, things))) };      // turning off the lights is not turning off the computer
  if (x < 0.55) return { app, words: Array.from({ length: 1 + Math.floor(r() * 6) }, () => pick(r, otherWords)).join(' ') };
  return { app, words: typed(r, pick(r, teach[app])) };
}
