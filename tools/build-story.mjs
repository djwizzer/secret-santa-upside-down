// Génère un fichier d'histoire chiffré à partir d'une source contenant les réponses.
// Usage : node tools/build-story.mjs tools/story-source.mjs js/story.js
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { hashAnswer, encryptWithSecret, normalize, hide, randomId } from '../js/crypto.js';

const [src, out] = process.argv.slice(2);
const { STORY_SOURCE } = await import(pathToFileURL(resolve(src)).href);
const salt = randomId(16);
const steps = [];
for (const s of STORY_SOURCE.steps) {
  const answers = [...new Set(s.answers.map(normalize))];
  const hashes = [];
  const rewards = [];
  for (const a of answers) {
    hashes.push(await hashAnswer(a, salt));
    rewards.push(await encryptWithSecret(`${salt}:${a}`, JSON.stringify(s.reward), 60000));
  }
  const { answers: _a, reward: _r, lights, ...pub } = s;
  const step = { ...pub, hashes, rewards };
  if (lights) step.lights = hide(lights);
  steps.push(step);
}
const header = `// Fichier généré par tools/build-story.mjs. Réponses hachées, récompenses chiffrées.\n// ⚠️ ZONE SPOILER : ne lis pas ce fichier si tu joues.\n`;
writeFileSync(out, header + `export const STORY = ${JSON.stringify({ salt, steps }, null, 1)};\n`);
console.log('OK', out, steps.length, 'étapes');
