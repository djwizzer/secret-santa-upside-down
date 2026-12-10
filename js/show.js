// Événement spécial « Le Grand Show de Hawkins » : un jeu télé en direct, à une date choisie par l'organisateur.
// - config/game.show = { sid, title, at, open, test, done } (écrit par l'admin).
// - show/{sid}/reg/{pid} = inscription ; show/{sid}/ans/{qi}_{pid} = une réponse par question (jamais modifiable).
// - config/game.showPts[sid] = { t, d, p: { pid: [points, rang] } } : points validés au tableau de Hawkins.
// Tout le monde suit la même horloge : la question en cours se calcule à partir de l'heure de départ (aucun serveur).
import { backend, SERVER_NOW } from './backend.js';
import { $, esc, toast } from './ui.js';
import { sfx, beep, audioOut } from './sound.js';
import { avatarHtml } from './profile.js';
// La banque de quiz et les mélodies ne se chargent qu'à l'ouverture du plateau (le QG reste léger).
let QUIZ = null; let MELODIES = [];
export async function loadShowDeps() {
  if (!QUIZ) { const [q, r] = await Promise.all([import('./quiz-bank.js'), import('./radio.js')]); QUIZ = q.QUIZ; MELODIES = r.MELODIES; }
}
const PLAN = [4, 3, 4, 3];
// Horloge commune : l'heure du serveur (en-tête Date), pour que tous les téléphones voient la même question au même moment.
let skew = 0;
const now = () => Date.now() + skew;
async function syncSkew() {
  try { const t0 = Date.now(); const r = await fetch(`version.json?t=${t0}`, { method: 'HEAD', cache: 'no-store' }); const d = Date.parse(r.headers.get('date') || ''); if (d) { const off = d + 500 - (t0 + Date.now()) / 2; skew = Math.abs(off) > 1500 ? off : 0; } } catch { /* heure du téléphone */ }
} // nombre de questions par manche

export const SHOW_PTS = { rank: [15, 10, 6], play: 3 };
const Q_MS = 15000;     // temps pour répondre
const REV_MS = 6000;    // affichage de la bonne réponse
const ROUND_MS = 5000;  // carton de manche
const INTRO_MS = 8000;
const MID_MS = 10000;   // classement provisoire
const TEST_KEY = 'hk-show-test';
const HUES = ['#ff2b2b', '#3b9bff', '#ffd23b', '#3bff7a'];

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
// Le Grinch, Elfe, etc. servent de mauvaises réponses crédibles.
const FILMS_EXTRA = ['Le Grinch', 'Elfe', 'Gremlins', 'Les Goonies', 'Shrek', 'Le Livre de la jungle', 'Mary Poppins', 'Avatar', 'Star Wars', 'Indiana Jones'];

const rng = (seed) => { let h = 2166136261; for (const c of String(seed)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return () => { h = (Math.imul(h ^ (h >>> 15), 2246822507) + 0x6d2b79f5) >>> 0; return h / 4294967296; }; };
const shuffle = (a, r) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const mcq = (r, ok, pool) => { const opts = shuffle([ok, ...shuffle(pool.filter((x) => x !== ok), r).slice(0, 3)], r); return { opts, ok: opts.indexOf(ok) }; };

export const ROUNDS = [
  { id: 'quiz', t: 'Culture express', e: '🧠', d: 'Questions de culture générale.' },
  { id: 'blind', t: 'Blind test de Noël', e: '🎵', d: 'Écoute la mélodie : quel est ce chant de Noël ? Monte le son !' },
  { id: 'flag', t: 'D’où ça vient ?', e: '🌍', d: 'Un drapeau s’affiche : de quel pays vient-il ?' },
  { id: 'rebus', t: 'Le rébus ciné', e: '🎬', d: 'Des émojis cachent un film. Lequel ?' },
];

// Les questions d'une émission : toujours les mêmes pour tout le monde (tirées au sort à partir de son identifiant).
export function buildShow(sid) {
  const r = rng(`show:${sid}`);
  const qs = [];
  const themes = shuffle(Object.keys(QUIZ), r);
  for (let i = 0; i < 4; i++) {
    const bank = QUIZ[themes[i % themes.length]];
    const [q, ok, ...bad] = bank[Math.floor(r() * bank.length)];
    const opts = shuffle([ok, ...bad], r);
    qs.push({ round: 0, kind: 'text', q, opts, ok: opts.indexOf(ok) });
  }
  const titles = MELODIES.map((m) => m.t);
  const others = ['Il est né le divin enfant', 'Les anges dans nos campagnes', 'Joy to the World', 'Petit Papa Noël', 'Minuit, chrétiens'];
  for (const m of shuffle(MELODIES, r).slice(0, 3)) qs.push({ round: 1, kind: 'blind', q: 'Quel est ce chant de Noël ?', mel: m.id, ...mcq(r, m.t, [...titles, ...others]) });
  const names = FLAGS.map((f) => f[1]);
  for (const [e, n] of shuffle(FLAGS, r).slice(0, 4)) qs.push({ round: 2, kind: 'big', big: e, q: 'De quel pays vient ce drapeau ?', ...mcq(r, n, names) });
  const films = [...REBUS.map((x) => x[1]), ...FILMS_EXTRA];
  for (const [e, n] of shuffle(REBUS, r).slice(0, 3)) qs.push({ round: 3, kind: 'big', big: e, q: 'Quel film se cache derrière ce rébus ?', ...mcq(r, n, films) });
  return qs;
}

// Le déroulé minute par minute : [{ type, from, to, ... }].
export function timeline(show, withQs = false) {
  const qs = withQs ? buildShow(show.sid) : PLAN.flatMap((n, round) => Array.from({ length: n }, () => ({ round })));
  const t0 = new Date(show.at).getTime();
  const slots = [];
  let t = t0;
  const push = (type, ms, extra = {}) => { slots.push({ type, from: t, to: t + ms, ...extra }); t += ms; };
  push('intro', INTRO_MS);
  let lastRound = -1;
  qs.forEach((q, qi) => {
    if (q.round !== lastRound) {
      if (lastRound === 1) push('mid', MID_MS);
      lastRound = q.round; push('round', ROUND_MS, { round: q.round });
    }
    push('q', Q_MS, { qi }); push('rev', REV_MS, { qi });
  });
  push('end', 0);
  return { qs, slots, start: t0, end: t };
}
export function slotAt(tl, t = now()) {
  if (t < tl.start) return { type: 'lobby' };
  return tl.slots.find((s) => t >= s.from && t < s.to) || { type: 'end' };
}
export const gain = (ms) => 100 + Math.max(0, Math.round(((Q_MS - ms) / Q_MS) * 100));

// Classement : somme des points de chaque bonne réponse.
// L'heure du serveur (« at ») fait foi : une réponse arrivée après la fin de la question ne compte pas,
// et le temps de réponse ne peut pas être plus court que ce que le serveur a vu (marge réseau 2 s).
export function ranking(qs, answers, regs, tl = null) {
  const by = {};
  for (const r of regs) by[r.pid] = { pid: r.pid, name: r.name, pts: 0, good: 0, n: 0 };
  for (const a of answers) {
    const q = qs[a.qi]; if (!q) continue;
    const x = by[a.pid] || (by[a.pid] = { pid: a.pid, name: '?', pts: 0, good: 0, n: 0 });
    x.n++;
    let ms = Number(a.ms) || 0;
    const sl = tl?.slots.find((z) => z.type === 'q' && z.qi === a.qi); const srv = Date.parse(a.at || '');
    if (sl && srv) { if (srv > sl.to + 2500) continue; ms = Math.max(ms, srv - sl.from - 2000); }
    ms = Math.min(Q_MS, Math.max(0, ms));
    if (a.a === q.ok) { x.good++; x.pts += gain(ms); }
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

// ---------- Mélodies du blind test ----------
let playing = null;
function playMelody(id) {
  stopMelody();
  const m = MELODIES.find((x) => x.id === id); const o = audioOut();
  if (!m || !o) return;
  const { c, master } = o;
  const bus = c.createGain(); bus.gain.value = 0.22; bus.connect(master);
  const spb = 60 / m.bpm; let t = c.currentTime + 0.05; const end = t + 11;
  for (let i = 0; i + 1 < m.notes.length && t < end; i += 2) {
    const [n, d] = [m.notes[i], m.notes[i + 1]];
    if (n) {
      const os = c.createOscillator(), g = c.createGain();
      os.type = 'square'; os.frequency.value = 440 * 2 ** ((n - 69) / 12);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + d * spb * 0.95);
      os.connect(g); g.connect(bus); os.start(t); os.stop(t + d * spb);
    }
    t += d * spb;
  }
  playing = { bus, c };
}
function stopMelody() { if (playing) { try { playing.bus.gain.setValueAtTime(0, playing.c.currentTime); playing.bus.disconnect(); } catch { /* rien */ } playing = null; } }

// ---------- Page joueur ----------
let tick = null;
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
export function showChipHtml(cfg, pid) {
  const s = currentShow(cfg); if (!s || location.hash.startsWith('#/show')) return '';
  const ph = showPhase(s); if (ph === 'over') return '';
  const live = ph === 'live';
  return `<a class="chip show-chip ${live ? 'live' : ''}" href="#/show" title="${esc(s.title || 'Le Grand Show')}" aria-label="Événement spécial : ${esc(s.title || 'Le Grand Show')}">🎬${live ? '<i class="show-live">LIVE</i>' : `<small data-show-cd="${esc(s.at)}">${esc(fmtCd(new Date(s.at) - now()))}</small>`}</a>`;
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
  await Promise.all([loadShowDeps(), syncSkew()]);
  if (!s) return '<div class="card center"><h2>🎬 Pas d’événement en ce moment</h2><p>Quand l’organisateur prépare un événement spécial, il apparaît ici avec son compte à rebours.</p><a class="btn" href="#/">Retour au QG</a></div>';
  return `<div class="show" id="show" data-sid="${esc(s.sid)}">
    <header class="show-top"><span class="show-onair">● ${s.test ? 'ESSAI' : 'EN DIRECT'}</span><h1>${esc(s.title || 'Le Grand Show de Hawkins')}</h1></header>
    <div class="show-stage" id="show-stage"><div class="spinner"></div></div>
  </div>`;
}

export function bindShow(me, cfg) {
  const s = currentShow(cfg); const stage = $('#show-stage');
  if (!s || !stage) return;
  const tl = timeline(s, true);
  const myAns = {}; // qi -> { a, ms }
  let key = ''; let busy = false;
  const people = {};
  backend.list('participants').then((ps) => ps.forEach((p) => { people[p.id] = p; })).catch(() => {});
  backend.list(`show/${s.sid}/ans`).then((all) => all.filter((a) => a.pid === me.pid).forEach((a) => { myAns[a.qi] = a; })).catch(() => {});
  const av = (pid, name, size = 34) => avatarHtml(people[pid] || { firstName: name }, size);

  const lobby = async () => {
    const list = await regs(s.sid, true);
    const mine = list.some((r) => r.pid === me.pid);
    const ms = tl.start - now();
    stage.innerHTML = `<div class="show-lobby">
      <p class="show-kicker">Début dans</p><div class="show-cd" id="show-cd">${esc(fmtCd(ms))}</div>
      <p class="show-when">${esc(new Date(s.at).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }))}</p>
      ${mine ? '<p class="show-ok">✅ Tu es inscrit. Reviens ici à l’heure du show, le son allumé !</p>' : '<button type="button" class="btn primary big" id="show-reg">🎟️ Je m’inscris</button>'}
      <div class="show-rounds">${ROUNDS.map((r, i) => `<div><span>${r.e}</span><b>Manche ${i + 1} · ${esc(r.t)}</b><small>${esc(r.d)}</small></div>`).join('')}</div>
      <p class="show-rule">15 secondes par question. Bonne réponse : 100 points + un bonus de rapidité. Au tableau de Hawkins : <b>+${SHOW_PTS.rank[0] + SHOW_PTS.play}</b> au 1er, <b>+${SHOW_PTS.rank[1] + SHOW_PTS.play}</b> au 2e, <b>+${SHOW_PTS.rank[2] + SHOW_PTS.play}</b> au 3e, <b>+${SHOW_PTS.play}</b> pour chaque participant.</p>
      <h3 class="show-h">🎟️ Inscrits (${list.length})</h3>
      <div class="show-regs">${list.map((r) => `<span>${av(r.pid, r.name, 40)}<small>${esc(r.name)}</small></span>`).join('') || '<p class="muted small">Personne pour l’instant. Sois le premier !</p>'}</div>
      ${mine ? '<button type="button" class="linklike small" id="show-unreg">Me désinscrire</button>' : ''}
    </div>`;
    $('#show-reg')?.addEventListener('click', async (e) => {
      e.target.disabled = true;
      try { await backend.set(`show/${s.sid}/reg/${me.pid}`, { pid: me.pid, name: me.participant.firstName || '?', at: new Date().toISOString() }); sfx('success'); beep(880, 0.08, 'square', 0.08); key = ''; } catch (err) { toast(err.message, 'error'); e.target.disabled = false; }
    });
    $('#show-unreg')?.addEventListener('click', async () => { try { await backend.del(`show/${s.sid}/reg/${me.pid}`); key = ''; } catch (err) { toast(err.message, 'error'); } });
  };

  const joinLate = async () => {
    if ((await regs(s.sid)).some((r) => r.pid === me.pid)) return true;
    stage.innerHTML = `<div class="show-lobby"><p class="show-kicker">Le show a commencé !</p><p>Tu n’es pas inscrit, mais tu peux encore rejoindre le plateau pour les questions qui restent.</p><button type="button" class="btn primary big" id="show-late">🎟️ Rejoindre le plateau</button></div>`;
    $('#show-late').addEventListener('click', async () => {
      try { await backend.set(`show/${s.sid}/reg/${me.pid}`, { pid: me.pid, name: me.participant.firstName || '?', at: new Date().toISOString() }); await regs(s.sid, true); audioOut(); key = ''; } catch (err) { toast(err.message, 'error'); }
    });
    return false;
  };

  const board = async (final) => {
    const [answers, list] = await Promise.all([backend.list(`show/${s.sid}/ans`).catch(() => []), regs(s.sid, true)]);
    const rank = ranking(tl.qs, answers, list, tl);
    const pts = showPoints(rank);
    const medal = ['🥇', '🥈', '🥉'];
    const top = rank.slice(0, 3);
    const me_i = rank.findIndex((x) => x.pid === me.pid);
    stage.innerHTML = `<div class="show-board ${final ? 'final' : ''}">
      <p class="show-kicker">${final ? 'Résultats finaux' : 'Classement provisoire'}</p>
      ${final && top.length ? `<div class="show-podium">${[1, 0, 2].filter((i) => top[i]).map((i) => `<div class="pod p${i + 1}">${av(top[i].pid, top[i].name, i ? 48 : 64)}<b>${esc(top[i].name)}</b><small>${top[i].pts} pts</small><i>${medal[i]}</i></div>`).join('')}</div>` : ''}
      <ol class="show-rank">${rank.map((x, i) => `<li class="${x.pid === me.pid ? 'me' : ''}"><i>${medal[i] || `${i + 1}.`}</i>${av(x.pid, x.name, 28)}<span>${esc(x.name)}</span><small>${x.good}/${tl.qs.length}</small><b>${x.pts}</b>${final && pts[x.pid] && !s.test ? `<em>+${pts[x.pid][0]}</em>` : ''}</li>`).join('') || '<li class="muted">Aucune réponse.</li>'}</ol>
      ${final ? `<p class="small muted center">${s.test ? 'Partie d’essai : aucun point au tableau de Hawkins.' : `Les points (+${SHOW_PTS.rank.map((n) => n + SHOW_PTS.play).join(' / +')} pour le podium, +${SHOW_PTS.play} pour chaque participant) arrivent au tableau de Hawkins dès que l’organisateur valide.`}</p>` : ''}
      ${me_i >= 0 && !final ? `<p class="show-ok">Tu es ${me_i + 1}${me_i ? 'e' : 'er'} avec ${rank[me_i].pts} points.</p>` : ''}
    </div>`;
    if (final && me_i >= 0 && me_i < 3) { sfx('success'); }
  };

  const question = (sl) => {
    const q = tl.qs[sl.qi]; const r = ROUNDS[q.round];
    const done = myAns[sl.qi];
    stage.innerHTML = `<div class="show-q">
      <div class="show-qhead"><span>${r.e} ${esc(r.t)}</span><b>Question ${sl.qi + 1} / ${tl.qs.length}</b></div>
      <div class="show-timer"><i id="show-bar"></i></div>
      ${q.kind === 'blind' ? '<button type="button" class="show-play" id="show-play"><span class="eq"><i></i><i></i><i></i><i></i><i></i></span>▶ Réécouter</button>' : q.kind === 'big' ? `<div class="show-big">${esc(q.big)}</div>` : ''}
      <p class="show-question">${esc(q.q)}</p>
      <div class="show-opts">${q.opts.map((o, k) => `<button type="button" class="show-opt ${done && done.a === k ? 'picked' : ''}" data-k="${k}" style="--h:${HUES[k]}" ${done ? 'disabled' : ''}><b>${'ABCD'[k]}</b><span>${esc(o)}</span></button>`).join('')}</div>
      <p class="show-lock" id="show-lock">${done ? '🔒 Réponse verrouillée. Suspense…' : ''}</p>
    </div>`;
    if (q.kind === 'blind') { playMelody(q.mel); $('#show-play').addEventListener('click', () => playMelody(q.mel)); }
    else beep(660, 0.12, 'square', 0.07);
    stage.querySelectorAll('.show-opt').forEach((b) => b.addEventListener('click', async () => {
      if (myAns[sl.qi] || busy) return;
      const k = Number(b.dataset.k); const ms = Math.max(0, Math.min(Q_MS, now() - sl.from));
      if (now() >= sl.to) return;
      myAns[sl.qi] = { a: k, ms, qi: sl.qi };
      stage.querySelectorAll('.show-opt').forEach((x) => { x.disabled = true; });
      b.classList.add('picked'); $('#show-lock').textContent = '🔒 Réponse verrouillée. Suspense…'; sfx('click');
      busy = true;
      try { await backend.set(`show/${s.sid}/ans/${sl.qi}_${me.pid}`, { pid: me.pid, qi: sl.qi, a: k, ms: Math.round(ms), at: SERVER_NOW }); }
      catch (err) { toast(`Réponse non enregistrée : ${err.message}`, 'error'); }
      busy = false;
    }));
  };

  const reveal = (sl) => {
    stopMelody();
    const q = tl.qs[sl.qi]; const mine = myAns[sl.qi];
    const good = mine && mine.a === q.ok;
    stage.innerHTML = `<div class="show-q rev">
      <div class="show-qhead"><span>${ROUNDS[q.round].e} ${esc(ROUNDS[q.round].t)}</span><b>Question ${sl.qi + 1} / ${tl.qs.length}</b></div>
      ${q.kind === 'big' ? `<div class="show-big small">${esc(q.big)}</div>` : ''}
      <p class="show-question">${esc(q.q)}</p>
      <div class="show-opts">${q.opts.map((o, k) => `<div class="show-opt ${k === q.ok ? 'good' : mine && mine.a === k ? 'bad' : 'dim'}" style="--h:${HUES[k]}"><b>${'ABCD'[k]}</b><span>${esc(o)}</span></div>`).join('')}</div>
      <p class="show-verdict ${good ? 'ok' : 'ko'}">${!mine ? '⏰ Pas de réponse' : good ? `✅ Bravo ! +${gain(mine.ms)} points` : '❌ Raté !'}</p>
    </div>`;
    if (good) { beep(1046, 0.1, 'square', 0.09); setTimeout(() => beep(1568, 0.12, 'square', 0.08), 110); } else if (mine) sfx('error');
  };

  const render = async () => {
    if (!stage.isConnected) { clearInterval(tick); stopMelody(); return; }
    const sl = slotAt(tl);
    const k = sl.type === 'q' || sl.type === 'rev' ? `${sl.type}${sl.qi}` : sl.type === 'round' ? `r${sl.round}` : sl.type;
    if (sl.type === 'lobby') { const cd = $('#show-cd'); if (cd) cd.textContent = fmtCd(tl.start - now()); }
    if (sl.type === 'q') { const bar = $('#show-bar'); if (bar) { const f = Math.max(0, (sl.to - now()) / Q_MS); bar.style.transform = `scaleX(${f})`; bar.classList.toggle('low', f < 0.3); } }
    if (k === key) return;
    key = k;
    const air = document.querySelector('.show-onair');
    if (air) air.textContent = s.test ? '● ESSAI' : sl.type === 'lobby' ? '● BIENTÔT' : sl.type === 'end' ? '■ TERMINÉ' : '● EN DIRECT';
    if (sl.type === 'lobby') return lobby();
    if (sl.type !== 'end' && !(await joinLate())) return;
    if (sl.type === 'intro') { stage.innerHTML = `<div class="show-card intro"><p class="show-kicker">Bienvenue sur le plateau</p><h2>${esc(s.title || 'Le Grand Show de Hawkins')}</h2><p>${tl.qs.length} questions · 4 manches · 15 secondes par question</p><p class="small muted">Monte le son pour le blind test 🔊</p></div>`; audioOut(); beep(523, 0.15, 'square', 0.08); setTimeout(() => beep(784, 0.25, 'square', 0.08), 180); return; }
    if (sl.type === 'round') { const r = ROUNDS[sl.round]; stage.innerHTML = `<div class="show-card round"><p class="show-kicker">Manche ${sl.round + 1} / ${ROUNDS.length}</p><div class="show-re">${r.e}</div><h2>${esc(r.t)}</h2><p>${esc(r.d)}</p></div>`; sfx('reveal'); return; }
    if (sl.type === 'q') return question(sl);
    if (sl.type === 'rev') return reveal(sl);
    if (sl.type === 'mid') return board(false);
    if (sl.type === 'end') { stopMelody(); return board(true); }
  };
  clearInterval(tick);
  tick = setInterval(render, 200);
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
    <p class="small muted">Tu choisis une date et une heure. Les joueurs voient l’événement avec son compte à rebours (bouton 🎬 en haut), s’inscrivent, puis jouent tous en même temps : 14 questions en 4 manches (culture, blind test de Noël, drapeaux, rébus ciné), environ 6 minutes. Podium : +${SHOW_PTS.rank.map((n) => n + SHOW_PTS.play).join(' / +')} pts, chaque participant +${SHOW_PTS.play} pts. Tu peux jouer aussi : tu ne vois jamais les réponses à l’avance.</p>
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
    <div id="show-adm-res"></div>
  </div>`;
}

export function bindAdminShow(cfg, save, rerender, botSay) {
  const s = cfg.game?.show;
  $('#show-test')?.addEventListener('click', () => { setShowTest(!showTest()); toast(showTest() ? '🧪 Ce téléphone voit l’événement' : 'Mode test arrêté', 'ok'); rerender(); });
  $('#show-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target; const at = new Date(f.at.value);
    if (isNaN(at)) return toast('Choisis une date et une heure.', 'error');
    if (at < Date.now() - 60000) return toast('Cette date est déjà passée.', 'error');
    const keep = s?.sid && !s.done && !s.test && showPhase(s) !== 'over';
    const next = { sid: keep ? s.sid : `s${Date.now().toString(36)}`, title: f.title.value.trim() || 'Le Grand Show de Hawkins', at: at.toISOString(), open: f.open.checked, test: false, done: false };
    try {
      await save(next);
      if (next.open && !(keep && s.open)) botSay(`show_${next.sid}`, `🎬 Événement spécial : « ${next.title} », un jeu télé en direct le ${at.toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}. Inscris-toi !`, '#/show');
      toast(next.open ? '📅 Événement planifié et visible par tous' : '📅 Événement planifié (caché)', 'ok'); rerender();
    } catch (err) { toast(err.message, 'error'); }
  });
  $('#show-trial')?.addEventListener('click', async () => {
    if (s?.sid && !s.test && !s.done && showPhase(s) !== 'over') return toast('Un vrai événement est déjà prévu : annule-le d’abord, ou teste en mode démo.', 'error');
    try { setShowTest(true); await save({ sid: `t${now().toString(36)}`, title: 'Partie d’essai', at: new Date(now() + 60000).toISOString(), open: false, test: true, done: false }); toast('🧪 Partie d’essai dans 1 minute (ce téléphone est en mode test)', 'ok'); rerender(); }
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
  const rank = ranking(tl.qs, answers, list, tl);
  const pts = showPoints(rank);
  box.innerHTML = `<p class="small"><b>Résultats</b></p><ol class="small">${rank.map((x) => `<li>${esc(x.name)} : ${x.pts} pts (${x.good}/${tl.qs.length})${pts[x.pid] && !s.test ? ` → <b>+${pts[x.pid][0]}</b> au tableau` : ''}</li>`).join('') || '<li>Aucune réponse.</li>'}</ol>`;
  if (!s.done) await savePts(s, s.test ? null : { t: s.title || 'Le Grand Show', d: s.at, p: pts });
}
