// Logique du jeu : énigmes, tirage chiffré, révélation finale.
import { backend, DEMO, newId } from './backend.js';
import {
  normalize, hashAnswer, decryptWithSecret, encryptWithSecret, randomId, randomInt, shuffle,
  generateKeyPair, wrapPrivateKey, unwrapPrivateKey, rsaEncrypt, rsaDecrypt, unhide, hybridEncrypt, hybridDecrypt, normalize as norm,
} from './crypto.js';
import { FINAL_WORDS, MAX_WORD } from './words.js';
import { LEGEND } from './symbols.js';

let storyCache;
export async function loadStory() {
  if (!storyCache) storyCache = DEMO ? (await import('./story-demo.js')).STORY : (await import('./story.js')).STORY;
  return storyCache;
}
export async function getStep(id) {
  const s = await loadStory();
  return s.steps.find((x) => x.id === id) || null;
}

export const CHAPTERS = ['ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6'];
export const DEFAULT_GAME = { jokers: 3, act1: true, act2: false, ch1: false, ch2: false, ch3: false, ch4: false, ch5: false, ch6: false, act4: false, legendFull: false };
export const DEFAULT_EVENT = { boardPrize: 'Le n°1 du tableau ouvre son cadeau en premier le soir de la fête 🏆', name: 'Christmas in the Upside Down', revealAt: '', revealMode: 'group', date: '', place: '', budget: 100, miniEnabled: true, miniBudget: 20, max: 10, finalMessage: '', exclusions: [] };

export async function loadConfig() {
  const [ev, game] = await Promise.all([backend.get('config/event'), backend.get('config/game')]);
  const event = { ...DEFAULT_EVENT, ...(ev || {}) };
  // Firestore n'accepte pas les tableaux imbriqués : les exclusions sont stockées à plat [a, b, c, d...].
  const flat = (event.exclusions || []).flat();
  event.exclusions = [];
  for (let i = 0; i + 1 < flat.length; i += 2) event.exclusions.push([flat[i], flat[i + 1]]);
  return { event, game: { ...DEFAULT_GAME, ...(game || {}) } };
}

// ---------- Récompenses mémorisées localement ----------
const rewardKey = (pid) => `hk-rewards-${DEMO ? 'demo-' : ''}${pid}`;
export function localRewards(pid) {
  try { return JSON.parse(localStorage.getItem(rewardKey(pid)) || '{}'); } catch { return {}; }
}
function saveReward(pid, id, reward) {
  const all = localRewards(pid);
  all[id] = reward;
  localStorage.setItem(rewardKey(pid), JSON.stringify(all));
}
export function collectedLegend(pid) {
  const map = new Map();
  for (const r of Object.values(localRewards(pid))) for (const [pos, sym] of r.legend || []) map.set(pos, sym);
  return map;
}
export function fullLegend() {
  return new Map(LEGEND.map((s, i) => [i + 1, s]));
}

// Chaque joueur reçoit sa variante de l'énigme (toujours la même pour lui).
export function pickVariant(step, pid) {
  if (!step.variants?.length) return {};
  let h = 2166136261;
  for (const c of `${pid}:${step.id}`) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return step.variants[h % step.variants.length];
}

// Vérifie une réponse. Renvoie la récompense déchiffrée, ou null.
export async function tryAnswer(step, answer, salt) {
  const norm = normalize(answer);
  if (!norm) return null;
  const h = await hashAnswer(norm, salt);
  const idx = step.hashes.indexOf(h);
  if (idx < 0) return null;
  return JSON.parse(await decryptWithSecret(`${salt}:${norm}`, step.rewards[idx]));
}

export async function solveStep(me, step, answer, salt) {
  const reward = await tryAnswer(step, answer, salt);
  if (!reward) return null;
  saveReward(me.pid, step.id, reward);
  const p = await backend.get(`participants/${me.pid}`);
  const progress = { ...(p?.progress || {}) };
  if (!progress[step.id]) {
    progress[step.id] = new Date().toISOString();
    await backend.update(`participants/${me.pid}`, { progress });
    me.participant.progress = progress;
  }
  return reward;
}

// ---------- Jokers ----------
export function jokersRemaining(participant, game) {
  return Math.max(0, (Number(game?.jokers) || 0) - (participant?.jokers || []).length);
}
// Un joker résout l'étape à la place du joueur (l'empreinte de la réponse reste vérifiée).
export async function useJoker(me, step, salt) {
  const p = await backend.get(`participants/${me.pid}`);
  const { game } = await loadConfig();
  if (jokersRemaining(p, game) <= 0) throw new Error('Tu n’as plus de joker.');
  if (!step.j) throw new Error('Pas de joker possible ici.');
  const reward = await tryAnswer(step, unhide(step.j), salt);
  if (!reward) throw new Error('Le joker n’a pas fonctionné.');
  saveReward(me.pid, step.id, reward);
  const progress = { ...(p.progress || {}), [step.id]: (p.progress || {})[step.id] || new Date().toISOString() };
  const jokers = [...(p.jokers || []), step.id];
  await backend.update(`participants/${me.pid}`, { progress, jokers });
  me.participant.progress = progress;
  me.participant.jokers = jokers;
  return reward;
}

// ---------- Énigmes bonus (créées par l'admin) ----------
export async function createBonus({ title, question, answers, reward }) {
  const salt = randomId(16);
  const norms = [...new Set(answers.map(normalize).filter(Boolean))];
  if (!norms.length) throw new Error('Il faut au moins une réponse.');
  const hashes = [];
  const rewards = [];
  for (const a of norms) {
    hashes.push(await hashAnswer(a, salt));
    rewards.push(await encryptWithSecret(`${salt}:${a}`, JSON.stringify({ text: reward || 'Bravo !' }), 60000));
  }
  const id = 'b_' + randomId(10);
  await backend.set(`bonus/${id}`, { title, question, hashes, rewards, salt, open: false, createdAt: new Date().toISOString() });
  return id;
}

// ---------- Comptes joueurs ----------
export const keySecret = (pin, pid) => `${pin}:${pid}`;

export async function claimAccount(pid, pin) {
  const { publicKey, pkcs8 } = await generateKeyPair();
  const encPrivKey = await wrapPrivateKey(pkcs8, keySecret(pin, pid));
  const user = backend.user();
  await backend.update(`participants/${pid}`, { uid: user.uid, publicKey, encPrivKey, joinedAt: new Date().toISOString() });
}

// ---------- Tirage ----------
function excluded(exclusions, a, b) {
  return exclusions.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
}
// Un seul grand cercle : personne ne s'offre de cadeau à lui-même ni en "échange" direct.
export function makeCycle(ids, exclusions = []) {
  for (let tries = 0; tries < 20000; tries++) {
    const order = shuffle(ids);
    let ok = true;
    for (let i = 0; i < order.length && ok; i++) {
      if (excluded(exclusions, order[i], order[(i + 1) % order.length])) ok = false;
    }
    if (ok) return order.map((id, i) => [id, order[(i + 1) % order.length]]);
  }
  return null;
}

export async function drawStatus() {
  return backend.get('final/result');
}

// Lance le tirage. Le résultat n'est JAMAIS affiché ni renvoyé : il est chiffré
// pour chaque joueur avec sa clé publique, puis oublié.
export async function runDraw() {
  const { event } = await loadConfig();
  const people = (await backend.list('participants')).filter((p) => p.firstName);
  if (people.length < 3) throw new Error('Il faut au moins 3 participants.');
  const missing = people.filter((p) => !p.publicKey);
  const invites = Object.fromEntries((await backend.list('invites')).map((i) => [i.id, i]));
  if (missing.length) throw new Error(`Pas encore inscrits : ${missing.map((p) => p.firstName).join(', ')}`);
  const pairs = makeCycle(people.map((p) => p.id), event.exclusions);
  if (!pairs) throw new Error('Impossible de faire un tirage avec ces exclusions. Retire-en quelques-unes.');

  const L = Math.min(people.length, MAX_WORD);
  const candidates = FINAL_WORDS[L];
  const word = candidates[randomInt(candidates.length)];
  const positions = shuffle(people.map((_, i) => i + 1)); // position de lettre attribuée à chaque donneur
  const byId = Object.fromEntries(people.map((p) => [p.id, p]));

  const ops = [];
  for (const [i, [giver, receiver]] of pairs.entries()) {
    const pos = positions[i];
    const frag = pos <= L ? { l: word[pos - 1], s: LEGEND[pos - 1] } : { l: '', s: 'joker' };
    const cid = randomId(20); // canal secret de messages anonymes entre ce Santa et son protégé
    const ct = await rsaEncrypt(byId[giver].publicKey, JSON.stringify({ to: receiver, lid: invites[receiver]?.listId || '', cid, ...frag }));
    ops.push({ type: 'set', path: `draw/${giver}`, data: { ct, at: new Date().toISOString() }, merge: true });
    // Indices pour le receveur : qui est SON Secret Santa ? (chiffrés pour lui seul)
    const gs = randomId(8);
    const clues = await hybridEncrypt(byId[receiver].publicKey, JSON.stringify({ s: gs, h: await hashAnswer(giver, gs), cid, clues: makeClues(byId[giver]) }));
    ops.push({ type: 'set', path: `draw/${receiver}`, data: { clues }, merge: true });
  }
  const salt = randomId(16);
  const name = (id) => `${byId[id].firstName} ${byId[id].lastName || ''}`.trim();
  const secret = JSON.stringify({ word, pairs: shuffle(pairs).map(([g, r]) => [name(g), name(r)]) });
  const blob = await encryptWithSecret(`${salt}:${word}`, secret);
  const hash = await hashAnswer(word, salt);
  // Supprime les anciens tirages éventuels
  const old = await backend.list('draw');
  for (const d of old) if (!byId[d.id]) ops.push({ type: 'delete', path: `draw/${d.id}` });
  ops.push({ type: 'set', path: 'final/result', data: { salt, hash, blob, length: L, count: people.length, at: new Date().toISOString() } });
  await backend.batch(ops);
  if (DEMO) localStorage.setItem('hk-demo-word', word); // mode test uniquement
  return { count: people.length, length: L };
}

// Six indices, du plus flou au plus précis, sur le prénom du Secret Santa.
export function makeClues(p) {
  const first = norm(p.firstName) || '?';
  const last = norm(p.lastName || '');
  const middle = first.length > 2 ? first[1 + randomInt(first.length - 2)] : first[first.length - 1];
  return [
    `Son prénom compte ${first.length} lettres.`,
    `Son prénom contient la lettre « ${middle} ».`,
    last ? `Son nom de famille commence par « ${last[0]} ».` : `Son prénom contient ${[...first].filter((c) => 'AEIOUY'.includes(c)).length} voyelle(s).`,
    `Son prénom se termine par « ${first[first.length - 1]} ».`,
    `Son prénom commence par « ${first[0]} ».`,
    `Ses initiales : ${first[0]}.${last ? ` ${last[0]}.` : ''} Tu as trouvé ?`,
  ];
}

// ---------- Points du Tableau de Hawkins ----------
export const POINTS = { step: 10, joker: 4, guess: 15, finale: 10 };
export function score(p) {
  const prog = p.progress || {};
  const jokers = new Set(p.jokers || []);
  let pts = 0;
  for (const k of Object.keys(prog)) {
    if (k === 'guess_ok') pts += POINTS.guess;
    else if (k === 'guess_ko') pts += 0;
    else if (k === 'finale') pts += POINTS.finale;
    else pts += jokers.has(k) ? POINTS.joker : POINTS.step;
  }
  return pts;
}
export function chaptersSolved(p) { return CHAPTERS.filter((c) => (p.progress || {})[c]).length; }

// Les 3 premières énigmes donnent les indices (2 chacune) et ouvrent la révélation du tirage.
export const CLUE_CHAPTERS = ['ch1', 'ch2', 'ch3'];
export const CLUES_PER_CHAPTER = 2;
export function clueChaptersSolved(p) { return CLUE_CHAPTERS.filter((c) => (p.progress || {})[c]).length; }
// Le tirage se révèle à la date choisie par l'organisateur, une fois les 3 énigmes résolues
// (par tout le groupe en mode « group », par le joueur en mode « solo »). game.act2 = ouverture forcée.
export function revealState({ event, game }, people, pid) {
  const players = people.filter((p) => p.uid);
  const finished = players.filter((p) => clueChaptersSolved(p) === CLUE_CHAPTERS.length);
  const at = event.revealAt ? new Date(event.revealAt) : null;
  const dateOk = !at || Date.now() >= at.getTime();
  const meDone = finished.some((p) => p.id === pid);
  const allDone = players.length > 0 && finished.length === players.length;
  const forced = !!game.act2;
  const open = forced || (dateOk && (event.revealMode === 'solo' ? meDone : allDone));
  return { open, forced, dateOk, at, meDone, allDone, finished: finished.length, total: players.length, mode: event.revealMode || 'group' };
}

export async function checkGuess(secret, pid) { return (await hashAnswer(pid, secret.s)) === secret.h; }
export async function recordGuess(me, ok) {
  const p = await backend.get(`participants/${me.pid}`);
  const progress = { ...(p.progress || {}) };
  if (progress.guess_ok || progress.guess_ko) return;
  progress[ok ? 'guess_ok' : 'guess_ko'] = new Date().toISOString();
  await backend.update(`participants/${me.pid}`, { progress });
  me.participant.progress = progress;
}

export async function resetDraw() {
  const old = await backend.list('draw');
  await backend.batch([...old.map((d) => ({ type: 'delete', path: `draw/${d.id}` })), { type: 'delete', path: 'final/result' }]);
}

const revealKey = (pid) => `hk-reveal-${DEMO ? 'demo-' : ''}${pid}`;
export function cachedReveal(pid) {
  try { return JSON.parse(sessionStorage.getItem(revealKey(pid)) || 'null'); } catch { return null; }
}
export function clearCachedReveals() {
  Object.keys(sessionStorage).filter((k) => k.startsWith('hk-reveal-') || k.startsWith('hk-clues-')).forEach((k) => sessionStorage.removeItem(k));
}
const cluesKey = (pid) => `hk-clues-${pid}`;
export function cachedClues(pid) {
  const r = cachedReveal(pid);
  if (r?.secret) return r.secret;
  try { return JSON.parse(sessionStorage.getItem(cluesKey(pid)) || 'null'); } catch { return null; }
}
// Déchiffre uniquement les indices sur son Secret Santa (pas le tirage).
export async function revealClues(pid, pin) {
  const p = await backend.get(`participants/${pid}`);
  const d = await backend.get(`draw/${pid}`);
  if (!d?.clues) throw new Error('Pas encore d’indices : le tirage n’a pas eu lieu.');
  let priv;
  try { priv = await unwrapPrivateKey(p.encPrivKey, keySecret(pin, pid)); } catch { throw new Error('Code secret incorrect.'); }
  const secret = JSON.parse(await hybridDecrypt(priv, d.clues));
  sessionStorage.setItem(cluesKey(pid), JSON.stringify(secret));
  return secret;
}
export async function revealMine(pid, pin) {
  const p = await backend.get(`participants/${pid}`);
  const d = await backend.get(`draw/${pid}`);
  if (!d) throw new Error('Aucun tirage trouvé pour toi. Le tirage a-t-il eu lieu ?');
  let priv;
  try { priv = await unwrapPrivateKey(p.encPrivKey, keySecret(pin, pid)); } catch { throw new Error('Code secret incorrect.'); }
  let data;
  try { data = JSON.parse(await rsaDecrypt(priv, d.ct)); } catch { throw new Error('Ce tirage n’a pas été fait avec ta clé actuelle. Préviens l’organisateur.'); }
  if (d.clues) { try { data.secret = JSON.parse(await hybridDecrypt(priv, d.clues)); } catch { /* pas d'indices */ } }
  sessionStorage.setItem(revealKey(pid), JSON.stringify(data));
  return data;
}

// ---------- Finale ----------
export async function tryFinal(word) {
  const r = await backend.get('final/result');
  if (!r) throw new Error('Le tirage n’a pas encore eu lieu.');
  const norm = normalize(word);
  if ((await hashAnswer(norm, r.salt)) !== r.hash) return null;
  return JSON.parse(await decryptWithSecret(`${r.salt}:${norm}`, r.blob));
}

export { newId };
