// La salle d'arcade : petits jeux originaux et quiz, avec classements entre joueurs.
// Scores dans arcade/{jeu}_{pid} = { game, pid, name, best, at } (on ne garde que le record).
import { backend } from './backend.js';
import { $, esc, toast, modal } from './ui.js';
import { sfx, beep } from './sound.js';
import { avatarHtml } from './profile.js';
import { ARCADE_META, arcadeBoard, setArcadeScores, POINTS } from './game.js';
import { QUIZ } from './quiz-bank.js';

const LOOK = {
  reflexes: { e: '⚡', c: '#ffd23b', d: 'Les lumières virent au rouge : tape le plus vite possible. 5 essais, on garde ta moyenne. Le plus petit temps gagne.', unit: 'ms' },
  cadeaux: { e: '🎁', c: '#3bff7a', d: 'Glisse ton doigt pour bouger le traîneau. Attrape les cadeaux 🎁 (+1) et les étoiles ⭐ (+3), évite le charbon du Krampus (−2). 30 secondes.', unit: 'pts' },
  guirlande: { e: '💡', c: '#ff4fd8', d: 'Les ampoules s’allument dans un ordre : répète la séquence. Elle s’allonge à chaque tour.', unit: 'niv.' },
  calcul: { e: '🧮', c: '#3bd5ff', d: 'Un maximum de calculs justes en 30 secondes. Une erreur coûte 1 point.', unit: 'pts' },
  monstre: { e: '👾', c: '#b36bff', d: 'Des monstres sortent des portails : tape-les ! Pas les lutins 🧝 (−3). 30 secondes.', unit: 'pts' },
  gaufres: { e: '🧇', c: '#ff8a3b', d: 'Une gaufre glisse : touche l’écran pour la lâcher sur la pile. Ce qui dépasse tombe ! Empile le plus haut possible. Pile bien au centre = gaufre « parfaite ».', unit: 'étages' },
  velo: { e: '🚲', c: '#ff4b5c', d: 'Fonce à vélo dans les bois de Hawkins ! Touche l’écran pour sauter par-dessus les troncs et les lianes de l’Upside Down (retouche en l’air pour un double saut). Attrape les gaufres 🧇 : +10 m chacune. Un seul choc et c’est fini.', unit: 'm' },
  briques: { e: '🧊', c: '#7affd1', d: 'Glisse ton doigt pour bouger la barre et renvoie la boule de lumière pour casser les blocs de glace. Enchaîne les blocs sans retoucher la barre pour multiplier tes points. Une seule vie (attrape les ♥ pour en gagner), chaque niveau va plus vite. Attrape les capsules bonus : M multi-boules, XL grande barre, L laser, F boule de feu, S ralenti, A aimant, ♥ vie… mais évite la – (barre mini) !', unit: 'pts' },
  qmusique: { e: '🎸', c: '#ff4fd8', t: 'Musique des années 80' },
  qpays: { e: '🌍', c: '#3bd5ff', t: 'Pays et capitales' },
  qcinema: { e: '🎬', c: '#ffd23b', t: 'Cinéma et séries' },
  qnoel: { e: '🎄', c: '#3bff7a', t: 'Noël autour du monde' },
  qsciences: { e: '🔬', c: '#7affd1', t: 'Sciences et nature' },
  qsport: { e: '⚽', c: '#ff8a3b', t: 'Sport' },
};
export const ARCADE = ARCADE_META.map((g) => ({ ...g, ...LOOK[g.id], n: g.quiz ? LOOK[g.id].t : g.n, unit: g.quiz ? 'pts' : LOOK[g.id].unit, d: g.quiz ? '10 questions, 12 secondes chacune. Plus tu réponds vite, plus tu marques : 100 points par bonne réponse + un bonus de vitesse.' : LOOK[g.id].d }));
const byId = Object.fromEntries(ARCADE.map((g) => [g.id, g]));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const better = (g, a, b) => (b == null ? true : g.low ? a < b : a > b);
const fmt = (g, v) => `${v} ${g.unit}`;
const medal = ['🥇', '🥈', '🥉'];

let cache = { at: 0, list: [] };
async function scores(force = false) {
  if (force || Date.now() - cache.at > 15000) { cache = { at: Date.now(), list: await backend.list('arcade').catch(() => []) }; setArcadeScores(cache.list); }
  return cache.list;
}

// ---------- Pages ----------
function cabinet(g, b, me, small = false, people = []) {
  const top = b[0];
  const tp = top && people.find((p) => p.id === top.pid);
  const mine = b.find((x) => x.pid === me.pid);
  return `<a class="cab ${small ? 'small' : ''}" href="#/arcade/${g.id}" style="--c:${g.c}">
    <span class="cab-marquee">${esc(g.n)}</span>
    <span class="cab-screen"><span class="cab-e">${g.e}</span>
      <span class="cab-hi">${top ? `<span class="cab-who">${avatarHtml(tp || { firstName: top.name }, small ? 22 : 28)}<span><small>HI</small>${esc((tp?.firstName || top.name).toUpperCase())}</span></span><span class="cab-best">${esc(String(top.best))} ${esc(g.unit)}</span>` : 'AUCUN RECORD'}</span></span>
    <span class="cab-panel"><i class="stick"></i><i class="btn-a"></i><i class="btn-b"></i></span>
    <span class="cab-me">${mine ? `Toi : ${esc(fmt(g, mine.best))} · ${b.indexOf(mine) + 1}<sup>${b.indexOf(mine) ? 'e' : 'er'}</sup>` : '<span class="blink">▶ INSERT COIN</span>'}</span>
  </a>`;
}

export async function arcadeHome(me, game = {}) {
  const [list, people] = await Promise.all([scores(true), backend.list('participants').catch(() => [])]);
  const boards = Object.fromEntries(ARCADE.map((g) => [g.id, arcadeBoard(g, list)]));
  // Classement général de l'arcade = points gagnés grâce aux podiums.
  const tally = {};
  for (const g of ARCADE) boards[g.id].slice(0, 3).forEach((x, i) => { tally[x.pid] = (tally[x.pid] || 0) + (g.quiz ? POINTS.quiz : POINTS.arcade)[i]; });
  const hall = Object.entries(tally).sort((a, b) => b[1] - a[1]);
  const pName = (pid) => people.find((p) => p.id === pid)?.firstName || list.find((x) => x.pid === pid)?.name || '?';
  homeData = { boards, people, me };
  return `<div class="arcade">
    <header class="arc-marquee"><span class="neon-1">HAWKINS</span><span class="neon-2">ARCADE</span><small>Salle de jeux · Depuis 1985</small></header>
    <div class="arc-rules"><b>🏆 Les podiums rapportent des points au tableau de Hawkins</b>
      <span>Jeux : <b>+${POINTS.arcade[0]}</b> au 1er, +${POINTS.arcade[1]} au 2e, +${POINTS.arcade[2]} au 3e · Quiz : +${POINTS.quiz[0]}, +${POINTS.quiz[1]}, +${POINTS.quiz[2]} par thème.</span>
      <span>Rejoue autant que tu veux : seul ton meilleur score compte.${game.arcade ? '' : ' <i>(Arcade en test : les points comptent à l’ouverture.)</i>'}</span></div>
    <h3 class="arc-h">🕹️ Les bornes</h3>
    <div class="cabs">${ARCADE.filter((g) => !g.quiz).map((g) => cabWrap(g, boards[g.id], me)).join('')}</div>
    <h3 class="arc-h">🧠 Quiz culture générale</h3>
    <button type="button" class="quiz-all" id="quiz-all">🧠 Classement général des quiz <small>(tous les thèmes additionnés)</small></button>
    <div class="cabs quiz">${ARCADE.filter((g) => g.quiz).map((g) => cabWrap(g, boards[g.id], me, true)).join('')}</div>
    <h3 class="arc-h">👑 Hall of Fame</h3>
    <div class="hiscores">${hall.length ? `<ol>${hall.map(([pid, n], i) => `<li class="${pid === me.pid ? 'me' : ''}"><i>${medal[i] || `${i + 1}.`}</i>${avatarHtml(people.find((x) => x.id === pid), 28)}<span>${esc(pName(pid).toUpperCase())}</span><b>+${n} pts</b></li>`).join('')}</ol>` : '<p class="muted">Personne sur les podiums pour l’instant. À toi de jouer !</p>'}</div>
  </div>`;
}

// Petit bouton « Classement » sous chaque borne : ouvre le classement complet du jeu.
let homeData = null;
function cabWrap(g, b, me, small = false) {
  return `<div class="cab-wrap">${cabinet(g, b, me, small, homeData?.people || [])}<button type="button" class="cab-rank" data-g="${g.id}" style="--c:${g.c}" ${b.length ? '' : 'disabled'}>🏆 ${small ? '<span class="cr-s">Classement</span>' : 'Classement '}<small>${b.length}</small></button></div>`;
}
function rankList(g, b, me, people) {
  const row = (x, i) => `<li class="${x.pid === me.pid ? 'me' : ''}"><i>${medal[i] || `${i + 1}.`}</i>${avatarHtml(people.find((p) => p.id === x.pid), 24)}<span>${esc((people.find((p) => p.id === x.pid)?.firstName || x.name).toUpperCase())}</span><b>${esc(fmt(g, x.best))}</b></li>`;
  const top = b.slice(0, 5), rest = b.slice(5);
  const mi = b.findIndex((x) => x.pid === me.pid);
  return `<div class="hiscores rk-card"><ol>${top.map(row).join('')}</ol>
    ${rest.length ? `${mi >= 5 ? `<ol start="${mi + 1}" class="rk-mine">${row(b[mi], mi)}</ol>` : ''}<details class="rk-more"><summary>Voir tout le monde (${b.length})</summary><ol>${rest.map((x, i) => row(x, i + 5)).join('')}</ol></details>` : ''}</div>`;
}
// Classement général des quiz : somme des meilleurs scores de chaque thème.
function quizTotals() {
  const tot = {};
  for (const g of ARCADE.filter((x) => x.quiz)) for (const x of homeData.boards[g.id] || []) {
    const t = tot[x.pid] || (tot[x.pid] = { pid: x.pid, name: x.name, best: 0, n: 0 });
    t.best += x.best; t.n += 1;
  }
  return Object.values(tot).sort((a, b) => b.best - a.best || a.name.localeCompare(b.name));
}
export function bindArcadeHome() {
  $('#quiz-all')?.addEventListener('click', () => {
    if (!homeData) return;
    const b = quizTotals();
    const g = { quiz: true, unit: 'pts' };
    const nq = ARCADE.filter((x) => x.quiz).length;
    modal({ title: '🧠 Classement général des quiz', body: b.length ? `${rankList(g, b, homeData.me, homeData.people)}<p class="small muted">Total des meilleurs scores sur les ${nq} thèmes. Joue tous les thèmes pour grimper !</p>` : '<p class="muted">Personne n’a encore joué aux quiz.</p>', confirm: 'Fermer', cancel: null });
  });
  document.querySelectorAll('.cab-rank').forEach((btn) => btn.addEventListener('click', () => {
    if (!homeData) return;
    const g = byId[btn.dataset.g];
    const b = homeData.boards[g.id] || [];
    const pts = g.quiz ? POINTS.quiz : POINTS.arcade;
    modal({ title: `${g.e} ${g.n} · Classement`, body: `${rankList(g, b, homeData.me, homeData.people)}<p class="small muted">Podium : +${pts.join(' / +')} pts au tableau de Hawkins.</p>`, confirm: 'Fermer', cancel: null });
  }));
}

export async function arcadeGame(me, gid) {
  const g = byId[gid];
  if (!g) return null;
  const [list, people] = await Promise.all([scores(), backend.list('participants').catch(() => [])]);
  const top = arcadeBoard(g, list)[0];
  const tp = top && people.find((p) => p.id === top.pid);
  const beat = top ? `<p class="arc-beat">${top.pid === me.pid ? '👑 Ton record' : '🎯 À battre'} : ${avatarHtml(tp || { firstName: top.name }, 26)}<span>${esc((tp?.firstName || top.name).toUpperCase())}</span><b>${esc(fmt(g, top.best))}</b></p>` : '';
  return `<div class="arcade">
    <p class="arc-back"><a href="#/arcade">‹ Retour aux bornes</a></p>
    <div class="cab-big" style="--c:${g.c}">
      <div class="cab-marquee big"><span>${g.e}</span> ${esc(g.n)}</div>${beat}
      <div class="arc-ctrl" id="arc-ctrl" hidden><button type="button" class="arc-rs" id="arc-restart">↻ Recommencer</button><button type="button" class="arc-stop" id="arc-stop">■ Arrêter</button></div>
      <div class="crt"><div id="arc-stage" class="arc-stage">${startScreen(g)}</div></div>
      <div id="arc-result"></div>
    </div>
    <h3 class="arc-h">🏆 High scores</h3>
    <div class="hiscores" id="arc-board">${await boardHtml(me, g)}</div>
  </div>`;
}
function startScreen(g, again = false) {
  return `<div class="press-start"><p class="ps-rules">${esc(g.d)}</p>
    <button type="button" class="ps-btn" id="arc-play">${again ? '↻ REJOUER' : '▶ PRESS START'}</button>
    <p class="ps-pts">Podium : +${(g.quiz ? POINTS.quiz : POINTS.arcade).join(' / +')} pts au tableau de Hawkins</p></div>`;
}
async function boardHtml(me, g, force = false) {
  const [list, people] = await Promise.all([scores(force), backend.list('participants').catch(() => [])]);
  const b = arcadeBoard(g, list);
  if (!b.length) return '<p class="muted">Personne n’a encore joué. Sois le premier !</p>';
  const pts = g.quiz ? POINTS.quiz : POINTS.arcade;
  return `<ol>${b.slice(0, 15).map((x, i) => `<li class="${x.pid === me.pid ? 'me' : ''}"><i>${medal[i] || `${i + 1}.`}</i>${avatarHtml(people.find((p) => p.id === x.pid), 28)}<span>${esc(x.name.toUpperCase())}</span><b>${esc(fmt(g, x.best))}</b>${pts[i] ? `<em>+${pts[i]}</em>` : ''}</li>`).join('')}</ol>`;
}

// ---------- Effets (particules, points qui s'envolent, secousses, compte à rebours) ----------
// Tout est en DOM léger ou dans le canvas du jeu : uniquement opacity/transform pour rester fluide sur mobile.
const fx = {
  layer(el) {
    let l = el.querySelector(':scope > .afx');
    if (!l) { l = document.createElement('div'); l.className = 'afx'; el.appendChild(l); }
    return l;
  },
  at(el, target) { const r = el.getBoundingClientRect(), t = target.getBoundingClientRect(); return [t.left - r.left + t.width / 2, t.top - r.top + t.height / 2]; },
  pop(el, x, y, txt, c = '#3bff7a', big = false) {
    if (!el.isConnected) return;
    const s = document.createElement('b'); s.className = `afx-pop${big ? ' big' : ''}`; s.textContent = txt;
    s.style.cssText = `left:${x}px;top:${y}px;color:${c}`;
    fx.layer(el).appendChild(s); setTimeout(() => s.remove(), 950);
  },
  burst(el, x, y, c = '#ffd23b', n = 12, glyphs = null) {
    if (!el.isConnected) return;
    const l = fx.layer(el);
    for (let i = 0; i < n; i++) {
      const s = document.createElement('i'); const a = Math.random() * Math.PI * 2, d = 28 + Math.random() * (glyphs ? 110 : 60);
      s.className = glyphs ? 'afx-p g' : 'afx-p';
      s.style.cssText = `left:${x}px;top:${y}px;--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d - (glyphs ? 30 : 0)}px;${glyphs ? '' : `background:${c};box-shadow:0 0 6px ${c};`}`;
      if (glyphs) s.textContent = glyphs[i % glyphs.length];
      l.appendChild(s); setTimeout(() => s.remove(), glyphs ? 1100 : 750);
    }
  },
  shake(el) { const c = el.closest('.crt') || el; c.classList.remove('afx-shake'); void c.offsetWidth; c.classList.add('afx-shake'); },
  flash(el, c = 'rgba(255,43,43,.35)') { if (!el.isConnected) return; const f = document.createElement('i'); f.className = 'afx-flash'; f.style.background = c; fx.layer(el).appendChild(f); setTimeout(() => f.remove(), 380); },
  async countdown(el) {
    const o = document.createElement('div'); o.className = 'afx-count'; fx.layer(el).appendChild(o);
    for (const t of ['3', '2', '1', 'GO !']) {
      if (!el.isConnected) return false;
      o.textContent = t; o.classList.remove('go'); void o.offsetWidth; o.classList.add('go');
      beep(t === 'GO !' ? 1046 : 523, t === 'GO !' ? 0.18 : 0.08, 'square', 0.08);
      await wait(t === 'GO !' ? 420 : 560);
    }
    o.remove();
    return el.isConnected;
  },
};
// Petite barre de temps sous le HUD (rouge et pulsante sur les 5 dernières secondes).
const timeBar = (el) => { const b = el.querySelector('.arc-time i'); return (f, left) => { if (!b) return; b.style.transform = `scaleX(${Math.max(0, f)})`; b.parentElement.classList.toggle('hot', left < 5000); }; };
const hud = (t, s) => `<div class="arc-hud"><span id="g-t">${t}</span><span id="g-x" class="arc-combo"></span><span id="g-s">${s}</span></div><div class="arc-time"><i></i></div>`;
const setCombo = (el, n) => { const c = $('#g-x', el); if (!c) return; c.textContent = n >= 3 ? `🔥 x${n}` : ''; if (n >= 3) { c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump'); } };

// Compte le score affiché de 0 à sa valeur (écran de fin).
function countUp(node, to, txt) {
  const t0 = performance.now(), D = Math.min(1200, 300 + Math.abs(to) * 12);
  const step = (now) => { const f = Math.min(1, (now - t0) / D); node.textContent = txt(Math.round(to * (1 - (1 - f) ** 3))); if (f < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}


// Pendant une partie, la page ne défile plus (ni au doigt, ni « tirer pour rafraîchir ») : on ne perd plus la zone de jeu.
const blockMove = (e) => { if (e.touches && e.touches.length > 1) return; e.preventDefault(); };
function lockScroll(on) {
  const root = document.documentElement;
  if (on === root.classList.contains('arc-lock')) return;
  root.classList.toggle('arc-lock', on);
  if (on) {
    document.addEventListener('touchmove', blockMove, { passive: false });
    const off = () => { if (!document.querySelector('.arc-run')) lockScroll(false); };
    window.addEventListener('hashchange', () => lockScroll(false), { once: true });
    setTimeout(off, 0);
  } else document.removeEventListener('touchmove', blockMove);
}

// Place la zone de jeu (boutons + écran) au milieu de l'espace visible, au-dessus de la barre du bas.
function centerGame(stage) {
  const crt = stage.closest('.crt') || stage;
  const top = (document.querySelector('#arc-ctrl:not([hidden])') || crt).getBoundingClientRect().top;
  const bottom = crt.getBoundingClientRect().bottom;
  const tab = document.querySelector('.tabbar');
  const avail = window.innerHeight - (tab && getComputedStyle(tab).display !== 'none' ? tab.getBoundingClientRect().height : 0);
  const pad = Math.max(6, (avail - (bottom - top)) / 2);
  window.scrollTo({ top: Math.max(0, window.scrollY + top - pad), behavior: 'smooth' });
}

export function bindArcadeGame(me, gid) {
  const g = byId[gid];
  const stage = $('#arc-stage');
  if (!g || !stage) return;
  const ctrl = $('#arc-ctrl');
  let run = 0;
  const idle = () => {
    run++; lockScroll(false);
    stage.classList.remove('playing'); ctrl.hidden = true;
    stage.innerHTML = startScreen(g);
    $('#arc-play').addEventListener('click', start);
  };
  // Une partie se joue dans sa propre boîte : « Recommencer » la jette (le jeu s'arrête sans score) et en ouvre une neuve.
  const start = async () => {
    const my = ++run;
    $('#arc-result').innerHTML = '';
    stage.innerHTML = '';
    const box = document.createElement('div'); box.className = 'arc-run'; stage.appendChild(box);
    stage.classList.add('playing'); ctrl.hidden = false;
    lockScroll(true);
    requestAnimationFrame(() => centerGame(stage));
    const go = await fx.countdown(box);
    let playing = null;
    if (go) { playing = g.quiz ? quiz(box, g.id) : GAMES[g.id](box); requestAnimationFrame(() => centerGame(stage)); }
    const score = playing ? await playing : null;
    if (my !== run || !stage.isConnected) { if (!stage.isConnected) lockScroll(false); return; } // partie relancée ou arrêtée : on ignore ce résultat
    lockScroll(false);
    ctrl.hidden = true;
    stage.classList.remove('playing');
    stage.innerHTML = startScreen(g, true);
    $('#arc-play').addEventListener('click', start);
    if (score == null) return;
    const id = `${g.id}_${me.pid}`;
    const old = (await scores(true)).find((x) => x.id === id);
    const valid = score > 0;
    const record = valid && better(g, score, old?.best);
    $('#arc-result').innerHTML = `<div class="arc-score ${record ? 'rec' : ''}"><small>GAME OVER · TON SCORE</small><b id="arc-final">0</b>${record ? '<span>🎉 NOUVEAU RECORD !</span>' : old ? `<span class="muted">Ton record : ${esc(fmt(g, old.best))}</span>` : '<span class="muted">0 point : retente ta chance !</span>'}</div>`;
    countUp($('#arc-final'), score, (v) => fmt(g, v));
    $('#arc-result').scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (record) {
      sfx('success');
      const res = $('.arc-score');
      setTimeout(() => { const r = res.getBoundingClientRect(); fx.burst(res, r.width / 2, 30, '#ffd23b', 24, ['🎉', '⭐', '✨', '🎄', '💡']); }, 500);
      try {
        await backend.set(`arcade/${id}`, { game: g.id, pid: me.pid, name: me.participant.firstName || '?', best: score, at: new Date().toISOString() });
        const b = arcadeBoard(g, await scores(true));
        const rank = b.findIndex((x) => x.pid === me.pid);
        if (rank >= 0 && rank < 3) toast(`${medal[rank]} Tu es ${rank + 1}${rank ? 'e' : 'er'} du classement !`, 'ok');
      } catch (err) { toast('Score non enregistré : ' + err.message, 'error'); }
      $('#arc-board').innerHTML = await boardHtml(me, g, true);
    }
  };
  $('#arc-play').addEventListener('click', start);
  $('#arc-restart')?.addEventListener('click', () => { sfx('click'); start(); });
  $('#arc-stop')?.addEventListener('click', () => { sfx('click'); idle(); });
}

// ---------- Quiz ----------
async function quiz(el, theme) {
  const bank = [...QUIZ[theme]].sort(() => Math.random() - 0.5).slice(0, 10);
  let score = 0, good = 0, streak = 0;
  for (let i = 0; i < bank.length; i++) {
    if (!el.isConnected) return null;
    const [q, ok, ...bad] = bank[i];
    const opts = [ok, ...bad].sort(() => Math.random() - 0.5);
    el.innerHTML = `<div class="arc-hud"><span>Q ${i + 1}/${bank.length}</span><span id="g-x" class="arc-combo"></span><span id="g-s">${score} pts</span></div>
      <div class="qz-dots">${bank.map((_, k) => `<i class="${k < i ? 'done' : k === i ? 'cur' : ''}"></i>`).join('')}</div>
      <div class="qz-bar"><i></i></div><p class="qz-q in">${esc(q)}</p>
      <div class="qz-a">${opts.map((o, k) => `<button type="button" class="qz-btn in" style="--d:${k * 60}ms" data-k="${k}"><b>${'ABCD'[k]}</b>${esc(o)}</button>`).join('')}</div>`;
    setCombo(el, streak);
    const bar = $('.qz-bar i', el);
    const T = 12000, t0 = performance.now();
    const tick = setInterval(() => { const f = Math.max(0, 1 - (performance.now() - t0) / T); bar.style.transform = `scaleX(${f})`; bar.classList.toggle('low', f < 0.3); }, 100);
    const pick = await Promise.race([
      new Promise((res) => el.querySelectorAll('.qz-btn').forEach((b) => (b.onclick = () => res(Number(b.dataset.k))))),
      wait(T).then(() => -1),
    ]);
    clearInterval(tick);
    if (!el.isConnected) return null;
    const left = Math.max(0, T - (performance.now() - t0));
    const btns = [...el.querySelectorAll('.qz-btn')];
    btns.forEach((b) => (b.disabled = true));
    const right = opts.indexOf(ok);
    btns[right].classList.add('good');
    if (pick === right) {
      const gain = 100 + Math.round(left / 100);
      good++; streak++; score += gain; beep(1046, 0.08, 'square', 0.09); setTimeout(() => beep(1568, 0.08, 'square', 0.07), 90);
      const [x, y] = fx.at(el, btns[right]);
      fx.burst(el, x, y, '#3bff7a', 14); fx.pop(el, x, y - 20, `+${gain}`, '#3bff7a', true);
      $('#g-s', el).textContent = `${score} pts`; setCombo(el, streak);
    } else {
      streak = 0;
      if (pick >= 0) btns[pick].classList.add('bad');
      else { const [x, y] = fx.at(el, $('.qz-bar', el)); fx.pop(el, x, y + 10, '⏰ Temps écoulé', '#ff6b6b'); }
      sfx('error'); fx.shake(el); fx.flash(el);
    }
    await wait(pick === right ? 750 : 1400);
  }
  if (!el.isConnected) return null;
  el.innerHTML = `<div class="qz-end"><b>${good}/10</b><small>bonnes réponses</small></div>`;
  if (good >= 7) { const r = el.getBoundingClientRect(); fx.burst(el, r.width / 2, 110, '#ffd23b', 18, ['⭐', '✨', '🎉']); }
  await wait(900);
  return el.isConnected ? score : null;
}

// ---------- Les jeux ----------
// Chaque jeu se joue dans `el` et renvoie son score (ou null si on a quitté la page ou relancé la partie).
// Les règles et le calcul des scores ne changent pas (les records restent comparables) : seuls les effets évoluent.
const GAMES = {
  async reflexes(el) {
    el.innerHTML = '<div class="rx-tries">' + Array.from({ length: 5 }, () => '<span><i></i><small>—</small></span>').join('') + '</div><button type="button" class="rx-pad" aria-live="polite"><span class="rx-ring"></span><b></b><small></small></button>';
    const pad = $('.rx-pad', el), big = $('b', pad), small = $('small', pad);
    const tries = [...el.querySelectorAll('.rx-tries span')];
    const times = [];
    let faults = 0;
    while (times.length < 5) {
      if (!el.isConnected) return null;
      tries.forEach((s, i) => s.classList.toggle('cur', i === times.length));
      pad.className = 'rx-pad wait'; big.textContent = 'Attends le rouge…'; small.textContent = `Essai ${times.length + 1}/5`;
      const tapAt = { x: 0, y: 0 };
      const t = await new Promise((resolve) => {
        let go = 0;
        const timer = setTimeout(() => { if (!el.isConnected) return; go = performance.now(); pad.className = 'rx-pad go'; big.textContent = 'TAPE !'; sfx('zap'); }, 1200 + Math.random() * 2600);
        pad.onpointerdown = (e) => {
          e.preventDefault(); pad.onpointerdown = null;
          const r = el.getBoundingClientRect(); tapAt.x = e.clientX - r.left; tapAt.y = e.clientY - r.top;
          if (!go) { clearTimeout(timer); resolve(-1); } else resolve(performance.now() - go);
        };
      });
      if (!el.isConnected) return null;
      if (t < 0) {
        faults++; pad.className = 'rx-pad fault'; big.textContent = 'Trop tôt !'; small.textContent = faults >= 3 ? 'Encore un faux départ : +100 ms' : 'Le monstre t’a entendu… on recommence.'; sfx('error'); fx.shake(el);
        if (faults >= 3) { const i = times.length; times.push(1000); tries[i].classList.add('bad'); $('small', tries[i]).textContent = '1000'; $('i', tries[i]).style.transform = 'scaleY(1)'; }
        await wait(1200); continue;
      }
      const i = times.length;
      times.push(t);
      const c = t < 250 ? '#3bff7a' : t < 350 ? '#ffd23b' : '#ff8a3b';
      big.textContent = `${Math.round(t)} ms`; small.textContent = t < 250 ? '⚡ Éclair !' : t < 350 ? 'Bien joué' : 'Un peu lent…';
      pad.classList.add('hit');
      fx.burst(el, tapAt.x, tapAt.y, c, t < 250 ? 20 : 12);
      if (t < 250) fx.pop(el, tapAt.x, tapAt.y - 30, '⚡', c, true);
      tries[i].classList.remove('cur'); tries[i].style.setProperty('--c', c);
      $('small', tries[i]).textContent = Math.round(t); $('i', tries[i]).style.transform = `scaleY(${Math.min(1, t / 600)})`;
      await wait(900);
    }
    return Math.round(times.reduce((a, b) => a + b, 0) / times.length);
  },

  async cadeaux(el) {
    el.innerHTML = hud('⏱ 30 s', '0 pt') + '<canvas class="arc-canvas" aria-label="Zone de jeu : glisse le doigt pour déplacer le traîneau"></canvas><p class="small muted center">Glisse ton doigt n’importe où dans le cadre.</p>';
    const cv = $('canvas', el), ctx = cv.getContext('2d');
    const W = 360, H = 480, SLED_Y = H - 46, SLED_W = 84;
    const fit = () => { const r = cv.getBoundingClientRect(); const d = window.devicePixelRatio || 1; cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); ctx.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0); };
    fit();
    const tb = timeBar(el);
    let x = W / 2, tx = W / 2, score = 0, items = [], pops = [], parts = [], last = performance.now(), spawn = 300, flash = 0, combo = 0, shake = 0;
    const snow = Array.from({ length: 40 }, () => ({ x: Math.random() * W, y: Math.random() * H, r: 0.6 + Math.random() * 1.8, v: 0.01 + Math.random() * 0.03 }));
    const end = performance.now() + 30000;
    const move = (e) => { const r = cv.getBoundingClientRect(); tx = Math.max(SLED_W / 2, Math.min(W - SLED_W / 2, ((e.clientX - r.left) / r.width) * W)); };
    cv.style.touchAction = 'none';
    cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture?.(e.pointerId); move(e); });
    cv.addEventListener('pointermove', move);
    const key = (e) => { if (e.key === 'ArrowLeft') tx = Math.max(SLED_W / 2, tx - 40); if (e.key === 'ArrowRight') tx = Math.min(W - SLED_W / 2, tx + 40); };
    document.addEventListener('keydown', key);
    // [emoji, points, probabilité, vitesse]
    const kinds = [['🎁', 1, 0.66, 1], ['⭐', 3, 0.1, 1.4], ['coal', -2, 0.24, 1.1]];
    const sky = ctx.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#0a0f24'); sky.addColorStop(0.7, '#1a0d2a'); sky.addColorStop(1, '#2a0d1a');
    const boom = (px, py, c, n, spd = 0.25) => { for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, s = spd * (0.4 + Math.random()); parts.push({ x: px, y: py, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 0.12, t: 600 + Math.random() * 300, c, r: 1.5 + Math.random() * 2.5 }); } };
    const draw = (it, now) => {
      if (it.k[0] === 'coal') {
        ctx.save(); ctx.shadowColor = '#ff2b2b'; ctx.shadowBlur = 12; ctx.fillStyle = '#1b1b1b'; ctx.strokeStyle = '#ff3b3b'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(it.x, it.y, 15, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.restore();
        ctx.fillStyle = '#ff6b6b'; ctx.font = 'bold 12px sans-serif'; ctx.fillText('−2', it.x, it.y + 1);
      } else {
        ctx.save(); ctx.translate(it.x, it.y); ctx.rotate(Math.sin(now / 300 + it.x) * 0.18);
        if (it.k[0] === '⭐') { ctx.shadowColor = '#ffd23b'; ctx.shadowBlur = 16; }
        ctx.fillStyle = '#fff'; ctx.font = it.k[0] === '⭐' ? '34px serif' : '38px serif'; ctx.fillText(it.k[0], 0, 0); ctx.restore();
      }
    };
    return new Promise((resolve) => {
      const done = (v) => { document.removeEventListener('keydown', key); resolve(v); };
      const frame = (now) => {
        if (!el.isConnected) return done(null);
        const dt = Math.min(40, now - last); last = now;
        const left = Math.max(0, end - now);
        const p = (30000 - left) / 30000;
        const px = x;
        x += (tx - x) * Math.min(1, dt / 50); // le traîneau suit le doigt en douceur
        if (Math.abs(x - px) > 1.5 && Math.random() < 0.6) parts.push({ x: x - Math.sign(x - px) * 30, y: SLED_Y + 10, vx: -Math.sign(x - px) * 0.05, vy: -0.02, t: 400, c: '#bfe9ff', r: 1.6 });
        spawn -= dt;
        if (spawn <= 0 && items.length < 9) {
          spawn = 650 - p * 300;
          const r = Math.random(); let acc = 0; const k = kinds.find(([, , pr]) => (acc += pr) >= r) || kinds[0];
          items.push({ x: 24 + Math.random() * (W - 48), y: -24, k });
        }
        const v = (0.16 + p * 0.14) * dt;
        items = items.filter((it) => {
          const y0 = it.y; it.y += v * it.k[3];
          // attrapé quand il traverse le haut du traîneau (pas de « trou » même si l'image saute)
          if (y0 < SLED_Y - 8 && it.y >= SLED_Y - 8 && Math.abs(it.x - x) < SLED_W / 2 + 10) {
            score = Math.max(0, score + it.k[1]);
            if (it.k[1] < 0) { flash = 220; shake = 260; combo = 0; sfx('error'); boom(it.x, SLED_Y - 10, '#ff3b3b', 18, 0.3); boom(it.x, SLED_Y - 10, '#444', 10, 0.15); }
            else { combo++; beep(it.k[1] > 1 ? 1320 : 880 + Math.min(combo, 8) * 40, 0.07, 'square', 0.08); boom(it.x, SLED_Y - 14, it.k[1] > 1 ? '#ffd23b' : '#3bff7a', it.k[1] > 1 ? 22 : 12); }
            setCombo(el, combo);
            pops.push({ x: it.x, y: SLED_Y - 30, t: 700, txt: it.k[1] > 0 ? `+${it.k[1]}` : `${it.k[1]}`, c: it.k[1] > 0 ? (it.k[1] > 1 ? '#ffd23b' : '#3bff7a') : '#ff3b3b' });
            return false;
          }
          return it.y < H + 30;
        });
        ctx.save();
        if (shake > 0) { ctx.translate((Math.random() - 0.5) * shake / 30, (Math.random() - 0.5) * shake / 30); shake -= dt; }
        ctx.fillStyle = sky; ctx.fillRect(-10, -10, W + 20, H + 20);
        // neige qui tombe
        ctx.fillStyle = 'rgba(255,255,255,.7)';
        for (const s of snow) { s.y += s.v * dt; s.x += Math.sin((now / 900) + s.r) * 0.15; if (s.y > H) { s.y = -4; s.x = Math.random() * W; } ctx.globalAlpha = 0.25 + s.r / 4; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill(); }
        ctx.globalAlpha = 1;
        if (flash > 0) { ctx.fillStyle = `rgba(255,43,43,${0.3 * flash / 220})`; ctx.fillRect(0, 0, W, H); flash -= dt; }
        // sol enneigé
        const gnd = ctx.createLinearGradient(0, H - 18, 0, H); gnd.addColorStop(0, 'rgba(220,235,255,.35)'); gnd.addColorStop(1, 'rgba(220,235,255,.08)');
        ctx.fillStyle = gnd; ctx.fillRect(0, H - 16, W, 16);
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        items.forEach((it) => draw(it, now));
        // traîneau + zone de réception lumineuse
        ctx.save(); ctx.shadowColor = '#ffd23b'; ctx.shadowBlur = 18; ctx.fillStyle = `rgba(255,210,59,${0.22 + Math.min(combo, 10) * 0.03})`;
        ctx.beginPath(); ctx.ellipse(x, SLED_Y + 4, SLED_W / 2, 7, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        ctx.fillStyle = '#fff'; ctx.font = '54px serif'; ctx.fillText('🛷', x, SLED_Y + 6); // les émojis prennent la transparence du fillStyle
        parts = parts.filter((q) => { q.t -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 0.0006 * dt; ctx.globalAlpha = Math.max(0, Math.min(1, q.t / 400)); ctx.fillStyle = q.c; ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2); ctx.fill(); return q.t > 0; });
        ctx.globalAlpha = 1;
        pops = pops.filter((pp) => { pp.t -= dt; pp.y -= dt * 0.05; const s = 1 + Math.max(0, (pp.t - 550) / 300); ctx.globalAlpha = Math.max(0, pp.t / 700); ctx.fillStyle = pp.c; ctx.font = `bold ${Math.round(24 * s)}px sans-serif`; ctx.fillText(pp.txt, pp.x, pp.y); ctx.globalAlpha = 1; return pp.t > 0; });
        ctx.restore();
        $('#g-t', el).textContent = `⏱ ${Math.ceil(left / 1000)} s`; $('#g-s', el).textContent = `${score} pt${score > 1 ? 's' : ''}`;
        tb(1 - p, left);
        if (left <= 0) return done(score);
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
  },

  async gaufres(el) {
    el.innerHTML = '<div class="arc-hud"><span id="g-t">🧇 0 étage</span><span id="g-x" class="arc-combo"></span><span id="g-s"></span></div><canvas class="arc-canvas" aria-label="Zone de jeu : touche pour lâcher la gaufre"></canvas><p class="small muted center">Touche n’importe où dans le cadre pour lâcher.</p>';
    const cv = $('canvas', el), ctx = cv.getContext('2d');
    const W = 360, H = 480, BH = 26;
    const r0 = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(r0.width * dpr); cv.height = Math.round(r0.height * dpr); ctx.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
    cv.style.touchAction = 'manipulation';
    const stack = [{ x: 80, w: 200 }];
    let cur = { x: 0, w: 200, dir: 1 }, speed = 0.16, cam = 0, falling = [], msg = null, over = false, last = performance.now(), parts = [], perfect = 0, squash = 0, shake = 0;
    const yOf = (i) => H - 40 - (i + 1) * BH + cam;
    const sky = ctx.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#120a20'); sky.addColorStop(1, '#2a1406');
    const waffle = (x, y, w, alpha = 1, rot = 0) => {
      ctx.save(); ctx.globalAlpha = alpha;
      if (rot) { ctx.translate(x + w / 2, y + BH / 2); ctx.rotate(rot); ctx.translate(-(x + w / 2), -(y + BH / 2)); }
      const gr = ctx.createLinearGradient(0, y, 0, y + BH); gr.addColorStop(0, '#f0b552'); gr.addColorStop(1, '#b8772a');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, BH - 3, 5) : ctx.rect(x, y, w, BH - 3); ctx.fill();
      ctx.fillStyle = 'rgba(120,70,20,.55)'; for (let gx = x + 6; gx < x + w - 6; gx += 13) ctx.fillRect(gx, y + 4, 8, BH - 11);
      ctx.fillStyle = 'rgba(255,240,200,.55)'; ctx.fillRect(x + 3, y + 1, w - 6, 2);
      ctx.restore();
    };
    const sparkle = (px, py, c, n) => { for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, s = 0.08 + Math.random() * 0.2; parts.push({ x: px, y: py, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 0.08, t: 700, c, r: 1.5 + Math.random() * 2 }); } };
    const drop = () => {
      if (over) return;
      const top = stack[stack.length - 1];
      let left = Math.max(cur.x, top.x), right = Math.min(cur.x + cur.w, top.x + top.w);
      const isPerfect = Math.abs(cur.x - top.x) < 5;
      if (isPerfect) { left = top.x; right = top.x + top.w; perfect++; msg = { t: 800, txt: perfect >= 2 ? `PARFAIT x${perfect} !` : 'PARFAIT !' }; beep(1568, 0.1, 'square', 0.1); sparkle(left + (right - left) / 2, yOf(stack.length - 1) + BH / 2, '#ffd23b', 26); }
      else perfect = 0;
      setCombo(el, perfect >= 2 ? perfect + 1 : 0);
      const w = right - left;
      if (w <= 0) { falling.push({ x: cur.x, y: yOf(stack.length - 1), w: cur.w, vy: 0, rot: 0, vr: (cur.dir) * 0.003 }); over = true; shake = 400; sfx('error'); fx.shake(el); return; }
      if (cur.x < left) falling.push({ x: cur.x, y: yOf(stack.length - 1), w: left - cur.x, vy: 0, rot: 0, vr: -0.004 });
      if (cur.x + cur.w > right) falling.push({ x: right, y: yOf(stack.length - 1), w: cur.x + cur.w - right, vy: 0, rot: 0, vr: 0.004 });
      if (!isPerfect) sparkle(left + w / 2, yOf(stack.length - 1) + BH - 2, '#f0d0a0', 8);
      stack.push({ x: left, w });
      squash = 160;
      if (!isPerfect) beep(660 + stack.length * 15, 0.06, 'triangle', 0.1);
      speed = Math.min(0.42, 0.16 + stack.length * 0.012);
      cur = { x: Math.random() < 0.5 ? -w : W, w, dir: 1 };
      cur.dir = cur.x < 0 ? 1 : -1;
      $('#g-t', el).textContent = `🧇 ${stack.length - 1} étage${stack.length > 2 ? 's' : ''}`;
    };
    const onTap = (e) => { e.preventDefault(); drop(); };
    cv.addEventListener('pointerdown', onTap);
    const key = (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); drop(); } };
    document.addEventListener('keydown', key);
    return new Promise((resolve) => {
      let endAt = 0;
      const frame = (now) => {
        if (!el.isConnected) { document.removeEventListener('keydown', key); return resolve(null); }
        const dt = Math.min(40, now - last); last = now;
        if (!over) {
          cur.x += cur.dir * speed * dt;
          if (cur.x + cur.w > W + 10) cur.dir = -1; else if (cur.x < -10) cur.dir = 1;
        }
        const want = Math.max(0, (stack.length + 1) * BH - (H - 180));
        cam += (want - cam) * Math.min(1, dt / 200);
        ctx.save();
        if (shake > 0) { ctx.translate((Math.random() - 0.5) * shake / 40, (Math.random() - 0.5) * shake / 40); shake -= dt; }
        ctx.fillStyle = sky; ctx.fillRect(-10, -10, W + 20, H + 20);
        // repères de hauteur tous les 5 étages
        ctx.font = 'bold 11px monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        for (let k = 5; k <= stack.length + 10; k += 5) { const yy = yOf(k - 1) + BH / 2; if (yy < -10 || yy > H) continue; ctx.strokeStyle = 'rgba(255,210,59,.15)'; ctx.setLineDash([4, 6]); ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(W, yy); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = 'rgba(255,210,59,.45)'; ctx.fillText(`${k}`, 6, yy - 8); }
        ctx.fillStyle = 'rgba(255,255,255,.06)'; ctx.fillRect(60, H - 40 + cam, 240, 12); // assiette
        const sq = squash > 0 ? squash / 160 : 0; squash -= dt;
        stack.forEach((b, i) => {
          if (!i) { ctx.fillStyle = '#e8e8f0'; ctx.fillRect(b.x - 10, H - 40 + cam - 4, b.w + 20, 8); return; }
          const top = i === stack.length - 1;
          if (top && sq > 0) waffle(b.x - sq * 4, yOf(i - 1) + sq * 3, b.w + sq * 8); else waffle(b.x, yOf(i - 1), b.w);
        });
        falling = falling.filter((f) => { f.vy += 0.0012 * dt; f.y += f.vy * dt; f.rot += f.vr * dt; waffle(f.x, f.y, f.w, 0.85, f.rot); return f.y < H + 60; });
        if (!over) { ctx.save(); ctx.shadowColor = 'rgba(255,190,90,.6)'; ctx.shadowBlur = 12; waffle(cur.x, yOf(stack.length - 1), cur.w); ctx.restore(); }
        parts = parts.filter((q) => { q.t -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 0.0005 * dt; ctx.globalAlpha = Math.max(0, q.t / 700); ctx.fillStyle = q.c; ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2); ctx.fill(); return q.t > 0; });
        ctx.globalAlpha = 1;
        if (msg) { msg.t -= dt; const s = 1 + Math.max(0, (msg.t - 650) / 300); ctx.globalAlpha = Math.max(0, msg.t / 800); ctx.fillStyle = '#ffd23b'; ctx.shadowColor = '#ffd23b'; ctx.shadowBlur = 14; ctx.font = `bold ${Math.round(30 * s)}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText(msg.txt, W / 2, 90); ctx.shadowBlur = 0; ctx.globalAlpha = 1; if (msg.t <= 0) msg = null; }
        ctx.restore();
        if (over) { if (!endAt) endAt = now + 1200; if (now > endAt) { document.removeEventListener('keydown', key); return resolve(stack.length - 1); } }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
  },

  async guirlande(el) {
    const cols = [['r', 'Rouge', 330, '#ff2b2b'], ['g', 'Vert', 392, '#3bff7a'], ['y', 'Or', 494, '#ffd23b'], ['b', 'Bleu', 587, '#3b9bff']];
    el.innerHTML = `<div class="gz-top"><span class="gz-lvl">Niveau <b>1</b></span><span class="gz-prog"></span></div><p class="arc-msg" aria-live="polite">Regarde bien…</p><div class="gbulbs"><i class="gwire"></i>${cols.map(([c, n]) => `<button type="button" class="gbulb ${c}" data-c="${c}" aria-label="Ampoule ${n}" disabled><i class="gb-glow"></i></button>`).join('')}</div>`;
    const msg = $('.arc-msg', el), btns = [...el.querySelectorAll('.gbulb')], lvl = $('.gz-lvl b', el), prog = $('.gz-prog', el);
    const light = async (i, ms) => { btns[i].classList.add('on'); beep(cols[i][2], ms / 1000, 'triangle', 0.15); await wait(ms); btns[i].classList.remove('on'); };
    const seq = [];
    for (;;) {
      seq.push(Math.floor(Math.random() * 4));
      lvl.textContent = seq.length; lvl.parentElement.classList.remove('bump'); void lvl.offsetWidth; lvl.parentElement.classList.add('bump');
      prog.innerHTML = seq.map(() => '<i></i>').join('');
      msg.textContent = 'Regarde bien…'; msg.className = 'arc-msg';
      el.classList.add('watching');
      btns.forEach((b) => (b.disabled = true));
      await wait(650);
      const ms = Math.max(320, 560 - seq.length * 20);
      for (const i of seq) { if (!el.isConnected) return null; await light(i, ms); await wait(170); }
      if (!el.isConnected) return null;
      el.classList.remove('watching');
      msg.textContent = 'À toi ! Répète la séquence.'; msg.className = 'arc-msg you';
      btns.forEach((b) => (b.disabled = false));
      const dots = [...prog.querySelectorAll('i')];
      const ok = await new Promise((resolve) => {
        let k = 0;
        btns.forEach((b, i) => { b.onclick = () => {
          light(i, 180);
          const [x, y] = fx.at(el, b); fx.burst(el, x, y, cols[i][3], 8);
          if (i !== seq[k]) return resolve(false);
          dots[k]?.classList.add('ok');
          if (++k === seq.length) resolve(true);
        }; });
      });
      btns.forEach((b) => { b.onclick = null; b.disabled = true; });
      if (!el.isConnected) return null;
      if (!ok) { sfx('error'); fx.shake(el); fx.flash(el); msg.className = 'arc-msg bad'; msg.textContent = `Raté ! Tu as tenu ${seq.length - 1} niveau${seq.length - 1 > 1 ? 'x' : ''}.`; await wait(1100); return seq.length - 1; }
      sfx('bulb');
      msg.className = 'arc-msg good'; msg.textContent = seq.length % 5 === 0 ? `🔥 Niveau ${seq.length} réussi !` : '✓ Bravo !';
      btns.forEach((b, i) => { b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 260); const [x, y] = fx.at(el, b); fx.burst(el, x, y, cols[i][3], 6); });
      await wait(350);
    }
  },

  async calcul(el) {
    el.innerHTML = hud('⏱ 30 s', '0 pt') + '<p class="calc-q" aria-live="polite"></p><div class="calc-a"></div>';
    const end = performance.now() + 30000;
    const tb = timeBar(el);
    let score = 0, n = 0, streak = 0;
    const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
    const make = () => {
      const lvl = Math.min(3, Math.floor(n / 4));
      const op = lvl === 0 ? '+' : ['+', '−', '×'][rnd(0, lvl >= 2 ? 2 : 1)];
      let a = rnd(2, 9 + lvl * 6), b = rnd(2, 9 + lvl * 4);
      if (op === '×') { a = rnd(2, 9); b = rnd(2, 9); }
      if (op === '−' && b > a) [a, b] = [b, a];
      const r = op === '+' ? a + b : op === '−' ? a - b : a * b;
      const opts = new Set([r]);
      while (opts.size < 4) opts.add(Math.max(0, r + rnd(-6, 6) || r + 1));
      return { q: `${a} ${op} ${b}`, r, opts: [...opts].sort(() => Math.random() - 0.5) };
    };
    const timer = setInterval(() => {
      const left = Math.max(0, end - performance.now());
      const t = $('#g-t', el); if (t) t.textContent = `⏱ ${Math.ceil(left / 1000)} s`;
      tb(left / 30000, left);
    }, 100);
    try {
      while (performance.now() < end) {
        if (!el.isConnected) return null;
        const c = make();
        const qn = $('.calc-q', el);
        qn.textContent = `${c.q} = ?`; qn.classList.remove('in'); void qn.offsetWidth; qn.classList.add('in');
        $('.calc-a', el).innerHTML = c.opts.map((o, k) => `<button type="button" class="btn in" style="--d:${k * 40}ms" data-v="${o}">${o}</button>`).join('');
        let btn = null;
        const pick = await Promise.race([
          new Promise((resolve) => el.querySelectorAll('.calc-a button').forEach((b) => (b.onclick = () => { btn = b; resolve(Number(b.dataset.v)); }))),
          wait(Math.max(0, end - performance.now())).then(() => null),
        ]);
        if (pick == null || !el.isConnected) break;
        n++;
        const [x, y] = fx.at(el, btn);
        if (pick === c.r) {
          score++; streak++; beep(988 + Math.min(streak, 10) * 30, 0.06, 'square', 0.08);
          btn.classList.add('ok'); fx.burst(el, x, y, '#3bd5ff', 10); fx.pop(el, x, y - 24, '+1', '#3bff7a');
        } else {
          score = Math.max(0, score - 1); streak = 0; sfx('error'); fx.shake(el);
          btn.classList.add('ko'); fx.pop(el, x, y - 24, '−1', '#ff3b3b');
          qn.classList.add('shake'); setTimeout(() => qn.classList.remove('shake'), 300);
        }
        setCombo(el, streak);
        $('#g-s', el).textContent = `${score} pt${score > 1 ? 's' : ''}`;
      }
    } finally { clearInterval(timer); }
    return el.isConnected ? score : null;
  },

  async monstre(el) {
    el.innerHTML = `${hud('⏱ 30 s', '0 pt')}<div class="holes">${Array.from({ length: 9 }, (_, i) => `<button type="button" class="hole" data-i="${i}" aria-label="Portail ${i + 1}"><i class="hole-glow"></i><span></span></button>`).join('')}</div>`;
    const holes = [...el.querySelectorAll('.hole')];
    const end = performance.now() + 30000;
    const tb = timeBar(el);
    let score = 0, streak = 0;
    const show = (h, what, ms) => {
      h.dataset.w = what; $('span', h).textContent = what === 'm' ? '👾' : '🧝'; h.classList.add('up');
      h._t = setTimeout(() => { if (h.dataset.w === 'm') { streak = 0; setCombo(el, 0); } h.classList.remove('up'); h.dataset.w = ''; }, ms);
    };
    holes.forEach((h) => h.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (!h.classList.contains('up')) return;
      clearTimeout(h._t); h.classList.remove('up');
      const [x, y] = fx.at(el, h);
      if (h.dataset.w === 'm') {
        score++; streak++; beep(660 + Math.min(streak, 10) * 25, 0.06, 'square', 0.1);
        h.classList.add('hit'); setTimeout(() => h.classList.remove('hit'), 220);
        fx.burst(el, x, y, '#b36bff', 14); fx.pop(el, x, y - 30, '+1', '#3bff7a');
      } else {
        score = Math.max(0, score - 3); streak = 0; sfx('error'); fx.shake(el); fx.flash(el);
        h.classList.add('oops'); setTimeout(() => h.classList.remove('oops'), 320);
        fx.pop(el, x, y - 30, '−3', '#ff3b3b', true);
      }
      setCombo(el, streak);
      h.dataset.w = '';
      $('#g-s', el).textContent = `${score} pt${score > 1 ? 's' : ''}`;
    }));
    while (performance.now() < end) {
      if (!el.isConnected) return null;
      const left = end - performance.now();
      const p = (30000 - left) / 30000;
      $('#g-t', el).textContent = `⏱ ${Math.ceil(left / 1000)} s`;
      tb(1 - p, left);
      const free = holes.filter((h) => !h.classList.contains('up'));
      if (free.length) show(free[Math.floor(Math.random() * free.length)], Math.random() < 0.2 ? 'e' : 'm', 950 - p * 450);
      await wait(700 - p * 380);
    }
    holes.forEach((h) => { clearTimeout(h._t); h.classList.remove('up'); });
    tb(0, 0);
    return el.isConnected ? score : null;
  },

  // Fuite à vélo : on pédale dans les bois de Hawkins, on saute par-dessus les troncs et les lianes de l'Upside Down.
  // Touche = saut (double saut possible en l'air). Score = mètres parcourus + 10 m par gaufre attrapée.
  async velo(el) {
    el.innerHTML = '<div class="arc-hud"><span id="g-t">🚲 0 m</span><span id="g-x" class="arc-combo"></span><span id="g-s">🧇 0</span></div><canvas class="arc-canvas" aria-label="Zone de jeu : touche pour sauter"></canvas><p class="small muted center">Touche pour sauter, retouche en l’air pour un double saut.</p>';
    const cv = $('canvas', el), ctx = cv.getContext('2d');
    const W = 360, H = 480, GY = 392, PX = 78;
    const r0 = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(r0.width * dpr); cv.height = Math.round(r0.height * dpr); ctx.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
    cv.style.touchAction = 'manipulation';
    let y = GY, vy = 0, jumps = 0, dist = 0, waffles = 0, speed = 0.2, last = performance.now(), over = false, endAt = 0;
    let obs = [], items = [], parts = [], pops = [], nextObs = 900, nextItem = 1400, shake = 0, flash = 0, upside = 0, combo = 0;
    const stars = Array.from({ length: 50 }, () => ({ x: Math.random() * W, y: Math.random() * 250, r: 0.4 + Math.random() * 1.3, p: Math.random() * 6 }));
    const spores = Array.from({ length: 26 }, () => ({ x: Math.random() * W, y: Math.random() * H, v: 0.006 + Math.random() * 0.02, r: 0.8 + Math.random() * 1.8 }));
    const treeLayer = (n, seed) => Array.from({ length: n }, (_, i) => ({ x: (i / n) * (W + 120) + ((seed * (i + 3)) % 37), h: 120 + ((seed * (i + 7) * 13) % 110), w: 26 + ((seed * (i + 1)) % 20) }));
    const far = treeLayer(9, 17), near = treeLayer(6, 29);
    let farX = 0, nearX = 0, groundX = 0;
    const sky = ctx.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#060a1c'); sky.addColorStop(0.6, '#140b26'); sky.addColorStop(1, '#250b14');
    const skyUD = ctx.createLinearGradient(0, 0, 0, H); skyUD.addColorStop(0, '#1a0508'); skyUD.addColorStop(0.6, '#2a0710'); skyUD.addColorStop(1, '#3a0a0a');
    const boom = (px, py, c, n, spd = 0.25) => { for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, s = spd * (0.4 + Math.random()); parts.push({ x: px, y: py, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 0.1, t: 500 + Math.random() * 300, c, r: 1.4 + Math.random() * 2.2 }); } };
    const jump = () => {
      if (over) return;
      if (jumps >= 2) return;
      vy = jumps ? -0.62 : -0.74; jumps++;
      beep(jumps === 1 ? 520 : 780, 0.07, 'square', 0.07);
      boom(PX - 6, y, jumps === 1 ? '#c9b48a' : '#bfe9ff', jumps === 1 ? 8 : 12, 0.15);
    };
    const onTap = (e) => { e.preventDefault(); jump(); };
    cv.addEventListener('pointerdown', onTap);
    const key = (e) => { if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'Enter') { e.preventDefault(); jump(); } };
    document.addEventListener('keydown', key);
    const silhouettes = (list, off, col, base) => {
      ctx.fillStyle = col;
      for (const t of list) {
        let x = ((t.x - off) % (W + 120) + (W + 120)) % (W + 120) - 60;
        ctx.beginPath(); ctx.moveTo(x, base); ctx.lineTo(x + t.w / 2, base - t.h); ctx.lineTo(x + t.w, base); ctx.fill();
        ctx.fillRect(x + t.w / 2 - 2, base - 6, 4, 8);
      }
    };
    const drawObs = (o, now) => {
      if (o.k === 'log') {
        ctx.fillStyle = '#4a2c17'; ctx.strokeStyle = '#2a170a'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect ? ctx.roundRect(o.x, GY - o.h, o.w, o.h, 6) : ctx.rect(o.x, GY - o.h, o.w, o.h); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#8a5a32'; ctx.beginPath(); ctx.ellipse(o.x + o.w - 4, GY - o.h / 2, 5, o.h / 2 - 2, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#5c3a1f'; ctx.beginPath(); ctx.ellipse(o.x + o.w - 4, GY - o.h / 2, 2.5, o.h / 4, 0, 0, Math.PI * 2); ctx.stroke();
      } else {
        // liane de l'Upside Down : tentacule qui ondule et luit
        ctx.save(); ctx.shadowColor = '#ff2b2b'; ctx.shadowBlur = 14; ctx.strokeStyle = '#7a1020'; ctx.lineWidth = 9; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(o.x + o.w / 2, GY);
        for (let k = 1; k <= 6; k++) ctx.lineTo(o.x + o.w / 2 + Math.sin(now / 160 + k + o.x / 40) * 5 * (k / 6), GY - (o.h * k) / 6);
        ctx.stroke(); ctx.restore();
        ctx.fillStyle = '#ff4b5c'; ctx.beginPath(); ctx.arc(o.x + o.w / 2 + Math.sin(now / 160 + 6 + o.x / 40) * 5, GY - o.h, 6, 0, Math.PI * 2); ctx.fill();
      }
    };
    return new Promise((resolve) => {
      const done = (v) => { document.removeEventListener('keydown', key); resolve(v); };
      const frame = (now) => {
        if (!el.isConnected) return done(null);
        const dt = Math.min(40, now - last); last = now;
        if (!over) {
          speed = Math.min(0.48, 0.2 + dist / 9000);
          const dx = speed * dt;
          dist += dx / 4; farX += dx * 0.2; nearX += dx * 0.5; groundX += dx;
          upside = Math.max(0, upside - dt);
          // physique du saut
          vy += 0.0022 * dt; y += vy * dt;
          if (y >= GY) { if (jumps && vy > 0.3) boom(PX, GY, '#c9b48a', 6, 0.12); y = GY; vy = 0; jumps = 0; }
          // apparitions
          nextObs -= dx;
          if (nextObs <= 0) {
            const tall = dist > 120 && Math.random() < 0.4;
            obs.push(tall ? { k: 'vine', x: W + 20, w: 18, h: 52 + Math.random() * 16 } : { k: 'log', x: W + 20, w: 30 + Math.random() * 26, h: 24 + Math.random() * 8 });
            const pair = dist > 300 && Math.random() < 0.25;
            if (pair) obs.push({ k: 'log', x: W + 20 + 150 + Math.random() * 40, w: 30, h: 24 });
            nextObs = 230 + Math.random() * 230 + (pair ? 200 : 0) + speed * 300;
          }
          nextItem -= dx;
          if (nextItem <= 0) { items.push({ x: W + 20, y: GY - 60 - Math.random() * 110 }); nextItem = 260 + Math.random() * 380; }
          obs.forEach((o) => (o.x -= dx)); obs = obs.filter((o) => o.x + o.w > -20);
          items.forEach((it) => (it.x -= dx));
          // collisions (boîte un peu indulgente)
          const px0 = PX - 14, px1 = PX + 14, py0 = y - 34, py1 = y - 4;
          for (const o of obs) {
            if (px1 > o.x + 4 && px0 < o.x + o.w - 4 && py1 > GY - o.h + 4) {
              over = true; shake = 450; flash = 300; sfx('error'); fx.shake(el);
              boom(PX, y - 18, '#ff3b3b', 26, 0.35); boom(PX, y - 18, '#ffd23b', 12, 0.25);
              break;
            }
          }
          items = items.filter((it) => {
            if (Math.abs(it.x - PX) < 24 && Math.abs(it.y - (y - 20)) < 28) {
              waffles++; combo++; dist += 10; upside = 0;
              beep(1046 + Math.min(combo, 8) * 40, 0.07, 'square', 0.08); boom(it.x, it.y, '#ffd23b', 16);
              pops.push({ x: it.x, y: it.y - 16, t: 700, txt: '+10 m', c: '#ffd23b' });
              setCombo(el, combo);
              $('#g-s', el).textContent = `🧇 ${waffles}`;
              return false;
            }
            if (it.x < -20) { combo = 0; setCombo(el, 0); return false; }
            return true;
          });
          // tous les 250 m : on bascule un instant dans l'Upside Down
          if (Math.floor(dist / 250) > Math.floor((dist - dx / 4) / 250)) { upside = 2200; beep(196, 0.3, 'sawtooth', 0.06); pops.push({ x: W / 2, y: 120, t: 1200, txt: `${Math.floor(dist / 250) * 250} m !`, c: '#ff4b5c', big: true }); }
        }
        ctx.save();
        if (shake > 0) { ctx.translate((Math.random() - 0.5) * shake / 35, (Math.random() - 0.5) * shake / 35); shake -= dt; }
        ctx.fillStyle = upside > 0 ? skyUD : sky; ctx.fillRect(-10, -10, W + 20, H + 20);
        for (const s of stars) { ctx.globalAlpha = 0.35 + 0.35 * Math.sin(now / 500 + s.p); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill(); }
        ctx.globalAlpha = 1;
        // lune
        ctx.save(); ctx.shadowColor = upside > 0 ? '#ff4b5c' : '#cfe3ff'; ctx.shadowBlur = 24; ctx.fillStyle = upside > 0 ? '#ff8a8a' : '#e9f1ff'; ctx.beginPath(); ctx.arc(282, 78, 26, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        silhouettes(far, farX, upside > 0 ? '#2a0a12' : '#0f1428', GY - 30);
        silhouettes(near, nearX, upside > 0 ? '#1a0408' : '#090c18', GY);
        // sol
        ctx.fillStyle = upside > 0 ? '#2a0c0c' : '#151a14'; ctx.fillRect(0, GY, W, H - GY);
        ctx.strokeStyle = upside > 0 ? 'rgba(255,80,80,.25)' : 'rgba(200,190,150,.18)'; ctx.lineWidth = 2;
        for (let gx = -(groundX % 40); gx < W; gx += 40) { ctx.beginPath(); ctx.moveTo(gx, GY + 14); ctx.lineTo(gx + 18, GY + 14); ctx.stroke(); }
        ctx.fillStyle = upside > 0 ? '#5a1818' : '#3a4a2a'; ctx.fillRect(0, GY, W, 3);
        // spores (Upside Down)
        ctx.fillStyle = upside > 0 ? 'rgba(255,200,200,.8)' : 'rgba(255,255,255,.55)';
        for (const s of spores) { s.y -= s.v * dt; s.x -= speed * dt * 0.3; if (s.y < -5) s.y = H; if (s.x < -5) s.x = W + 5; ctx.globalAlpha = upside > 0 ? 0.8 : 0.3; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill(); }
        ctx.globalAlpha = 1;
        obs.forEach((o) => drawObs(o, now));
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        for (const it of items) { ctx.save(); ctx.translate(it.x, it.y + Math.sin(now / 200 + it.x / 30) * 4); ctx.shadowColor = '#ffd23b'; ctx.shadowBlur = 14; ctx.fillStyle = '#fff'; ctx.font = '28px serif'; ctx.fillText('🧇', 0, 0); ctx.restore(); }
        // phare du vélo
        if (!over) { const g = ctx.createRadialGradient(PX + 20, y - 18, 4, PX + 90, y - 10, 90); g.addColorStop(0, 'rgba(255,240,180,.35)'); g.addColorStop(1, 'rgba(255,240,180,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(PX + 16, y - 20); ctx.lineTo(PX + 170, y - 60); ctx.lineTo(PX + 170, y + 20); ctx.closePath(); ctx.fill(); }
        // ombre + cycliste (émoji retourné pour aller vers la droite)
        ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(PX, GY + 2, 18 - Math.min(12, (GY - y) / 10), 4, 0, 0, Math.PI * 2); ctx.fill();
        ctx.save(); ctx.translate(PX, y - 20); ctx.scale(-1, 1); ctx.rotate(over ? 0.6 : vy * 0.25); ctx.fillStyle = '#fff'; ctx.font = '40px serif'; ctx.fillText('🚴', 0, 0); ctx.restore();
        parts = parts.filter((q) => { q.t -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 0.0006 * dt; ctx.globalAlpha = Math.max(0, Math.min(1, q.t / 400)); ctx.fillStyle = q.c; ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2); ctx.fill(); return q.t > 0; });
        ctx.globalAlpha = 1;
        pops = pops.filter((pp) => { pp.t -= dt; pp.y -= dt * 0.04; ctx.globalAlpha = Math.max(0, Math.min(1, pp.t / 500)); ctx.fillStyle = pp.c; ctx.font = `bold ${pp.big ? 34 : 20}px sans-serif`; if (pp.big) { ctx.shadowColor = pp.c; ctx.shadowBlur = 16; } ctx.fillText(pp.txt, pp.x, pp.y); ctx.shadowBlur = 0; ctx.globalAlpha = 1; return pp.t > 0; });
        if (flash > 0) { ctx.fillStyle = `rgba(255,43,43,${0.35 * flash / 300})`; ctx.fillRect(0, 0, W, H); flash -= dt; }
        ctx.restore();
        $('#g-t', el).textContent = `🚲 ${Math.floor(dist)} m`;
        if (over) { if (!endAt) endAt = now + 1200; if (now > endAt) return done(Math.floor(dist)); }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
  },

  // Brise-glace : casse les blocs de glace avec la boule de lumière. 1 vie, les niveaux s'enchaînent de plus en plus vite.
  // Bonus en capsules comme un vrai casse-briques : multi-boules, laser, boule de feu, ralenti, aimant, barre XL, vie… et un piège (barre mini).
  async briques(el) {
    el.innerHTML = '<div class="arc-hud"><span id="g-t">❤️</span><span id="g-x" class="arc-combo"></span><span id="g-s">0 pt</span></div><canvas class="arc-canvas" aria-label="Zone de jeu : glisse le doigt pour déplacer la barre"></canvas><p class="small muted center">Glisse ton doigt pour bouger la barre. Touche pour lancer la boule. Attrape les capsules !</p>';
    const cv = $('canvas', el), ctx = cv.getContext('2d');
    const W = 360, H = 480, PY = H - 40, BR = 7, COLS = 7, BW = 44, BH = 18, GAP = 5, TOP = 56;
    const r0 = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(r0.width * dpr); cv.height = Math.round(r0.height * dpr); ctx.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
    cv.style.touchAction = 'none';
    const PAL = ['#ff2b2b', '#ff8a3b', '#ffd23b', '#3bff7a', '#3bd5ff', '#b36bff'];
    // [lettre, couleur, nom affiché, durée (ms, 0 = instantané), poids de tirage]
    const PW = {
      multi: ['M', '#3bd5ff', 'MULTI-BOULES', 0, 4], wide: ['XL', '#7affd1', 'BARRE XL', 12000, 4], laser: ['L', '#ff2b2b', 'LASER', 9000, 3],
      fire: ['F', '#ff8a3b', 'BOULE DE FEU', 7000, 2], slow: ['S', '#b36bff', 'RALENTI', 9000, 3], magnet: ['A', '#ffd23b', 'AIMANT', 12000, 2],
      life: ['♥', '#ff6b8a', '+1 VIE', 0, 1], small: ['–', '#888', 'BARRE MINI', 8000, 2],
    };
    const PW_KEYS = Object.keys(PW), PW_TOTAL = PW_KEYS.reduce((n, k) => n + PW[k][4], 0);
    const pickPw = () => { let r = Math.random() * PW_TOTAL; for (const k of PW_KEYS) { r -= PW[k][4]; if (r <= 0) return k; } return 'wide'; };
    let pw = 76, px = W / 2, tx = W / 2, lives = 1, score = 0, level = 1, last = performance.now(), over = false, endAt = 0, combo = 0;
    let balls = [], bricks = [], parts = [], pops = [], drops = [], lasers = [], shake = 0, flash = 0, banner = { t: 1400, txt: 'NIVEAU 1' }, laserCd = 0;
    const fxOn = { wide: 0, laser: 0, fire: 0, slow: 0, magnet: 0, small: 0 };
    const left0 = (W - (COLS * BW + (COLS - 1) * GAP)) / 2;
    const build = () => {
      bricks = [];
      const rows = Math.min(7, 3 + level);
      for (let r = 0; r < rows; r++) for (let c = 0; c < COLS; c++) {
        if (level % 2 === 0 && (r + c) % 4 === 0) continue; // motifs variés selon le niveau
        if (level % 3 === 0 && (c === 3 && r % 2 === 0)) continue;
        const hp = r < Math.floor((level - 1) / 2) ? 2 : 1; // blocs de glace épais dans les niveaux suivants
        bricks.push({ x: left0 + c * (BW + GAP), y: TOP + r * (BH + GAP), hp, max: hp, c: PAL[(r + level - 1) % PAL.length], pts: 10 + (rows - r) * 2 });
      }
    };
    const baseSpeed = () => Math.min(0.5, 0.3 + (level - 1) * 0.035);
    const newBall = () => { balls = [{ x: px, y: PY - BR - 2, vx: 0, vy: 0, stuck: true, off: 0, at: performance.now() }]; };
    build(); newBall();
    const release = (b) => {
      if (!b.stuck) return;
      b.stuck = false; const a = (-Math.PI / 2) + Math.max(-0.9, Math.min(0.9, b.off / 40 + (Math.random() - 0.5) * 0.3)), s = baseSpeed();
      b.vx = Math.cos(a) * s; b.vy = Math.sin(a) * s;
    };
    const launch = () => { if (over) return; let any = false; balls.forEach((b) => { if (b.stuck) { release(b); any = true; } }); if (any) beep(880, 0.06, 'square', 0.07); };
    const boom = (bx, by, c, n, spd = 0.22) => { for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, s = spd * (0.4 + Math.random()); parts.push({ x: bx, y: by, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 450 + Math.random() * 300, c, r: 1.3 + Math.random() * 2 }); } };
    const move = (e) => { const r = cv.getBoundingClientRect(); tx = ((e.clientX - r.left) / r.width) * W; };
    cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture?.(e.pointerId); move(e); launch(); });
    cv.addEventListener('pointermove', move);
    const key = (e) => {
      if (e.key === 'ArrowLeft') tx = px - 50; else if (e.key === 'ArrowRight') tx = px + 50;
      else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); launch(); }
    };
    document.addEventListener('keydown', key);
    const hearts = () => { $('#g-t', el).textContent = lives > 0 ? '❤️'.repeat(lives) : '💀'; };
    const setScore = () => { $('#g-s', el).textContent = `${score} pt${score > 1 ? 's' : ''}`; };
    const rr = (x, y, w, h, r) => { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); };
    const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#08142a'); bg.addColorStop(1, '#12061e');
    const hitBrick = (b, power) => {
      b.hp = power ? 0 : b.hp - 1;
      if (b.hp <= 0) {
        combo++; const gain = b.pts * Math.min(combo, 5);
        score += gain; setCombo(el, combo); setScore();
        boom(b.x + BW / 2, b.y + BH / 2, power ? '#ff8a3b' : b.c, 14); pops.push({ x: b.x + BW / 2, y: b.y, t: 650, txt: `+${gain}`, c: combo >= 3 ? '#ffd23b' : '#fff' });
        beep(660 + Math.min(combo, 10) * 50, 0.05, 'square', 0.08);
        if (Math.random() < 0.18 && drops.length < 3) drops.push({ x: b.x + BW / 2, y: b.y + BH / 2, k: pickPw() });
      } else { boom(b.x + BW / 2, b.y + BH / 2, '#dff6ff', 6, 0.12); beep(1200, 0.03, 'triangle', 0.06); }
    };
    const getPower = (k, x) => {
      const [, c, name, dur] = PW[k];
      pops.push({ x, y: PY - 26, t: 1000, txt: name, c });
      boom(x, PY, c, 16);
      if (k === 'small') { sfx('error'); fxOn.wide = 0; fxOn.small = dur; return; }
      beep(1320, 0.1, 'square', 0.08); setTimeout(() => beep(1760, 0.08, 'square', 0.06), 90);
      if (k === 'life') { lives = Math.min(5, lives + 1); hearts(); return; }
      if (k === 'multi') {
        const src = balls.find((b) => !b.stuck) || balls[0];
        if (src.stuck) release(src);
        const sp = Math.hypot(src.vx, src.vy) || baseSpeed();
        for (const da of [-0.45, 0.45]) { const a = Math.atan2(src.vy, src.vx) + da; balls.push({ x: src.x, y: src.y, vx: Math.cos(a) * sp, vy: -Math.abs(Math.sin(a) * sp), stuck: false, off: 0 }); }
        return;
      }
      if (k === 'wide') fxOn.small = 0;
      fxOn[k] = dur;
    };
    return new Promise((resolve) => {
      const done = (v) => { document.removeEventListener('keydown', key); resolve(v); };
      const frame = (now) => {
        if (!el.isConnected) return done(null);
        const dt = Math.min(34, now - last); last = now;
        for (const k in fxOn) fxOn[k] = Math.max(0, fxOn[k] - dt);
        const cw = fxOn.wide > 0 ? pw * 1.5 : fxOn.small > 0 ? pw * 0.6 : pw;
        tx = Math.max(cw / 2, Math.min(W - cw / 2, tx));
        px += (tx - px) * Math.min(1, dt / 40);
        if (!over) {
          const bdt = dt * (fxOn.slow > 0 ? 0.6 : 1);
          for (const b of balls) {
            if (b.stuck) { b.x = px + b.off; b.y = PY - BR - 2; if (now - (b.at || now) > 2500) { release(b); beep(880, 0.06, 'square', 0.07); } continue; }
            // pas de calcul découpés pour ne jamais traverser un bloc
            const steps = Math.ceil((Math.hypot(b.vx, b.vy) * bdt) / 4);
            for (let s = 0; s < steps && !b.stuck && !b.dead; s++) {
              const h = bdt / steps;
              b.x += b.vx * h; b.y += b.vy * h;
              if (b.x < BR) { b.x = BR; b.vx = Math.abs(b.vx); beep(330, 0.03, 'square', 0.04); }
              if (b.x > W - BR) { b.x = W - BR; b.vx = -Math.abs(b.vx); beep(330, 0.03, 'square', 0.04); }
              if (b.y < BR + 30) { b.y = BR + 30; b.vy = Math.abs(b.vy); beep(330, 0.03, 'square', 0.04); }
              // barre : l'angle dépend de l'endroit touché
              if (b.vy > 0 && b.y + BR >= PY && b.y + BR <= PY + 14 && Math.abs(b.x - px) <= cw / 2 + BR) {
                combo = 0; setCombo(el, 0);
                if (fxOn.magnet > 0) { b.stuck = true; b.off = Math.max(-cw / 2, Math.min(cw / 2, b.x - px)); b.at = now; b.y = PY - BR - 2; beep(440, 0.05, 'sine', 0.09); break; }
                const f = Math.max(-1, Math.min(1, (b.x - px) / (cw / 2)));
                const sp = Math.min(0.62, Math.hypot(b.vx, b.vy) * 1.01);
                const a = -Math.PI / 2 + f * 1.05;
                b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp; b.y = PY - BR;
                beep(523, 0.05, 'triangle', 0.09); boom(b.x, PY, '#7affd1', 6, 0.12);
              }
              for (const k of bricks) {
                if (k.hp <= 0) continue;
                const cx = Math.max(k.x, Math.min(b.x, k.x + BW)), cy = Math.max(k.y, Math.min(b.y, k.y + BH));
                const dx = b.x - cx, dy = b.y - cy;
                if (dx * dx + dy * dy > BR * BR) continue;
                if (fxOn.fire <= 0) { if (Math.abs(dx) > Math.abs(dy)) b.vx = Math.sign(dx || -b.vx) * Math.abs(b.vx); else b.vy = Math.sign(dy || -b.vy) * Math.abs(b.vy); }
                hitBrick(k, fxOn.fire > 0);
                if (fxOn.fire <= 0) break;
              }
              if (b.y > H + 20) b.dead = true;
            }
          }
          if (balls.some((b) => b.dead)) {
            balls = balls.filter((b) => !b.dead);
            if (!balls.length) {
              lives--; hearts(); combo = 0; setCombo(el, 0); shake = 350; flash = 280; sfx('error'); fx.shake(el);
              if (lives <= 0) over = true;
              else { for (const k in fxOn) fxOn[k] = 0; drops = []; lasers = []; newBall(); }
            }
          }
          // laser : deux tirs automatiques depuis les bords de la barre
          if (fxOn.laser > 0) {
            laserCd -= dt;
            if (laserCd <= 0) { laserCd = 320; lasers.push({ x: px - cw / 2 + 6, y: PY - 4 }, { x: px + cw / 2 - 6, y: PY - 4 }); beep(1900, 0.03, 'sawtooth', 0.03); }
          }
          lasers = lasers.filter((l) => {
            l.y -= 0.7 * dt;
            const k = bricks.find((q) => q.hp > 0 && l.x >= q.x && l.x <= q.x + BW && l.y <= q.y + BH && l.y >= q.y - 10);
            if (k) { hitBrick(k, false); boom(l.x, k.y + BH, '#ff6b6b', 5, 0.1); return false; }
            return l.y > 30;
          });
          if (!over && bricks.every((b) => b.hp <= 0)) {
            const bonus = 50 * level; score += bonus; level++;
            banner = { t: 1600, txt: `NIVEAU ${level}`, sub: `Bonus +${bonus}` }; sfx('success');
            setScore();
            build(); drops = []; lasers = []; for (const k in fxOn) fxOn[k] = 0; newBall();
          }
          drops = drops.filter((d) => {
            d.y += 0.13 * dt;
            if (d.y >= PY - 8 && d.y <= PY + 16 && Math.abs(d.x - px) < cw / 2 + 14) { getPower(d.k, d.x); return false; }
            return d.y < H + 20;
          });
        }
        ctx.save();
        if (shake > 0) { ctx.translate((Math.random() - 0.5) * shake / 35, (Math.random() - 0.5) * shake / 35); shake -= dt; }
        ctx.fillStyle = bg; ctx.fillRect(-10, -10, W + 20, H + 20);
        if (fxOn.slow > 0) { ctx.fillStyle = 'rgba(179,107,255,.08)'; ctx.fillRect(0, 0, W, H); }
        ctx.strokeStyle = 'rgba(120,200,255,.06)'; ctx.lineWidth = 1;
        for (let gx = 0; gx <= W; gx += 30) { ctx.beginPath(); ctx.moveTo(gx, 30); ctx.lineTo(gx, H); ctx.stroke(); }
        ctx.fillStyle = 'rgba(120,200,255,.15)'; ctx.fillRect(0, 28, W, 2);
        ctx.font = 'bold 12px monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(122,255,209,.7)'; ctx.fillText(`NIV. ${level}`, 8, 15);
        // bonus actifs (pastilles + secondes restantes)
        let bx = W - 8;
        ctx.textAlign = 'center';
        for (const k of ['wide', 'small', 'laser', 'fire', 'slow', 'magnet']) {
          if (fxOn[k] <= 0) continue;
          const [l, c] = PW[k]; const label = `${l} ${Math.ceil(fxOn[k] / 1000)}`; const w = 40;
          bx -= w; ctx.fillStyle = c; ctx.globalAlpha = fxOn[k] < 2000 ? 0.5 + 0.5 * Math.sin(now / 80) : 1; rr(bx, 6, w - 4, 18, 9); ctx.fill();
          ctx.fillStyle = '#000'; ctx.font = 'bold 11px monospace'; ctx.fillText(label, bx + (w - 4) / 2, 16); ctx.globalAlpha = 1;
        }
        for (const b of bricks) {
          if (b.hp <= 0) continue;
          ctx.save(); ctx.shadowColor = b.c; ctx.shadowBlur = 8;
          ctx.fillStyle = b.c; rr(b.x, b.y, BW, BH, 4); ctx.fill(); ctx.restore();
          ctx.fillStyle = 'rgba(0,0,0,.25)'; rr(b.x, b.y + BH / 2, BW, BH / 2, 4); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.fillRect(b.x + 4, b.y + 3, BW - 8, 2);
          if (b.max > 1) { ctx.strokeStyle = b.hp > 1 ? 'rgba(225,245,255,.95)' : 'rgba(225,245,255,.4)'; ctx.lineWidth = 2; rr(b.x + 1, b.y + 1, BW - 2, BH - 2, 4); ctx.stroke(); if (b.hp === 1) { ctx.beginPath(); ctx.moveTo(b.x + 10, b.y + 2); ctx.lineTo(b.x + 18, b.y + 10); ctx.lineTo(b.x + 14, b.y + BH - 2); ctx.stroke(); } }
        }
        // capsules de bonus
        for (const d of drops) {
          const [l, c] = PW[d.k];
          ctx.save(); ctx.shadowColor = c; ctx.shadowBlur = 12;
          const g = ctx.createLinearGradient(0, d.y - 8, 0, d.y + 8); g.addColorStop(0, '#fff'); g.addColorStop(0.35, c); g.addColorStop(1, 'rgba(0,0,0,.6)');
          ctx.fillStyle = g; rr(d.x - 17, d.y - 8, 34, 16, 8); ctx.fill(); ctx.restore();
          ctx.fillStyle = '#000'; ctx.font = 'bold 12px monospace'; ctx.fillText(l, d.x, d.y + 1);
        }
        // lasers
        ctx.save(); ctx.shadowColor = '#ff2b2b'; ctx.shadowBlur = 8; ctx.fillStyle = '#ff8a8a';
        for (const l of lasers) ctx.fillRect(l.x - 1.5, l.y - 10, 3, 12);
        ctx.restore();
        // barre (traîneau lumineux) + canons laser / aimant
        ctx.save(); const pc = fxOn.small > 0 ? '#aaa' : fxOn.magnet > 0 ? '#ffd23b' : '#7affd1'; ctx.shadowColor = pc; ctx.shadowBlur = 16;
        const pg = ctx.createLinearGradient(0, PY, 0, PY + 12); pg.addColorStop(0, '#f2fffb'); pg.addColorStop(1, pc);
        ctx.fillStyle = pg; rr(px - cw / 2, PY, cw, 12, 6); ctx.fill(); ctx.restore();
        if (fxOn.laser > 0) { ctx.fillStyle = '#ff2b2b'; ctx.fillRect(px - cw / 2 + 3, PY - 6, 6, 8); ctx.fillRect(px + cw / 2 - 9, PY - 6, 6, 8); }
        // boules de lumière + traînée (orange en mode boule de feu)
        if (!over) for (const b of balls) {
          const fire = fxOn.fire > 0;
          ctx.save(); ctx.shadowColor = fire ? '#ff5a1f' : '#ffd23b'; ctx.shadowBlur = fire ? 24 : 18; ctx.fillStyle = fire ? '#ffb36b' : '#fff6d0'; ctx.beginPath(); ctx.arc(b.x, b.y, BR, 0, Math.PI * 2); ctx.fill(); ctx.restore();
          if (!b.stuck) parts.push({ x: b.x, y: b.y, vx: 0, vy: 0, t: fire ? 320 : 220, c: fire ? '#ff5a1f' : '#ffd23b', r: fire ? 4 : 3 });
        }
        parts = parts.filter((q) => { q.t -= dt; q.x += q.vx * dt; q.y += q.vy * dt; ctx.globalAlpha = Math.max(0, Math.min(1, q.t / 350)); ctx.fillStyle = q.c; ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2); ctx.fill(); return q.t > 0; });
        ctx.globalAlpha = 1;
        ctx.textBaseline = 'middle';
        pops = pops.filter((pp) => { pp.t -= dt; pp.y -= dt * 0.04; ctx.globalAlpha = Math.max(0, Math.min(1, pp.t / 650)); ctx.fillStyle = pp.c; ctx.font = 'bold 16px sans-serif'; ctx.fillText(pp.txt, pp.x, pp.y); ctx.globalAlpha = 1; return pp.t > 0; });
        if (balls.some((b) => b.stuck) && !over && banner.t <= 0) { ctx.globalAlpha = 0.5 + 0.5 * Math.sin(now / 200); ctx.fillStyle = '#fff'; ctx.font = 'bold 14px monospace'; ctx.fillText('TOUCHE POUR LANCER', W / 2, PY - 60); ctx.globalAlpha = 1; }
        if (banner.t > 0) { banner.t -= dt; const s = 1 + Math.max(0, (banner.t - 1300) / 300); ctx.globalAlpha = Math.min(1, banner.t / 400); ctx.fillStyle = '#7affd1'; ctx.shadowColor = '#7affd1'; ctx.shadowBlur = 18; ctx.font = `bold ${Math.round(34 * s)}px monospace`; ctx.fillText(banner.txt, W / 2, H / 2 + 30); ctx.shadowBlur = 0; if (banner.sub) { ctx.fillStyle = '#ffd23b'; ctx.font = 'bold 18px sans-serif'; ctx.fillText(banner.sub, W / 2, H / 2 + 66); } ctx.globalAlpha = 1; }
        if (flash > 0) { ctx.fillStyle = `rgba(255,43,43,${0.3 * flash / 280})`; ctx.fillRect(0, 0, W, H); flash -= dt; }
        ctx.restore();
        if (over) { if (!endAt) endAt = now + 1000; if (now > endAt) return done(score); }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
  },
};

// Lance un jeu (ou un quiz) dans `el` et renvoie le score (null si on a quitté la page). Utilisé par le duel du jour.
export function runGame(el, gid) {
  const g = byId[gid];
  if (!g) return Promise.resolve(null);
  // Une boîte dédiée pour que les effets ne débordent pas, et un compte à rebours avant de lancer.
  el.innerHTML = '';
  const box = document.createElement('div'); box.className = 'arc-run'; el.appendChild(box);
  lockScroll(true);
  requestAnimationFrame(() => centerGame(el));
  return fx.countdown(box).then((go) => {
    if (!go) return null;
    const pr = g.quiz ? quiz(box, gid) : GAMES[gid](box);
    requestAnimationFrame(() => centerGame(el));
    return pr;
  }).finally(() => lockScroll(false));
}
export const arcadeFmt = (gid, v) => (byId[gid] ? fmt(byId[gid], v) : String(v));
