// Logique du jeu : énigmes, tirage chiffré, révélation finale.
import { clockNow, nowIso } from './clock.js';
import { botSay } from './bot.js';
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

export const CHAPTERS = ['ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6', 'ch7', 'ch8', 'ch9'];
// Chapitres 7 à 9 : la suite de l'histoire (points comme les autres chapitres, pas de page de légende).
export const LATE_CHAPTERS = ['ch7', 'ch8', 'ch9'];
// Niveau expert : 3 chapitres bonus plus durs (pas de légende, pas de révélation, plus de points).
export const EXPERT = ['ex1', 'ex2', 'ex3'];
export const ALL_CHAPTERS = [...CHAPTERS, ...EXPERT];
// Salle d'arcade : les 3 premiers de chaque classement gagnent des points (quand l'arcade est ouverte).
export const ARCADE_META = [
  { id: 'reflexes', n: 'Réflexes', low: true }, { id: 'cadeaux', n: 'Attrape-cadeaux' }, { id: 'guirlande', n: 'Guirlande mémoire' },
  { id: 'calcul', n: 'Calcul éclair' }, { id: 'monstre', n: 'Tape le monstre' }, { id: 'gaufres', n: 'Tour de gaufres' },
  { id: 'velo', n: 'Fuite à vélo' }, { id: 'briques', n: 'Brise-glace' },
  { id: 'qmusique', n: 'Quiz Musique 80s', quiz: true }, { id: 'qpays', n: 'Quiz Pays', quiz: true }, { id: 'qcinema', n: 'Quiz Cinéma', quiz: true },
  { id: 'qnoel', n: 'Quiz Noël', quiz: true }, { id: 'qsciences', n: 'Quiz Sciences', quiz: true }, { id: 'qsport', n: 'Quiz Sport', quiz: true },
];
let arcadeScores = [];
// Journal des parties (arcade et duels), lisible par l'organisateur seulement : nombre d'essais et scores de chaque partie.
export function logPlay(pid, game, score, ctx = 'arcade') {
  if (!pid || !game || !Number.isFinite(Number(score))) return;
  backend.set(`plays/${pid}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, { pid, game, score: Math.max(0, Math.round(Number(score))), ctx, at: nowIso() }).catch(() => {});
}
export function setArcadeScores(list) { arcadeScores = Array.isArray(list) ? list : []; }
export function arcadeBoard(g, list = arcadeScores) {
  return list.filter((x) => x.game === g.id && typeof x.best === 'number' && x.best > 0).sort((a, b) => (g.low ? a.best - b.best : b.best - a.best) || String(a.at).localeCompare(String(b.at)));
}
// ---------- Duel du jour ----------
// Chaque jour, les joueurs (adultes entrés dans le Portail) sont tirés au sort deux par deux.
// Même jeu d'arcade pour tous, une seule tentative. Le premier qui ouvre le site fixe le tirage du jour (duels/{aaaammjj}).
// Résultats : duelres/{aaaammjj}_{pid} = { d, pid, game, score, done, at } (done=false tant que la partie n'est pas finie).
export const ymdOf = (d = clockNow()) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
let duelData = { days: [], res: [] };
export function setDuelData(days, res) { duelData = { days: Array.isArray(days) ? days : [], res: Array.isArray(res) ? res : [] }; }
export function getDuelData() { return duelData; }
export function duelEligible(people) { return people.filter((p) => p.uid && p.firstName && !isKid(p) && p.progress?.act1); }
export function duelDraw(people, d = ymdOf()) {
  const ids = duelEligible(people).map((p) => p.id).sort((a, b) => fnv(`${d}:${a}`) - fnv(`${d}:${b}`) || a.localeCompare(b));
  const pairs = [];
  for (let i = 0; i + 1 < ids.length; i += 2) pairs.push({ a: ids[i], b: ids[i + 1] });
  return { d, game: ARCADE_META[fnv(`duel:${d}`) % ARCADE_META.length].id, pairs, bye: ids.length % 2 ? ids[ids.length - 1] : null, at: new Date().toISOString() };
}
// Résultat de chaque duel d'une journée. state : 'wait' (en cours), 'done' (terminé), 'void' (pas joué à temps : pas grave).
export function duelOutcomes(day, res = duelData.res, today = ymdOf()) {
  const g = ARCADE_META.find((x) => x.id === day.game) || ARCADE_META[0];
  const past = day.d < today;
  const val = (r) => { const v = r?.done ? Number(r.score) || 0 : 0; return g.low ? (v > 0 ? v : Infinity) : v; };
  return (day.pairs || []).map(({ a, b }) => {
    const ra = res.find((r) => r.id === `${day.d}_${a}`), rb = res.find((r) => r.id === `${day.d}_${b}`);
    let state = 'wait', winner = null;
    if (ra && rb && ((ra.done && rb.done) || past)) {
      const va = val(ra), vb = val(rb);
      if (!ra.done && !rb.done) state = 'void';
      else { state = 'done'; winner = va === vb ? 'tie' : (g.low ? va < vb : va > vb) ? a : b; }
    } else if (past) state = 'void';
    return { a, b, ra, rb, state, winner, game: g };
  });
}
export function duelStats(pid, data = duelData) {
  const s = { w: 0, t: 0, l: 0, played: 0 };
  for (const day of data.days) for (const o of duelOutcomes(day, data.res)) {
    if (o.a !== pid && o.b !== pid) continue;
    if (o.state !== 'done') continue;
    s.played++;
    if (o.winner === pid) s.w++; else if (o.winner === 'tie') s.t++; else s.l++;
  }
  return s;
}
// Crée le tirage du jour s'il n'existe pas encore (le premier qui passe le fait pour tout le monde).
export async function ensureDuelDay(people, cfg) {
  const d = ymdOf();
  // Toujours relu : l'organisateur a pu refaire le tirage du jour.
  const have = await backend.get(`duels/${d}`).catch(() => null) || null;
  if (have) { duelData.days = [...duelData.days.filter((x) => x.d !== d), { id: d, ...have, d }]; return have; }
  const day = duelDraw(people, d);
  if (!day.pairs.length) return null;
  try {
    await backend.set(`duels/${d}`, day);
    duelData.days.push({ id: d, ...day });
    const name = (pid) => people.find((p) => p.id === pid)?.firstName || '?';
    const g = ARCADE_META.find((x) => x.id === day.game);
    botSay(cfg, `duel_${d}`, `⚔️ Duels du jour sur « ${g.n} » : ${day.pairs.map((x) => `${name(x.a)} contre ${name(x.b)}`).join(' · ')}. Une seule tentative chacun, bonne chance !`, '#/duel');
    return day;
  } catch { return await backend.get(`duels/${d}`).catch(() => null); }
}

export const DEFAULT_GAME = { jokers: 3, act1: true, act2: false, ch1: false, ch2: false, ch3: false, ch4: false, ch5: false, ch6: false, ch7: false, ch8: false, ch9: false, ex1: false, ex2: false, ex3: false, act4: false, legendFull: false, names: false, arcade: false, coop: false, duel: false, polls: false, radio: false, tv: false, bot: false };
export const DEFAULT_EVENT = { boardPrize: 'Le n°1 du tableau ouvre son cadeau en premier le soir de la fête 🏆', name: 'Christmas in the Upside Down', revealAt: '', nameRevealAt: '', revealMode: 'group', date: '', place: '', budget: 100, miniEnabled: true, miniBudget: 20, max: 10, finalMessage: '', announce: '', exclusions: [] };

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
// Légende progressive : les symboles du mot final se gagnent un par un, au fil des chapitres résolus.
// Le dernier symbole tombe avec le dernier chapitre. L'ordre des cases varie d'un joueur à l'autre
// (il faut mettre les légendes en commun à la fête).
// 1er symbole au 1er chapitre, dernier au dernier chapitre, réparti entre les deux (7 cases : chapitres 1,2,3,5,6,7,9).
export function legendThreshold(k, slots) {
  if (slots <= 1) return 1;
  return 1 + Math.floor(((k - 1) * (CHAPTERS.length - 1)) / (slots - 1));
}
export function legendProgress(participant, pid, slots) {
  const progress = participant?.progress || {};
  const solved = CHAPTERS.filter((c) => progress[c]).length;
  let count = 0;
  while (count < slots && legendThreshold(count + 1, slots) <= solved) count++;
  const order = Array.from({ length: slots }, (_, i) => i + 1)
    .map((pos) => [fnv(`${pid}:lg:${pos}`), pos]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const map = new Map(order.slice(0, count).sort((a, b) => a - b).map((pos) => [pos, LEGEND[pos - 1]]));
  const at = count < slots ? legendThreshold(count + 1, slots) : 0;
  const next = at ? at - solved : 0;
  return { map, count, next, at, solved };
}
export function collectedLegend(pid, participant = null, slots = 15) {
  return legendProgress(participant, pid, slots).map;
}
export function fullLegend() {
  return new Map(LEGEND.map((s, i) => [i + 1, s]));
}

// Chaque joueur reçoit sa variante de l'énigme (toujours la même pour lui).
const fnv = (str) => { let h = 2166136261; for (const c of str) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return h; };
// noST = joueur « pas fan de Stranger Things » : on écarte les variantes qui demandent de connaître la série.
// Joueur enfant (kid) : il reçoit ses propres variantes, plus simples, si l'étape en a.
export const isKid = (p) => !!p?.kid;
// Invité : un adulte qui joue aux énigmes et a sa liste, mais hors tirage du Secret Santa.
export const isGuest = (p) => !!p?.guest && !p?.kid;
export const outOfDraw = (p) => isKid(p) || isGuest(p);
export function pickVariant(step, pid, noST = false, kid = false) {
  if (!step.variants?.length) return {};
  const kids = step.variants.filter((v) => v.kid);
  const adults = step.variants.filter((v) => !v.kid);
  const pool = kid && kids.length ? kids : (noST || kid ? adults.filter((v) => !v.st) : adults);
  const list = pool.length ? pool : (adults.length ? adults : step.variants);
  return list[fnv(`${pid}:${step.id}`) % list.length];
}

// ---------- Énigmes surprises ----------
// L'organisateur lance une « surprise » (bonus/{id} avec kind 'surprise' et un numéro n).
// Chaque joueur reçoit une énigme différente de la banque, jamais deux fois la même.
let bankCache;
export async function loadBonusBank() {
  if (!bankCache) bankCache = (await import('./bonus-bank.js')).BONUS_BANK;
  return bankCache;
}
export async function surpriseFor(bonus, pid, noST = false, kid = false) {
  const bank = await loadBonusBank();
  const shuffle = (list) => list.map((i) => [fnv(`${pid}:surprise:${i}`), i]).sort((a, b) => a[0] - b[0]).map(([, i]) => i);
  const fits = (it) => (kid ? it.kid : !it.kid && !(noST && it.st));
  const all = bank.items.map((it, i) => [it, i]).filter(([it]) => fits(it));
  let order, k;
  const topical = bonus.topic && bonus.topic !== 'mix' ? all.filter(([it]) => it.t === bonus.topic) : [];
  if (topical.length) {
    // Surprise à thème : d'abord les énigmes variées du thème, puis les autres du même thème.
    order = [...shuffle(topical.filter(([it]) => it.v).map(([, i]) => i)), ...shuffle(topical.filter(([it]) => !it.v).map(([, i]) => i))];
    k = bonus.tn || 0;
  } else if (bonus.pool) {
    // Nouvelle banque : d'abord les énigmes variées (v2), puis les anciennes.
    order = [...shuffle(all.filter(([it]) => it.v).map(([, i]) => i)), ...shuffle(all.filter(([it]) => !it.v).map(([, i]) => i))];
    k = bonus.pn || 0;
  } else {
    // Surprises lancées avant la v2 : même tirage qu'avant (anciennes énigmes seulement).
    order = shuffle(all.filter(([it]) => !it.v).map(([, i]) => i));
    k = bonus.n || 0;
  }
  const item = bank.items[order[k % order.length]];
  return { step: { id: bonus.id, kind: 'bonus', surprise: true, title: bonus.title, intro: 'Une énigme surprise vient de tomber ! Chacun a la sienne. Les plus rapides gagnent le plus de points.', question: item.q, hints: item.hints, hashes: item.hashes, rewards: item.rewards, ...(item.j ? { j: item.j } : {}) }, salt: bank.salt };
}
export const SURPRISE_TOPICS = [
  ['mix', '🎲 Tout mélangé'], ['logique', '🧩 Logique et intrus'], ['calcul', '🔢 Calcul et suites'], ['rebus', '🖼️ Rébus et films en émojis'],
  ['mots', '🔤 Mots et codes secrets'], ['devinettes', '❓ Devinettes'], ['culture', '🌍 Culture générale'], ['stranger', '📺 Stranger Things'],
];
const topicLabel = (t) => (SURPRISE_TOPICS.find(([id]) => id === t) || SURPRISE_TOPICS[0])[1];
// Prépare le document d'une nouvelle surprise (numéros, thème). topic 'random' = thème tiré au hasard.
export function surpriseDoc(all, topic = 'mix', seed = Math.random()) {
  if (topic === 'random') topic = SURPRISE_TOPICS[1 + Math.floor(seed * (SURPRISE_TOPICS.length - 1))][0];
  const sur = all.filter((b) => b.kind === 'surprise');
  const n = sur.length;
  return { kind: 'surprise', n, pool: 2, pn: sur.filter((b) => b.pool).length, tn: sur.filter((b) => (b.topic || 'mix') === topic).length, topic,
    title: `🎲 Énigme surprise n°${n + 1}${topic !== 'mix' ? ` · ${topicLabel(topic).replace(/^\S+\s/, '')}` : ''}`, open: true, createdAt: new Date().toISOString() };
}
// Lancement automatique : N surprises par jour, à des heures tirées au hasard (les mêmes pour tout le monde),
// déclenchées par le premier joueur qui ouvre le site après l'heure prévue (pas besoin de serveur).
export function autoSlots(cfg, day = new Date()) {
  const a = cfg?.game?.autoSurprise;
  if (!a?.on) return [];
  const per = Math.max(1, Math.min(4, Number(a.perDay) || 1));
  const from = Math.max(0, Math.min(23, Number.isFinite(+a.from) ? +a.from : 10)), to = Math.max(from + 1, Math.min(24, Number(a.to) || 21));
  const ymd = `${day.getFullYear()}${String(day.getMonth() + 1).padStart(2, '0')}${String(day.getDate()).padStart(2, '0')}`;
  const span = ((to - from) * 60) / per;
  return Array.from({ length: per }, (_, i) => {
    const min = Math.floor(from * 60 + i * span + (fnv(`${ymd}:${i}:auto`) % Math.max(1, Math.floor(span))));
    const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(min / 60), min % 60);
    return { id: `b_auto_${ymd}_${i}`, at, seed: (fnv(`${ymd}:${i}:topic`) % 1000) / 1000 };
  });
}
let autoCheckedAt = 0;
export async function checkAutoSurprise(cfg) {
  const a = cfg?.game?.autoSurprise;
  if (!a?.on || Date.now() - autoCheckedAt < 120000) return;
  autoCheckedAt = Date.now();
  const due = autoSlots(cfg).filter((s) => s.at <= new Date() && (!a.since || s.at >= new Date(a.since)));
  if (!due.length) return;
  const all = await backend.list('bonus');
  for (const s of due) {
    if (all.some((b) => b.id === s.id)) continue;
    const doc = { ...surpriseDoc(all, a.topic || 'mix', s.seed), auto: true };
    try { await backend.set(`bonus/${s.id}`, doc); all.push({ id: s.id, ...doc }); botSay(cfg, `sur_${s.id}`, `🎲 ${doc.title} vient de tomber ! Les 3 plus rapides gagnent le plus de points.`, `#/enigme/${s.id}`); } catch { /* déjà lancée par quelqu'un d'autre */ }
  }
}
export async function launchSurprise(topic = 'mix', cfg = null) {
  const all = await backend.list('bonus');
  const id = 'b_' + randomId(10);
  const doc = surpriseDoc(all, topic);
  await backend.set(`bonus/${id}`, doc);
  botSay(cfg, `sur_${id}`, `🎲 ${doc.title} vient de tomber ! Les 3 plus rapides gagnent le plus de points.`, `#/enigme/${id}`);
  return doc.title;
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
    progress[step.id] = nowIso();
    await backend.update(`participants/${me.pid}`, { progress });
    me.participant.progress = progress;
  }
  return reward;
}

// Récompenses perdues (autre appareil, navigateur vidé...) : on les retrouve pour les étapes déjà résolues.
// La réponse « joker » de la variante du joueur suffit à les redéchiffrer, rien de nouveau n'est dévoilé.
let recoveredFor = '';
export async function recoverRewards(me) {
  const progress = me?.participant?.progress || {};
  const key = me?.pid + ':' + Object.keys(progress).sort().join(',');
  if (!me?.pid || recoveredFor === key) return;
  recoveredFor = key;
  const have = localRewards(me.pid);
  const story = await loadStory();
  for (const base of story.steps) {
    if (!progress[base.id] || have[base.id]) continue;
    try {
      const step = { ...base, ...pickVariant(base, me.pid, !!me.participant.noST, isKid(me.participant)) };
      if (!step.j) continue;
      const reward = await tryAnswer(step, unhide(step.j), story.salt);
      if (reward) saveReward(me.pid, step.id, reward);
    } catch { /* on réessaiera plus tard */ }
  }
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
  // Déjà résolu (par exemple sur un autre téléphone) : on rend la récompense sans dépenser de joker.
  if ((p.progress || {})[step.id] || (p.jokers || []).includes(step.id)) { me.participant.progress = p.progress || {}; me.participant.jokers = p.jokers || []; return reward; }
  const progress = { ...(p.progress || {}), [step.id]: nowIso() };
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
  // Les enfants jouent aux énigmes mais ne participent pas au tirage des cadeaux.
  const people = (await backend.list('participants')).filter((p) => p.firstName && !outOfDraw(p));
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
  // Paquet privé de chaque joueur (chiffré pour lui seul) : le canal anonyme pour parler à son Secret Santa.
  // Le Secret Santa lui-même reste secret : on le découvre à la remise des cadeaux.
  const pack = Object.fromEntries(people.map((p) => [p.id, {}]));
  for (const [i, [giver, receiver]] of pairs.entries()) {
    const pos = positions[i];
    const frag = pos <= L ? { l: word[pos - 1], s: LEGEND[pos - 1] } : { l: '', s: 'joker' };
    const cid = randomId(20); // canal secret de messages anonymes entre ce Santa et son protégé
    const ct = await rsaEncrypt(byId[giver].publicKey, JSON.stringify({ to: receiver, lid: invites[receiver]?.listId || '', cid, ...frag }));
    ops.push({ type: 'set', path: `draw/${giver}`, data: { ct, at: new Date().toISOString() }, merge: true });
    pack[receiver].cid = cid;
  }
  for (const p of people) {
    const clues = await hybridEncrypt(p.publicKey, JSON.stringify(pack[p.id]));
    ops.push({ type: 'set', path: `draw/${p.id}`, data: { clues }, merge: true });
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

// ---------- Points du Tableau de Hawkins ----------
// Course aux points : sur chaque chapitre, le 1er, le 2e et le 3e gagnent plus que les autres.
// Un chapitre pas résolu quand sa révélation s'ouvre coûte un malus ; résolu en retard, il rapporte peu.
export const POINTS = {
  rank: [25, 20, 15], step: 10, joker: 4, late: 5, missed: -5,
  bonusRank: [15, 12, 10], bonus: 8,
  expertRank: [35, 30, 25], expert: 20,
  arcade: [10, 6, 3], quiz: [5, 3, 1], coop: 15, duel: 6, duelTie: 3,
  act: 10, guess: 15, finale: 10, advent: 1,
};
export function chaptersSolved(p) { return CHAPTERS.filter((c) => (p.progress || {})[c]).length; }

// Les chapitres 1 à 3 donnent les indices sur la personne que tu gâtes et ouvrent la révélation du tirage (liste + tchat anonyme).
// Les chapitres 4 à 6 ouvrent la révélation du prénom de la personne que tu gâtes.
export const CLUE_CHAPTERS = ['ch1', 'ch2', 'ch3'];
export const NAME_CHAPTERS = ['ch4', 'ch5', 'ch6'];
export const CLUES_PER_CHAPTER = 2;
export function clueChaptersSolved(p) { return CLUE_CHAPTERS.filter((c) => (p.progress || {})[c]).length; }

// État d'une révélation : ouverte à la date choisie si TOUT le groupe a fini ses chapitres,
// ou tout de suite si l'organisateur force l'ouverture.
function phaseState({ event, game }, people, pid, phase) {
  const list = phase === 'draw' ? CLUE_CHAPTERS : NAME_CHAPTERS;
  const atStr = phase === 'draw' ? event.revealAt : event.nameRevealAt;
  const forced = phase === 'draw' ? !!game.act2 : !!game.names;
  const forcedAt = phase === 'draw' ? game.act2At : game.namesAt;
  const players = people.filter((p) => p.uid && !outOfDraw(p)); // enfants et invités ne bloquent jamais les révélations
  const finished = players.filter((p) => list.every((c) => (p.progress || {})[c]));
  const at = atStr ? new Date(atStr) : null;
  const dateOk = !at || Date.now() >= at.getTime();
  const allDone = players.length > 0 && finished.length === players.length;
  const open = forced || (dateOk && allDone);
  let openedAt = null;
  if (open) {
    if (forced) openedAt = forcedAt || new Date().toISOString();
    else {
      const last = finished.flatMap((p) => list.map((c) => p.progress[c])).sort().pop() || '';
      openedAt = [last, at ? at.toISOString() : ''].sort().pop();
    }
  }
  const meDone = finished.some((p) => p.id === pid);
  return { phase, list, open, forced, dateOk, at, openedAt, meDone, allDone, finished: finished.length, total: players.length, mode: 'group' };
}
export function revealState(cfg, people, pid) { return phaseState(cfg, people, pid, 'draw'); }
export function nameState(cfg, people, pid) { return phaseState(cfg, people, pid, 'name'); }

// Calcule les points de tous les joueurs. Renvoie Map(pid -> { pts, lines[] }).
export function scoreBoard(people, cfg) {
  const players = people.filter((p) => p.uid || (isKid(p) && p.parent)); // un enfant géré par son parent n'a pas forcément de compte
  const deadline = {};
  const d1 = revealState(cfg, people, '').openedAt;
  const d2 = nameState(cfg, people, '').openedAt;
  CLUE_CHAPTERS.forEach((c) => { deadline[c] = d1; });
  NAME_CHAPTERS.forEach((c) => { deadline[c] = d2; });
  // Classement d'arrivée par étape (hors jokers et hors retard)
  const keys = new Set();
  players.forEach((p) => Object.keys(p.progress || {}).forEach((k) => keys.add(k)));
  const rankOf = {};
  for (const k of keys) {
    if (!(ALL_CHAPTERS.includes(k) || k.startsWith('b_'))) continue;
    const order = players
      .filter((p) => !isKid(p) && (p.progress || {})[k] && !(p.jokers || []).includes(k) && !(deadline[k] && !outOfDraw(p) && p.progress[k] > deadline[k]))
      .sort((a, b) => String(a.progress[k]).localeCompare(String(b.progress[k])));
    rankOf[k] = Object.fromEntries(order.map((p, i) => [p.id, i]));
  }
  const out = new Map();
  for (const p of players) {
    const prog = p.progress || {};
    const jokers = new Set(p.jokers || []);
    let pts = 0;
    const lines = [];
    const add = (n, label, key = '') => { pts += n; lines.push([label, n, key]); };
    const kid = isKid(p);
    const solo = outOfDraw(p); // pas de retard ni de malus : les révélations ne le concernent pas
    for (const k of ['act1', 'act2']) if (prog[k]) add(POINTS.act, k === 'act1' ? 'Portail' : 'Les lumières', k);
    CHAPTERS.forEach((c, i) => {
      const label = `Chapitre ${i + 1}`;
      if (prog[c]) {
        if (kid) add(jokers.has(c) ? POINTS.joker : POINTS.step, label + (jokers.has(c) ? ' (joker)' : ''), c);
        else if (jokers.has(c)) add(POINTS.joker, `${label} (joker)`, c);
        else if (deadline[c] && !solo && prog[c] > deadline[c]) add(POINTS.late, `${label} (en retard)`, c);
        else { const r = rankOf[c]?.[p.id] ?? 99; add(POINTS.rank[r] ?? POINTS.step, `${label} (${r + 1}${r ? 'e' : 'er'})`, c); }
      } else if (deadline[c] && !solo) add(POINTS.missed, `${label} (pas fini à temps)`, c);
    });
    EXPERT.forEach((c, i) => {
      if (!prog[c]) return;
      const label = `Expert ${i + 1}`;
      if (kid) add(jokers.has(c) ? POINTS.joker : POINTS.step, label + (jokers.has(c) ? ' (joker)' : ''), c);
      else if (jokers.has(c)) add(POINTS.joker, `${label} (joker)`, c);
      else { const r = rankOf[c]?.[p.id] ?? 99; add(POINTS.expertRank[r] ?? POINTS.expert, `${label} (${r + 1}${r ? 'e' : 'er'})`, c); }
    });
    for (const k of Object.keys(prog).filter((x) => x.startsWith('b_'))) {
      if (kid) { add(POINTS.bonus, 'Énigme bonus', k); continue; }
      if (jokers.has(k)) { add(POINTS.joker, 'Énigme bonus (joker)', k); continue; }
      const r = rankOf[k]?.[p.id] ?? 99;
      add(POINTS.bonusRank[r] ?? POINTS.bonus, `Énigme bonus (${r + 1}${r ? 'e' : 'er'})`, k);
    }
    // Le verdict du pari reste secret jusqu'à la soirée (Acte IV).
    // Le pari sur son protégé se vérifie quand les prénoms sont révélés.
    if (prog.finale) add(POINTS.finale, 'Mot final');
    const doors = Object.keys(prog).filter((k) => /^av_\d+$/.test(k)).length;
    if (doors) add(doors * POINTS.advent, `Calendrier de l’Avent (${doors} porte${doors > 1 ? 's' : ''})`);
    const COOP_T = { c1: 'Le Coffre du Club', c2: 'La Fréquence perdue', c3: 'La Combinaison du Portail' };
    for (const k of Object.keys(prog).filter((x) => /^coop_c\d$/.test(x))) add(POINTS.coop, `🤝 ${COOP_T[k.slice(5)] || 'Énigme collective'}`, k);
    if (cfg?.game?.arcade) for (const g of ARCADE_META) {
      const r = arcadeBoard(g).filter((x) => players.some((y) => y.id === x.pid)).findIndex((x) => x.pid === p.id);
      const n = (g.quiz ? POINTS.quiz : POINTS.arcade)[r];
      if (r >= 0 && n) add(n, `🕹️ ${g.n} (${r + 1}${r ? 'e' : 'er'})`, `arc_${g.id}`);
    }
    if (cfg?.game?.duel) for (const day of duelData.days) {
      const o = duelOutcomes(day).find((x) => x.a === p.id || x.b === p.id);
      if (!o || o.state !== 'done') continue;
      const dd = `${day.d.slice(6, 8)}/${day.d.slice(4, 6)}`;
      if (o.winner === p.id) add(POINTS.duel, `⚔️ Duel du ${dd} gagné`, `duel_${day.d}`);
      else if (o.winner === 'tie') add(POINTS.duelTie, `⚔️ Duel du ${dd} (égalité)`, `duel_${day.d}`);
    }
    // Jeu télé (événement spécial) : podium + participation, validés par l'organisateur.
    for (const [sid, sh] of Object.entries(cfg?.game?.showPts || {})) {
      const v = sh?.p?.[p.id]; const n = Math.round(Number(Array.isArray(v) ? v[0] : 0) || 0);
      if (n) add(n, `🎬 ${sh.t || 'Jeu télé'} (${v[1] ? `${v[1]}${v[1] > 1 ? 'e' : 'er'}` : 'participation'})`, `show_${sid}`);
    }
    // Bonus / malus donnés par l'organisateur.
    for (const a of (Array.isArray(p.adj) ? p.adj : [])) { const n = Math.round(Number(a?.n) || 0); if (n) add(n, `⚖️ ${a.why || 'Ajustement de l’organisateur'}`); }
    out.set(p.id, { pts, lines });
  }
  return out;
}
// Points gagnés pour une étape qu'on vient de résoudre (pour l'affichage immédiat).
export function stepGain(people, cfg, pid, stepId) {
  return (scoreBoard(people, cfg).get(pid)?.lines || []).find((l) => l[2] === stepId) || null;
}

export async function checkGuess(secret, pid) { return (await hashAnswer(pid, secret.s)) === secret.h; }
export async function recordGuess(me, ok, who = '') {
  const p = await backend.get(`participants/${me.pid}`);
  const progress = { ...(p.progress || {}) };
  if (progress.guess_ok || !ok) return; // seule la bonne réponse est enregistrée : on peut réessayer
  progress.guess_ok = new Date().toISOString();
  await backend.update(`participants/${me.pid}`, { progress });
  me.participant.progress = progress;
}

export async function resetDraw() {
  const old = await backend.list('draw');
  await backend.batch([...old.map((d) => ({ type: 'delete', path: `draw/${d.id}` })), { type: 'delete', path: 'final/result' }]);
}

const revealKey = (pid) => `hk-reveal-${DEMO ? 'demo-' : ''}${pid}`;
// Gardé sur l'appareil (localStorage) : plus besoin de retaper son code à chaque visite.
// Effacé à la déconnexion, puis rouvert tout seul à la connexion suivante (le code de connexion est le même).
export function cachedReveal(pid) {
  try { return JSON.parse(localStorage.getItem(revealKey(pid)) || sessionStorage.getItem(revealKey(pid)) || 'null'); } catch { return null; }
}
export function clearCachedReveals() {
  for (const st of [sessionStorage, localStorage]) Object.keys(st).filter((k) => k.startsWith('hk-reveal-') || k.startsWith('hk-clues-')).forEach((k) => st.removeItem(k));
}
const cluesKey = (pid) => `hk-clues-${pid}`;
export function cachedClues(pid) {
  const r = cachedReveal(pid);
  if (r?.secret) return r.secret;
  try { return JSON.parse(localStorage.getItem(cluesKey(pid)) || sessionStorage.getItem(cluesKey(pid)) || 'null'); } catch { return null; }
}
// Déchiffre uniquement les indices sur la personne à gâter (pas le tirage complet).
export async function revealClues(pid, pin) {
  const p = await backend.get(`participants/${pid}`);
  const d = await backend.get(`draw/${pid}`);
  if (!d?.clues) throw new Error('Pas encore d’indices : le tirage n’a pas eu lieu.');
  let priv;
  try { priv = await unwrapPrivateKey(p.encPrivKey, keySecret(pin, pid)); } catch { throw new Error('Code secret incorrect.'); }
  const secret = JSON.parse(await hybridDecrypt(priv, d.clues));
  localStorage.setItem(cluesKey(pid), JSON.stringify(secret));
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
  localStorage.setItem(revealKey(pid), JSON.stringify(data));
  return data;
}

// À la connexion : on rouvre tout seul ce qui était déjà accessible (canal avec son Santa, et tirage si révélé).
export async function autoUnlock(pid, pin, people) {
  try {
    if (!await backend.get('final/result')) return;
    const me = people.find((p) => p.id === pid);
    if (!me || outOfDraw(me)) return;
    const rv = revealState(await loadConfig(), people, pid);
    const solved = (me.progress || {}).act2;
    if (rv.open && solved) await revealMine(pid, pin);
    else await revealClues(pid, pin);
  } catch { /* pas grave : il pourra l'ouvrir à la main */ }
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
