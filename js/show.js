// Événement spécial « Le Grand Show de Hawkins » : un jeu télé en direct, à une date choisie par l'organisateur.
// - config/game.show = { sid, title, at, open, test, done } (écrit par l'admin).
// - show/{sid}/reg/{pid} = inscription ; show/{sid}/ans/{qi}_{pid} = une réponse par question (jamais modifiable).
//   qi 0-13 : questions ; 40-41 : question des duels de la roue ; 50-51 : pari sur le gagnant du duel (a = 0 ou 1).
// - show/{sid}/fx/{pid}_{n} = réaction émoji (s'envole sur l'écran de tout le monde).
// - config/game.showPts[sid] = { t, d, p: { pid: [points, rang] } } : points validés au tableau de Hawkins.
// Tout le monde suit la même horloge (l'heure du serveur) : l'étape en cours se calcule à partir de l'heure de départ.
import { backend, SERVER_NOW } from './backend.js';
import { $, esc, toast } from './ui.js';
import { sfx, beep, audioOut } from './sound.js';
import { avatarHtml } from './profile.js';

// La banque de quiz et les chants ne se chargent qu'à l'ouverture du plateau (le QG reste léger).
let QUIZ = null; let CAROLS = [];
export async function loadShowDeps() {
  if (!QUIZ) { const [q, r] = await Promise.all([import('./quiz-bank.js'), import('./radio.js')]); QUIZ = q.QUIZ; CAROLS = r.MELODIES; }
}
// Horloge commune : l'heure du serveur (en-tête Date), pour que tous les téléphones voient la même chose au même moment.
let skew = 0;
const now = () => Date.now() + skew;
async function syncSkew() {
  try { const t0 = Date.now(); const r = await fetch(`version.json?t=${t0}`, { method: 'HEAD', cache: 'no-store' }); const d = Date.parse(r.headers.get('date') || ''); if (d) { const off = d + 500 - (t0 + Date.now()) / 2; skew = Math.abs(off) > 1500 ? off : 0; } } catch { /* heure du téléphone */ }
}

export const SHOW_PTS = { rank: [15, 10, 6], play: 3 };
const Q_MS = 10000;     // temps pour répondre
const REV_MS = 4500;    // bonne réponse + qui a trouvé
const ROUND_MS = 3000;  // carton de manche
const INTRO_MS = 5000;
const MID_MS = 6000;    // classement provisoire
const SPIN_MS = 7000;   // la roue tourne deux fois
const DREV_MS = 5500;   // résultat du duel
const DUEL_WIN = 300, BET_WIN = 100;
// Points d'une bonne réponse selon l'ordre d'arrivée : le plus rapide gagne le plus.
export const ORDER_PTS = [200, 150, 120]; export const LATE_PTS = 80;
const orderPts = (i) => ORDER_PTS[i] ?? LATE_PTS;
const CLIP_S = 12; // durée des extraits musicaux de l’organisateur (secondes)
const TEST_KEY = 'hk-show-test';
const HUES = ['#ff2b2b', '#3b9bff', '#ffd23b', '#3bff7a'];
export const REACTIONS = ['😂', '🔥', '😱', '👏'];

// ---------- Banque de questions ----------
const FLAGS = [
  ['🇯🇵', 'Japon'], ['🇧🇷', 'Brésil'], ['🇨🇦', 'Canada'], ['🇮🇹', 'Italie'], ['🇩🇪', 'Allemagne'], ['🇪🇸', 'Espagne'],
  ['🇬🇧', 'Royaume-Uni'], ['🇺🇸', 'États-Unis'], ['🇲🇽', 'Mexique'], ['🇸🇪', 'Suède'], ['🇳🇴', 'Norvège'], ['🇫🇮', 'Finlande'],
  ['🇬🇷', 'Grèce'], ['🇵🇹', 'Portugal'], ['🇮🇪', 'Irlande'], ['🇨🇭', 'Suisse'], ['🇧🇪', 'Belgique'], ['🇳🇱', 'Pays-Bas'],
  ['🇦🇺', 'Australie'], ['🇮🇳', 'Inde'], ['🇰🇷', 'Corée du Sud'], ['🇦🇷', 'Argentine'], ['🇿🇦', 'Afrique du Sud'], ['🇹🇷', 'Turquie'],
  ['🇮🇸', 'Islande'], ['🇩🇰', 'Danemark'], ['🇵🇱', 'Pologne'], ['🇪🇬', 'Égypte'], ['🇲🇦', 'Maroc'], ['🇨🇳', 'Chine'],
];
const REBUS = [
  ['🦁👑', 'Le Roi Lion'], ['❄️👸', 'La Reine des neiges'], ['🚢🧊💔', 'Titanic'], ['🦖🏝️', 'Jurassic Park'],
  ['👽📞🏠', 'E.T.'], ['⏰🔙🚗', 'Retour vers le futur'], ['🤠🧸🚀', 'Toy Story'], ['🐠🔍', 'Le Monde de Nemo'],
  ['🐀👨‍🍳', 'Ratatouille'], ['🦈🌊', 'Les Dents de la mer'], ['🐼🥋', 'Kung Fu Panda'], ['👻🚫', 'SOS Fantômes'],
  ['🏠🧒🎄✈️', 'Maman, j’ai raté l’avion'], ['🍫🏭🎩', 'Charlie et la Chocolaterie'], ['🧙‍♂️💍🌋', 'Le Seigneur des anneaux'],
  ['⚡👓🧙', 'Harry Potter'], ['🏴‍☠️🌊⚓', 'Pirates des Caraïbes'], ['🦍🏙️', 'King Kong'], ['🧞🪔🐒', 'Aladdin'], ['🐭🏰✨', 'Cendrillon'],
];
const FILMS_EXTRA = ['Le Grinch', 'Elfe', 'Gremlins', 'Les Goonies', 'Shrek', 'Le Livre de la jungle', 'Mary Poppins', 'Avatar', 'Star Wars', 'Indiana Jones'];
// Blind test « remix pixel » : grands classiques (domaine public) + chants de Noël, rejoués avec basse et batterie 8-bit.
const CL = (id, t, bpm, m) => ({ id, t, bpm, notes: m.flat() });
const CLASSICS = [
  CL('joie', 'L’Hymne à la joie · Beethoven', 150, [[64,1],[64,1],[65,1],[67,1],[67,1],[65,1],[64,1],[62,1],[60,1],[60,1],[62,1],[64,1],[64,1.5],[62,.5],[62,2],
    [64,1],[64,1],[65,1],[67,1],[67,1],[65,1],[64,1],[62,1],[60,1],[60,1],[62,1],[64,1],[62,1.5],[60,.5],[60,2]]),
  CL('elise', 'La Lettre à Élise · Beethoven', 132, [[76,.5],[75,.5],[76,.5],[75,.5],[76,.5],[71,.5],[74,.5],[72,.5],[69,1.5],[60,.5],[64,.5],[69,.5],[71,1.5],[64,.5],[68,.5],[71,.5],[72,1.5],[64,.5],
    [76,.5],[75,.5],[76,.5],[75,.5],[76,.5],[71,.5],[74,.5],[72,.5],[69,1.5]]),
  CL('grieg', 'Dans l’antre du roi de la montagne · Grieg', 160, [[59,.5],[61,.5],[62,.5],[64,.5],[66,.5],[62,.5],[66,1],[65,.5],[61,.5],[65,1],[64,.5],[60,.5],[64,1],
    [59,.5],[61,.5],[62,.5],[64,.5],[66,.5],[62,.5],[66,.5],[71,.5],[69,.5],[66,.5],[62,.5],[66,.5],[69,2]]),
  CL('cancan', 'French Cancan · Offenbach', 170, [[67,1],[67,1],[69,.5],[72,.5],[71,.5],[69,.5],[74,1],[74,1],[74,.5],[76,.5],[71,.5],[72,.5],[69,1],[69,1],[69,.5],[72,.5],[71,.5],[69,.5],[67,.5],[79,.5],[78,.5],[76,.5],[74,.5],[72,.5],[71,.5],[69,.5],[67,2]]),
  CL('turque', 'La Marche turque · Mozart', 132, [[71,.25],[69,.25],[68,.25],[69,.25],[72,1],[74,.25],[72,.25],[71,.25],[72,.25],[76,1],[77,.25],[76,.25],[75,.25],[76,.25],[83,.25],[81,.25],[80,.25],[81,.25],[83,.25],[81,.25],[80,.25],[81,.25],[84,1],
    [81,.5],[84,.5],[83,.5],[81,.5],[79,.5],[81,.5],[83,.5],[81,.5],[79,.5],[81,.5],[83,.5],[81,.5],[79,.5],[78,.5],[76,1]]),
  CL('carmen', 'Carmen, la Habanera · Bizet', 120, [[74,1.5],[73,.5],[72,1],[72,1],[71,1.5],[70,.5],[69,1],[69,1],[68,1.5],[67,.5],[66,1],[65,1],[64,.5],[65,.5],[64,.5],[63,.5],[62,2]]),
];
const MUSIC_DECOYS = ['Le Boléro · Ravel', 'Les Quatre Saisons · Vivaldi', 'Le Lac des cygnes · Tchaïkovski', 'La Truite · Schubert', 'Petit Papa Noël', 'Il est né le divin enfant', 'Jingle Bell Rock'];

const rng = (seed) => { let h = 2166136261; for (const c of String(seed)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return () => { h = (Math.imul(h ^ (h >>> 15), 2246822507) + 0x6d2b79f5) >>> 0; return h / 4294967296; }; };
const shuffle = (a, r) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const mcq = (r, ok, pool) => { const opts = shuffle([ok, ...shuffle(pool.filter((x) => x !== ok), r).slice(0, 3)], r); return { opts, ok: opts.indexOf(ok) }; };

export const ROUNDS = [
  { id: 'quiz', t: 'Culture express', e: '🧠', d: 'Vite, 10 secondes par question !' },
  { id: 'blind', t: 'Blind test remix pixel', e: '🎵', d: 'Grands classiques et chants de Noël en version 8-bit. Monte le son !' },
  { id: 'flag', t: 'D’où ça vient ?', e: '🌍', d: 'Un drapeau : de quel pays ?' },
  { id: 'rebus', t: 'Le rébus ciné', e: '🎬', d: 'Des émojis cachent un film.' },
  { id: 'wheel', t: 'La Roue du duel', e: '🎡', d: 'La roue choisit deux joueurs. Les autres parient sur le gagnant !' },
];
// Le déroulé : manches, roue du duel, classement provisoire.
const STRUCT = [['r', 0, 4], ['r', 1, 4], ['w', 0], ['m'], ['r', 2, 3], ['r', 3, 3], ['w', 1]];
export const NQ = 14;

// Les questions d'une émission : les mêmes pour tout le monde (tirées au sort à partir de son identifiant).
export function buildShow(sid, clips = []) {
  const r = rng(`show:${sid}`);
  const qs = [];
  const themes = shuffle(Object.keys(QUIZ), r);
  const quizQ = (i) => { const bank = QUIZ[themes[i % themes.length]]; const [q, ok, ...bad] = bank[Math.floor(r() * bank.length)]; const opts = shuffle([ok, ...bad], r); return { kind: 'text', q, opts, ok: opts.indexOf(ok) }; };
  for (let i = 0; i < 4; i++) qs.push({ round: 0, ...quizQ(i) });
  // Blind test : d'abord les extraits de l'organisateur (ses MP3), complétés par les remix pixel intégrés.
  const mine = shuffle(clips.filter((c) => c?.id && c.t), r).slice(0, 4);
  const cls = shuffle(CLASSICS, r).slice(0, Math.max(0, 3 - mine.length)); const carol = mine.length < 4 ? shuffle(CAROLS, r)[0] : null;
  const builtin = [...cls, ...(carol ? [carol] : [])].slice(0, 4 - mine.length);
  const titles = [...CLASSICS.map((m) => m.t), ...CAROLS.map((m) => m.t), ...MUSIC_DECOYS];
  const clipTitles = clips.map((c) => c.t);
  const music = shuffle([...mine.map((c) => ({ clip: c })), ...builtin.map((m) => ({ mel: m }))], r);
  for (const m of music) {
    if (m.clip) {
      const c = m.clip; const seen = new Set([c.t]); const bad = [];
      for (const x of [...(c.bad || []), ...shuffle(clipTitles, r), ...shuffle(titles, r)]) { if (x && !seen.has(x)) { seen.add(x); bad.push(x); } if (bad.length === 3) break; }
      const opts = shuffle([c.t, ...bad], r);
      qs.push({ round: 1, kind: 'blind', q: 'Quel est ce morceau ?', clip: c.id, opts, ok: opts.indexOf(c.t) });
    } else qs.push({ round: 1, kind: 'blind', q: 'Quel est ce morceau ?', mel: m.mel.id, ...mcq(r, m.mel.t, titles) });
  }
  const names = FLAGS.map((f) => f[1]);
  for (const [e, n] of shuffle(FLAGS, r).slice(0, 3)) qs.push({ round: 2, kind: 'big', big: e, q: 'De quel pays vient ce drapeau ?', ...mcq(r, n, names) });
  const films = [...REBUS.map((x) => x[1]), ...FILMS_EXTRA];
  for (const [e, n] of shuffle(REBUS, r).slice(0, 3)) qs.push({ round: 3, kind: 'big', big: e, q: 'Quel film se cache derrière ce rébus ?', ...mcq(r, n, films) });
  const duels = [quizQ(5), quizQ(6)].map((q) => ({ round: 4, ...q }));
  return { qs, duels };
}
const qOf = (tl, qi) => (qi >= 40 && qi < 50 ? tl.duels[qi - 40] : tl.qs[qi]);

export function timeline(show, withQs = false) {
  const b = withQs ? buildShow(show.sid, show.clips || []) : { qs: [], duels: [] };
  const t0 = new Date(show.at).getTime();
  const slots = [];
  let t = t0;
  const push = (type, ms, extra = {}) => { slots.push({ type, from: t, to: t + ms, ...extra }); t += ms; };
  push('intro', INTRO_MS);
  let qi = 0;
  for (const it of STRUCT) {
    if (it[0] === 'r') { push('round', ROUND_MS, { round: it[1] }); for (let k = 0; k < it[2]; k++) { push('q', Q_MS, { qi }); push('rev', REV_MS, { qi }); qi++; } }
    else if (it[0] === 'w') { push('round', ROUND_MS, { round: 4, w: it[1] }); push('wheel', SPIN_MS, { w: it[1], before: qi }); push('dq', Q_MS, { w: it[1], qi: 40 + it[1], before: qi }); push('drev', DREV_MS, { w: it[1], qi: 40 + it[1], before: qi }); }
    else push('mid', MID_MS);
  }
  push('end', 0);
  return { ...b, slots, start: t0, end: t };
}
export function slotAt(tl, t = now()) {
  if (t < tl.start) return { type: 'lobby' };
  return tl.slots.find((s) => t >= s.from && t < s.to) || { type: 'end' };
}
export const gain = (ms) => 100 + Math.max(0, Math.round(((Q_MS - ms) / Q_MS) * 100));

// Réponses valides : l'heure du serveur (« at ») fait foi. Une réponse arrivée après la fin ne compte pas,
// et le temps de réponse ne peut pas être plus court que ce que le serveur a vu (marge réseau 2 s).
function valid(tl, a) {
  const sl = tl.slots.find((z) => (z.type === 'q' || z.type === 'dq') && z.qi === a.qi); const srv = Date.parse(a.at || '');
  let ms = Number(a.ms) || 0;
  if (sl && srv) { if (srv > sl.to + 2500) return null; ms = Math.max(ms, srv - sl.from - 2000); }
  return Math.min(Q_MS, Math.max(0, ms));
}
function betValid(tl, a) {
  const sl = tl.slots.find((z) => z.type === 'dq' && z.w === a.qi - 50); const srv = Date.parse(a.at || '');
  return !(sl && srv && srv > sl.to + 2500);
}
// Duellistes : deux joueurs tirés au sort parmi ceux qui ont déjà répondu à une question (même tirage partout).
export function duelPair(tl, answers, sid, w) {
  const before = tl.slots.find((z) => z.type === 'wheel' && z.w === w)?.before ?? NQ;
  const active = [...new Set(answers.filter((a) => a.qi < before && valid(tl, a) != null).map((a) => a.pid))].sort();
  let pool = active;
  if (w === 1) { const p0 = duelPair(tl, answers, sid, 0); if (p0 && active.length >= 4) pool = active.filter((x) => !p0.includes(x)); }
  if (pool.length < 2) return null;
  const r = rng(`${sid}:duel${w}`);
  const a = pool[Math.floor(r() * pool.length)];
  const rest = pool.filter((x) => x !== a);
  return [a, rest[Math.floor(r() * rest.length)]];
}
export function duelResult(tl, answers, sid, w) {
  const pair = duelPair(tl, answers, sid, w); if (!pair) return null;
  const q = tl.duels[w];
  const res = pair.map((pid) => { const a = answers.find((x) => x.qi === 40 + w && x.pid === pid); const ms = a ? valid(tl, a) : null; return { pid, a: a?.a, ms, ok: !!a && ms != null && a.a === q.ok }; });
  const oks = res.filter((x) => x.ok).sort((x, y) => x.ms - y.ms);
  const winner = oks.length ? oks[0].pid : null;
  const bets = answers.filter((x) => x.qi === 50 + w && !pair.includes(x.pid) && betValid(tl, x)).map((x) => ({ pid: x.pid, on: pair[x.a] }));
  return { pair, res, winner, bets };
}

// Bonnes réponses d'une question, de la plus rapide à la plus lente, avec leurs points.
export function rightOrder(tl, answers, qi) {
  const q = tl.qs[qi]; if (!q) return [];
  return answers.filter((a) => a.qi === qi && a.a === q.ok).map((a) => ({ ...a, ms: valid(tl, a) })).filter((a) => a.ms != null)
    .sort((a, b) => a.ms - b.ms || String(a.pid).localeCompare(String(b.pid))).map((a, i) => ({ ...a, rank: i, pts: orderPts(i) }));
}
// Classement : bonnes réponses (points selon l'ordre d'arrivée), duel gagné, pari réussi.
export function ranking(tl, answers, regs, sid) {
  const by = {};
  const get = (pid, name = '?') => by[pid] || (by[pid] = { pid, name, pts: 0, good: 0, n: 0, streak: 0, best: 0 });
  for (const r of regs) get(r.pid, r.name);
  const sorted = [...answers].sort((a, b) => a.qi - b.qi);
  const ptsOf = {};
  for (let qi = 0; qi < tl.qs.length; qi++) for (const x of rightOrder(tl, answers, qi)) ptsOf[`${qi}_${x.pid}`] = x.pts;
  for (const a of sorted) {
    if (a.qi >= 40) continue;
    const q = tl.qs[a.qi]; if (!q) continue;
    const x = get(a.pid); x.n++;
    const ms = valid(tl, a);
    if (ms != null && a.a === q.ok) { x.good++; x.pts += ptsOf[`${a.qi}_${a.pid}`] || LATE_PTS; x.streak++; x.best = Math.max(x.best, x.streak); } else x.streak = 0;
  }
  for (const w of [0, 1]) {
    if (!tl.slots.some((z) => z.type === 'drev' && z.w === w && now() >= z.from)) continue;
    const d = duelResult(tl, answers, sid, w); if (!d) continue;
    if (d.winner) get(d.winner).pts += DUEL_WIN;
    for (const b of d.bets) if (d.winner && b.on === d.winner) get(b.pid).pts += BET_WIN;
  }
  return Object.values(by).sort((a, b) => b.pts - a.pts || b.good - a.good || a.name.localeCompare(b.name));
}
// Points au tableau de Hawkins : podium + bonus de participation (au moins une réponse).
export function showPoints(rank) {
  const out = {};
  rank.filter((x) => x.n > 0).forEach((x, i) => { out[x.pid] = [(SHOW_PTS.rank[i] || 0) + SHOW_PTS.play, i < 3 ? i + 1 : 0]; });
  return out;
}

// ---------- Visibilité ----------
export const showTest = () => localStorage.getItem(TEST_KEY) === '1';
export function setShowTest(on) { if (on) localStorage.setItem(TEST_KEY, '1'); else localStorage.removeItem(TEST_KEY); }
export function currentShow(cfg) {
  const s = cfg?.game?.show;
  if (!s?.sid || !s.at) return null;
  if (!(s.open && !s.test) && !showTest()) return null;
  if (now() > timeline(s).end + 6 * 3600e3) return null; // disparaît 6 h après la fin
  return s;
}
export function showPhase(s) {
  const tl = timeline(s); const t = now();
  return t < tl.start ? 'soon' : t < tl.end ? 'live' : 'over';
}

// ---------- Musique « remix pixel » : mélodie carrée + basse triangle + batterie 8-bit ----------
let playing = null;
let noiseBuf = null;
function playMelody(id) {
  stopMelody();
  const m = [...CLASSICS, ...CAROLS].find((x) => x.id === id); const o = audioOut();
  if (!m || !o) return;
  const { c, master } = o;
  if (c.state === 'suspended') c.resume().catch(() => {});
  const bus = c.createGain(); bus.gain.value = 0.2; bus.connect(master);
  if (!noiseBuf) { noiseBuf = c.createBuffer(1, c.sampleRate * 0.2, c.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const spb = 60 / m.bpm; const t0 = c.currentTime + 0.05; const end = t0 + 9.5;
  const note = (type, f, t, d, v) => { const os = c.createOscillator(), g = c.createGain(); os.type = type; os.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + d); os.connect(g); g.connect(bus); os.start(t); os.stop(t + d + 0.02); };
  const hz = (n) => 440 * 2 ** ((n - 69) / 12);
  // Mélodie (rejouée en boucle jusqu'à la fin du temps), et on garde la note en cours pour la basse.
  let t = t0; const lead = [];
  while (t < end) for (let i = 0; i + 1 < m.notes.length && t < end; i += 2) { const [n, d] = [m.notes[i], m.notes[i + 1]]; if (n) { note('square', hz(n), t, d * spb * 0.9, 0.42); lead.push([t, n]); } t += d * spb; }
  // Basse : la note de mélodie du moment, deux octaves plus bas, en croches.
  for (let bt = t0; bt < end; bt += spb / 2) { const cur = [...lead].reverse().find((x) => x[0] <= bt + 0.01); if (cur) note('triangle', hz(36 + (cur[1] % 12)), bt, spb * 0.42, 0.55); }
  // Batterie : grosse caisse à chaque temps, caisse claire sur 2 et 4, charleston entre les temps.
  let beat = 0;
  for (let bt = t0; bt < end; bt += spb, beat++) {
    const k = c.createOscillator(), kg = c.createGain(); k.frequency.setValueAtTime(140, bt); k.frequency.exponentialRampToValueAtTime(40, bt + 0.12); kg.gain.setValueAtTime(0.9, bt); kg.gain.exponentialRampToValueAtTime(0.001, bt + 0.15); k.connect(kg); kg.connect(bus); k.start(bt); k.stop(bt + 0.16);
    const hit = (at, len, v, hp) => { const s = c.createBufferSource(); s.buffer = noiseBuf; const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp; const g = c.createGain(); g.gain.setValueAtTime(v, at); g.gain.exponentialRampToValueAtTime(0.001, at + len); s.connect(f); f.connect(g); g.connect(bus); s.start(at); s.stop(at + len); };
    if (beat % 2 === 1) hit(bt, 0.14, 0.5, 1500);
    hit(bt + spb / 2, 0.04, 0.25, 7000);
  }
  playing = { bus, c };
}
// Extraits de l'organisateur : chargés une fois (WAV en base64 dans Firestore), joués par le même son que le reste.
const clipBufs = {};
async function loadClip(id) {
  if (clipBufs[id]) return clipBufs[id];
  const d = await backend.get(`showclips/${id}`).catch(() => null); const o = audioOut();
  if (!d?.data || !o) return null;
  const bin = atob(d.data.split(',')[1] || ''); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  clipBufs[id] = await o.c.decodeAudioData(u8.buffer).catch(() => null);
  return clipBufs[id];
}
async function playClip(id) {
  stopMelody(); const o = audioOut(); if (!o) return;
  if (o.c.state === 'suspended') o.c.resume().catch(() => {});
  const buf = await loadClip(id); if (!buf) return;
  stopMelody();
  const bus = o.c.createGain(); bus.gain.value = 0.9; bus.connect(o.master);
  const src = o.c.createBufferSource(); src.buffer = buf; src.connect(bus); src.start();
  playing = { bus, c: o.c };
}
function stopMelody() { if (playing) { try { playing.bus.gain.setValueAtTime(0, playing.c.currentTime); playing.bus.disconnect(); } catch { /* rien */ } playing = null; } }

// ---------- Page joueur ----------
let cache = { sid: '', regs: [], at: 0 };
async function regs(sid, force = false) {
  if (force || cache.sid !== sid || Date.now() - cache.at > 20000) cache = { sid, regs: await backend.list(`show/${sid}/reg`).catch(() => []), at: Date.now() };
  return cache.regs;
}
const fmtCd = (ms) => {
  if (ms <= 0) return '00:00';
  const d = Math.floor(ms / 864e5), h = Math.floor((ms % 864e5) / 36e5), m = Math.floor((ms % 36e5) / 6e4), s = Math.floor((ms % 6e4) / 1e3);
  return d ? `J-${d} · ${h} h ${String(m).padStart(2, '0')}` : h ? `${h} h ${String(m).padStart(2, '0')} min` : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};
export function showChipHtml(cfg) {
  const s = currentShow(cfg); if (!s || location.hash.startsWith('#/show')) return '';
  const ph = showPhase(s); if (ph === 'over') return '';
  const live = ph === 'live';
  return `<a class="chip show-chip ${live ? 'live' : ''}" href="#/show" title="${esc(s.title || 'Le Grand Show')}" aria-label="Événement spécial : ${esc(s.title || 'Le Grand Show')}">🎬${live ? '<i class="show-live">LIVE</i>' : `<small>${esc(fmtCd(new Date(s.at) - now()))}</small>`}</a>`;
}
// Bandeau « le show continue » sur les autres pages pendant le direct : on ne perd jamais la partie.
export function showBackHtml(cfg) {
  const s = currentShow(cfg); if (!s || location.hash.startsWith('#/show') || showPhase(s) !== 'live') return '';
  return `<a class="show-back" href="#/show"><i></i>🎬 <b>${esc(s.title || 'Le Grand Show')}</b> continue · Revenir sur le plateau ›</a>`;
}
export function showTodo(cfg, pid, registered) {
  const s = currentShow(cfg); if (!s) return null;
  const ph = showPhase(s); if (ph === 'over') return null;
  if (ph === 'live') return ['#/show', `🎬 <b>${esc(s.title || 'Le Grand Show')}</b> est en direct : rejoins le plateau !`, 1];
  return registered ? null : ['#/show', `🎬 Événement spécial : <b>${esc(s.title || 'Le Grand Show')}</b>. Inscris-toi !`, 1];
}
export async function isRegistered(cfg, pid) { const s = currentShow(cfg); if (!s) return false; return (await regs(s.sid)).some((r) => r.pid === pid); }

export async function pageShow(me, cfg) {
  const s = currentShow(cfg);
  if (!s) return '<div class="card center"><h2>🎬 Pas d’événement en ce moment</h2><p>Quand l’organisateur prépare un événement spécial, il apparaît ici avec son compte à rebours.</p><a class="btn" href="#/">Retour au QG</a></div>';
  await Promise.all([loadShowDeps(), syncSkew()]);
  return `<div class="show" id="show" data-sid="${esc(s.sid)}">
    <header class="show-top"><span class="show-onair">● ${s.test ? 'ESSAI' : 'EN DIRECT'}</span><h1>${esc(s.title || 'Le Grand Show de Hawkins')}</h1><span class="show-pts" id="show-mypts" hidden></span></header>
    <div class="show-stage" id="show-stage"><div class="spinner"></div></div>
    <div class="show-react" id="show-react" role="group" aria-label="Réactions">${REACTIONS.map((e) => `<button type="button" data-e="${e}" aria-label="Réagir ${e}">${e}</button>`).join('')}</div>
    <div class="show-fx" id="show-fx" aria-hidden="true"></div>
  </div>`;
}

// Un seul plateau actif à la fois (on nettoie l'ancien quand on revient sur la page).
let live = null;
function teardown() { if (!live) return; clearInterval(live.tick); live.unsubs.forEach((u) => { try { u(); } catch { /* rien */ } }); document.removeEventListener('visibilitychange', live.onVis); stopMelody(); live = null; }

export function bindShow(me, cfg) {
  teardown();
  const s = currentShow(cfg); const stage = $('#show-stage');
  if (!s || !stage) return;
  const tl = timeline(s, true);
  const LS = `hk-show-ans-${s.sid}`;
  const myAns = (() => { try { return JSON.parse(localStorage.getItem(LS) || '{}'); } catch { return {}; } })(); // qi -> { a, ms }
  const keepMine = () => { try { localStorage.setItem(LS, JSON.stringify(myAns)); } catch { /* rien */ } };
  let key = ''; let answers = []; let list = []; let lastSec = -1;
  const people = {};
  const st = { tick: null, unsubs: [], onVis: null };
  live = st;
  backend.list('participants').then((ps) => { ps.forEach((p) => { people[p.id] = p; }); key = ''; }).catch(() => {});
  (async () => { for (const q of tl.qs) if (q.clip) await loadClip(q.clip); })(); // les extraits sont prêts avant leur question
  const nm = (pid) => people[pid]?.firstName || list.find((r) => r.pid === pid)?.name || '?';
  const av = (pid, size = 34) => avatarHtml(people[pid] || { firstName: nm(pid) }, size);
  const isReg = () => list.some((r) => r.pid === me.pid);

  // Réactions émoji : elles s'envolent chez tout le monde.
  const fxBox = $('#show-fx');
  const floatFx = (e, pid) => {
    if (!fxBox || !REACTIONS.includes(e)) return;
    const el = document.createElement('span'); el.className = 'fx-pop';
    el.style.left = `${8 + Math.random() * 78}%`; el.style.setProperty('--dx', `${Math.round(Math.random() * 60 - 30)}px`);
    el.innerHTML = `<b>${e}</b>${pid ? av(pid, 22) : ''}`;
    fxBox.appendChild(el); setTimeout(() => el.remove(), 2600);
  };
  let lastFx = 0; let fxN = 0;
  document.querySelectorAll('#show-react button').forEach((b) => b.addEventListener('click', () => {
    const e = b.dataset.e; floatFx(e, me.pid); b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit');
    if (Date.now() - lastFx < 700 || !isReg()) return; // pas plus d'une réaction envoyée toutes les 0,7 s
    lastFx = Date.now(); const id = `${me.pid}_${Date.now()}${fxN++ % 10}`; seenFx.add(id);
    backend.set(`show/${s.sid}/fx/${id}`, { pid: me.pid, e, at: SERVER_NOW }).catch(() => {});
  }));

  const register = async (btn) => {
    if (btn) btn.disabled = true;
    try { await backend.set(`show/${s.sid}/reg/${me.pid}`, { pid: me.pid, name: me.participant.firstName || '?', at: new Date(now()).toISOString() }); list = [...list.filter((r) => r.pid !== me.pid), { pid: me.pid, name: me.participant.firstName || '?' }]; audioOut(); sfx('success'); key = ''; }
    catch (err) { toast(err.message, 'error'); if (btn) btn.disabled = false; }
  };
  const myRank = () => ranking(tl, answers, list, s.sid);
  const myPts = () => { const r = myRank(); const i = r.findIndex((x) => x.pid === me.pid); return i < 0 ? null : { i, x: r[i], r }; };
  const ptsBadge = () => { const el = $('#show-mypts'); const m = myPts(); if (!el) return; el.hidden = !m; if (m) el.innerHTML = `<b>${m.x.pts}</b> pts · ${m.i + 1}<sup>${m.i ? 'e' : 'er'}</sup>${m.x.streak >= 2 ? ` · 🔥${m.x.streak}` : ''}`; };

  const lobby = () => {
    const mine = isReg();
    stage.innerHTML = `<div class="show-lobby">
      <p class="show-kicker">Début dans</p><div class="show-cd" id="show-cd">${esc(fmtCd(tl.start - now()))}</div>
      <p class="show-when">${esc(new Date(s.at).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }))}</p>
      ${mine ? '<p class="show-ok">✅ Tu es inscrit. Reste ici, le show démarre tout seul !</p>' : '<button type="button" class="btn primary big" id="show-reg">🎟️ Je m’inscris</button>'}
      <h3 class="show-h">🎟️ Sur le plateau (${list.length})</h3>
      <div class="show-regs">${list.map((r) => `<span class="pop-in">${av(r.pid, 44)}<small>${esc(r.name)}</small></span>`).join('') || '<p class="muted small">Personne pour l’instant. Sois le premier !</p>'}</div>
      <div class="show-rounds">${ROUNDS.map((r) => `<div><span>${r.e}</span><b>${esc(r.t)}</b><small>${esc(r.d)}</small></div>`).join('')}</div>
      <p class="show-rule">10 secondes par question. Le plus rapide à trouver gagne +${ORDER_PTS[0]}, le 2e +${ORDER_PTS[1]}, le 3e +${ORDER_PTS[2]}, les suivants +${LATE_PTS}. Duel gagné : +${DUEL_WIN}. Pari réussi : +${BET_WIN}. Au tableau de Hawkins : <b>+${SHOW_PTS.rank[0] + SHOW_PTS.play}</b> au 1er, <b>+${SHOW_PTS.rank[1] + SHOW_PTS.play}</b> au 2e, <b>+${SHOW_PTS.rank[2] + SHOW_PTS.play}</b> au 3e, <b>+${SHOW_PTS.play}</b> pour chaque participant. Tape les émojis en bas pour mettre l’ambiance !</p>
      ${mine ? '<button type="button" class="linklike small" id="show-unreg">Me désinscrire</button>' : ''}
    </div>`;
    $('#show-reg')?.addEventListener('click', (e) => register(e.target));
    $('#show-unreg')?.addEventListener('click', async () => { try { await backend.del(`show/${s.sid}/reg/${me.pid}`); list = list.filter((r) => r.pid !== me.pid); key = ''; } catch (err) { toast(err.message, 'error'); } });
  };
  const joinLate = () => {
    stage.innerHTML = `<div class="show-lobby center"><p class="show-kicker">Le show a commencé !</p><p>Tu peux encore rejoindre le plateau pour les questions qui restent.</p><button type="button" class="btn primary big" id="show-late">🎟️ Rejoindre le plateau</button></div>`;
    $('#show-late').addEventListener('click', (e) => register(e.target));
  };

  const answerStrip = (qi) => {
    const who = answers.filter((a) => a.qi === qi);
    return `<div class="show-who"><span>${who.map((a) => `<i class="pop-in">${av(a.pid, 26)}</i>`).join('')}</span><small>🔒 ${who.length}/${list.length} ${who.length > 1 ? 'ont' : 'a'} répondu</small></div>`;
  };
  const top3 = () => { const r = myRank().filter((x) => x.n > 0); return `<div class="show-mini">${r.slice(0, 3).map((x, i) => `<span class="${x.pid === me.pid ? 'me' : ''}">${['🥇', '🥈', '🥉'][i]}${av(x.pid, 22)}<b>${x.pts}</b></span>`).join('')}</div>`; };
  // Mises à jour en direct sans tout redessiner.
  const liveBits = () => {
    const sl = slotAt(tl);
    const w = $('#show-who-box'); if (w && (sl.type === 'q' || sl.type === 'dq')) w.innerHTML = answerStrip(sl.qi);
    const bt = $('#show-bets'); if (bt && sl.w != null) { const pair = duelPair(tl, answers, s.sid, sl.w); if (pair) bt.innerHTML = betsHtml(pair, sl.w); }
    ptsBadge();
  };

  const question = (sl) => {
    const q = tl.qs[sl.qi]; const r = ROUNDS[q.round];
    const done = myAns[sl.qi];
    stage.innerHTML = `<div class="show-q">
      <div class="show-qhead"><span>${r.e} ${esc(r.t)}</span><b>${sl.qi + 1} / ${NQ}</b></div>
      <div class="show-timer"><i id="show-bar"></i><em id="show-sec">10</em></div>
      ${q.kind === 'blind' ? '<button type="button" class="show-play" id="show-play"><span class="eq"><i></i><i></i><i></i><i></i><i></i></span>Réécouter</button>' : q.kind === 'big' ? `<div class="show-big">${esc(q.big)}</div>` : ''}
      <p class="show-question">${esc(q.q)}</p>
      <div class="show-opts">${q.opts.map((o, k) => `<button type="button" class="show-opt ${done && done.a === k ? 'picked' : ''}" data-k="${k}" style="--h:${HUES[k]};--i:${k}" ${done ? 'disabled' : ''}><b>${'ABCD'[k]}</b><span>${esc(o)}</span></button>`).join('')}</div>
      <div id="show-who-box">${answerStrip(sl.qi)}</div>
    </div>`;
    if (q.kind === 'blind') { const go = () => (q.clip ? playClip(q.clip) : playMelody(q.mel)); go(); $('#show-play').addEventListener('click', go); } else beep(660, 0.1, 'square', 0.06);
    bindOpts(sl);
  };
  const bindOpts = (sl) => stage.querySelectorAll('.show-opt').forEach((b) => b.addEventListener('click', async () => {
    if (myAns[sl.qi] || now() >= sl.to) return;
    const k = Number(b.dataset.k); const ms = Math.max(0, Math.min(Q_MS, now() - sl.from));
    myAns[sl.qi] = { a: k, ms }; keepMine();
    stage.querySelectorAll('.show-opt').forEach((x) => { x.disabled = true; });
    b.classList.add('picked'); sfx('click');
    try { await backend.set(`show/${s.sid}/ans/${sl.qi}_${me.pid}`, { pid: me.pid, qi: sl.qi, a: k, ms: Math.round(ms), at: SERVER_NOW }); }
    catch (err) { if (!/refus|permission/i.test(err.message) || !answers.some((a) => a.qi === sl.qi && a.pid === me.pid)) toast(`Réponse non enregistrée : ${err.message}`, 'error'); }
  }));

  const reveal = (sl) => {
    stopMelody();
    const q = tl.qs[sl.qi]; const mine = myAns[sl.qi];
    const good = mine && mine.a === q.ok;
    const right = rightOrder(tl, answers, sl.qi); const meR = right.find((a) => a.pid === me.pid);
    const m = myPts();
    stage.innerHTML = `<div class="show-q rev">
      <div class="show-qhead"><span>${ROUNDS[q.round].e} ${esc(ROUNDS[q.round].t)}</span><b>${sl.qi + 1} / ${NQ}</b></div>
      ${q.kind === 'big' ? `<div class="show-big small">${esc(q.big)}</div>` : ''}
      <p class="show-question">${esc(q.q)}</p>
      <div class="show-opts">${q.opts.map((o, k) => `<div class="show-opt ${k === q.ok ? 'good' : mine && mine.a === k ? 'bad' : 'dim'}" style="--h:${HUES[k]}"><b>${'ABCD'[k]}</b><span>${esc(o)}</span></div>`).join('')}</div>
      <p class="show-verdict ${good ? 'ok' : 'ko'}">${!mine ? '⏰ Trop tard !' : good ? `✅ +${meR ? meR.pts : '…'} points${meR ? ` (${meR.rank + 1}${meR.rank ? 'e' : 'er'})` : ''}${m?.x.streak >= 2 ? ` · 🔥 Série de ${m.x.streak} !` : ''}` : '❌ Raté !'}</p>
      <div class="show-right">${right.length ? right.map((a, i) => `<span class="pop-in" style="--d:${i * 90}ms">${av(a.pid, 30)}<small>${['🥇', '🥈', '🥉'][i] || ''} ${esc(nm(a.pid))} <b>+${a.pts}</b></small></span>`).join('') : '<small class="muted">Personne n’a trouvé 😅</small>'}</div>
      ${top3()}
    </div>`;
    if (good) { beep(1046, 0.1, 'square', 0.09); setTimeout(() => beep(1568, 0.12, 'square', 0.08), 110); } else if (mine) sfx('error');
  };

  // ---- La roue du duel ----
  const wheelHtml = (pool, pair) => {
    const n = Math.max(pool.length, 2);
    return `<div class="wheel" style="--n:${n}">${pool.map((pid, i) => `<span class="w-seat ${pair.includes(pid) ? 'chosen' : ''}" data-pid="${esc(pid)}" style="--a:${(360 / n) * i}deg">${av(pid, 40)}<small>${esc(nm(pid))}</small></span>`).join('')}<i class="w-arrow" id="w-arrow"></i><b class="w-hub">🎡</b></div>`;
  };
  const wheel = (sl) => {
    const pair = duelPair(tl, answers, s.sid, sl.w);
    if (!pair) { stage.innerHTML = '<div class="show-card"><p class="show-kicker">La Roue du duel</p><div class="show-re">🎡</div><p>Pas assez de joueurs actifs pour un duel. On continue !</p></div>'; return; }
    const pool = [...new Set([...answers.filter((a) => a.qi < sl.before).map((a) => a.pid), ...pair])].sort();
    stage.innerHTML = `<div class="show-wheel"><p class="show-kicker">La roue choisit…</p>${wheelHtml(pool, [])}<p class="show-duo" id="w-duo"></p></div>`;
    const arrow = $('#w-arrow'); const ang = (pid) => (360 / pool.length) * pool.indexOf(pid);
    const el = now() - sl.from;
    const pickA = 360 * 4 + ang(pair[0]); const pickB = pickA + 360 * 3 + ((ang(pair[1]) - ang(pair[0]) + 360) % 360);
    const mark = (pid) => { stage.querySelector(`.w-seat[data-pid="${CSS.escape(pid)}"]`)?.classList.add('chosen'); beep(880, 0.15, 'square', 0.08); };
    const duo = () => { const d = $('#w-duo'); if (d) d.innerHTML = `<b>${esc(nm(pair[0]))}</b> <em>VS</em> <b>${esc(nm(pair[1]))}</b>`; sfx('reveal'); };
    const spin = (deg, ms) => { if (!arrow) return; arrow.style.transition = `transform ${ms}ms cubic-bezier(.15,.7,.2,1)`; arrow.style.transform = `rotate(${deg}deg)`; let k = 0; const n = 14; const tk = () => { if (k++ < n && arrow.isConnected) { beep(500 + k * 25, 0.03, 'square', 0.04); setTimeout(tk, 60 + k * k * 1.2); } }; tk(); };
    if (el < 2800) { arrow.style.transform = 'rotate(0deg)'; requestAnimationFrame(() => spin(pickA, 2800 - el)); setTimeout(() => { mark(pair[0]); setTimeout(() => spin(pickB, 2600), 300); }, 2800 - el); setTimeout(() => { mark(pair[1]); duo(); }, 5800 - el); }
    else if (el < 5800) { arrow.style.transform = `rotate(${pickA}deg)`; mark(pair[0]); requestAnimationFrame(() => spin(pickB, Math.max(300, 5800 - el - 100))); setTimeout(() => { mark(pair[1]); duo(); }, Math.max(0, 5800 - el)); }
    else { arrow.style.transform = `rotate(${pickB}deg)`; mark(pair[0]); mark(pair[1]); duo(); }
  };
  const betsHtml = (pair, w) => {
    const bets = answers.filter((x) => x.qi === 50 + w && !pair.includes(x.pid));
    return pair.map((pid, k) => `<span>${bets.filter((b) => b.a === k).map((b) => `<i class="pop-in">${av(b.pid, 20)}</i>`).join('')}</span>`).join('<em>paris</em>');
  };
  const duelQ = (sl) => {
    const pair = duelPair(tl, answers, s.sid, sl.w);
    if (!pair) { stage.innerHTML = '<div class="show-card"><div class="show-re">🎡</div><p>Pas de duel cette fois.</p></div>'; return; }
    const q = tl.duels[sl.w]; const amIn = pair.includes(me.pid);
    const done = myAns[sl.qi]; const bet = myAns[50 + sl.w];
    stage.innerHTML = `<div class="show-q duel">
      <div class="show-vs">${pair.map((pid, k) => `<button type="button" class="vs-p ${bet && bet.a === k ? 'bet' : ''}" data-k="${k}" ${amIn || bet ? 'disabled' : ''}>${av(pid, 54)}<b>${esc(nm(pid))}</b>${amIn ? '' : '<small>Je parie !</small>'}</button>`).join('<em>VS</em>')}</div>
      <div class="show-bets" id="show-bets">${betsHtml(pair, sl.w)}</div>
      <div class="show-timer"><i id="show-bar"></i><em id="show-sec">10</em></div>
      <p class="show-question">${esc(q.q)}</p>
      ${amIn ? `<p class="show-ok">⚔️ C’est ton duel ! Le plus rapide avec la bonne réponse gagne +${DUEL_WIN}.</p><div class="show-opts">${q.opts.map((o, k) => `<button type="button" class="show-opt ${done && done.a === k ? 'picked' : ''}" data-k="${k}" style="--h:${HUES[k]};--i:${k}" ${done ? 'disabled' : ''}><b>${'ABCD'[k]}</b><span>${esc(o)}</span></button>`).join('')}</div>`
        : `<p class="small muted center">${bet ? `Pari enregistré sur <b>${esc(nm(pair[bet.a]))}</b> : +${BET_WIN} s’il gagne !` : `Touche le joueur qui va gagner : +${BET_WIN} si tu as raison.`}</p><div class="show-opts">${q.opts.map((o, k) => `<div class="show-opt dim" style="--h:${HUES[k]}"><b>${'ABCD'[k]}</b><span>${esc(o)}</span></div>`).join('')}</div>`}
    </div>`;
    if (amIn) bindOpts(sl);
    stage.querySelectorAll('.vs-p:not([disabled])').forEach((b) => b.addEventListener('click', async () => {
      if (myAns[50 + sl.w] || now() >= sl.to) return;
      const k = Number(b.dataset.k); myAns[50 + sl.w] = { a: k, ms: 0 }; keepMine(); sfx('click');
      try { await backend.set(`show/${s.sid}/ans/${50 + sl.w}_${me.pid}`, { pid: me.pid, qi: 50 + sl.w, a: k, ms: 0, at: SERVER_NOW }); } catch (err) { toast(err.message, 'error'); }
      key = '';
    }));
  };
  const duelRev = (sl) => {
    const d = duelResult(tl, answers, s.sid, sl.w);
    if (!d) { stage.innerHTML = '<div class="show-card"><div class="show-re">🎡</div><p>Pas de duel cette fois.</p></div>'; return; }
    const q = tl.duels[sl.w];
    const myBet = d.bets.find((b) => b.pid === me.pid);
    const winners = d.bets.filter((b) => d.winner && b.on === d.winner);
    stage.innerHTML = `<div class="show-q duel rev">
      <p class="show-kicker">${d.winner ? 'Vainqueur du duel' : 'Match nul !'}</p>
      <div class="show-vs">${d.res.map((x) => `<div class="vs-p ${x.pid === d.winner ? 'win' : d.winner ? 'lose' : ''}">${av(x.pid, x.pid === d.winner ? 70 : 48)}<b>${esc(nm(x.pid))}</b><small>${x.a == null ? '⏰ pas de réponse' : x.ok ? `✅ en ${(x.ms / 1000).toFixed(1)} s` : '❌'}</small>${x.pid === d.winner ? `<em class="vs-plus">+${DUEL_WIN}</em>` : ''}</div>`).join('<em>VS</em>')}</div>
      <p class="show-question small">${esc(q.q)} <b class="ok-text">${esc(q.opts[q.ok])}</b></p>
      <p class="show-verdict ${myBet && d.winner && myBet.on === d.winner ? 'ok' : ''}">${d.pair.includes(me.pid) ? (d.winner === me.pid ? '🏆 Tu gagnes le duel !' : d.winner ? '😤 Perdu…' : '🤝 Égalité') : myBet ? (d.winner && myBet.on === d.winner ? `🎯 Pari gagné : +${BET_WIN}` : '💸 Pari perdu') : ''}</p>
      <div class="show-right">${winners.map((b, i) => `<span class="pop-in" style="--d:${i * 90}ms">${av(b.pid, 26)}<small>🎯 +${BET_WIN}</small></span>`).join('')}</div>
    </div>`;
    if (d.winner) { sfx('success'); if (d.winner === me.pid) for (let i = 0; i < 10; i++) setTimeout(() => floatFx(['🔥', '👏'][i % 2]), i * 120); }
  };

  const board = (final) => {
    const rank = myRank(); const pts = showPoints(rank);
    const medal = ['🥇', '🥈', '🥉'];
    const top = rank.filter((x) => x.n > 0).slice(0, 3);
    const me_i = rank.findIndex((x) => x.pid === me.pid);
    stage.innerHTML = `<div class="show-board ${final ? 'final' : ''}">
      <p class="show-kicker">${final ? 'Résultats finaux' : 'Classement à la mi-temps'}</p>
      ${final && top.length ? `<div class="show-podium">${[1, 0, 2].filter((i) => top[i]).map((i) => `<div class="pod p${i + 1}">${av(top[i].pid, i ? 48 : 64)}<b>${esc(top[i].name)}</b><small>${top[i].pts} pts</small><i>${medal[i]}</i></div>`).join('')}</div>` : ''}
      <ol class="show-rank">${rank.map((x, i) => `<li class="${x.pid === me.pid ? 'me' : ''}" style="--d:${i * 80}ms"><i>${medal[i] || `${i + 1}.`}</i>${av(x.pid, 28)}<span>${esc(x.name)}${x.best >= 3 ? ' 🔥' : ''}</span><small>${x.good}/${NQ}</small><b>${x.pts}</b>${final && pts[x.pid] && !s.test ? `<em>+${pts[x.pid][0]}</em>` : ''}</li>`).join('') || '<li class="muted">Aucune réponse.</li>'}</ol>
      ${final ? `<p class="small muted center">${s.test ? 'Partie d’essai : aucun point au tableau de Hawkins.' : `Les points (+${SHOW_PTS.rank.map((n) => n + SHOW_PTS.play).join(' / +')} pour le podium, +${SHOW_PTS.play} pour chaque participant) arrivent au tableau de Hawkins dès que l’organisateur valide.`}</p>` : ''}
    </div>`;
    if (final && me_i >= 0 && me_i < 3) { sfx('success'); for (let i = 0; i < 12; i++) setTimeout(() => floatFx(['🔥', '👏'][i % 2]), i * 150); }
  };

  const render = () => {
    if (!stage.isConnected) { teardown(); return; }
    const sl = slotAt(tl);
    const k = sl.qi != null ? `${sl.type}${sl.qi}` : sl.type === 'round' ? `r${sl.round}${sl.w ?? ''}` : sl.type === 'wheel' ? `w${sl.w}` : sl.type;
    if (sl.type === 'lobby') { const cd = $('#show-cd'); const left = tl.start - now(); if (cd) { cd.textContent = fmtCd(left); cd.classList.toggle('hot', left < 10500); } const sec = Math.ceil(left / 1000); if (sec <= 5 && sec > 0 && sec !== lastSec) { lastSec = sec; beep(sec === 1 ? 990 : 660, 0.1, 'square', 0.07); } }
    if (sl.type === 'q' || sl.type === 'dq') {
      const bar = $('#show-bar'); const left = sl.to - now();
      if (bar) { const f = Math.max(0, left / Q_MS); bar.style.transform = `scaleX(${f})`; bar.classList.toggle('low', f < 0.3); }
      const sec = Math.max(0, Math.ceil(left / 1000)); const se = $('#show-sec'); if (se) se.textContent = sec;
      if (sec <= 3 && sec > 0 && sec !== lastSec) { lastSec = sec; beep(520, 0.05, 'square', 0.05); }
    }
    if (k === key) return;
    key = k; lastSec = -1;
    const air = document.querySelector('.show-onair');
    if (air) air.textContent = s.test ? '● ESSAI' : sl.type === 'lobby' ? '● BIENTÔT' : sl.type === 'end' ? '■ TERMINÉ' : '● EN DIRECT';
    stage.classList.toggle('live', sl.type !== 'lobby' && sl.type !== 'end');
    ptsBadge();
    if (sl.type === 'lobby') return lobby();
    if (sl.type !== 'end' && !isReg()) return joinLate();
    if (sl.type === 'intro') { stage.innerHTML = `<div class="show-card intro"><p class="show-kicker">Bienvenue sur le plateau</p><h2>${esc(s.title || 'Le Grand Show de Hawkins')}</h2><div class="show-regs center">${list.map((r, i) => `<span class="pop-in" style="--d:${i * 70}ms">${av(r.pid, 40)}<small>${esc(r.name)}</small></span>`).join('')}</div><p>${NQ} questions · 2 duels · environ 4 minutes</p><p class="small muted">Monte le son 🔊 et tape les émojis pour mettre l’ambiance !</p></div>`; audioOut(); beep(523, 0.15, 'square', 0.08); setTimeout(() => beep(784, 0.25, 'square', 0.08), 180); return; }
    if (sl.type === 'round') { const r = ROUNDS[sl.round]; stage.innerHTML = `<div class="show-card round"><p class="show-kicker">${sl.round === 4 ? `Duel ${sl.w + 1} / 2` : `Manche ${sl.round + 1} / 4`}</p><div class="show-re">${r.e}</div><h2>${esc(r.t)}</h2><p>${esc(r.d)}</p></div>`; sfx('reveal'); return; }
    if (sl.type === 'q') return question(sl);
    if (sl.type === 'rev') return reveal(sl);
    if (sl.type === 'wheel') return wheel(sl);
    if (sl.type === 'dq') return duelQ(sl);
    if (sl.type === 'drev') return duelRev(sl);
    if (sl.type === 'mid') return board(false);
    if (sl.type === 'end') { stopMelody(); return board(true); }
  };
  // Temps réel : inscriptions, réponses et réactions arrivent toutes seules.
  st.unsubs.push(backend.watch(`show/${s.sid}/reg`, 100, (docs) => { const before = list.length; list = docs; cache = { sid: s.sid, regs: docs, at: Date.now() }; if (slotAt(tl).type === 'lobby' && docs.length !== before) key = ''; }, () => {}));
  st.unsubs.push(backend.watch(`show/${s.sid}/ans`, 500, (docs) => {
    answers = docs.map((d) => ({ ...d, at: d.at && typeof d.at.toDate === 'function' ? d.at.toDate().toISOString() : d.at }));
    answers.filter((a) => a.pid === me.pid).forEach((a) => { if (!myAns[a.qi]) myAns[a.qi] = { a: a.a, ms: a.ms }; });
    liveBits();
  }, () => {}));
  let fxReady = false; const seenFx = new Set();
  st.unsubs.push(backend.watch(`show/${s.sid}/fx`, 25, (docs) => {
    for (const d of docs) { if (seenFx.has(d.id)) continue; seenFx.add(d.id); if (fxReady && d.pid !== me.pid) floatFx(d.e, d.pid); }
    fxReady = true;
  }, () => {}));

  // Retour sur l'appli (autre appli, écran éteint…) : on se recale sur l'étape en cours, la partie continue.
  st.onVis = () => { if (document.visibilityState === 'visible') { syncSkew(); try { audioOut()?.c.resume(); } catch { /* rien */ } key = ''; render(); } };
  document.addEventListener('visibilitychange', st.onVis);
  st.tick = setInterval(render, 200);
  render();
}

// ---------- Côté admin ----------
export function adminShowHtml(cfg) {
  const s = cfg.game?.show;
  const toLocal = (iso) => { if (!iso) return ''; const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
  const ph = s?.at ? showPhase(s) : null;
  const state = !s?.sid ? 'Aucun événement prévu.' : s.done ? '✅ Terminé, points validés.' : ph === 'over' ? '🏁 Terminé : les points se valident tout seuls à l’ouverture de cette page.' : ph === 'live' ? '🔴 En direct en ce moment !' : `${s.test ? '🧪 Partie d’essai' : s.open ? '🟢 Visible par tous' : '🙈 Caché aux joueurs'} · début ${esc(new Date(s.at).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }))}`;
  const editable = s?.sid && !s.done && ph !== 'over';
  return `<div class="card quick-open show-admin">
    <p class="eyebrow">🎬 Événement spécial : le jeu télé</p>
    <p class="small muted">Tu choisis une date et une heure. Les joueurs voient l’événement avec son compte à rebours (bouton 🎬 en haut), s’inscrivent, puis jouent tous en même temps : 14 questions en 4 manches (culture, blind test remix pixel, drapeaux, rébus ciné) et 2 duels tirés à la roue, environ 4 minutes. Les joueurs réagissent en direct avec des émojis. Podium : +${SHOW_PTS.rank.map((n) => n + SHOW_PTS.play).join(' / +')} pts, chaque participant +${SHOW_PTS.play} pts. Tu peux jouer aussi : tu ne vois jamais les réponses à l’avance.</p>
    <p class="show-adm-state"><b>${state}</b></p>
    <form id="show-form" class="stack">
      <label class="field"><span>Nom de l’événement</span><input name="title" maxlength="60" value="${esc(editable ? s.title || '' : 'Le Grand Show de Hawkins')}"></label>
      <label class="field"><span>Date et heure du début</span><input type="datetime-local" name="at" required value="${esc(editable && !s.test ? toLocal(s.at) : '')}"></label>
      <label class="toggle"><span><b>Visible par tous les joueurs</b><small>Décoche pour le préparer en secret (seuls les téléphones en mode test le voient).</small></span><input type="checkbox" name="open" ${editable && !s.test ? (s.open ? 'checked' : '') : 'checked'}><i></i></label>
      <button class="btn primary">${editable && !s.test ? '💾 Enregistrer les changements' : '📅 Planifier l’événement'}</button>
    </form>
    <div class="row wrap">
      <button type="button" class="btn" id="show-test">${showTest() ? '🧪 Mode test actif sur ce téléphone · arrêter' : '🧪 Voir l’événement sur ce téléphone (test)'}</button>
      <button type="button" class="btn" id="show-trial">🧪 Partie d’essai dans 1 minute</button>
      ${s?.sid && !s.done ? '<button type="button" class="btn ghost danger-text" id="show-cancel">Annuler l’événement</button>' : ''}
    </div>
    <p class="small muted">Partie d’essai : visible seulement sur les téléphones en mode test, aucun point. Pour la tester toi-même : active le mode test ici, puis connecte-toi avec ton compte joueur sur ce téléphone.</p>
    <div class="show-clips">
      <p class="eyebrow">🎵 Tes musiques pour le blind test</p>
      <p class="small muted">Ajoute tes MP3 : on garde un extrait de ${CLIP_S} secondes (tu choisis le début). Le blind test utilise jusqu’à 4 de tes extraits, tirés au sort, et complète avec les remix pixel si tu en mets moins de 4. La bonne réponse et les fausses réponses, c’est toi qui les écris.</p>
      <ul class="clip-list">${(cfg.game?.showClips || []).map((c) => `<li><button type="button" class="chip clip-play" data-id="${esc(c.id)}" aria-label="Écouter">▶</button><span><b>${esc(c.t)}</b>${c.bad?.length ? `<small>Fausses réponses : ${esc(c.bad.join(', '))}</small>` : ''}</span><button type="button" class="chip clip-del" data-id="${esc(c.id)}" aria-label="Supprimer">🗑</button></li>`).join('') || '<li class="muted small">Aucune musique pour l’instant.</li>'}</ul>
      <form id="clip-form" class="stack">
        <label class="field"><span>Fichier musique (MP3)</span><input type="file" name="f" accept="audio/*,.mp3" required></label>
        <div id="clip-cut" hidden>
          <label class="field"><span>Début de l’extrait : <b id="clip-start-l">0:00</b></span><input type="range" name="start" min="0" max="0" step="1" value="0"></label>
          <button type="button" class="btn small" id="clip-try">▶ Écouter l’extrait</button>
        </div>
        <label class="field"><span>Bonne réponse (ex : Artiste · Titre)</span><input name="t" maxlength="60" required></label>
        <label class="field"><span>Fausses réponses (facultatif, séparées par des virgules)</span><input name="bad" maxlength="200" placeholder="Laisse vide : on prend les titres de tes autres musiques"></label>
        <button class="btn primary">➕ Ajouter cette musique</button>
      </form>
    </div>
    <div id="show-adm-res"></div>
  </div>`;
}

// Découpe un extrait de CLIP_S secondes, en mono 16 kHz, et l'encode en WAV (lisible partout, ~500 Ko).
async function cutClip(buf, start) {
  const rate = 16000; const len = Math.round(rate * CLIP_S);
  const off = new OfflineAudioContext(1, len, rate);
  const src = off.createBufferSource(); src.buffer = buf;
  const g = off.createGain(); g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(1, 0.3); g.gain.setValueAtTime(1, CLIP_S - 0.8); g.gain.linearRampToValueAtTime(0, CLIP_S);
  src.connect(g); g.connect(off.destination); src.start(0, start, CLIP_S);
  const out = (await off.startRendering()).getChannelData(0);
  let peak = 0.01; for (const v of out) peak = Math.max(peak, Math.abs(v));
  const gainN = Math.min(4, 0.95 / peak); // volume homogène entre les morceaux
  const ab = new ArrayBuffer(44 + len * 2); const dv = new DataView(ab);
  const w = (o, str) => { for (let i = 0; i < str.length; i++) dv.setUint8(o + i, str.charCodeAt(i)); };
  w(0, 'RIFF'); dv.setUint32(4, 36 + len * 2, true); w(8, 'WAVE'); w(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, rate, true); dv.setUint32(28, rate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, len * 2, true);
  for (let i = 0; i < len; i++) dv.setInt16(44 + i * 2, Math.max(-1, Math.min(1, out[i] * gainN)) * 32767, true);
  const u8 = new Uint8Array(ab); let bin = ''; for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return `data:audio/wav;base64,${btoa(bin)}`;
}
function bindClips(cfg, rerender) {
  const form = $('#clip-form'); if (!form) return;
  let buf = null; let test = null;
  const fmt = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;
  const stopTest = () => { try { test?.stop(); } catch { /* rien */ } test = null; };
  const metas = () => cfg.game?.showClips || [];
  const saveMeta = async (list) => {
    const patch = { showClips: list };
    const s = cfg.game?.show;
    if (s?.sid && !s.done && showPhase(s) === 'soon') patch.show = { ...s, clips: list }; // le show prévu prend la nouvelle liste
    await backend.set('config/game', patch, true); cfg.game = { ...cfg.game, ...patch };
  };
  form.f.addEventListener('change', async () => {
    const file = form.f.files[0]; if (!file) return;
    if (file.size > 40e6) { toast('Fichier trop lourd (40 Mo maximum).', 'error'); return; }
    try {
      const o = audioOut(); buf = await o.c.decodeAudioData(await file.arrayBuffer());
      const max = Math.max(0, Math.floor(buf.duration - CLIP_S));
      form.start.max = String(max); form.start.value = String(Math.min(30, max)); $('#clip-start-l').textContent = fmt(Number(form.start.value));
      $('#clip-cut').hidden = false;
      if (!form.t.value) form.t.value = file.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').slice(0, 60);
    } catch { buf = null; toast('Impossible de lire ce fichier audio.', 'error'); }
  });
  form.start.addEventListener('input', () => { $('#clip-start-l').textContent = fmt(Number(form.start.value)); });
  $('#clip-try').addEventListener('click', () => {
    if (!buf) return; stopTest(); const o = audioOut(); if (!o) return;
    const src = o.c.createBufferSource(); src.buffer = buf; src.connect(o.master); src.start(0, Number(form.start.value), CLIP_S); test = src;
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); stopTest();
    if (!buf) return toast('Choisis d’abord un fichier.', 'error');
    const t = form.t.value.trim(); if (!t) return toast('Écris la bonne réponse.', 'error');
    if (metas().some((c) => c.t.toLowerCase() === t.toLowerCase())) return toast('Tu as déjà une musique avec cette réponse.', 'error');
    const bad = form.bad.value.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 3);
    const btn = form.querySelector('button.primary'); btn.disabled = true; btn.textContent = '⏳ Préparation de l’extrait…';
    try {
      const data = await cutClip(buf, Number(form.start.value));
      const id = `c${Date.now().toString(36)}`;
      await backend.set(`showclips/${id}`, { t, data, at: new Date().toISOString() });
      await saveMeta([...metas(), { id, t, bad }]);
      toast('🎵 Musique ajoutée au blind test', 'ok'); rerender();
    } catch (err) { toast(err.message, 'error'); btn.disabled = false; btn.textContent = '➕ Ajouter cette musique'; }
  });
  document.querySelectorAll('.clip-play').forEach((b) => b.addEventListener('click', () => playClip(b.dataset.id)));
  document.querySelectorAll('.clip-del').forEach((b) => b.addEventListener('click', async () => {
    try { stopMelody(); await backend.del(`showclips/${b.dataset.id}`).catch(() => {}); await saveMeta(metas().filter((c) => c.id !== b.dataset.id)); toast('Musique retirée', 'ok'); rerender(); }
    catch (err) { toast(err.message, 'error'); }
  }));
}

export function bindAdminShow(cfg, save, rerender, botSay) {
  const s = cfg.game?.show;
  bindClips(cfg, rerender);
  $('#show-test')?.addEventListener('click', () => { setShowTest(!showTest()); toast(showTest() ? '🧪 Ce téléphone voit l’événement' : 'Mode test arrêté', 'ok'); rerender(); });
  $('#show-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target; const at = new Date(f.at.value);
    if (isNaN(at)) return toast('Choisis une date et une heure.', 'error');
    if (at < Date.now() - 60000) return toast('Cette date est déjà passée.', 'error');
    const keep = s?.sid && !s.done && !s.test && showPhase(s) !== 'over';
    const next = { sid: keep ? s.sid : `s${Date.now().toString(36)}`, title: f.title.value.trim() || 'Le Grand Show de Hawkins', at: at.toISOString(), open: f.open.checked, test: false, done: false, clips: cfg.game?.showClips || [] };
    try {
      await save(next);
      if (next.open && !(keep && s.open)) botSay(`show_${next.sid}`, `🎬 Événement spécial : « ${next.title} », un jeu télé en direct le ${at.toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}. Inscris-toi !`, '#/show');
      toast(next.open ? '📅 Événement planifié et visible par tous' : '📅 Événement planifié (caché)', 'ok'); rerender();
    } catch (err) { toast(err.message, 'error'); }
  });
  $('#show-trial')?.addEventListener('click', async () => {
    if (s?.sid && !s.test && !s.done && showPhase(s) !== 'over') return toast('Un vrai événement est déjà prévu : annule-le d’abord, ou teste en mode démo.', 'error');
    try { setShowTest(true); await save({ sid: `t${now().toString(36)}`, title: 'Partie d’essai', at: new Date(now() + 60000).toISOString(), open: false, test: true, done: false, clips: cfg.game?.showClips || [] }); toast('🧪 Partie d’essai dans 1 minute (ce téléphone est en mode test)', 'ok'); rerender(); }
    catch (err) { toast(err.message, 'error'); }
  });
  $('#show-cancel')?.addEventListener('click', async () => { try { await save(null); toast('Événement annulé', 'ok'); rerender(); } catch (err) { toast(err.message, 'error'); } });
}

// Résultats côté admin + validation automatique des points une fois le show terminé.
export async function adminShowResults(cfg, people, savePts) {
  const s = cfg.game?.show; const box = $('#show-adm-res');
  if (!s?.sid || !box) return;
  const list = await backend.list(`show/${s.sid}/reg`).catch(() => []);
  const ph = showPhase(s);
  if (ph !== 'over') { box.innerHTML = `<p class="small">🎟️ Inscrits : <b>${list.length}</b>${list.length ? ` (${list.map((r) => esc(r.name)).join(', ')})` : ''}</p>`; return; }
  await loadShowDeps();
  const tl = timeline(s, true);
  const answers = await backend.list(`show/${s.sid}/ans`).catch(() => []);
  const rank = ranking(tl, answers, list, s.sid);
  const pts = showPoints(rank);
  box.innerHTML = `<p class="small"><b>Résultats</b></p><ol class="small">${rank.map((x) => `<li>${esc(x.name)} : ${x.pts} pts (${x.good}/${NQ})${pts[x.pid] && !s.test ? ` → <b>+${pts[x.pid][0]}</b> au tableau` : ''}</li>`).join('') || '<li>Aucune réponse.</li>'}</ol>`;
  if (!s.done) await savePts(s, s.test ? null : { t: s.title || 'Le Grand Show', d: s.at, p: pts });
}
