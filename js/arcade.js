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
function cabinet(g, b, me, small = false) {
  const top = b[0];
  const mine = b.find((x) => x.pid === me.pid);
  return `<a class="cab ${small ? 'small' : ''}" href="#/arcade/${g.id}" style="--c:${g.c}">
    <span class="cab-marquee">${esc(g.n)}</span>
    <span class="cab-screen"><span class="cab-e">${g.e}</span>
      <span class="cab-hi">${top ? `HI ${esc(top.name.toUpperCase())}<br>${esc(String(top.best))} ${esc(g.unit)}` : 'AUCUN RECORD'}</span></span>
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
  return `<div class="cab-wrap">${cabinet(g, b, me, small)}<button type="button" class="cab-rank" data-g="${g.id}" style="--c:${g.c}" ${b.length ? '' : 'disabled'}>🏆 ${small ? '<span class="cr-s">Classement</span>' : 'Classement '}<small>${b.length}</small></button></div>`;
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
  return `<div class="arcade">
    <p class="arc-back"><a href="#/arcade">‹ Retour aux bornes</a></p>
    <div class="cab-big" style="--c:${g.c}">
      <div class="cab-marquee big"><span>${g.e}</span> ${esc(g.n)}</div>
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

export function bindArcadeGame(me, gid) {
  const g = byId[gid];
  const stage = $('#arc-stage');
  if (!g || !stage) return;
  const ctrl = $('#arc-ctrl');
  let run = 0;
  const idle = () => {
    run++;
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
    setTimeout(() => stage.closest('.cab-big')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    const go = await fx.countdown(box);
    const score = go ? await (g.quiz ? quiz(box, g.id) : GAMES[g.id](box)) : null;
    if (my !== run || !stage.isConnected) return; // partie relancée ou arrêtée : on ignore ce résultat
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
};

// Lance un jeu (ou un quiz) dans `el` et renvoie le score (null si on a quitté la page). Utilisé par le duel du jour.
export function runGame(el, gid) {
  const g = byId[gid];
  if (!g) return Promise.resolve(null);
  // Une boîte dédiée pour que les effets ne débordent pas, et un compte à rebours avant de lancer.
  el.innerHTML = '';
  const box = document.createElement('div'); box.className = 'arc-run'; el.appendChild(box);
  return fx.countdown(box).then((go) => (go ? (g.quiz ? quiz(box, gid) : GAMES[gid](box)) : null));
}
export const arcadeFmt = (gid, v) => (byId[gid] ? fmt(byId[gid], v) : String(v));
