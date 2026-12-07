// Génère la banque d'énigmes surprises (réponses hachées) à partir de tools/bonus-source.mjs.
// Usage : node tools/build-bonus.mjs tools/bonus-source.mjs js/bonus-bank.js
import { writeFileSync, existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { hashAnswer, encryptWithSecret, normalize, randomId, hide } from '../js/crypto.js';

const [src, out] = process.argv.slice(2);
const { BONUS_SOURCE } = await import(pathToFileURL(resolve(src)).href);
// Garde le même sel et l'ordre des anciennes énigmes (sinon les surprises déjà ouvertes changeraient).
let salt = randomId(16);
if (existsSync(out)) { const m = readFileSync(out, 'utf8').match(/"salt": "([^"]+)"/); if (m) salt = m[1]; }
const ordered = [...BONUS_SOURCE.filter((it) => !it.v), ...BONUS_SOURCE.filter((it) => it.v)];
// Sujet de chaque énigme (pour choisir le thème d'une surprise).
const topicOf = (it) => {
  if (it.st) return 'stranger';
  const e = [...it.q.trim()].slice(0, 2).join('');
  if (/🧩|🚫|⚡/u.test(e)) return 'logique';
  if (/🔢/u.test(e)) return 'calcul';
  if (/🖼/u.test(e)) return 'rebus';
  if (/🔤|🔐/u.test(e)) return 'mots';
  if (/❓/u.test(e)) return 'devinettes';
  return 'culture';
};
const items = [];
for (const it of ordered) {
  const answers = [...new Set(it.answers.map(normalize))];
  const hashes = [];
  const rewards = [];
  for (const a of answers) {
    hashes.push(await hashAnswer(a, salt));
    rewards.push(await encryptWithSecret(`${salt}:${a}`, JSON.stringify({ title: 'Énigme surprise', text: 'Bien joué ! Les points sont ajoutés au tableau de Hawkins.' }), 20000));
  }
  items.push({ q: it.q, hints: it.hints, hashes, rewards, j: hide(answers[0]), ...(it.st ? { st: true } : {}), ...(it.kid ? { kid: true } : {}), ...(it.v ? { v: it.v } : {}), t: topicOf(it) });
}
const header = '// Fichier généré par tools/build-bonus.mjs. Réponses hachées.\n// ⚠️ ZONE SPOILER : ne lis pas ce fichier si tu joues.\n';
writeFileSync(out, header + `export const BONUS_BANK = ${JSON.stringify({ salt, items }, null, 1)};\n`);
console.log('OK', out, items.length, 'énigmes surprises');
