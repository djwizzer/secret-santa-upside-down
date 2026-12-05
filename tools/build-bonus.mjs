// Génère la banque d'énigmes surprises (réponses hachées) à partir de tools/bonus-source.mjs.
// Usage : node tools/build-bonus.mjs tools/bonus-source.mjs js/bonus-bank.js
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { hashAnswer, encryptWithSecret, normalize, randomId } from '../js/crypto.js';

const [src, out] = process.argv.slice(2);
const { BONUS_SOURCE } = await import(pathToFileURL(resolve(src)).href);
const salt = randomId(16);
const items = [];
for (const it of BONUS_SOURCE) {
  const answers = [...new Set(it.answers.map(normalize))];
  const hashes = [];
  const rewards = [];
  for (const a of answers) {
    hashes.push(await hashAnswer(a, salt));
    rewards.push(await encryptWithSecret(`${salt}:${a}`, JSON.stringify({ title: 'Énigme surprise', text: 'Bien joué ! Les points sont ajoutés au tableau de Hawkins.' }), 20000));
  }
  items.push({ q: it.q, hints: it.hints, hashes, rewards, ...(it.st ? { st: true } : {}), ...(it.kid ? { kid: true } : {}) });
}
const header = '// Fichier généré par tools/build-bonus.mjs. Réponses hachées.\n// ⚠️ ZONE SPOILER : ne lis pas ce fichier si tu joues.\n';
writeFileSync(out, header + `export const BONUS_BANK = ${JSON.stringify({ salt, items }, null, 1)};\n`);
console.log('OK', out, items.length, 'énigmes surprises');
