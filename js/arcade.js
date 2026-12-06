// La salle d'arcade : petits jeux originaux avec classement entre joueurs.
// Scores dans arcade/{jeu}_{pid} = { game, pid, name, best, at } (on ne garde que le record).
import { backend } from './backend.js';
import { $, esc, toast } from './ui.js';
import { sfx, beep } from './sound.js';
import { avatarHtml } from './profile.js';

export const ARCADE = [
  { id: 'reflexes', e: '⚡', n: 'Réflexes de Hawkins', d: 'Les lumières virent au rouge : tape le plus vite possible. 5 essais, on garde ta moyenne.', unit: 'ms', low: true },
  { id: 'cadeaux', e: '🎁', n: 'Attrape-cadeaux', d: 'Glisse le traîneau, attrape les cadeaux (⭐ = 3 pts) et évite le charbon du Krampus. 30 secondes.', unit: 'pts' },
  { id: 'guirlande', e: '💡', n: 'Guirlande mémoire', d: 'Regarde les ampoules s’allumer puis répète la séquence. Elle s’allonge à chaque tour.', unit: 'niv.' },
  { id: 'calcul', e: '🧮', n: 'Calcul éclair', d: 'Un maximum de calculs justes en 30 secondes. Une erreur coûte 1 point.', unit: 'pts' },
  { id: 'monstre', e: '👾', n: 'Tape le monstre', d: 'Des monstres sortent des portails : tape-les ! Mais pas les lutins 🧝 (−3). 30 secondes.', unit: 'pts' },
];
const byId = Object.fromEntries(ARCADE.map((g) => [g.id, g]));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const better = (g, a, b) => (b == null ? true : g.low ? a < b : a > b);
const fmt = (g, v) => `${v} ${g.unit}`;

let cache = { at: 0, list: [] };
async function scores(force = false) {
  if (force || Date.now() - cache.at > 15000) cache = { at: Date.now(), list: await backend.list('arcade').catch(() => []) };
  return cache.list;
}
function board(list, g) {
  return list.filter((s) => s.game === g.id && typeof s.best === 'number').sort((a, b) => (g.low ? a.best - b.best : b.best - a.best));
}

// ---------- Pages ----------
export async function arcadeHome(me) {
  const [list, people] = await Promise.all([scores(true), backend.list('participants').catch(() => [])]);
  const champs = {};
  const cards = ARCADE.map((g) => {
    const b = board(list, g);
    const mine = b.find((s) => s.pid === me.pid);
    if (b[0]) champs[b[0].pid] = (champs[b[0].pid] || 0) + 1;
    return `<a class="arc-card" href="#/arcade/${g.id}">
      <span class="arc-ico">${g.e}</span>
      <span class="arc-body"><b>${esc(g.n)}</b>
        <small>${b[0] ? `👑 ${esc(b[0].name)} · ${esc(fmt(g, b[0].best))}` : 'Aucun record : à toi de jouer !'}</small>
        <small class="arc-me">${mine ? `Ton record : ${esc(fmt(g, mine.best))} (${b.indexOf(mine) + 1}<sup>e</sup>)` : 'Pas encore joué'}</small></span>
      <span class="arc-go" aria-hidden="true">›</span></a>`;
  }).join('');
  const champList = Object.entries(champs).sort((a, b) => b[1] - a[1]);
  const pName = (pid) => people.find((p) => p.id === pid)?.firstName || list.find((s) => s.pid === pid)?.name || '?';
  return `<div class="card arc-hero"><p><b>Bienvenue à la salle d’arcade de Hawkins !</b> Des petits jeux pour se défier entre nous. Ton meilleur score est enregistré, rejoue autant que tu veux pour battre les autres.</p>
      <p class="muted small">Ces jeux sont juste pour le fun : ils ne comptent pas dans les points de l’enquête.</p></div>
    <div class="arc-list">${cards}</div>
    ${champList.length ? `<h3 class="section">👑 Rois et reines de l’arcade</h3><div class="card"><ol class="arc-board">${champList.map(([pid, n]) => {
      const p = people.find((x) => x.id === pid);
      return `<li class="${pid === me.pid ? 'me' : ''}">${avatarHtml(p, 30)}<span>${esc(pName(pid))}</span><b>${n} record${n > 1 ? 's' : ''}</b></li>`;
    }).join('')}</ol></div>` : ''}`;
}

export async function arcadeGame(me, gid) {
  const g = byId[gid];
  if (!g) return null;
  return `<p class="muted"><a href="#/arcade">‹ Salle d’arcade</a></p>
    <div class="card"><p>${esc(g.d)}</p><div id="arc-stage" class="arc-stage"><button type="button" class="btn primary big" id="arc-play">▶︎ Jouer</button></div><div id="arc-result"></div></div>
    <h3 class="section">🏆 Classement</h3><div class="card" id="arc-board">${await boardHtml(me, g)}</div>`;
}
async function boardHtml(me, g, force = false) {
  const [list, people] = await Promise.all([scores(force), backend.list('participants').catch(() => [])]);
  const b = board(list, g);
  if (!b.length) return '<p class="muted">Personne n’a encore joué. Sois le premier !</p>';
  const medal = ['🥇', '🥈', '🥉'];
  return `<ol class="arc-board">${b.slice(0, 15).map((s, i) => `<li class="${s.pid === me.pid ? 'me' : ''}"><i>${medal[i] || i + 1}</i>${avatarHtml(people.find((p) => p.id === s.pid), 30)}<span>${esc(s.name)}</span><b>${esc(fmt(g, s.best))}</b></li>`).join('')}</ol>`;
}

export function bindArcadeGame(me, gid) {
  const g = byId[gid];
  const stage = $('#arc-stage');
  if (!g || !stage) return;
  const start = async () => {
    $('#arc-result').innerHTML = '';
    stage.classList.add('playing');
    setTimeout(() => stage.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    const score = await GAMES[g.id](stage);
    if (!stage.isConnected) return;
    stage.classList.remove('playing');
    stage.innerHTML = '<button type="button" class="btn primary big" id="arc-play">↻ Rejouer</button>';
    $('#arc-play').addEventListener('click', start);
    if (score == null) return;
    const id = `${g.id}_${me.pid}`;
    const old = (await scores(true)).find((s) => s.id === id);
    const record = better(g, score, old?.best);
    $('#arc-result').innerHTML = `<div class="arc-score ${record ? 'rec' : ''}"><small>Ton score</small><b>${esc(fmt(g, score))}</b>${record ? '<span>🎉 Nouveau record perso !</span>' : `<span class="muted">Ton record : ${esc(fmt(g, old.best))}</span>`}</div>`;
    if (record) {
      sfx('success');
      try {
        await backend.set(`arcade/${id}`, { game: g.id, pid: me.pid, name: me.participant.firstName || '?', best: score, at: new Date().toISOString() });
        const b = board(await scores(true), g);
        const rank = b.findIndex((s) => s.pid === me.pid);
        if (rank === 0 && b.length > 1) toast('👑 Tu prends la 1re place du classement !', 'ok');
      } catch (err) { toast('Score non enregistré : ' + err.message, 'error'); }
      $('#arc-board').innerHTML = await boardHtml(me, g, true);
    }
  };
  $('#arc-play').addEventListener('click', start);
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
    el.innerHTML = '<div class="arc-hud"><span id="g-t">30</span><span id="g-s">0 pt</span></div><canvas class="arc-canvas" width="360" height="440" aria-label="Zone de jeu : glisse le doigt pour déplacer le traîneau"></canvas>';
    const cv = $('canvas', el), ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    let x = W / 2, score = 0, items = [], last = performance.now(), spawn = 0, flash = 0;
    const end = performance.now() + 30000;
    const move = (e) => { const r = cv.getBoundingClientRect(); x = Math.max(24, Math.min(W - 24, ((e.clientX - r.left) / r.width) * W)); };
    cv.addEventListener('pointerdown', move); cv.addEventListener('pointermove', move);
    cv.style.touchAction = 'none';
    const kinds = [['🎁', 1, 0.7], ['⭐', 3, 0.1], ['coal', -2, 0.2]];
    return new Promise((resolve) => {
      const frame = (now) => {
        if (!el.isConnected) return resolve(null);
        const dt = Math.min(50, now - last); last = now;
        const left = Math.max(0, end - now);
        const speed = 0.14 + (30000 - left) / 30000 * 0.16;
        spawn -= dt;
        if (spawn <= 0) {
          spawn = 520 - (30000 - left) / 30000 * 260;
          const r = Math.random(); let acc = 0; const k = kinds.find(([, , p]) => (acc += p) >= r) || kinds[0];
          items.push({ x: 20 + Math.random() * (W - 40), y: -20, k });
        }
        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = flash > 0 ? 'rgba(255,43,43,.25)' : 'rgba(0,0,0,0)'; ctx.fillRect(0, 0, W, H); flash -= dt;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        items = items.filter((it) => {
          it.y += speed * dt * (it.k[0] === '⭐' ? 1.35 : 1);
          if (it.y > H - 52 && it.y < H - 18 && Math.abs(it.x - x) < 34) {
            score = Math.max(0, score + it.k[1]);
            if (it.k[1] < 0) { flash = 180; sfx('error'); } else beep(it.k[1] > 1 ? 1320 : 880, 0.07, 'square', 0.08);
            return false;
          }
          if (it.k[0] === 'coal') { ctx.fillStyle = '#222'; ctx.strokeStyle = '#ff2b2b'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(it.x, it.y, 13, 0, 7); ctx.fill(); ctx.stroke(); }
          else { ctx.font = '28px serif'; ctx.fillText(it.k[0], it.x, it.y); }
          return it.y < H + 30;
        });
        ctx.font = '40px serif'; ctx.fillText('🛷', x, H - 30);
        $('#g-t', el).textContent = `⏱ ${Math.ceil(left / 1000)} s`; $('#g-s', el).textContent = `${score} pt${score > 1 ? 's' : ''}`;
        if (left <= 0) return resolve(score);
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
  },

  async guirlande(el) {
    const cols = [['r', 'Rouge', 330], ['g', 'Vert', 392], ['y', 'Or', 494], ['b', 'Bleu', 587]];
    el.innerHTML = `<p class="arc-msg" aria-live="polite">Regarde bien…</p><div class="bulbs">${cols.map(([c, n]) => `<button type="button" class="bulb ${c}" data-c="${c}" aria-label="Ampoule ${n}" disabled></button>`).join('')}</div>`;
    const msg = $('.arc-msg', el), btns = [...el.querySelectorAll('.bulb')];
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
