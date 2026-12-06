// Génère un fichier d'histoire chiffré à partir d'une source contenant les réponses.
// Usage : node tools/build-story.mjs tools/story-source.mjs js/story.js
import { writeFileSync, existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { hashAnswer, encryptWithSecret, normalize, hide, randomId } from '../js/crypto.js';
import { makeLockClues } from './lock.mjs';

const T9 = { A: '2', B: '22', C: '222', D: '3', E: '33', F: '333', G: '4', H: '44', I: '444', J: '5', K: '55', L: '555', M: '6', N: '66', O: '666', P: '7', Q: '77', R: '777', S: '7777', T: '8', U: '88', V: '888', W: '9', X: '99', Y: '999', Z: '9999' };
const caesar = (w, k) => [...w].map((c) => String.fromCharCode(((c.charCodeAt(0) - 65 + k) % 26) + 65)).join('');

function gameCfg(g) {
  if (!g) return null;
  const word = g.word ? normalize(g.word) : '';
  switch (g.type) {
    case 'lights': return { type: 'lights', word };
    case 'wheel': return { type: 'wheel', cipher: caesar(word, g.shift) };
    case 'morse': return { type: 'morse', word };
    case 'simon': return { type: 'simon', word, rounds: g.rounds || 5 };
    case 'slide': return { type: 'slide', word };
    case 'lock': return { type: 'lock', clues: makeLockClues(g.code) };
    case 'phone': return { type: 'phone', seq: [...word].map((c) => T9[c]) };
    default: throw new Error('Mini-jeu inconnu : ' + g.type);
  }
}

const [src, out] = process.argv.slice(2);
const { STORY_SOURCE } = await import(pathToFileURL(resolve(src)).href);
// Garde le même sel que le fichier existant : les réponses déjà trouvées restent valables.
let salt = randomId(16);
if (existsSync(out)) { const m = readFileSync(out, 'utf8').match(/"salt": "([^"]+)"/); if (m) salt = m[1]; }
const steps = [];
for (const s of STORY_SOURCE.steps) {
  const variants = [];
  for (const v of s.variants) {
    const answers = [...new Set(v.answers.map(normalize))];
    const hashes = [];
    const rewards = [];
    for (const a of answers) {
      hashes.push(await hashAnswer(a, salt));
      rewards.push(await encryptWithSecret(`${salt}:${a}`, JSON.stringify(s.reward), 60000));
    }
    const cfg = gameCfg(v.game);
    variants.push({ ...(v.st ? { st: true } : {}), ...(v.kid ? { kid: true } : {}), question: v.question, hints: v.hints || [v.hint].filter(Boolean), hashes, rewards, j: hide(answers[0]), ...(cfg ? { game: hide(JSON.stringify(cfg)) } : {}) });
  }
  const { reward: _r, variants: _v, ...pub } = s;
  steps.push({ ...pub, variants });
}
const header = `// Fichier généré par tools/build-story.mjs. Réponses hachées, récompenses chiffrées.\n// ⚠️ ZONE SPOILER : ne lis pas ce fichier si tu joues.\n`;
writeFileSync(out, header + `export const STORY = ${JSON.stringify({ salt, steps }, null, 1)};\n`);
console.log('OK', out, steps.length, 'étapes,', steps.reduce((n, s) => n + s.variants.length, 0), 'variantes');
