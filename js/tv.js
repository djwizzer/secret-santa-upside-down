// Mode soirée : un écran pour la télé (classement en direct, trophées, duels, sondages)
// et la grande révélation finale du podium, façon générique de série.
import { backend } from './backend.js';
import { state, featureOn } from './app.js';
import { $, esc, countdown, formatDate } from './ui.js';
import { sfx } from './sound.js';
import { avatarHtml } from './profile.js';
import { scoreBoard, isKid, isGuest, setArcadeScores, arcadeBoard, ARCADE_META, ymdOf, getDuelData, duelOutcomes, POINTS } from './game.js';
import { trophies } from './extras.js';
import { monitorHtml, eventsHtml, startTicker } from './monitor.js';

const view = () => document.getElementById('view');
const medal = ['🥇', '🥈', '🥉'];
let data = null;

async function load() {
  const people = await backend.list('participants');
  try { setArcadeScores(await backend.list('arcade')); } catch { /* sans */ }
  if (featureOn('duel')) { try { await (await import('./duel.js')).loadDuels(); } catch { /* sans */ } }
  let polls = [];
  if (featureOn('polls')) { try { polls = await (await import('./polls.js')).loadPolls(true); } catch { /* sans */ } }
  const sb = scoreBoard(people, state.config);
  const players = people.filter((x) => x.uid || (isKid(x) && x.parent));
  const board = players.map((p) => ({ p, pts: sb.get(p.id)?.pts || 0, kid: isKid(p), guest: isGuest(p) })).sort((a, b) => b.pts - a.pts || a.p.firstName.localeCompare(b.p.firstName));
  let r = 0; board.forEach((b) => { b.rank = b.kid ? -1 : r++; });
  data = { people, sb, board, polls, tro: trophies(people, sb, featureOn) };
}

const PANELS = [
  ['🏆 Le tableau de Hawkins', () => `<ol class="tv-board">${data.board.slice(0, 12).map((b) => `<li class="${b.rank >= 0 && b.rank < 3 ? 'top' : ''}"><i>${b.kid ? '🧒' : medal[b.rank] || `${b.rank + 1}.`}</i>${avatarHtml(b.p, 54)}<span>${esc(b.p.firstName)}${b.kid ? ' <small>(junior)</small>' : ''}</span><b>${b.pts} pts</b></li>`).join('')}</ol>`],
  ['🎖️ Les trophées', () => `<div class="tv-tro">${data.tro.map((t) => `<div><span class="tr-e">${t.e}</span><b>${esc(t.n)}</b><small>${t.holders.length ? t.holders.slice(0, 2).map((h) => esc(h.firstName)).join(' & ') + ` · ${t.best} ${esc(t.u)}` : '—'}</small></div>`).join('')}</div>`],
  ['⚔️ Les duels du jour', () => {
    const dd = getDuelData(); const day = dd.days.find((x) => x.d === ymdOf());
    if (!day) return '<p class="tv-empty">Pas de duel aujourd’hui.</p>';
    const nm = (pid) => data.people.find((p) => p.id === pid);
    const g = ARCADE_META.find((x) => x.id === day.game);
    return `<p class="tv-sub">Jeu du jour : <b>${esc(g?.n || '')}</b></p><div class="tv-duels">${duelOutcomes(day, dd.res).map((o) => `<div class="tv-duel ${o.state}">
      <span class="${o.winner === o.a ? 'win' : ''}">${avatarHtml(nm(o.a), 60)}<b>${esc(nm(o.a)?.firstName || '?')}</b></span><i>VS</i>
      <span class="${o.winner === o.b ? 'win' : ''}">${avatarHtml(nm(o.b), 60)}<b>${esc(nm(o.b)?.firstName || '?')}</b></span>
      <small>${o.state === 'done' ? (o.winner === 'tie' ? '🤝 Égalité' : `🏆 ${esc(nm(o.winner)?.firstName || '')}`) : o.state === 'void' ? '💤' : '⏳ en cours'}</small></div>`).join('')}</div>`;
  }, () => featureOn('duel')],
  ['📊 Sondages', () => {
    const list = data.polls.slice().sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 2);
    if (!list.length) return '<p class="tv-empty">Aucun sondage pour l’instant.</p>';
    return list.map((pl) => { const v = Object.values(pl.votes || {}); return `<div class="tv-poll"><h3>${esc(pl.q)} <small>· ${esc(pl.name)}</small></h3>${pl.opts.map((o, i) => { const n = v.filter((x) => x === i).length; const pc = v.length ? Math.round((n / v.length) * 100) : 0; return `<div class="tv-bar"><span style="width:${pc}%"></span><b>${esc(o)}</b><em>${pc}%</em></div>`; }).join('')}</div>`; }).join('');
  }, () => featureOn('polls')],
  ['📡 Les révélations', () => `<div class="tv-mon">${monitorHtml(state.config, data.people)}</div>`, () => !!monitorHtml(state.config, data.people)],
  ['⏳ Les comptes à rebours', () => `<div class="tv-ev">${eventsHtml(state.config, { duel: featureOn('duel') })}</div>`, () => !!eventsHtml(state.config, { duel: featureOn('duel') })],
  ['🕹️ Records de l’arcade', () => `<div class="tv-arc">${ARCADE_META.map((g) => { const top = arcadeBoard(g)[0]; return `<div><b>${esc(g.n)}</b><span>${top ? `${esc(top.name)} · ${esc(String(top.best))}` : '—'}</span></div>`; }).join('')}</div>`, () => featureOn('arcade')],
];

let timer = null, idx = 0, paused = false;
function activePanels() { return PANELS.filter((p) => !p[2] || p[2]()); }
function draw() {
  const list = activePanels();
  idx = (idx + list.length) % list.length;
  const [t, fn] = list[idx];
  const box = $('#tv-panel');
  if (!box) return;
  box.classList.remove('in'); void box.offsetWidth;
  box.innerHTML = `<h2 class="tv-h">${t}</h2>${fn()}`;
  box.classList.add('in');
  startTicker();
  $('#tv-dots').innerHTML = list.map((_, i) => `<i class="${i === idx ? 'on' : ''}"></i>`).join('');
}
function tick() {
  const el = $('.tv');
  if (!el) { clearInterval(timer); timer = null; return; }
  const cd = countdown(state.config.event.date);
  $('#tv-clock').textContent = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  if (cd) $('#tv-cd').textContent = cd;
}

export async function pageTv() {
  if (!state.user || !(state.isAdmin || featureOn('tv'))) { location.hash = '#/'; return; }
  await load();
  const { event } = state.config;
  view().innerHTML = `<div class="tv">
    <header class="tv-top"><div><p class="tv-eyebrow">Secret Santa · ${event.date ? esc(formatDate(event.date)) : 'La soirée'}</p><h1 class="flicker-text">${esc(event.name || 'Christmas in the Upside Down')}</h1></div>
      <div class="tv-right"><b id="tv-clock"></b><span id="tv-cd"></span></div></header>
    <main id="tv-panel" class="tv-panel"></main>
    <footer class="tv-foot"><nav id="tv-dots" class="tv-dots"></nav>
      <div class="tv-ctrl"><button type="button" id="tv-prev" aria-label="Précédent">◀</button><button type="button" id="tv-pause" aria-label="Pause">⏸</button><button type="button" id="tv-next" aria-label="Suivant">▶</button><button type="button" id="tv-fs" aria-label="Plein écran">⛶</button><button type="button" id="tv-reveal" class="rev">🎬 Révélation finale</button><a href="#/" aria-label="Quitter">✕</a></div></footer>
  </div>`;
  idx = 0; paused = false; draw(); tick();
  clearInterval(timer);
  let n = 0;
  timer = setInterval(async () => {
    if (!$('.tv')) { clearInterval(timer); timer = null; return; }
    tick(); n++;
    if (n % 30 === 0) { try { await load(); } catch { /* garde les anciennes données */ } }
    if (!paused && n % 12 === 0 && !$('.tv-reveal')) { idx++; draw(); }
  }, 1000);
  $('#tv-prev').addEventListener('click', () => { idx--; draw(); });
  $('#tv-next').addEventListener('click', () => { idx++; draw(); });
  $('#tv-pause').addEventListener('click', (e) => { paused = !paused; e.currentTarget.textContent = paused ? '⏵' : '⏸'; });
  $('#tv-fs').addEventListener('click', () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}); });
  $('#tv-reveal').addEventListener('click', reveal);
}

// ---------- La grande révélation ----------
async function reveal() {
  await load();
  const podium = data.board.filter((b) => b.rank >= 0 && b.rank < 3 && b.pts > 0);
  const steps = [
    { h: '<p class="rv-small">Le portail s’ouvre une dernière fois…</p><h2 class="flicker-text">Les trophées de Hawkins</h2>', s: 'walkie' },
    ...data.tro.filter((t) => t.id !== 'champion' && t.holders.length).map((t) => ({ h: `<span class="rv-e">${t.e}</span><p class="rv-small">${esc(t.d)}</p><h2>${esc(t.n)}</h2><div class="rv-who">${t.holders.map((p) => `<span>${avatarHtml(p, 110)}<b>${esc(p.firstName)}</b></span>`).join('')}</div><p class="rv-small">${t.best} ${esc(t.u)}</p>`, s: 'success' })),
    { h: '<p class="rv-small">Et maintenant…</p><h2 class="flicker-text">Le podium du tableau de Hawkins</h2>', s: 'walkie' },
    ...podium.slice().reverse().map((b) => ({ h: `<span class="rv-e">${medal[b.rank]}</span><p class="rv-small">${b.rank + 1}<sup>${b.rank ? 'e' : 'er'}</sup> place</p><div class="rv-who big">${avatarHtml(b.p, 160)}<b>${esc(b.p.firstName)}</b></div><p class="rv-pts">${b.pts} points</p>${b.rank === 0 && state.config.event.boardPrize ? `<p class="rv-small">${esc(state.config.event.boardPrize)}</p>` : ''}`, s: b.rank === 0 ? 'reveal' : 'success', win: b.rank === 0 })),
    { h: '<h2 class="flicker-text">Joyeux Noël, Hawkins ! 🎄</h2><p class="rv-small">Merci d’avoir joué.</p>', s: 'reveal' },
  ];
  let i = -1;
  const ov = document.createElement('div');
  ov.className = 'tv-reveal';
  ov.innerHTML = '<div class="rv-stage"></div><p class="rv-hint">Touche l’écran (ou Espace) pour continuer</p>';
  document.body.appendChild(ov);
  const next = () => {
    i++;
    if (i >= steps.length) { ov.remove(); document.removeEventListener('keydown', key); return; }
    const st = steps[i];
    const stage = ov.querySelector('.rv-stage');
    stage.className = 'rv-stage'; void stage.offsetWidth;
    stage.innerHTML = st.h; stage.className = `rv-stage show ${st.win ? 'win' : ''}`;
    ov.classList.toggle('flash', !!st.win);
    try { sfx(st.s); } catch { /* son coupé */ }
  };
  const key = (e) => { if (e.key === ' ' || e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); next(); } if (e.key === 'Escape') { ov.remove(); document.removeEventListener('keydown', key); } };
  ov.addEventListener('click', next);
  document.addEventListener('keydown', key);
  next();
}
