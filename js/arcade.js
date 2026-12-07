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

export function bindArcadeGame(me, gid) {
  const g = byId[gid];
  const stage = $('#arc-stage');
  if (!g || !stage) return;
  const start = async () => {
    $('#arc-result').innerHTML = '';
    stage.classList.add('playing');
    setTimeout(() => stage.closest('.cab-big')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    const score = await (g.quiz ? quiz(stage, g.id) : GAMES[g.id](stage));
    if (!stage.isConnected) return;
    stage.classList.remove('playing');
    stage.innerHTML = startScreen(g, true);
    $('#arc-play').addEventListener('click', start);
    if (score == null) return;
    const id = `${g.id}_${me.pid}`;
    const old = (await scores(true)).find((x) => x.id === id);
    const valid = g.low ? score > 0 : score > 0;
    const record = valid && better(g, score, old?.best);
    $('#arc-result').innerHTML = `<div class="arc-score ${record ? 'rec' : ''}"><small>GAME OVER · TON SCORE</small><b>${esc(fmt(g, score))}</b>${record ? '<span>🎉 NOUVEAU RECORD !</span>' : old ? `<span class="muted">Ton record : ${esc(fmt(g, old.best))}</span>` : '<span class="muted">0 point : retente ta chance !</span>'}</div>`;
    $('#arc-result').scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (record) {
      sfx('success');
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
}

// ---------- Quiz ----------
async function quiz(el, theme) {
  const bank = [...QUIZ[theme]].sort(() => Math.random() - 0.5).slice(0, 10);
  let score = 0, good = 0;
  for (let i = 0; i < bank.length; i++) {
    if (!el.isConnected) return null;
    const [q, ok, ...bad] = bank[i];
    const opts = [ok, ...bad].sort(() => Math.random() - 0.5);
    el.innerHTML = `<div class="arc-hud"><span>Q ${i + 1}/${bank.length}</span><span>${score} pts</span></div>
      <div class="qz-bar"><i></i></div><p class="qz-q">${esc(q)}</p>
      <div class="qz-a">${opts.map((o, k) => `<button type="button" class="qz-btn" data-k="${k}"><b>${'ABCD'[k]}</b>${esc(o)}</button>`).join('')}</div>`;
    const bar = $('.qz-bar i', el);
    const T = 12000, t0 = performance.now();
    const tick = setInterval(() => { const f = Math.max(0, 1 - (performance.now() - t0) / T); bar.style.width = `${f * 100}%`; bar.classList.toggle('low', f < 0.3); }, 100);
    const pick = await Promise.race([
      new Promise((res) => el.querySelectorAll('.qz-btn').forEach((b) => (b.onclick = () => res(Number(b.dataset.k))))),
      wait(T).then(() => -1),
    ]);
    clearInterval(tick);
    const left = Math.max(0, T - (performance.now() - t0));
    const btns = [...el.querySelectorAll('.qz-btn')];
    btns.forEach((b) => (b.disabled = true));
    const right = opts.indexOf(ok);
    btns[right].classList.add('good');
    if (pick === right) { good++; score += 100 + Math.round(left / 100); beep(1046, 0.08, 'square', 0.09); }
    else { if (pick >= 0) btns[pick].classList.add('bad'); sfx('error'); }
    await wait(pick === right ? 700 : 1400);
  }
  el.innerHTML = `<p class="qz-end">${good}/10 bonnes réponses</p>`;
  await wait(600);
  return el.isConnected ? score : null;
}

// ---------- Les jeux ----------
// Chaque jeu se joue dans `el` et renvoie son score (ou null si on a quitté la page).
const GAMES = {
  async reflexes(el) {
    el.innerHTML = '<button type="button" class="rx-pad" aria-live="polite"><b></b><small></small></button>';
    const pad = $('.rx-pad', el), big = $('b', pad), small = $('small', pad);
    const times = [];
    let faults = 0;
    while (times.length < 5) {
      if (!el.isConnected) return null;
      pad.className = 'rx-pad wait'; big.textContent = 'Attends le rouge…'; small.textContent = `Essai ${times.length + 1}/5`;
      const t = await new Promise((resolve) => {
        let go = 0;
        const timer = setTimeout(() => { go = performance.now(); pad.className = 'rx-pad go'; big.textContent = 'TAPE !'; sfx('zap'); }, 1200 + Math.random() * 2600);
        pad.onpointerdown = (e) => { e.preventDefault(); pad.onpointerdown = null; if (!go) { clearTimeout(timer); resolve(-1); } else resolve(performance.now() - go); };
      });
      if (t < 0) {
        faults++; pad.className = 'rx-pad fault'; big.textContent = 'Trop tôt !'; small.textContent = faults >= 3 ? 'Encore un faux départ : +100 ms' : 'Le monstre t’a entendu… on recommence.'; sfx('error');
        if (faults >= 3) times.push(1000);
        await wait(1200); continue;
      }
      times.push(t); big.textContent = `${Math.round(t)} ms`; small.textContent = t < 250 ? '⚡ Éclair !' : t < 350 ? 'Bien joué' : 'Un peu lent…';
      await wait(900);
    }
    return Math.round(times.reduce((a, b) => a + b, 0) / times.length);
  },

  async cadeaux(el) {
    el.innerHTML = '<div class="arc-hud"><span id="g-t">⏱ 30 s</span><span id="g-s">0 pt</span></div><canvas class="arc-canvas" aria-label="Zone de jeu : glisse le doigt pour déplacer le traîneau"></canvas><p class="small muted center">Glisse ton doigt n’importe où dans le cadre.</p>';
    const cv = $('canvas', el), ctx = cv.getContext('2d');
    const W = 360, H = 480, SLED_Y = H - 46, SLED_W = 84;
    const fit = () => { const r = cv.getBoundingClientRect(); const d = window.devicePixelRatio || 1; cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); ctx.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0); };
    fit();
    let x = W / 2, tx = W / 2, score = 0, items = [], pops = [], last = performance.now(), spawn = 300, flash = 0, combo = 0;
    const end = performance.now() + 30000;
    const move = (e) => { const r = cv.getBoundingClientRect(); tx = Math.max(SLED_W / 2, Math.min(W - SLED_W / 2, ((e.clientX - r.left) / r.width) * W)); };
    cv.style.touchAction = 'none';
    cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture?.(e.pointerId); move(e); });
    cv.addEventListener('pointermove', move);
    const key = (e) => { if (e.key === 'ArrowLeft') tx = Math.max(SLED_W / 2, tx - 40); if (e.key === 'ArrowRight') tx = Math.min(W - SLED_W / 2, tx + 40); };
    document.addEventListener('keydown', key);
    // [emoji, points, probabilité, vitesse]
    const kinds = [['🎁', 1, 0.66, 1], ['⭐', 3, 0.1, 1.4], ['coal', -2, 0.24, 1.1]];
    const draw = (it) => {
      if (it.k[0] === 'coal') {
        ctx.save(); ctx.shadowColor = '#ff2b2b'; ctx.shadowBlur = 10; ctx.fillStyle = '#1b1b1b'; ctx.strokeStyle = '#ff3b3b'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(it.x, it.y, 15, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.restore();
        ctx.fillStyle = '#ff6b6b'; ctx.font = 'bold 12px sans-serif'; ctx.fillText('−2', it.x, it.y + 1);
      } else { ctx.fillStyle = '#fff'; ctx.font = it.k[0] === '⭐' ? '34px serif' : '38px serif'; ctx.fillText(it.k[0], it.x, it.y); }
    };
    return new Promise((resolve) => {
      const done = (v) => { document.removeEventListener('keydown', key); resolve(v); };
      const frame = (now) => {
        if (!el.isConnected) return done(null);
        const dt = Math.min(40, now - last); last = now;
        const left = Math.max(0, end - now);
        const p = (30000 - left) / 30000;
        x += (tx - x) * Math.min(1, dt / 50); // le traîneau suit le doigt en douceur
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
            if (it.k[1] < 0) { flash = 220; combo = 0; sfx('error'); } else { combo++; beep(it.k[1] > 1 ? 1320 : 880 + Math.min(combo, 8) * 40, 0.07, 'square', 0.08); }
            pops.push({ x: it.x, y: SLED_Y - 30, t: 700, txt: it.k[1] > 0 ? `+${it.k[1]}` : `${it.k[1]}`, c: it.k[1] > 0 ? (it.k[1] > 1 ? '#ffd23b' : '#3bff7a') : '#ff3b3b' });
            return false;
          }
          return it.y < H + 30;
        });
        ctx.clearRect(0, 0, W, H);
        if (flash > 0) { ctx.fillStyle = `rgba(255,43,43,${0.3 * flash / 220})`; ctx.fillRect(0, 0, W, H); flash -= dt; }
        // sol enneigé
        ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(0, H - 14, W, 14);
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        items.forEach(draw);
        // traîneau + zone de réception lumineuse
        ctx.save(); ctx.shadowColor = '#ffd23b'; ctx.shadowBlur = 14; ctx.fillStyle = 'rgba(255,210,59,.25)';
        ctx.beginPath(); ctx.ellipse(x, SLED_Y + 4, SLED_W / 2, 7, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        ctx.fillStyle = '#fff'; ctx.font = '54px serif'; ctx.fillText('🛷', x, SLED_Y + 6); // les émojis prennent la transparence du fillStyle
        pops = pops.filter((pp) => { pp.t -= dt; pp.y -= dt * 0.05; ctx.globalAlpha = Math.max(0, pp.t / 700); ctx.fillStyle = pp.c; ctx.font = 'bold 24px sans-serif'; ctx.fillText(pp.txt, pp.x, pp.y); ctx.globalAlpha = 1; return pp.t > 0; });
        $('#g-t', el).textContent = `⏱ ${Math.ceil(left / 1000)} s`; $('#g-s', el).textContent = `${score} pt${score > 1 ? 's' : ''}`;
        if (left <= 0) return done(score);
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
  },

  async gaufres(el) {
    el.innerHTML = '<div class="arc-hud"><span id="g-t">🧇 0 étage</span><span id="g-s"></span></div><canvas class="arc-canvas" aria-label="Zone de jeu : touche pour lâcher la gaufre"></canvas><p class="small muted center">Touche n’importe où dans le cadre pour lâcher.</p>';
    const cv = $('canvas', el), ctx = cv.getContext('2d');
    const W = 360, H = 480, BH = 26;
    const r0 = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(r0.width * dpr); cv.height = Math.round(r0.height * dpr); ctx.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
    cv.style.touchAction = 'manipulation';
    const stack = [{ x: 80, w: 200 }];
    let cur = { x: 0, w: 200, dir: 1 }, speed = 0.16, cam = 0, falling = [], msg = null, over = false, last = performance.now();
    const yOf = (i) => H - 40 - (i + 1) * BH + cam;
    const waffle = (x, y, w, alpha = 1) => {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#d99a3a'; ctx.fillRect(x, y, w, BH - 3);
      ctx.fillStyle = '#b8772a'; for (let gx = x + 8; gx < x + w - 4; gx += 14) ctx.fillRect(gx, y + 4, 8, BH - 11);
      ctx.fillStyle = 'rgba(255,240,200,.5)'; ctx.fillRect(x, y, w, 3);
      ctx.globalAlpha = 1;
    };
    const drop = () => {
      if (over) return;
      const top = stack[stack.length - 1];
      let left = Math.max(cur.x, top.x), right = Math.min(cur.x + cur.w, top.x + top.w);
      if (Math.abs(cur.x - top.x) < 5) { left = top.x; right = top.x + top.w; msg = { t: 700, txt: 'PARFAIT !' }; beep(1568, 0.1, 'square', 0.1); }
      const w = right - left;
      if (w <= 0) { falling.push({ x: cur.x, y: yOf(stack.length - 1), w: cur.w, vy: 0 }); over = true; sfx('error'); return; }
      if (cur.x < left) falling.push({ x: cur.x, y: yOf(stack.length - 1), w: left - cur.x, vy: 0 });
      if (cur.x + cur.w > right) falling.push({ x: right, y: yOf(stack.length - 1), w: cur.x + cur.w - right, vy: 0 });
      stack.push({ x: left, w });
      if (!msg || msg.txt !== 'PARFAIT !' || msg.t < 690) beep(660 + stack.length * 15, 0.06, 'triangle', 0.1);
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
        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = 'rgba(255,255,255,.06)'; ctx.fillRect(60, H - 40 + cam, 240, 12); // assiette
        stack.forEach((b, i) => { if (i) waffle(b.x, yOf(i - 1), b.w); else { ctx.fillStyle = '#e8e8f0'; ctx.fillRect(b.x - 10, H - 40 + cam - 4, b.w + 20, 8); } });
        falling = falling.filter((f) => { f.vy += 0.0012 * dt; f.y += f.vy * dt; waffle(f.x, f.y, f.w, 0.85); return f.y < H + 40; });
        if (!over) waffle(cur.x, yOf(stack.length - 1) - 0, cur.w);
        if (msg) { msg.t -= dt; ctx.globalAlpha = Math.max(0, msg.t / 700); ctx.fillStyle = '#ffd23b'; ctx.font = 'bold 30px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(msg.txt, W / 2, 90); ctx.globalAlpha = 1; if (msg.t <= 0) msg = null; }
        if (over) { if (!endAt) endAt = now + 1200; if (now > endAt) { document.removeEventListener('keydown', key); return resolve(stack.length - 1); } }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
  },

  async guirlande(el) {
    const cols = [['r', 'Rouge', 330], ['g', 'Vert', 392], ['y', 'Or', 494], ['b', 'Bleu', 587]];
    el.innerHTML = `<p class="arc-msg" aria-live="polite">Regarde bien…</p><div class="gbulbs">${cols.map(([c, n]) => `<button type="button" class="gbulb ${c}" data-c="${c}" aria-label="Ampoule ${n}" disabled></button>`).join('')}</div>`;
    const msg = $('.arc-msg', el), btns = [...el.querySelectorAll('.gbulb')];
    const light = async (i, ms) => { btns[i].classList.add('on'); beep(cols[i][2], ms / 1000, 'triangle', 0.15); await wait(ms); btns[i].classList.remove('on'); };
    const seq = [];
    for (;;) {
      seq.push(Math.floor(Math.random() * 4));
      msg.textContent = `Niveau ${seq.length} · regarde bien…`;
      btns.forEach((b) => (b.disabled = true));
      await wait(650);
      const ms = Math.max(220, 520 - seq.length * 22);
      for (const i of seq) { if (!el.isConnected) return null; await light(i, ms); await wait(120); }
      msg.textContent = 'À toi ! Répète la séquence.';
      btns.forEach((b) => (b.disabled = false));
      const ok = await new Promise((resolve) => {
        let k = 0;
        btns.forEach((b, i) => { b.onclick = () => { light(i, 180); if (i !== seq[k]) return resolve(false); if (++k === seq.length) resolve(true); }; });
      });
      btns.forEach((b) => { b.onclick = null; b.disabled = true; });
      if (!el.isConnected) return null;
      if (!ok) { sfx('error'); msg.textContent = `Raté ! Tu as tenu ${seq.length - 1} niveau${seq.length - 1 > 1 ? 'x' : ''}.`; await wait(900); return seq.length - 1; }
      sfx('bulb');
    }
  },

  async calcul(el) {
    el.innerHTML = '<div class="arc-hud"><span id="g-t">30</span><span id="g-s">0 pt</span></div><p class="calc-q" aria-live="polite"></p><div class="calc-a"></div>';
    const end = performance.now() + 30000;
    let score = 0, n = 0;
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
    }, 200);
    try {
      while (performance.now() < end) {
        if (!el.isConnected) return null;
        const c = make();
        $('.calc-q', el).textContent = `${c.q} = ?`;
        $('.calc-a', el).innerHTML = c.opts.map((o) => `<button type="button" class="btn" data-v="${o}">${o}</button>`).join('');
        const pick = await Promise.race([
          new Promise((resolve) => el.querySelectorAll('.calc-a button').forEach((b) => (b.onclick = () => resolve(Number(b.dataset.v))))),
          wait(Math.max(0, end - performance.now())).then(() => null),
        ]);
        if (pick == null) break;
        n++;
        if (pick === c.r) { score++; beep(988, 0.06, 'square', 0.08); } else { score = Math.max(0, score - 1); sfx('error'); el.querySelector('.calc-q').classList.add('shake'); setTimeout(() => el.querySelector('.calc-q')?.classList.remove('shake'), 300); }
        $('#g-s', el).textContent = `${score} pt${score > 1 ? 's' : ''}`;
      }
    } finally { clearInterval(timer); }
    return el.isConnected ? score : null;
  },

  async monstre(el) {
    el.innerHTML = `<div class="arc-hud"><span id="g-t">30</span><span id="g-s">0 pt</span></div><div class="holes">${Array.from({ length: 9 }, (_, i) => `<button type="button" class="hole" data-i="${i}" aria-label="Portail ${i + 1}"><span></span></button>`).join('')}</div>`;
    const holes = [...el.querySelectorAll('.hole')];
    const end = performance.now() + 30000;
    let score = 0;
    const show = (h, what, ms) => {
      h.dataset.w = what; $('span', h).textContent = what === 'm' ? '👾' : '🧝'; h.classList.add('up');
      h._t = setTimeout(() => { h.classList.remove('up'); h.dataset.w = ''; }, ms);
    };
    holes.forEach((h) => h.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (!h.classList.contains('up')) return;
      clearTimeout(h._t); h.classList.remove('up');
      if (h.dataset.w === 'm') { score++; beep(660, 0.06, 'square', 0.1); h.classList.add('hit'); setTimeout(() => h.classList.remove('hit'), 200); }
      else { score = Math.max(0, score - 3); sfx('error'); h.classList.add('oops'); setTimeout(() => h.classList.remove('oops'), 300); }
      h.dataset.w = '';
      $('#g-s', el).textContent = `${score} pt${score > 1 ? 's' : ''}`;
    }));
    while (performance.now() < end) {
      if (!el.isConnected) return null;
      const left = end - performance.now();
      const p = (30000 - left) / 30000;
      $('#g-t', el).textContent = `⏱ ${Math.ceil(left / 1000)} s`;
      const free = holes.filter((h) => !h.classList.contains('up'));
      if (free.length) show(free[Math.floor(Math.random() * free.length)], Math.random() < 0.2 ? 'e' : 'm', 950 - p * 450);
      await wait(700 - p * 380);
    }
    holes.forEach((h) => { clearTimeout(h._t); h.classList.remove('up'); });
    return el.isConnected ? score : null;
  },
};

// Lance un jeu (ou un quiz) dans `el` et renvoie le score (null si on a quitté la page). Utilisé par le duel du jour.
export function runGame(el, gid) {
  const g = byId[gid];
  if (!g) return Promise.resolve(null);
  return g.quiz ? quiz(el, gid) : GAMES[gid](el);
}
export const arcadeFmt = (gid, v) => (byId[gid] ? fmt(byId[gid], v) : String(v));
