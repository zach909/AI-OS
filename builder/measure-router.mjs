// Can the Extension Builder from zach909/my-ai route a request to the right expert?
// Trains one neuron per expert on experts/phrases.json and scores phrasings it never saw.
// Usage: node builder/measure-router.mjs /path/to/my-ai   (run its scripts/build-backend.mjs first)
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const myAi = path.resolve(process.argv[2] ?? '../my-ai');
const { ExtensionBuilder } = await import(pathToFileURL(path.join(myAi, 'dist/extension-builder/builder.js')));
const experts = JSON.parse(readFileSync(new URL('../experts/phrases.json', import.meta.url)));

for (const dims of [16, 128]) {
  const builder = new ExtensionBuilder();
  const project = builder.createProject('aios-router', 'picks the AI-OS expert for a request');
  experts.forEach((expert, i) => {
    const neuron = builder.addNeuron(project.id, expert.name, 0, { x: i * 120, y: 0 });
    for (const phrase of expert.train) builder.addScript(project.id, neuron.id, phrase, expert.name);
  });
  const started = Date.now();
  const training = builder.train(project.id, { dims });
  const score = (key) => {
    let right = 0, total = 0;
    for (const expert of experts) {
      for (const phrase of expert[key]) {
        total += 1;
        right += builder.answer(project.id, phrase)?.neuron === expert.name ? 1 : 0;
      }
    }
    return `${right}/${total}`;
  };
  console.log(`dims=${dims} converged=${training.converged} trained phrases ${score('train')} `
    + `new phrases ${score('held_out')} (chance 1 in ${experts.length}) ${Math.round((Date.now() - started) / 1000)}s`);
}
