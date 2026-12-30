/**
 * The AI that reads what you asked for. It is given the line the home screen AI drew, not your keys, and says which app you want.
 * Two layers of neurons over three-letter pieces of the words, so a spelling mistake costs a few pieces and not the whole word.
 */
export const PIECES = 1024;

/** Which inputs a line switches on. */
export function pieces(line) {
  const on = new Set();
  for (const word of line.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter(Boolean)) {
    const w = `<${word}>`;
    for (let n = 2; n <= 4; n++) for (let i = 0; i + n <= w.length; i++) on.add(hash(w.slice(i, i + n)));
  }
  return [...on];
}
function hash(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h ^ (h >>> 15)) >>> 0) % PIECES; }

export class Reader {
  /** { names, hidden, see (PIECES x hidden), say (hidden+1 x names) } */
  constructor(net) { Object.assign(this, net); }

  /** [{ name, chance }], most likely first. */
  read(line) {
    const H = this.hidden, on = pieces(line), h = new Float32Array(H + 1), scale = 1 / Math.sqrt(on.length || 1);
    for (const p of on) for (let j = 0; j < H; j++) h[j] += this.see[p * H + j] * scale;
    for (let j = 0; j < H; j++) h[j] = Math.tanh(h[j]);
    h[H] = 1;
    const score = this.names.map((_, k) => { let s = 0; for (let j = 0; j <= H; j++) s += this.say[j * this.names.length + k] * h[j]; return s; });
    const top = Math.max(...score), e = score.map((s) => Math.exp(s - top)), sum = e.reduce((a, b) => a + b);
    return this.names.map((name, k) => ({ name, chance: e[k] / sum })).sort((a, b) => b.chance - a.chance);
  }
  /** The app that was asked for, or null when it is not sure. */
  choose(line) { const [best] = this.read(line); return best.name === 'unsure' || best.chance < 0.6 ? null : best.name; }
}
