// Application principale : routeur et pages joueurs.
import { nowIso } from './clock.js';
import { shareButtonHtml, bindShare } from './share.js';
import { initBackend, backend, DEMO } from './backend.js';
import { EMAIL_DOMAIN } from './config.js';
import {
  $, esc, safeUrl, safeImg, toast, modal, formatDate, countdown, resizeImage,
  startSnow, garland, lightsWall,
} from './ui.js';
import {
  loadStory, getStep, loadConfig, localRewards, collectedLegend, legendProgress, fullLegend, solveStep, claimAccount,
  drawStatus, revealMine, cachedReveal, clearCachedReveals, autoUnlock, recoverRewards, tryFinal, newId, tryAnswer, pickVariant, useJoker, jokersRemaining,
  scoreBoard, stepGain, surpriseFor, nameState, NAME_CHAPTERS, chaptersSolved, recordGuess, checkGuess, POINTS,
  CLUE_CHAPTERS, CLUES_PER_CHAPTER, clueChaptersSolved, revealState, cachedClues, revealClues, isKid, isGuest, outOfDraw,
} from './game.js';
import { unhide, normalize } from './crypto.js';
import { SYMBOLS, JOKER } from './symbols.js';
import { PROLOGUE, EPILOGUE } from './lore.js';
import { CHAPTERS, EXPERT, ALL_CHAPTERS, setArcadeScores, checkAutoSurprise, ymdOf, getDuelData, duelOutcomes, ensureDuelDay, ARCADE_META } from './game.js';
import { ICONS } from './icons.js';
import { sfx, soundButton, bindSoundButton, initSound } from './sound.js';
import { mountGame } from './games.js';
import { avatarHtml, profilePage, bindProfilePage, profileFacts, listNoteHtml } from './profile.js';
import { appCardsHtml, bindAppCards, registerSW, saveReminders, isStandalone, notifState, startUpdateWatch } from './pwa.js';
import { startTicker } from './monitor.js';
import { trackVisit, stopVisits } from './visits.js';
import { startPresence, stopPresence, refreshPresence, loadPresence, dot as presDot } from './presence.js';
import { ADVENT, adventToday, adventKey, adventOpened, visibleAchievements, unlocked, wornHtml, trophies } from './extras.js';
import { startChat, stopChat, updateChatBadge, chatPage, bindChatPage, fitChat, setChatOptions } from './chat.js';
import { startOverlays, pageGlitch, typeReveal, bootIntro } from './fx.js';
import { showChipHtml, showBackHtml, showTodo, isRegistered, currentShow, showPhase } from './show.js';

export const state = { user: null, isAdmin: false, me: null, config: null };
const view = () => $('#view');
const PLAYER_KEY = DEMO ? 'hk-player-demo' : 'hk-player';

// ---------- Session ----------
async function loadSession() {
  state.user = backend.user();
  state.isAdmin = false;
  state.me = null;
  if (!state.user) return;
  if (await backend.get(`admins/${state.user.uid}`).catch(() => null)) { state.isAdmin = true; return; }
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(PLAYER_KEY) || 'null'); } catch { /* rien */ }
  let p = saved?.pid ? await backend.get(`participants/${saved.pid}`) : null;
  if (!p || p.uid !== state.user.uid) {
    const all = await backend.list('participants');
    p = all.find((x) => x.uid === state.user.uid) || null;
  }
  if (p) {
    const inv = await backend.get(`invites/${p.id}`).catch(() => null);
    state.me = { pid: p.id, participant: p, listId: inv?.listId || null };
    // Enfants associés à ce joueur (papa ou maman) : il peut gérer leur liste et jouer pour eux.
    const all = await backend.list('participants').catch(() => []);
    state.me.kids = all.filter((x) => x.kid && x.parent === p.id);
    const asKid = sessionStorage.getItem(AS_KID_KEY);
    const kid = state.me.kids.find((x) => x.id === asKid);
    if (kid) state.me = { pid: kid.id, participant: kid, listId: null, parent: p, kids: [] };
    else if (asKid) sessionStorage.removeItem(AS_KID_KEY);
  }
}
const AS_KID_KEY = DEMO ? 'hk-as-kid-demo' : 'hk-as-kid';
export function playAsKid(kidId) {
  if (kidId) sessionStorage.setItem(AS_KID_KEY, kidId); else sessionStorage.removeItem(AS_KID_KEY);
  stopChat();
  location.hash = '#/';
  location.reload();
}
// Déconnexion propre (sans réafficher la page) : on coupe d'abord tout ce qui écoute ou écrit pour le joueur.
export async function signOutClean() {
  sessionStorage.removeItem(AS_KID_KEY);
  stopPresence();
  stopVisits();
  stopChat();
  await backend.signOut();
  clearCachedReveals();
  state.user = null; state.me = null; state.isAdmin = false;
}
export async function logout() {
  await signOutClean();
  location.hash = '#/';
  await render();
}
export function fullName(p) { return `${p.firstName || ''} ${p.lastName || ''}`.trim(); }

// ---------- Mise en page ----------
// Un duel du jour m'attend (pas encore joué) : petit bouton ⚔️ en haut de toutes les pages.
function duelPending() {
  if (!state.me || !featureOn('duel') || isKid(state.me.participant)) return false;
  try {
    const dd = getDuelData(); const day = dd.days.find((x) => x.d === ymdOf());
    const o = day && duelOutcomes(day, dd.res).find((x) => x.a === state.me.pid || x.b === state.me.pid);
    return !!(o && o.state === 'wait' && !dd.res.some((r) => r.id === `${day.d}_${state.me.pid}`));
  } catch { return false; }
}
// Menu ☰ : partage, radio et sons, avec leur nom en toutes lettres (même en-tête sur toutes les pages).
function toolsMenu() {
  return `<button type="button" class="chip tools-btn" id="tools-btn" aria-label="Menu" aria-expanded="false" aria-controls="tools-panel">${ICONS.menu}</button>
    <div class="tools-panel" id="tools-panel" hidden>
      ${shareButtonHtml(state.me)}
      ${state.user && featureOn('radio') ? '<button type="button" class="chip radio-btn" id="radio-btn" title="Radio Hawkins" aria-label="Radio Hawkins">📻</button>' : ''}
      ${soundButton()}
      <a class="chip" href="#/regles" aria-label="Règles du jeu">📖</a>
    </div>`;
}
function toggleTools(open) {
  const b = $('#tools-btn'); const p = $('#tools-panel');
  if (!b || !p) return;
  p.hidden = !open; b.setAttribute('aria-expanded', String(!!open));
}
document.addEventListener('click', (e) => {
  if (e.target.closest?.('#tools-btn')) { toggleTools($('#tools-panel')?.hidden); return; }
  // Les sons se règlent sans refermer le menu ; tout le reste le referme.
  if (!e.target.closest?.('#tools-panel .snd')) toggleTools(false);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') toggleTools(false); });
function shell(content, { nav = true, title = '' } = {}) {
  // 6 onglets, icônes SVG homogènes. « Listes » regroupe ma liste, sa liste et les mini-listes.
  const HOME = ['#/', '#/soiree', '#/dossier', '#/portail', '#/tirage', '#/avent'];
  const tabs = [
    ['#/', ICONS.home, 'QG', HOME],
    [outOfDraw(state.me?.participant) ? '#/mini' : '#/liste', ICONS.gift, 'Listes', ['#/liste', '#/mini', '#/sa-liste', '#/minis']],
    ['#/enigmes', ICONS.torch, 'Énigmes', ['#/enigmes', '#/enigme/', '#/coop/']],
    ['#/tchat', ICONS.radio, 'Talkie', ['#/tchat']],
    ...(arcadeOpen() ? [['#/arcade', ICONS.arcade, 'Arcade', ['#/arcade', '#/arcade/']]] : []),
    ['#/profil', ICONS.user, 'Profil', ['#/profil']],
  ];
  const cur = (location.hash || '#/').split('?')[0];
  return `
    ${garland(18)}
    <header class="topbar">
      <a href="#/" class="brand"><span class="brand-small">Secret Santa</span>${(() => { const n = state.config?.event.name || localStorage.getItem('hk-evname') || 'Christmas in the Upside Down'; return `<span class="brand-title ${n.length > 18 ? 'long' : ''}">${esc(n)}</span>`; })()}</a>
      <span class="row">${state.me ? showChipHtml(state.config, state.me.pid) : ''}${duelPending() && !location.hash.startsWith('#/duel') ? '<a class="chip duel-btn" href="#/duel" title="Ton duel du jour t’attend" aria-label="Ton duel du jour t’attend">⚔️<i class="duel-dot"></i></a>' : ''}${state.isAdmin ? '<a class="chip" href="#/admin">⚙️ Admin</a>' : ''}${toolsMenu()}</span>
    </header>
    ${DEMO ? '<a class="demo-banner" href="#/test">🧪 MODE TEST · changer de joueur ›</a>' : ''}
    ${state.me?.parent ? `<button type="button" class="demo-banner kid-banner" id="back-parent">🧒 Tu joues pour ${esc(state.me.participant.firstName)} · ↩ revenir au compte de ${esc(state.me.parent.firstName)}</button>` : ''}
    ${state.me ? showBackHtml(state.config) : ''}
    <main class="container">${title ? `<h1 class="title">${title}</h1>` : ''}${content}</main>
    ${nav && state.me ? `<nav class="tabbar" aria-label="Navigation principale">${tabs.map(([h, i, l, act]) => { const on = act.some((a) => (a === '#/' ? cur === '#/' || cur === '' : a.endsWith('/') ? cur.startsWith(a) : cur === a)); return `<a href="${h}" class="${on ? 'active' : ''}" ${on ? 'aria-current="page"' : ''}><span class="tab-ico">${i}</span><span class="tab-label">${l}</span>${h === '#/tchat' ? '<b id="chat-badge" class="badge" hidden></b>' : h === '#/enigmes' ? '<b id="riddle-badge" class="badge" hidden></b>' : ''}</a>`; }).join('')}</nav>` : ''}
    <footer class="foot">${state.user ? '<button class="linklike" id="logout">Se déconnecter</button> · ' : ''}<a href="#/regles">Règles du jeu</a>${DEMO || !state.isAdmin ? '' : ' · <a href="?demo=1#/test">Mode test</a>'}${state.isAdmin ? '' : ' · <a href="#/admin">Organisateur</a>'}</footer>`;
}
function loading() { view().innerHTML = shell('<div class="spinner"></div>'); }

// ---------- Routeur ----------
const routes = {
  '': pageHome,
  rejoindre: pageJoin,
  liste: () => pageMyList('big'),
  mini: () => pageMyList('mini'),
  minis: pageMinis,
  'sa-liste': pageTheirList,
  dossier: pageDossier,
  tirage: pageDraw,
  symbole: pageSymbol,
  portail: () => pageRiddle('act1'),
  enigmes: pageRiddles,
  enigme: (id) => pageRiddle(id),
  soiree: pageParty,
  regles: pageRules,
  profil: pageProfile,
  joueur: (id) => pagePlayer(id),
  avent: pageAdvent,
  tchat: pageChat,
  arcade: (id) => pageArcade(id),
  coop: (id) => pageCoop(id),
  duel: pageDuel,
  show: pageShowRoute,
  sondages: pagePolls,
  trophees: pageTrophies,
  tv: async () => (await import('./tv.js')).pageTv(),
  test: async () => (await import('./testmode.js')).pageTest(),
  admin: async (...args) => (await import('./admin.js')).pageAdmin(...args),
};
function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, qs] = h.split('?');
  const parts = path.split('/').filter(Boolean);
  return { name: parts[0] || '', args: parts.slice(1), q: new URLSearchParams(qs || '') };
}
let rendering = 0;
let arcadeLoadedAt = 0;
let extrasLoadedAt = 0;
export async function render() {
  const token = ++rendering;
  const { name, args, q } = parseHash();
  const fn = routes[name] || pageHome;
  try {
    state.config = await loadConfig();
    try { if (state.config?.event?.name) localStorage.setItem('hk-evname', state.config.event.name); } catch { /* sans */ }
    if (state.user) checkAutoSurprise(state.config).catch(() => {});
    if (state.config.game.arcade && Date.now() - arcadeLoadedAt > 30000) {
      arcadeLoadedAt = Date.now();
      try { setArcadeScores(await backend.list('arcade')); } catch { /* sans arcade */ }
    }
    if (state.user && (featureOn('duel') || featureOn('polls') || featureOn('tv')) && Date.now() - extrasLoadedAt > 30000) {
      extrasLoadedAt = Date.now();
      try { if (featureOn('duel')) await (await import('./duel.js')).loadDuels(); if (featureOn('polls')) await (await import('./polls.js')).loadPolls(true); } catch { /* sans */ }
    }
    const needsPlayer = ['show', 'duel', 'sondages', 'profil', 'joueur', 'arcade', 'coop', 'avent', 'liste', 'mini', 'minis', 'sa-liste', 'dossier', 'tirage', 'portail', 'enigmes', 'enigme', 'soiree'].includes(name);
    if (needsPlayer && !state.me) {
      // Lien partagé ouvert sans être connecté : on y retourne juste après la connexion.
      try { sessionStorage.setItem('hk-goto', location.hash); } catch { /* sans */ }
      if (token === rendering) { location.hash = '#/'; }
      return;
    }
    state.q = q;
    await fn(...args);
  } catch (e) {
    console.error(e);
    view().innerHTML = shell(`<div class="card error"><h2>Oups</h2><p>${esc(e.message)}</p><a class="btn" href="#/">Retour</a></div>`);
  }
  bindCommon();
  pageGlitch(view());
  window.scrollTo(0, 0);
  document.body.classList.toggle('chat-mode', name === 'tchat');
  document.body.classList.toggle('tv-mode', name === 'tv');
  if (state.user && featureOn('radio')) import('./radio.js').then((R) => R.mountRadio()).catch(() => {});
  if (name !== 'tchat') document.body.classList.remove('typing', 'msg-menu-open');
  if (name === 'tchat') fitChat();
}
function bindCommon() {
  $('#logout')?.addEventListener('click', logout);
  $('#back-parent')?.addEventListener('click', () => playAsKid(null));
  $('.app-tip-x')?.addEventListener('click', (e) => { localStorage.setItem('hk-apptip', '1'); e.target.closest('.app-tip')?.remove(); });
  document.querySelectorAll('.play-kid').forEach((b) => b.addEventListener('click', () => playAsKid(b.dataset.kid)));
  if (state.me) {
    const pres = featureOn('presence');
    setChatOptions({ presence: pres });
    startChat(state.me); updateChatBadge(); updateRiddleBadge();
    trackVisit(state.me.pid);
    if (pres) { startPresence(state.me.pid); refreshPresence(); }
  }
  if (state.me) bindShare(state.me);
  bindSoundButton();
}

// Pastille sur l'onglet Énigmes : nombre d'énigmes ouvertes pas encore résolues.
let bonusCache = { at: 0, list: [] };
async function updateRiddleBadge() {
  const prog = state.me?.participant?.progress || {};
  const game = state.config?.game || {};
  let n = ['act1', ...ALL_CHAPTERS].filter((k) => game[k] && !prog[k]).length;
  try {
    if (Date.now() - bonusCache.at > 60000) bonusCache = { at: Date.now(), list: await backend.list('bonus') };
    n += bonusCache.list.filter((b) => b.open && !prog[b.id]).length;
  } catch { /* sans les bonus */ }
  const el = $('#riddle-badge');
  if (el) { el.hidden = !n; el.textContent = n > 9 ? '9+' : String(n); el.title = `${n} énigme${n > 1 ? 's' : ''} à résoudre`; }
}

// ---------- Profil ----------
// Succès d'un joueur, avec sa place au classement (podium adultes).
function achievementsOf(people, pid) {
  const sb = scoreBoard(people, state.config);
  const ranked = people.filter((x) => (x.uid || (isKid(x) && x.parent)) && !isKid(x)).sort((a, b) => (sb.get(b.id)?.pts || 0) - (sb.get(a.id)?.pts || 0));
  const p = people.find((x) => x.id === pid);
  return p ? unlocked(p, sb.get(pid), ranked.findIndex((x) => x.id === pid), featureOn) : [];
}
function achievementsHtml(ids, { wear = null, title = '🏅 Mes succès' } = {}) {
  return `<h3 class="section">${title} (${ids.length}/${visibleAchievements(featureOn).length})</h3>
    ${wear ? `<p class="muted small">Touche un badge débloqué pour le <b>porter</b> : il s’affiche à côté de ton prénom (2 maximum).</p>` : ''}
    <div class="ach-grid">${visibleAchievements(featureOn).map((a) => {
      const on = ids.includes(a.id); const worn = wear?.includes(a.id);
      const inner = `<span class="ach-e">${on ? a.e : '🔒'}</span><b>${esc(a.n)}</b><small>${esc(a.d)}</small>${worn ? '<em class="worn-tag">Porté</em>' : ''}`;
      return wear && on ? `<button type="button" class="ach card on wear-btn ${worn ? 'worn-on' : ''}" data-ach="${a.id}" aria-pressed="${!!worn}">${inner}</button>` : `<div class="ach card ${on ? 'on' : ''}">${inner}</div>`;
    }).join('')}</div>`;
}
// Mes badges : 2 emplacements « portés » bien visibles + bouton Porter / Retirer sur chaque badge débloqué.
function myBadgesHtml(ids, wear) {
  const all = visibleAchievements(featureOn);
  const got = all.filter((a) => ids.includes(a.id));
  const locked = all.filter((a) => !ids.includes(a.id));
  const worn = wear.map((id) => all.find((a) => a.id === id)).filter(Boolean);
  const slot = (a, i) => a
    ? `<div class="bd-slot full"><span class="bd-e">${a.e}</span><span class="bd-t"><b>${esc(a.n)}</b><small>Emplacement ${i + 1}</small></span><button type="button" class="btn small ghost bd-off" data-ach="${a.id}">Retirer</button></div>`
    : `<div class="bd-slot"><span class="bd-e">＋</span><span class="bd-t"><b>Emplacement libre</b><small>${got.length ? 'Choisis un badge ci-dessous' : 'Débloque un badge pour le porter'}</small></span></div>`;
  const card = (a) => {
    const on = wear.includes(a.id);
    return `<div class="bd-card ${on ? 'worn' : ''}"><span class="bd-e">${a.e}</span><b>${esc(a.n)}</b><small>${esc(a.d)}</small>
      <button type="button" class="btn small ${on ? 'ghost' : 'wear'} ${on ? 'bd-off' : 'bd-on'}" data-ach="${a.id}">${on ? '✓ Porté · Retirer' : '🏅 Porter'}</button></div>`;
  };
  return `<h3 class="section" id="badges">🏅 Mes badges <small class="muted">(${got.length}/${all.length})</small></h3>
    <div class="card bd-worn">
      <p class="eyebrow">Badges portés</p>
      <p class="small muted">Ils s’affichent à côté de ton prénom, au classement et dans le talkie. 2 maximum.</p>
      <div class="bd-slots">${slot(worn[0], 0)}${slot(worn[1], 1)}</div>
      <p class="bd-preview">Aperçu : <b>${esc(state.me.participant.firstName)}</b> ${wornHtml({ wear }) || '<span class="muted small">(aucun badge)</span>'}</p>
    </div>
    ${got.length ? `<p class="bd-h">✅ Débloqués <small>(${got.length})</small></p><div class="bd-grid">${got.map(card).join('')}</div>` : ''}
    ${locked.length ? `<details class="bd-locked"><summary>🔒 À débloquer <small>(${locked.length})</small></summary><div class="bd-grid">${locked.map((a) => `<div class="bd-card off"><span class="bd-e">🔒</span><b>${esc(a.n)}</b><small>${esc(a.d)}</small></div>`).join('')}</div></details>` : ''}`;
}
async function pageProfile() {
  const people = await backend.list('participants');
  const ids = achievementsOf(people, state.me.pid);
  const wear = (state.me.participant.wear || []).filter((w) => ids.includes(w));
  view().innerHTML = shell(`
    ${profilePage(state.me)}
    ${appCardsHtml()}
    ${myBadgesHtml(ids, wear)}
    <p class="center"><a class="btn ghost" href="#/joueur/${esc(state.me.pid)}">👀 Voir mon profil comme les autres</a></p>`, { title: 'Mon profil' });
  bindProfilePage(state.me, () => { render(); });
  bindAppCards(() => render());
  if (state.q?.get('app')) setTimeout(() => $('#app-cards')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 300);
  if (state.q?.get('badges')) setTimeout(() => $('#badges')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 300);
  const all = visibleAchievements(featureOn);
  const save = async (next, msg) => {
    try {
      await backend.update(`participants/${state.me.pid}`, { wear: next });
      state.me.participant.wear = next; sfx('success'); toast(msg, 'ok');
    } catch (err) { toast(err.message, 'error'); return; }
    await render();
    $('#badges')?.scrollIntoView({ block: 'start' });
  };
  document.querySelectorAll('.bd-on').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.ach; const a = all.find((x) => x.id === id);
    if (wear.length < 2) return save([...wear, id], `${a?.e || '🏅'} Badge porté !`);
    // 2 déjà portés : le nouveau remplace le plus ancien.
    const out = all.find((x) => x.id === wear[0]);
    return save([wear[1], id], `${a?.e || ''} ${a?.n || ''} porté à la place de ${out?.n || ''}`);
  }));
  document.querySelectorAll('.bd-off').forEach((b) => b.addEventListener('click', () => save(wear.filter((x) => x !== b.dataset.ach), 'Badge retiré')));
}

// ---------- « Je m'en occupe » (mini-listes) ----------
function claimsOf(claims, w) { return claims.filter((x) => x.id === w.id || x.id.startsWith(`${w.id}__`)); }
function itemQty(w) { const n = Math.floor(Number(w.qty) || 1); return Math.min(Math.max(n, 1), 10); }
function claimBarFor(claims, owner, w) {
  const qty = itemQty(w);
  const cs = claimsOf(claims, w);
  const btnData = (cid) => `data-owner="${esc(owner)}" data-iid="${esc(cid)}"`;
  if (qty === 1) {
    const c = cs[0];
    if (!c) return `<div class="claim"><button type="button" class="btn small claim-btn" ${btnData(w.id)}>🙋 Je m’en occupe</button></div>`;
    if (c.by === state.me.pid) return `<div class="claim mine">✅ Tu t’en occupes <button type="button" class="linklike unclaim-btn" ${btnData(c.id)}>annuler</button></div>`;
    return `<div class="claim taken">🔒 Déjà pris</div>`;
  }
  const mine = cs.find((c) => c.by === state.me.pid);
  const count = `<span class="claim-n">${cs.length}/${qty}</span>`;
  if (mine) return `<div class="claim mine">✅ Tu en offres un ${count} <button type="button" class="linklike unclaim-btn" ${btnData(mine.id)}>annuler</button></div>`;
  if (cs.length < qty) return `<div class="claim"><button type="button" class="btn small claim-btn" ${btnData(`${w.id}__${state.me.pid}`)}>🙋 J’en offre un</button> ${count}</div>`;
  return `<div class="claim taken">🔒 Complet ${count}</div>`;
}
function claimsFull(claims, w) { return claimsOf(claims, w).length >= itemQty(w); }
function bindClaims(after) {
  document.querySelectorAll('.claim-btn').forEach((b) => b.addEventListener('click', async () => {
    try {
      await backend.set(`claims/${b.dataset.owner}/items/${b.dataset.iid}`, { by: state.me.pid, name: state.me.participant.firstName, at: new Date().toISOString() });
      sfx('success'); toast('C’est noté 🎁 Les autres verront que c’est pris, sans savoir par qui.', 'ok');
    } catch { toast('C’est déjà pris !', 'error'); }
    await after();
  }));
  document.querySelectorAll('.unclaim-btn').forEach((b) => b.addEventListener('click', async () => {
    try { await backend.del(`claims/${b.dataset.owner}/items/${b.dataset.iid}`); toast('Annulé', 'ok'); } catch (err) { toast(err.message, 'error'); }
    await after();
  }));
}


// ---------- « Comment ça se passe ? » : les étapes du tirage, expliquées ----------
function howItWorksHtml({ draw, rv, nv, unlocked = false, open = true }) {
  const d = (x) => (x ? esc(formatDate(x.toISOString())) : '');
  const st = [
    !!draw,
    !!(draw && rv?.open && unlocked),
    !!(draw && nv?.open && unlocked),
    false,
  ];
  const cur = st.indexOf(false);
  const steps = [
    ['🎲', 'Le tirage au sort', draw ? 'C’est fait ! Chacun a reçu, sous enveloppe chiffrée, la personne qu’il doit gâter. Personne ne peut tricher, même pas l’organisateur.' : 'L’organisateur lance le tirage quand tout le monde est inscrit. Le résultat est chiffré : personne ne peut le lire, même pas lui.'],
    ['📜', 'La révélation de sa liste', `Quand <b>tout le groupe</b> a résolu les <b>chapitres 1 à 3</b>${rv?.at ? ` et à partir du <b>${d(rv.at)}</b>` : ''}, tu ouvres ton dossier avec <b>ton code secret</b>. Tu découvres alors <b>la liste d’envies</b>, les tailles et les goûts de la personne que tu gâtes… mais <b>pas encore son prénom</b> 🕵️. Tu peux déjà lui écrire <b>anonymement</b> dans le Talkie (onglet « Mon protégé »).${rv && !rv.open && rv.total ? ` <br><small>Groupe : ${rv.finished}/${rv.total} prêts.</small>` : ''}`],
    ['🔤', 'La révélation de son prénom', `Quand tout le groupe a résolu les <b>chapitres 4 à 6</b>${nv?.at ? ` et à partir du <b>${d(nv.at)}</b>` : ''}, le <b>prénom</b> de la personne que tu gâtes apparaît ici.${nv && !nv.open && nv.total ? ` <br><small>Groupe : ${nv.finished}/${nv.total} prêts.</small>` : ''}`],
    ['🎁', 'La soirée', 'Tu remets ton cadeau en main propre. Et c’est là seulement que tu découvres <b>qui était ton propre Secret Santa</b> : « C’est toi mon Santa ! » 🎅 Personne ne le sait avant, ni par le site, ni par l’organisateur.'],
  ];
  return `<details class="card how" ${open ? 'open' : ''}>
    <summary><b>❓ Comment ça se passe ?</b></summary>
    <ol class="how-steps">${steps.map(([e, t, x], i) => `<li class="${st[i] ? 'done' : i === cur ? 'now' : ''}"><span class="how-e">${st[i] ? '✅' : e}</span><div><b>${i + 1}. ${t}</b>${i === cur ? ' <em class="how-now">en cours</em>' : ''}<p>${x}</p></div></li>`).join('')}</ol>
    <div class="how-faq">
      <p><b>Qui m’offre mon cadeau ?</b> Secret jusqu’à la soirée. Ton Santa peut t’écrire anonymement dans le Talkie (onglet « Mon Santa »).</p>
      <p><b>Et si quelqu’un est bloqué sur une énigme ?</b> Utilise un joker 🃏, demande de l’aide dans le Talkie, ou l’organisateur peut ouvrir l’étape pour tout le monde.</p>
      <p><b>J’ai perdu mon code secret ?</b> Il est indispensable pour ouvrir ton dossier : contacte l’organisateur.</p>
    </div>
  </details>`;
}

// ---------- Profil public d'un joueur ----------
async function pagePlayer(id) {
  const { event } = state.config;
  const all = await backend.list('participants');
  state.people = all;
  const p = all.find((x) => x.id === id && x.firstName);
  if (!p) throw new Error('Joueur introuvable.');
  const self = p.id === state.me.pid;
  const ids = achievementsOf(all, p.id);
  const sb = scoreBoard(all, state.config).get(p.id);
  const rv = revealState(state.config, all, state.me.pid);
  const minisOpen = outOfDraw(p) || (event.miniEnabled && rv.open && !!(await drawStatus()));
  const [items, claims] = await Promise.all([
    minisOpen ? backend.list(`minilists/${p.id}/items`).then(sortWishes).catch(() => []) : [],
    minisOpen && !self ? backend.list(`claims/${p.id}/items`).catch(() => []) : [],
  ]);
  const taken = items.filter((w) => claimsFull(claims, w)).length;
  const tag = isKid(p) ? '🧒 Junior' : isGuest(p) ? '🎟️ Invité' : p.uid ? '🎮 Joueur' : '⏳ Pas encore inscrit';
  view().innerHTML = shell(`
    <section class="card profile-card center player-hero">
      ${avatarHtml(p, 96)}
      <h2>${esc(p.firstName)} ${esc(p.lastName || '')} ${wornHtml(p)}</h2>
      <p class="muted small">${tag}${sb ? ` · <b>${sb.pts} pts</b>` : ''} · 🏅 ${ids.length} succès</p>
      ${self ? '<a class="btn small" href="#/profil">✏️ Modifier mon profil</a>' : `<a class="btn small" href="#/tchat?mention=${encodeURIComponent(p.firstName)}">📻 Lui écrire dans le talkie</a>`}
    </section>
    ${profileFacts(p) ? `<h3 class="section">📏 Tailles et goûts</h3><div class="card">${profileFacts(p)}</div>` : ''}
    <h3 class="section">🍬 ${outOfDraw(p) ? 'Sa liste' : 'Sa mini-liste'}${minisOpen && items.length ? ` <small class="muted">(${items.length} idée${items.length > 1 ? 's' : ''}${!self && taken ? `, ${taken} déjà prise${taken > 1 ? 's' : ''}` : ''})</small>` : ''}</h3>
    ${!minisOpen ? `<div class="card center"><p>🔒 Les mini-listes se dévoilent au moment de la révélation du tirage.</p></div>`
      : `${listNoteHtml(p.profile?.miniNote)}<div class="wishes">${items.map((w) => wishCard(w, false, self ? '' : claimBarFor(claims, p.id, w))).join('') || `<p class="muted">${esc(p.firstName)} n’a encore rien mis dans sa liste.</p>`}</div>`}
    ${achievementsHtml(ids, { title: '🏅 Ses succès' })}`, { title: 'Profil' });
  bindClaims(() => render());
}

// ---------- Calendrier de l'Avent ----------
async function pageAdvent() {
  const today = adventToday();
  const prog = state.me.participant.progress || {};
  const open = Number(state.q?.get('p')) || 0;
  const door = open && open <= today && prog[adventKey(open)] ? ADVENT[open - 1] : null;
  view().innerHTML = shell(`
    <p class="lead">Une porte par jour jusqu’au 24 décembre. Chaque porte ouverte rapporte <b>+${POINTS.advent} pt</b> au tableau de Hawkins.</p>
    ${door ? `<div class="card advent-open glow"><p class="eyebrow">Porte n°${open}</p><h3>${esc(door.t)}</h3><p>${esc(door.x)}</p></div>` : ''}
    <div class="advent-grid">${ADVENT.map((_, i) => {
      const n = i + 1;
      const done = !!prog[adventKey(n)];
      const can = n <= today;
      return `<button type="button" class="door ${done ? 'done' : ''} ${can ? '' : 'locked'} ${n === today ? 'today' : ''}" data-n="${n}" ${can ? '' : 'disabled'}><span>${n}</span>${done ? '<small>✓</small>' : can ? '<small>🎁</small>' : '<small>🔒</small>'}</button>`;
    }).join('')}</div>
    <p class="muted small center">${adventOpened(state.me.participant)} porte(s) ouverte(s) sur 24.</p>`, { title: '🗓️ Calendrier de l’Avent' });
  document.querySelectorAll('.door:not(.locked)').forEach((b) => b.addEventListener('click', async () => {
    const n = Number(b.dataset.n);
    const key = adventKey(n);
    const p = state.me.participant;
    if (!(p.progress || {})[key]) {
      const progress = { ...(p.progress || {}), [key]: nowIso() };
      try { await backend.update(`participants/${state.me.pid}`, { progress }); p.progress = progress; sfx('success'); toast(`Porte n°${n} ouverte : +${POINTS.advent} pt !`, 'ok'); }
      catch (err) { toast(err.message, 'error'); return; }
    } else sfx('click');
    location.hash = `#/avent?p=${n}`;
  }));
}

// ---------- Tchat ----------
function coopOpen() { return !!state.config?.game?.coop || state.isAdmin || localStorage.getItem('hk-coop-test') === '1'; }
async function pageCoop(id) {
  if (!coopOpen()) { location.hash = '#/enigmes'; return; }
  const C = await import('./coop.js');
  view().innerHTML = shell(await C.coopPage(state.me, id));
  C.bindCoopPage(state.me, id, render);
}
// Nouveautés (duel, sondages, radio, mode soirée) : visibles quand l'organisateur les ouvre,
// ou sur un téléphone en mode test (hk-beta-test) pour les essayer avant.
// Mode soirée : pour les joueurs, seulement le jour de la fête, à partir de l'heure choisie (game.tvFrom = « HH:MM »).
export function tvTimeOk(now = new Date()) {
  const d = state.config?.event?.date ? new Date(state.config.event.date) : null;
  if (!d || isNaN(d)) return false;
  const [h, m] = String(state.config.game.tvFrom || `${d.getHours()}:${d.getMinutes()}`).split(':').map(Number);
  const from = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h || 0, m || 0);
  return now >= from && now < new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 6);
}
export function featureOn(k) { if (k === 'tv' && state.config?.game?.tv && !tvTimeOk() && localStorage.getItem('hk-beta-test') !== '1') return false; return !!state.config?.game?.[k] || localStorage.getItem('hk-beta-test') === '1' || (k === 'arcade' && arcadeOpen()) || (k === 'coop' && coopOpen()); }
function arcadeOpen() { return !!state.config?.game?.arcade || state.isAdmin || localStorage.getItem('hk-arcade-test') === '1'; }
async function pageArcade(id) {
  if (!arcadeOpen()) { location.hash = '#/'; return; }
  const A = await import('./arcade.js');
  if (id) {
    const html = await A.arcadeGame(state.me, id);
    if (html) { const g = A.ARCADE.find((x) => x.id === id); view().innerHTML = shell(html); A.bindArcadeGame(state.me, id); return; }
  }
  view().innerHTML = shell(await A.arcadeHome(state.me, state.config.game));
  A.bindArcadeHome();
}

async function pageDuel() {
  if (!featureOn('duel')) { location.hash = '#/'; return; }
  const D = await import('./duel.js');
  const people = await backend.list('participants');
  view().innerHTML = shell(await D.duelPage(state.me, people, state.config));
  D.bindDuelPage(state.me, people, state.config, render);
}
// Événement spécial : le jeu télé en direct.
async function pageShowRoute() {
  const S = await import('./show.js');
  view().innerHTML = shell(await S.pageShow(state.me, state.config));
  S.bindShow(state.me, state.config);
}
async function pagePolls() {
  if (!featureOn('polls')) { location.hash = '#/'; return; }
  const P = await import('./polls.js');
  const people = await backend.list('participants');
  view().innerHTML = shell(await P.pollsPage(state.me, people, state.config), { title: '📊 Sondages' });
  P.bindPollsPage(state.me, state.config, render);
}
async function pageTrophies() {
  if (!state.user) { location.hash = '#/'; return; }
  const people = await backend.list('participants');
  if (featureOn('duel')) await (await import('./duel.js')).loadDuels().catch(() => {});
  if (featureOn('polls')) await (await import('./polls.js')).loadPolls(true).catch(() => {});
  const sb = scoreBoard(people, state.config);
  const list = trophies(people, sb, featureOn);
  view().innerHTML = shell(`
    <p class="muted">Des titres honorifiques, remis le soir de la fête. Ils changent de main en direct : rien n’est joué !</p>
    <div class="trophy-grid">${list.map((t) => `<div class="card trophy ${t.holders.some((h) => h.id === state.me?.pid) ? 'mine' : ''}">
      <span class="tr-e">${t.e}</span><b>${esc(t.n)}</b><small class="muted">${esc(t.d)}</small>
      <div class="tr-who">${t.holders.length ? t.holders.slice(0, 3).map((h) => `<span>${avatarHtml(h, 30)} ${esc(h.firstName)}</span>`).join('') + (t.holders.length > 3 ? `<span>+${t.holders.length - 3}</span>` : '') : '<span class="muted">Personne… pour l’instant</span>'}</div>
      ${t.best ? `<em>${t.best} ${esc(t.u)}</em>` : ''}</div>`).join('')}</div>
    ${state.me ? `<a class="btn ghost" href="#/profil">🏅 Voir mes badges</a>` : ''}`, { title: '🏆 Trophées' });
}

async function pageChat() {
  if (!state.me) { location.hash = '#/'; return; }
  setChatOptions({ presence: featureOn('presence') });
  if (featureOn('presence')) await loadPresence();
  view().innerHTML = shell(`<h1 class="chat-title"><span>📻</span> Le talkie-walkie <i class="onair">● ON AIR</i></h1>${await chatPage(state.me, (await namesInfo()).open)}`);
  bindChatPage();
}

// ---------- Accueil ----------
// Qui n'a pas encore franchi le Portail (Acte I) : visible par tout le monde, pour relancer les retardataires.
function portalCard(people) {
  const all = people.filter((x) => x.firstName);
  // Un enfant géré par son parent compte comme entré : c'est le parent qui s'en occupe.
  const ok = (x) => !!x.progress?.act1 || (isKid(x) && !!x.parent);
  const inside = all.filter(ok);
  const missing = all.filter((x) => !ok(x));
  if (!all.length || !missing.length) return '';
  const pct = Math.round((inside.length / all.length) * 100);
  const chip = (x) => {
    const joined = !!x.uid || (isKid(x) && x.parent);
    const me = x.id === state.me?.pid;
    const par = isKid(x) && x.parent ? all.find((y) => y.id === x.parent) : null;
    const inner = `${avatarHtml(x, 26)}<span><b>${esc(x.firstName)}${me ? ' (toi)' : ''}</b><small>${par ? `🧒 à faire avec ${esc(par.firstName)}` : joined ? 'inscrit, pas entré' : 'pas encore inscrit'}</small></span>`;
    const mine = par && (state.me?.kids || []).some((k) => k.id === x.id);
    if (mine) return `<button type="button" class="portal-chip me play-kid" data-kid="${esc(x.id)}" title="Ouvrir l’espace de ${esc(x.firstName)}">${inner.replace(/à faire avec [^<]+/, '👉 touche pour ouvrir son espace')}</button>`;
    return me ? `<a class="portal-chip me" href="#/portail">${inner}</a>`
      : joined && !isKid(x) ? `<a class="portal-chip" href="#/tchat?mention=${encodeURIComponent(x.firstName)}" title="Le relancer dans le talkie">${inner}</a>`
      : `<span class="portal-chip">${inner}</span>`;
  };
  return `<div class="card portal-status"><p class="eyebrow">🚪 Le Portail · ${inside.length}/${all.length} entrés</p>
    <div class="portal-bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div>
    <p class="small muted">La partie commence pour de vrai quand tout le monde a franchi le Portail. Il manque encore :</p>
    <div class="portal-chips">${missing.map(chip).join('')}</div>
    <p class="small muted">Touche un prénom pour le relancer dans le talkie 📻</p></div>`;
}

async function pageHome() {
  if (!state.me) return pageLanding();
  const goto = sessionStorage.getItem('hk-goto');
  if (goto) { sessionStorage.removeItem('hk-goto'); if (goto !== '#/' && goto.startsWith('#/')) { location.hash = goto; return; } }
  const { event, game } = state.config;
  const p = state.me.participant;
  const progress = p.progress || {};
  // Tous les chargements partent en même temps (bien plus rapide sur mobile qu'un par un).
  const [draw, story, people, bonusAll, myWishes, myMinis] = await Promise.all([
    drawStatus(),
    loadStory(),
    backend.list('participants'),
    backend.list('bonus').catch(() => []),
    state.me.listId ? backend.list(`wishlists/${state.me.listId}/wishes`) : [],
    event.miniEnabled || outOfDraw(p) ? backend.list(`minilists/${state.me.pid}/items`).catch(() => []) : [],
  ]);
  const step = (id) => story.steps.find((s) => s.id === id);
  state.people = people;
  const openBonus = bonusAll.filter((b) => b.open && !progress[b.id]);
  let miniDone = 0;
  try { miniDone = JSON.parse(localStorage.getItem(boughtKey()) || '[]').length; } catch { /* rien */ }
  const cd = countdown(event.date);
  const chapters = CHAPTERS;
  const total = 3 + chapters.length;
  const rv = revealState(state.config, people, state.me.pid);
  const nv = nameState(state.config, people, state.me.pid);
  const kid = isKid(p);
  const solo = outOfDraw(p); // enfant ou invité : hors tirage
  const sb = scoreBoard(people, state.config);
  const myLines = sb.get(state.me.pid)?.lines || [];
  const board = people.filter((x) => x.uid || (isKid(x) && x.parent)).map((x) => ({ name: x.firstName, pts: sb.get(x.id)?.pts || 0, me: x.id === state.me.pid, kid: isKid(x), guest: isGuest(x), p: x }))
    .sort((a, b) => b.pts - a.pts || a.name.localeCompare(b.name));
  // Les enfants ont leur propre ligne (🧒) : ils ne prennent pas de place sur le podium des adultes.
  let rank = 0;
  board.forEach((b) => { b.rank = b.kid ? -1 : rank++; });
  const medal = (b) => (b.kid ? '🧒' : ['🥇', '🥈', '🥉'][b.rank] || `${b.rank + 1}.`);
  board.forEach((b) => { b.badges = unlocked(b.p, sb.get(b.p.id), b.rank, featureOn).length; });
  const meBoard = board.find((b) => b.me);
  const today = adventToday();
  const todos = remindersFor({ p, game, event, draw, rv, myWishes, myMinis, solo, kid, miniDone, people, today });
  saveReminders(todos);
  const appTip = (!isStandalone() || notifState() === 'default') && !localStorage.getItem('hk-apptip');
  let duelTile = '';
  let duelNow = null;
  if (featureOn('duel') && !kid) {
    try { await ensureDuelDay(people, state.config); } catch { /* sans */ }
    const dd = getDuelData(); const day = dd.days.find((x) => x.d === ymdOf());
    const o = day && duelOutcomes(day, dd.res).find((x) => x.a === state.me.pid || x.b === state.me.pid);
    const opp = o && people.find((x) => x.id === (o.a === state.me.pid ? o.b : o.a));
    const played = o && dd.res.some((r) => r.id === `${day.d}_${state.me.pid}`);
    if (o && !played && o.state === 'wait') duelNow = ['#/duel', `⚔️ Ton duel du jour contre <b>${esc(opp?.firstName || '?')}</b> : une seule tentative !`, 1];
    duelTile = `<a class="card tile ${o && !played ? 'hot' : ''}" href="#/duel"><span class="tile-e">⚔️</span><b>Duel du jour</b><small>${o ? (played ? (o.state === 'done' ? (o.winner === state.me.pid ? 'Gagné ! 🏆' : o.winner === 'tie' ? 'Égalité' : 'Perdu…') : 'En attente…') : `Contre ${esc(opp?.firstName || '?')} !`) : 'Voir les duels'}</small></a>`;
  }
  let pollsTodo = 0;
  if (featureOn('polls')) { try { const { cachedPolls } = await import('./polls.js'); const uid = backend.user()?.uid; pollsTodo = cachedPolls().filter((x) => !x.closed && (x.votes || {})[uid] == null).length; } catch { /* sans */ } }
  // « À faire maintenant » : les énigmes surprises et le duel d'abord (ça rapporte gros si on est rapide), puis les rappels.
  let showRow = null; let showTile = '';
  const sh = currentShow(state.config);
  if (sh) {
    let reg = false; try { reg = await isRegistered(state.config, state.me.pid); } catch { /* sans */ }
    showRow = showTodo(state.config, state.me.pid, reg);
    const ph = showPhase(sh);
    if (ph !== 'over') showTile = `<a class="card tile hot" href="#/show"><span class="tile-e">🎬</span><b>${esc(sh.title || 'Le Grand Show')}</b><small>${ph === 'live' ? 'En direct !' : reg ? 'Inscrit ✓' : 'Inscris-toi !'}</small></a>`;
  }
  const nowRows = [
    ...(showRow ? [showRow] : []),
    ...(openBonus.length > 3 ? [['#/enigmes', `🎲 Et ${openBonus.length - 3} autre${openBonus.length > 4 ? 's' : ''} énigme${openBonus.length > 4 ? 's' : ''} surprise${openBonus.length > 4 ? 's' : ''}`, 1]] : []),
    ...(duelNow ? [duelNow] : []),
    ...(pollsTodo ? [['#/sondages', `📊 ${pollsTodo} sondage${pollsTodo > 1 ? 's' : ''} attend${pollsTodo > 1 ? 'ent' : ''} ton vote`, 0]] : []),
    ...todos.map(([h, t]) => [h, t, 0]),
  ];
  view().innerHTML = shell(`
    <section class="hero card id-card">
      <div class="id-strip"><span>HAWKINS NATIONAL LAB</span><span>${kid ? 'AGENT JUNIOR' : solo ? 'INVITÉ' : 'AGENT'} N°${String(Math.max(1, people.findIndex((x) => x.id === state.me.pid) + 1)).padStart(3, '0')}</span></div>
      <div class="id-main">
        <a href="#/profil" class="id-photo" aria-label="Modifier mon profil">${avatarHtml(p, 84)}<span class="id-edit">✏️</span></a>
        <div class="id-who">
          <small>Salut,</small>
          <h2>${esc(p.firstName)} ${wornHtml(p)}</h2>
          <div class="id-stats">
            <span><b>${meBoard?.pts ?? 0}</b><small>pts</small></span>
            <span><b>${meBoard && !meBoard.kid ? `${meBoard.rank + 1}<sup>${meBoard.rank ? 'e' : 'er'}</sup>` : '🧒'}</b><small>${meBoard && !meBoard.kid ? 'place' : 'junior'}</small></span>
            <span><b>${jokersRemaining(p, game)}</b><small>joker${jokersRemaining(p, game) > 1 ? 's' : ''}</small></span>
          </div>
        </div>
      </div>
      ${(() => { const [d, h] = event.date ? formatDate(event.date).split(' à ') : ['À venir', ''];
        const cell = (ic, lab, val, sub = '') => `<div class="id-fact"><small>${ic} ${lab}</small><b>${esc(val)}</b>${sub ? `<em>${esc(sub)}</em>` : ''}</div>`;
        return `<div class="id-facts2">${cell('📅', 'La fête', d.replace(/^(\S+) /, (m, w) => w.slice(0, 3) + '. '), h)}${event.place ? cell('📍', 'Lieu', event.place) : ''}${kid || solo ? '' : cell('💶', 'Budget', `${event.budget} €`)}</div>`; })()}
      ${cd ? `<div class="id-count2"><span>⏳ Plus que</span><b>${esc(cd)}</b></div>` : ''}
      <div class="id-foot"><a href="#/profil"><b>👤 Mon profil</b><em>avatar, tailles, goûts</em></a><a href="#/profil?badges=1" class="id-badges"><b>🏅 Mes badges</b><em>choisir ceux à porter</em></a>${myLogin() ? `<small>🔑 ${esc(myLogin())}</small>` : ''}</div>
    </section>
    ${(state.me.kids || []).map((k) => `<button type="button" class="card dossier-link play-kid" data-kid="${esc(k.id)}"><span class="glyph">🧒</span><span><b>L’espace de ${esc(k.firstName)}</b><small>Jouer pour ${esc(k.firstName)} et remplir sa liste de cadeaux</small></span><span>›</span></button>`).join('')}
    ${event.announce ? `<div class="card announce"><p class="eyebrow">📣 Le mot de l’organisateur</p><p>${esc(event.announce).replace(/\n/g, '<br>')}</p></div>` : ''}
    <h3 class="section sur-h">🔔 À faire maintenant${nowRows.length + Math.min(3, openBonus.length) ? `<b class="pill-n">${nowRows.length + Math.min(3, openBonus.length)}</b>` : ''}</h3>
    ${openBonus.length ? `<div class="sur-list">${openBonus.slice(0, 3).map((b) => `<a class="sur-card" href="#/enigme/${esc(b.id)}"><span class="sur-dice">🎲</span><span class="sur-body"><em class="sur-tag">● À RÉSOUDRE</em><b>${esc(b.title.replace(/^🎲\s*/, ''))}</b><small>+${POINTS.bonusRank[0]} pts au 1er · +${POINTS.bonusRank[1]} au 2e · +${POINTS.bonusRank[2]} au 3e</small></span><span class="sur-go">Jouer ›</span><b class="pill-n abs">1</b></a>`).join('')}</div>` : ''}
    <div class="card now-card">${nowRows.length ? `<ul>${nowRows.map(([href, t, hot]) => `<li><a class="${hot ? 'hot' : ''}" href="${href}"><em class="t">${t}</em><span>›</span></a></li>`).join('')}</ul>` : (openBonus.length ? '' : '<p class="muted now-ok">✅ Rien d’urgent : tu es à jour !</p>')}</div>
    ${progressCard({ p, game, event, draw, rv, nv, story, solo, kid, myWishes, myMinis })}
    ${portalCard(people) || (solo ? '' : revealBoard({ rv, draw, people, myWishes, myMinis, game, event }))}
    <h3 class="section">🎮 Jeux et groupe</h3>
    <nav class="tiles tiles3" aria-label="Jeux et groupe">
      ${today >= 1 && today <= 24 ? `<a class="card tile ${progress[adventKey(today)] ? '' : 'hot'}" href="#/avent"><span class="tile-e">🗓️</span><b>Calendrier</b><small>${progress[adventKey(today)] ? `${adventOpened(p)}/24 portes` : `Porte n°${today} !`}</small></a>` : ''}
      ${showTile}${duelTile}
      ${arcadeOpen() ? '<a class="card tile" href="#/arcade"><span class="tile-e">🕹️</span><b>Arcade</b><small>Bats les records</small></a>' : ''}
      <a class="card tile" href="#/trophees"><span class="tile-e">🏆</span><b>Trophées</b><small>Qui mène ?</small></a>
      <a class="card tile" href="#/tchat"><span class="tile-e">📻</span><b>Talkie</b><small>${solo ? 'Le groupe' : 'Groupe + Santa'}</small></a>
      ${featureOn('polls') ? `<a class="card tile ${pollsTodo ? 'hot' : ''}" href="#/sondages"><span class="tile-e">📊</span><b>Sondages</b><small>${pollsTodo ? `${pollsTodo} à voter !` : 'Pose ta question'}</small></a>` : ''}
      ${featureOn('tv') ? '<a class="card tile" href="#/tv"><span class="tile-e">📺</span><b>Mode soirée</b><small>Sur la télé</small></a>' : ''}
    </nav>
    ${solo || !portalCard(people) ? '' : revealCard(rv, draw)}
    ${solo ? '' : santaCard(p, draw)}
    <h3 class="section">🏆 Le tableau de Hawkins</h3>
    <div class="card board">
      ${kid ? `<p class="muted small">Tu as tes propres énigmes : chaque chapitre te rapporte +${POINTS.step} pts, chaque énigme surprise +${POINTS.bonus}.</p>` : ''}
      ${prizeHtml(event.boardPrize)}
      ${board.length ? board.map((b) => `<a class="board-row ${b.me ? 'me' : ''}" href="#/joueur/${esc(b.p.id)}"><span>${medal(b)} <span class="av-wrap">${avatarHtml(b.p, 26)}${featureOn('presence') ? presDot(b.p.id) : ''}</span> ${esc(b.name)} ${wornHtml(b.p)}${b.kid ? ' <small class="muted">(junior)</small>' : b.guest ? ' <small class="muted">(invité)</small>' : ''}</span><span class="pts">${b.badges ? `<small class="badges" title="Succès débloqués">🏅${b.badges}</small> ` : ''}${b.pts} pts</span></a>`).join('') : '<p class="muted">Personne n’est encore arrivé.</p>'}
      ${kid ? '' : POINTS_HELP}
      ${myLines.length ? `<details class="how"><summary>Le détail de mes points</summary><ul class="pts-lines">${myLines.map(([l, n]) => `<li><span>${esc(l)}</span><b class="${n < 0 ? 'neg' : ''}">${n > 0 ? '+' : ''}${n}</b></li>`).join('')}</ul></details>` : ''}
    </div>
    ${appTip ? `<div class="card app-card app-tip"><span class="app-ico">📲</span><a href="#/profil?app=1"><b>${isStandalone() ? 'Active les notifications' : 'Installe l’appli sur ton téléphone'}</b><small>${isStandalone() ? 'Pour savoir quand ton Santa t’écrit.' : 'Plus pratique, et tu peux recevoir des notifications.'}</small></a><button type="button" class="x app-tip-x" aria-label="Masquer">✕</button></div>` : ''}`);
  bindGuess();
  startTicker();
  announceNewBadges(unlocked(p, sb.get(state.me.pid), board.find((b) => b.me)?.rank ?? -1, featureOn));
  $('#clues-pin')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button'); btn.disabled = true;
    try { await revealClues(state.me.pid, e.target.pin.value); sfx('walkie'); render(); }
    catch (err) { sfx('error'); toast(err.message, 'error'); btn.disabled = false; }
  });
  $$('.act.locked').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); toast('Pas encore... l’organisateur ouvrira ce passage.'); }));
}
const $$ = (s) => [...document.querySelectorAll(s)];

// Rappels « À faire » : ce qui reste à faire pour ce joueur, avec un lien direct.
function remindersFor({ p, game, event, draw, rv, myWishes, myMinis, solo, kid, miniDone, people, today }) {
  const prog = p.progress || {};
  const out = [];
  if (game.act1 && !prog.act1) out.push(['#/portail', '🚪 Franchis le Portail (Acte I)']);
  if (!solo && !myWishes.length) out.push(['#/liste', '🎁 Ta liste d’envies est vide : ajoute des idées']);
  if (solo && !myMinis.length) out.push(['#/mini', '🎁 Ta liste de cadeaux est vide']);
  if (!p.avatar || Object.values(p.profile || {}).filter(Boolean).length < 2) out.push(['#/profil', '👤 Complète ton profil (avatar, tailles, goûts)']);
  const todo = CHAPTERS.filter((c) => game[c] && !prog[c]);
  if (todo.length) {
    const urgent = !solo && rv.at && !rv.open && todo.some((c) => CLUE_CHAPTERS.includes(c));
    const days = urgent ? Math.max(0, Math.ceil((rv.at.getTime() - Date.now()) / 86400000)) : 0;
    out.push([`#/enigme/${todo[0]}`, `🔦 ${todo.length} chapitre${todo.length > 1 ? 's' : ''} à résoudre${urgent ? ` · plus que ${days} jour${days > 1 ? 's' : ''} avant la révélation !` : ''}`]);
  }
  if (today >= 1 && today <= 24 && !prog[adventKey(today)]) out.push(['#/avent', `🗓️ Ouvre la porte n°${today} du calendrier`]);
  return out;
}
// Toast quand un nouveau succès est débloqué (mémorisé sur l'appareil).
function announceNewBadges(ids) {
  const key = `hk-badges-${DEMO ? 'demo-' : ''}${state.me.pid}`;
  let seen = null;
  try { seen = JSON.parse(localStorage.getItem(key) || 'null'); } catch { /* rien */ }
  localStorage.setItem(key, JSON.stringify(ids));
  if (!seen) return; // première visite : pas de pluie de toasts
  const fresh = visibleAchievements(featureOn).filter((a) => ids.includes(a.id) && !seen.includes(a.id));
  fresh.forEach((a, i) => setTimeout(() => { sfx('success'); toast(`🏅 Nouveau succès : ${a.e} ${a.n}`, 'ok'); }, 600 + i * 1200));
}

const POINTS_HELP = `<details class="how"><summary>Comment gagner des points ?</summary>
  <p><b>C’est une course !</b> Sur chaque chapitre : le <b>1er</b> à le résoudre gagne <b>+${POINTS.rank[0]}</b>, le <b>2e +${POINTS.rank[1]}</b>, le <b>3e +${POINTS.rank[2]}</b>, tous les suivants <b>+${POINTS.step}</b>.<br>
  Avec un joker : +${POINTS.joker} seulement.<br>
  ⏰ Pas fini quand la révélation s’ouvre : <b>${POINTS.missed}</b> par chapitre manquant (et seulement +${POINTS.late} si tu le finis après).<br>
  🎲 Énigmes surprises : +${POINTS.bonusRank[0]} / +${POINTS.bonusRank[1]} / +${POINTS.bonusRank[2]} pour les 3 premiers, +${POINTS.bonus} ensuite.<br>
  🎄 Mot final à la fête : <b>+${POINTS.finale}</b>. 🗓️ Chaque porte du calendrier de l’Avent : <b>+${POINTS.advent}</b>.</p>
</details>`;

// ---------- À qui vas-tu offrir ? (indices des chapitres 1 à 3) ----------
function revealWaitText(rv) {
  const date = rv.at ? `le ${formatDate(rv.at.toISOString())}` : '';
  if (rv.mode === 'solo') return rv.meDone ? (date ? `Révélation ${date}` : 'Bientôt !') : `Résous les 3 premiers chapitres${date ? ` · révélation ${date}` : ''}`;
  return `${rv.finished}/${rv.total} ont fini les 3 premiers chapitres${date ? ` · révélation ${date}` : ''}`;
}
// Une fois tout le monde entré dans le Portail : compte à rebours de la révélation des listes et conditions à remplir.
function revealBoard({ rv, draw, people, myWishes, myMinis, game, event }) {
  if (rv.open) return '';
  const pr = state.me.participant.progress || {};
  const mineDone = CLUE_CHAPTERS.filter((c) => pr[c]).length;
  const chOpen = CLUE_CHAPTERS.some((c) => game[c]);
  const late = people.filter((x) => x.uid && !outOfDraw(x) && !CLUE_CHAPTERS.every((c) => (x.progress || {})[c]));
  const pct = rv.total ? Math.round((rv.finished / rv.total) * 100) : 0;
  const cond = (ok, href, t, sub, opt = false) => `<li class="${ok ? 'ok' : opt ? 'opt' : 'todo'}"><a href="${href}"><span class="rb-ic">${ok ? '✅' : opt ? '➕' : '⬜'}</span><span><b>${t}</b><small>${sub}</small></span><span>›</span></a></li>`;
  const when = rv.at && !rv.dateOk
    ? `<div class="countdown rb-cd" data-cd="${esc(rv.at.toISOString())}"></div><p class="small center">Révélation le <b>${esc(formatDate(rv.at.toISOString()))}</b>, si tout le monde a rempli les conditions.</p>`
    : `<p class="small center rb-asap">Ça s’ouvre <b>dès que tout le monde</b> a rempli les conditions.</p>`;
  return `<h3 class="section">🎁 Révélation des listes</h3><div class="card reveal-board">
    <p class="small">Tout le monde découvre en même temps la liste de la personne qu’il doit gâter, et les mini-listes s’affichent.</p>
    ${when}
    <p class="eyebrow">Tes conditions</p>
    <ul class="rb-list">
      ${cond(myWishes.length > 0, '#/liste', 'Remplir ta liste de cadeaux', myWishes.length ? `${myWishes.length} idée${myWishes.length > 1 ? 's' : ''}, ton Santa pourra choisir` : 'Vide ! Ton Santa n’aura aucune idée')}
      ${cond(mineDone === CLUE_CHAPTERS.length, '#/enigmes', 'Résoudre les chapitres 1, 2 et 3', chOpen ? `${mineDone}/${CLUE_CHAPTERS.length} résolus${mineDone < CLUE_CHAPTERS.length ? ' : obligatoire pour la révélation' : ''}` : 'Ils ouvrent bientôt')}
      ${event.miniEnabled ? cond(myMinis.length > 0, '#/mini', 'Ta mini-liste (facultatif)', myMinis.length ? `${myMinis.length} idée${myMinis.length > 1 ? 's' : ''}` : 'Si tu veux recevoir des p’tits cadeaux en plus', true) : ''}
    </ul>
    <p class="eyebrow">Le groupe · ${rv.finished}/${rv.total} prêts</p>
    <div class="portal-bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div>
    ${late.length ? `<p class="small muted">Il manque encore les chapitres de : <b>${late.map((x) => esc(x.firstName) + (x.id === state.me.pid ? ' (toi)' : '')).join(', ')}</b></p>` : '<p class="small">Tout le monde est prêt 🎉</p>'}
    ${draw ? '' : '<p class="small muted">Le tirage au sort sera lancé par l’organisateur.</p>'}
  </div>`;
}
function revealCard(rv, draw) {
  if (!draw || rv.open) return '';
  const cd = rv.at && !rv.dateOk ? countdown(rv.at.toISOString()) : '';
  return `<h3 class="section">🎁 La grande révélation du tirage</h3><div class="card reveal-wait">
    <p>Tout le monde découvrira <b>qui il doit gâter</b> en même temps${rv.at ? `, le <b>${esc(formatDate(rv.at.toISOString()))}</b>` : ''}. Les mini-listes de tout le monde se dévoileront au même moment.</p>
    ${cd ? `<div class="countdown">${esc(cd)}</div>` : ''}
    <p>${rv.mode === 'solo' ? 'Condition : avoir résolu les <b>3 premiers chapitres</b>.' : 'Condition : que <b>tout le groupe</b> ait résolu les 3 premiers chapitres. Motivez les retardataires !'}</p>
    <div class="progress-mini"><b>${rv.finished} / ${rv.total}</b> joueurs prêts<div class="bar"><i style="width:${rv.total ? (rv.finished / rv.total) * 100 : 0}%"></i></div></div>
  </div>`;
}
// Lots du classement : le texte de l'organisateur est découpé sur les médailles 🥇🥈🥉🏅.
function prizeHtml(txt) {
  if (!txt) return '';
  const parts = String(txt).split(/(🥇|🥈|🥉|🏅|🎖️|🎖)/u).map((x) => x.trim()).filter(Boolean);
  const rows = [];
  for (let i = 0; i < parts.length; i++) if (/^(🥇|🥈|🥉|🏅|🎖️|🎖)$/u.test(parts[i])) { rows.push([parts[i], parts[i + 1] && !/^(🥇|🥈|🥉|🏅|🎖️|🎖)$/u.test(parts[i + 1]) ? parts[++i] : '']); }
  if (rows.length < 2) return `<p class="prize">🏆 <b>À gagner (top 3) :</b> ${esc(txt)}</p>`;
  const cls = { '🥇': 'g1', '🥈': 'g2', '🥉': 'g3' };
  return `<div class="prize2"><p class="prize2-h">🏆 Les lots à gagner</p><ul>${rows.map(([m, t]) => `<li class="${cls[m] || 'all'}"><span>${m}</span><b>${esc((t => t.charAt(0).toUpperCase() + t.slice(1))(t.replace(/^[:\-–·\s]+/, '')))}</b><small>${{ '🥇': '1er', '🥈': '2e', '🥉': '3e' }[m] || 'Tous'}</small></li>`).join('')}</ul></div>`;
}
// ---------- QG : « Ta progression » (étapes, chapitres, légende, symbole du paquet) ----------
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'];
function progressCard({ p, game, event, draw, rv, nv, story, solo, myWishes, myMinis }) {
  const pr = p.progress || {};
  const title = (id) => story.steps.find((x) => x.id === id)?.title || '';
  const solvedN = CHAPTERS.filter((c) => pr[c]).length;
  const next = CHAPTERS.find((c) => game[c] && !pr[c]);
  const st = (icon, label, done, cur, href) => `<a class="pg-st ${done ? 'done' : cur ? 'cur' : ''}" href="${href}"><i>${done ? '✓' : icon}</i><small>${label}</small></a>`;
  const steps = solo ? [
    st('🚪', 'Portail', !!pr.act1, !pr.act1, '#/portail'),
    st('🔦', 'Chapitres', solvedN === CHAPTERS.length, !!pr.act1 && solvedN < CHAPTERS.length, '#/enigmes'),
    st('🎄', 'Soirée', !!pr.finale, !!game.act4, '#/soiree'),
  ] : [
    st('🚪', 'Portail', !!pr.act1, !pr.act1, '#/portail'),
    st('🎁', 'Tirage révélé', !!pr.act2, !pr.act2 && !!pr.act1, '#/tirage'),
    st('🔓', 'Prénom', !!(draw && rv.open && nv.open && pr.act2), !!pr.act2 && !nv.open, '#/tirage'),
    st('🎄', 'Soirée', !!pr.finale, !!game.act4, '#/soiree'),
  ];
  const segs = CHAPTERS.map((c, i) => `<a class="pg-seg ${pr[c] ? 'done' : game[c] ? 'open' : ''}" href="${game[c] ? `#/enigme/${c}` : '#/enigmes'}" aria-label="Chapitre ${ROMAN[i]}${pr[c] ? ' (résolu)' : ''}"><span>${ROMAN[i]}</span></a>`).join('');
  const cta = next ? `<a class="btn primary pg-go" href="#/enigme/${next}"><small>▶ Continuer</small>${esc(title(next))}</a>`
    : solvedN === CHAPTERS.length ? '<p class="pg-ok">✅ Tous les chapitres sont résolus, bravo !</p>'
      : '<p class="pg-ok">✅ Tu es à jour. Le prochain chapitre arrive bientôt.</p>';
  const slots = Math.min(15, Number(draw?.length) || 15);
  const lp = legendProgress(p, state.me.pid, slots);
  const lg = game.legendFull ? `${slots}/${slots}` : `${lp.count}/${slots}`;
  const docs = Object.keys(localRewards(state.me.pid)).length + 1;
  const chips = [
    `<a href="#/enigmes" class="pg-chip">🔣 Légende <b>${lg}</b></a>`,
    `<a href="#/dossier" class="pg-chip">📁 Dossier <b>${docs}</b></a>`,
    ...(solo ? [] : [`<a href="#/liste" class="pg-chip ${myWishes.length ? '' : 'warn'}">🎁 Ma liste <b>${myWishes.length}</b></a>`]),
    ...(event.miniEnabled && !solo ? [`<a href="#/mini" class="pg-chip">🍬 Ma mini-liste <b>${myMinis.length}</b></a>`] : []),
  ].join('');
  let sym = '';
  if (!solo && draw && rv.open && pr.act2) {
    const r = cachedReveal(state.me.pid);
    const g = r && (r.s === 'joker' ? JOKER : SYMBOLS[r.s]);
    sym = g ? `<a class="pg-sym" href="#/symbole"><span class="pg-sym-g">${esc(g.glyph)}</span>${r.l ? `<span class="pg-sym-l">${esc(r.l)}</span>` : ''}<span class="pg-sym-t"><b>À dessiner sur ton paquet</b><small>${esc(g.name)}${r.l ? ` + lettre ${esc(r.l)}` : ''} · ne le montre à personne</small></span><span>›</span></a>`
      : '<a class="pg-sym" href="#/symbole"><span class="pg-sym-g">✏️</span><span class="pg-sym-t"><b>Ton symbole pour le paquet</b><small>Touche pour l’afficher avec ton code</small></span><span>›</span></a>';
  }
  return `<h3 class="section">🧭 Ta progression</h3>
  <div class="card prog-card">
    <nav class="pg-steps" aria-label="Grandes étapes">${steps.join('<b class="pg-line"></b>')}</nav>
    <div class="pg-head"><span>🔦 Chapitres</span><span><b>${solvedN}</b> / ${CHAPTERS.length}</span></div>
    <div class="pg-segs">${segs}</div>
    ${cta}
    <div class="pg-chips">${chips}</div>
    ${sym}
  </div>`;
}
// Canal anonyme avec son Secret Santa : il faut le déchiffrer une fois avec son code secret.
function santaCard(p, draw) {
  if (!draw || cachedClues(state.me.pid)) return '';
  return `<h3 class="section">🎅 Ton Secret Santa</h3><div class="card santa">
    <p>Quelqu’un t’a tiré au sort... <b>tu ne sauras qui qu’à la remise des cadeaux !</b> En attendant, tu peux lui écrire anonymement dans le talkie-walkie (tes tailles, tes goûts, une envie précise...).</p>
    <form id="clues-pin" class="row"><input type="password" name="pin" aria-label="Ton code secret" placeholder="Ton code secret" required autocomplete="current-password"><button class="btn primary">Ouvrir le canal</button></form>
    <p class="muted small">Le canal est chiffré : seul ton code peut l’ouvrir.</p></div>`;
}
function bindGuess() {}

async function pageLanding() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(PLAYER_KEY) || 'null'); } catch { /* rien */ }
  if (state.user && !state.isAdmin) {
    // Connecté mais pas encore relié à un participant (inscription interrompue)
    if (saved?.pid) { location.hash = `#/rejoindre?p=${saved.pid}&k=${saved.k}`; return; }
  }
  view().innerHTML = shell(`
    <section class="landing">
      <p class="eyebrow">Un Secret Santa venu de l’autre côté</p>
      <h1 class="title big">${esc(state.config.event.name)}</h1>
      <p class="lead">Des listes d’envies, un tirage secret, des énigmes tout le mois de décembre... et une révélation finale le soir de la fête.</p>
      <section class="card narrow left">
        <p class="eyebrow">Connexion</p>
        <form id="login" class="stack">
          <label class="field"><span>Ton identifiant (ton prénom)</span><input name="who" required autocomplete="username" value="${esc(saved?.login || '')}" placeholder="Ex. : Julie"></label>
          <label class="field"><span>Ton code secret</span><input type="password" name="pin" minlength="6" required autocomplete="current-password"></label>
          <button class="btn primary big">Entrer</button>
        </form>
        <p class="muted small">Première fois ? Ouvre le <b>lien personnel</b> que l’organisateur t’a envoyé pour créer ton compte. Ensuite, ton prénom et ton code suffisent, sur n’importe quel appareil.</p>
      </section>
      <article class="card doc left"><p class="eyebrow">${esc(PROLOGUE.title)}</p><p>${PROLOGUE.text}</p></article>
      ${state.isAdmin ? '<a class="btn" href="#/admin">Aller au tableau de bord admin</a>' : ''}
    </section>`, { nav: false });
  $('#login').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button');
    btn.disabled = true; btn.textContent = 'Connexion à l’Upside Down...';
    try {
      const id = normalize(e.target.who.value);
      const entry = id ? await backend.get(`logins/${id}`) : null;
      if (!entry) throw new Error('Identifiant inconnu. C’est ton prénom (ou celui affiché à ton inscription). Première fois ? Utilise ton lien personnel.');
      if (state.user) await backend.signOut();
      try { await backend.signIn(`${entry.k}@${EMAIL_DOMAIN}`, e.target.pin.value); } catch { throw new Error('Code secret incorrect.'); }
      const fresh = await backend.get(`participants/${entry.pid}`);
      if (fresh?.uid !== backend.user().uid) throw new Error('Ce compte a été réinitialisé. Demande ton nouveau lien à l’organisateur.');
      localStorage.setItem(PLAYER_KEY, JSON.stringify({ pid: entry.pid, k: entry.k, login: e.target.who.value.trim() }));
      await loadSession();
      // Le code de connexion est aussi celui du tirage : on rouvre tout seul ce qui l'était déjà.
      await autoUnlock(entry.pid, e.target.pin.value, await backend.list('participants').catch(() => []));
      sfx('success'); toast('Connecté', 'ok');
      location.hash = '#/'; render();
    } catch (err) { sfx('error'); toast(err.message, 'error'); btn.disabled = false; btn.textContent = 'Entrer'; }
  });
}

function myLogin() { try { return JSON.parse(localStorage.getItem(PLAYER_KEY) || 'null')?.login || ''; } catch { return ''; } }
// Identifiant de connexion sans lien : le prénom (ou prénom + nom si déjà pris).
async function ensureLogin(pid, k, p) {
  const cands = [normalize(p.firstName), normalize(p.firstName + (p.lastName || '')), normalize(p.firstName + (p.lastName || '') + pid.slice(0, 3))].filter((c) => c.length >= 2);
  for (const c of [...new Set(cands)]) {
    const cur = await backend.get(`logins/${c}`).catch(() => null);
    if (cur && cur.pid !== pid) continue;
    if (!cur || cur.k !== k) await backend.set(`logins/${c}`, { pid, k, at: new Date().toISOString() });
    return c === cands[0] ? p.firstName : c.charAt(0) + c.slice(1).toLowerCase();
  }
  return null;
}

// ---------- Inscription / connexion ----------
async function pageJoin() {
  const q = state.q;
  const pid = q.get('p');
  const k = q.get('k');
  if (!pid || !k) throw new Error('Lien d’invitation incomplet.');
  const p = await backend.get(`participants/${pid}`);
  if (!p) throw new Error('Ce lien d’invitation n’existe pas (ou plus). Demande un nouveau lien à l’organisateur.');
  if (state.me?.pid === pid) { location.hash = '#/'; return; }
  const email = `${k}@${EMAIL_DOMAIN}`;
  const firstTime = !p.uid;
  view().innerHTML = shell(`
    <section class="card narrow">
      <p class="eyebrow">${firstTime ? 'Invitation' : 'Connexion'}</p>
      <h2>${firstTime ? `Bienvenue ${esc(p.firstName)} !` : `Re-bonjour ${esc(p.firstName)} !`}</h2>
      ${firstTime ? `<p>Choisis ton <b>code secret</b> (6 caractères minimum). Il te servira à te connecter et à déchiffrer ton tirage.</p>
        <p class="warn">⚠️ Note-le bien : personne ne peut le retrouver, pas même l’organisateur.</p>` : '<p>Entre ton code secret.</p>'}
      ${state.user ? `<p class="muted small">Tu es connecté avec un autre compte, il sera déconnecté.</p>` : ''}
      <form id="join" class="stack">
        <label class="field"><span>Code secret</span><input type="password" name="pin" minlength="6" required autocomplete="${firstTime ? 'new-password' : 'current-password'}"></label>
        ${firstTime ? '<label class="field"><span>Confirme ton code</span><input type="password" name="pin2" minlength="6" required autocomplete="new-password"></label>' : ''}
        <button class="btn primary big" type="submit">${firstTime ? 'Ouvrir le portail' : 'Entrer'}</button>
      </form>
    </section>`, { nav: false });
  $('#join').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button');
    const pin = e.target.pin.value;
    if (firstTime && pin !== e.target.pin2.value) return toast('Les deux codes ne correspondent pas.', 'error');
    if (pin.length < 6) return toast('6 caractères minimum.', 'error');
    btn.disabled = true; btn.textContent = 'Connexion à l’Upside Down...';
    try {
      if (state.user) await backend.signOut();
      if (firstTime) {
        try { await backend.signUp(email, pin); } catch (err) {
          if (err.code === 'auth/email-already-in-use') await backend.signIn(email, pin); else throw err;
        }
        btn.textContent = 'Fabrication de ta clé secrète...';
        await claimAccount(pid, pin);
      } else {
        await backend.signIn(email, pin);
        const fresh = await backend.get(`participants/${pid}`);
        if (fresh.uid !== backend.user().uid) throw new Error('Ce lien a été réinitialisé. Demande ton nouveau lien à l’organisateur.');
      }
      const login = await ensureLogin(pid, k, p).catch(() => null);
      localStorage.setItem(PLAYER_KEY, JSON.stringify({ pid, k, login }));
      await loadSession();
      if (firstTime && login) await modal({ title: 'Ton identifiant', body: `<p>La prochaine fois, plus besoin du lien : sur la page d’accueil, entre <b>${esc(login)}</b> et ton code secret.</p>`, confirm: 'Compris !', cancel: null }).catch(() => {});
      toast(firstTime ? 'Bienvenue à Hawkins !' : 'Connecté', 'ok');
      sfx('success');
      location.hash = firstTime && state.config.game.act1 ? '#/portail' : '#/';
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false; btn.textContent = firstTime ? 'Ouvrir le portail' : 'Entrer';
    }
  });
}

// ---------- Listes d'envies ----------
function wishCard(w, editable, extra = '') {
  const img = safeImg(w.image);
  const url = safeUrl(w.url);
  return `
    <article class="wish card" data-id="${esc(w.id)}">
      <div class="wish-img">${img ? `<img src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span>🎁</span>'}</div>
      <div class="wish-body">
        <b>${esc(w.title)}</b>
        ${w.price ? `<span class="price">${esc(w.price)} €</span>` : ''}${itemQty(w) > 1 ? ` <span class="qty-tag">×${itemQty(w)} · ${itemQty(w)} personnes peuvent l’offrir</span>` : ''}
        ${w.note ? `<p class="small wish-note">💬 ${esc(w.note).replace(/\n/g, '<br>')}</p>` : ''}
        <div class="row">
          ${url ? `<a class="btn small" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Voir le lien ↗</a>` : ''}
          ${editable ? '<button class="btn small ghost w-edit">Modifier</button><button class="btn small ghost w-del">Supprimer</button>' : ''}
        </div>${extra}
      </div>
    </article>`;
}
function sortWishes(ws) { return ws.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || '')); }

// Sous-navigation de l'onglet « Listes ».
const LIST_ICONS = { big: '🎁', mini: '🍬', theirs: '🎯', minis: '👥' };
function listsNav(cur) {
  const { event } = state.config;
  const p = state.me.participant;
  const people = state.people || [];
  const hasOut = people.some((x) => outOfDraw(x) && x.id !== state.me.pid);
  const items = isKid(p) ? [] : isGuest(p)
    ? [['mini', '#/mini', 'Ma liste'], ...(event.miniEnabled || hasOut ? [['minis', '#/minis', 'Mini-listes']] : [])]
    : [['big', '#/liste', 'Ma liste'], ...(event.miniEnabled ? [['mini', '#/mini', 'Ma mini-liste']] : []), ['theirs', '#/sa-liste', 'Sa liste'], ...(event.miniEnabled || hasOut ? [['minis', '#/minis', 'Mini-listes']] : [])];
  if (items.length < 2) return '';
  return `<nav class="pills lnav" style="--n:${items.length}" aria-label="Listes">${items.map(([k, h, l]) => `<a href="${h}" class="${k === cur ? 'active' : ''}" ${k === cur ? 'aria-current="page"' : ''}><span aria-hidden="true">${LIST_ICONS[k]}</span>${l}</a>`).join('')}</nav>`;
}
async function pageMyList(kind = 'big') {
  const { event } = state.config;
  const kid = outOfDraw(state.me.participant);
  if (kid && kind !== 'mini') { location.hash = '#/mini'; return; }
  const mini = kind === 'mini';
  if (mini && !event.miniEnabled && !kid) { location.hash = '#/liste'; return; }
  const base = mini ? `minilists/${state.me.pid}/items` : (state.me.listId ? `wishlists/${state.me.listId}/wishes` : null);
  if (!base) throw new Error('Ta liste n’est pas encore prête. Demande à l’organisateur de vérifier ton invitation.');
  const wishes = sortWishes(await backend.list(base));
  view().innerHTML = shell(`
    ${listsNav(kind)}
    <p class="lead">${kid ? 'Ta liste de cadeaux. <b>Tout le monde peut la voir</b> : ajoute plein d’idées (avec un lien ou une photo si tu peux) !' : mini
      ? `Des petits plaisirs à <b>${esc(event.miniBudget)} € maximum</b>. Elle est <b>facultative</b> : elle sert si quelqu’un veut te faire un autre p’tit cadeau, en plus de ton Secret Santa. Tout le monde peut la voir.`
      : `Le gros cadeau (budget : <b>${esc(event.budget)} €</b>). Seul ton Secret Santa pourra voir cette liste.`}</p>
    <button class="btn primary" id="add">+ Ajouter ${kid ? 'une idée' : mini ? 'un mini-cadeau' : 'une envie'}</button>
    <div class="wishes">${wishes.map((w) => wishCard(w, true)).join('') || `<p class="muted">${mini ? 'Ta mini-liste est vide. Pense à plusieurs petites idées : chacun en choisira une !' : 'Ta liste est vide pour l’instant.'}</p>`}</div>
    ${(() => {
      const note = (state.me.participant.profile || {})[mini ? 'miniNote' : 'santaNote'] || '';
      const who = mini ? 'tout le monde' : 'ton Secret Santa';
      return `<section class="my-note">
        ${note ? `<div class="postit"><small>📝 Ton mot pour ${who}</small><p>${esc(note).replace(/\n/g, '<br>')}</p></div>` : ''}
        <details class="note-edit"><summary>${note ? '✏️ Modifier ce mot' : `📝 Laisser un mot pour ${who}`}</summary>
          <form id="list-note" class="stack">
            <small class="muted">${mini ? 'Directives, allergies, goûts... Tout le monde le verra.' : 'Directives, précisions, taille... Seul ton Secret Santa le verra.'}</small>
            <textarea name="note" rows="3" maxlength="300" placeholder="${mini ? 'Ex. : pas de chocolat au lait, je suis plutôt salé !' : 'Ex. : n’importe quelle idée de la liste me fera plaisir, la n°1 est ma préférée.'}">${esc(note)}</textarea>
            <button class="btn small primary">Enregistrer le mot</button>
          </form></details></section>`;
    })()}`, { title: kid ? 'Ma liste de cadeaux' : mini ? 'Ma mini-liste' : 'Ma liste d’envies' });
  const opts = mini && !kid ? { max: Number(event.miniBudget) || 20 } : {};
  $('#add').addEventListener('click', () => wishForm(base, {}, opts));
  $('#list-note').addEventListener('submit', async (e) => {
    e.preventDefault();
    const profile = { ...(state.me.participant.profile || {}), [mini ? 'miniNote' : 'santaNote']: e.target.note.value.trim().slice(0, 300) };
    try { await backend.update(`participants/${state.me.pid}`, { profile }); state.me.participant.profile = profile; sfx('success'); toast('Mot enregistré !', 'ok'); render(); }
    catch (err) { toast(err.message, 'error'); }
  });
  document.querySelectorAll('.w-edit').forEach((b) => b.addEventListener('click', () => {
    const id = b.closest('.wish').dataset.id;
    wishForm(base, wishes.find((w) => w.id === id), opts);
  }));
  document.querySelectorAll('.w-del').forEach((b) => b.addEventListener('click', async () => {
    const id = b.closest('.wish').dataset.id;
    if (await modal({ title: 'Supprimer cette envie ?', confirm: 'Supprimer', danger: true })) {
      await backend.del(`${base}/${id}`);
      render();
    }
  }));
}

// ---------- Mini-cadeaux : un petit cadeau pour tout le monde ----------
const boughtKey = () => `hk-bought-${DEMO ? 'demo-' : ''}${state.me.pid}`;
const boughtItemsKey = () => `hk-bought-items-${DEMO ? 'demo-' : ''}${state.me.pid}`;
function myTakesHtml(mine, boughtItems) {
  if (!mine.length) return '';
  const n = mine.filter((m) => boughtItems.includes(m.key)).length;
  const rows = mine.map(({ p, c, w, key }) => {
    const ok = boughtItems.includes(key);
    const img = w && safeImg(w.image);
    const url = w && safeUrl(w.url);
    return `<li class="take ${ok ? 'done' : ''}">
      <div class="take-img">${img ? `<img src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span>🎁</span>'}</div>
      <div class="take-body">
        <b>${w ? esc(w.title) : 'Idée retirée de la liste'}</b>
        <small>pour ${esc(p.firstName)}${w?.price ? ` · ${esc(w.price)} €` : ''}</small>
        <div class="take-acts">
          ${url ? `<a class="linklike" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Lien ↗</a>` : ''}
          ${w ? `<button type="button" class="linklike take-go" data-pid="${esc(p.id)}" data-wid="${esc(w.id)}">Voir dans sa liste</button>` : ''}
          <button type="button" class="linklike unclaim-btn" data-owner="${esc(p.id)}" data-iid="${esc(c.id)}">annuler</button>
        </div>
      </div>
      <label class="take-check"><input type="checkbox" data-key="${esc(key)}" ${ok ? 'checked' : ''}><span>Acheté</span></label>
    </li>`;
  }).join('');
  return `<div class="card my-takes">
    <h2>🎁 Mes prises <span class="claim-n">${n}/${mine.length} acheté${n > 1 ? 's' : ''}</span></h2>
    <p class="small muted">Ce que tu as choisi d’offrir. Toi seul vois cette liste.</p>
    <ul class="takes">${rows}</ul>
  </div>`;
}
async function pageMinis() {
  const { event } = state.config;
  const all = await backend.list('participants');
  state.people = all;
  const kids = all.filter((p) => p.firstName && outOfDraw(p) && p.id !== state.me.pid);
  if (!event.miniEnabled && !kids.length) { location.hash = '#/'; return; }
  const rv = revealState(state.config, all, state.me.pid);
  const open = event.miniEnabled && rv.open && !!(await drawStatus());
  // Les listes des enfants sont visibles tout de suite ; les mini-listes des adultes se dévoilent avec le tirage.
  const people = all.filter((p) => p.firstName && p.id !== state.me.pid && (open || outOfDraw(p)))
    .sort((a, b) => (outOfDraw(b) - outOfDraw(a)) || a.firstName.localeCompare(b.firstName));
  // « Je m'en occupe » : visible par les autres, jamais par la personne qui reçoit. Tout est chargé en parallèle.
  const [lists, claims] = await Promise.all([
    Promise.all(people.map((p) => backend.list(`minilists/${p.id}/items`).then(sortWishes).catch(() => []))),
    Promise.all(people.map((p) => backend.list(`claims/${p.id}/items`).catch(() => []))),
  ]);
  const claimBar = (owner, w, i) => claimBarFor(claims[i], owner, w);
  let bought = [];
  try { bought = JSON.parse(localStorage.getItem(boughtKey()) || '[]'); } catch { /* rien */ }
  let boughtItems = [];
  try { boughtItems = JSON.parse(localStorage.getItem(boughtItemsKey()) || '[]'); } catch { /* rien */ }
  // « Mes prises » : les idées que J'AI prises dans les mini-listes des autres (visible par moi seul).
  const mine = [];
  people.forEach((p, i) => claims[i].filter((c) => c.by === state.me.pid).forEach((c) => {
    const w = lists[i].find((x) => x.id === c.id || c.id.startsWith(`${x.id}__`));
    mine.push({ p, c, w, key: `${p.id}/${c.id}` });
  }));
  const done = people.filter((p) => bought.includes(p.id)).length;
  const secret = event.miniEnabled && !open ? `<div class="card center"><h2>🍬 Encore secret...</h2><p>Les mini-listes des adultes se dévoilent <b>au moment de la révélation du tirage</b>${rv.at ? `, le <b>${esc(formatDate(rv.at.toISOString()))}</b>` : ''}.</p>${isKid(state.me.participant) ? '' : isGuest(state.me.participant) ? '<p>En attendant, remplis ta liste !</p><a class="btn primary" href="#/mini">Ma liste</a>' : '<p>En attendant, remplis la tienne !</p><a class="btn primary" href="#/mini">Ma mini-liste</a>'}</div>` : '';
  view().innerHTML = shell(`
    ${listsNav('minis')}
    ${open ? `<p class="lead"><b>Facultatif</b> : si tu veux faire un autre p’tit cadeau (${esc(event.miniBudget)} € max) à quelqu’un d’autre que ton protégé, pioche une idée dans sa mini-liste. Tu peux cocher ceux pour qui c’est fait : toi seul vois ces cases.</p>` : ''}
    ${kids.length ? `<p class="lead">${kids.length > 1 ? `${esc(kids.map((k) => k.firstName).join(', '))} ne participent pas au tirage, mais leurs listes sont visibles` : `${esc(kids[0].firstName)} ne participe pas au tirage, mais sa liste est visible`} par tout le monde dès maintenant.</p>` : ''}
    ${myTakesHtml(mine, boughtItems)}
    ${people.length ? `<div class="card progress-mini"><b>${done} / ${people.length}</b> cadeaux trouvés<div class="bar"><i style="width:${(done / people.length) * 100}%"></i></div></div>` : ''}
    ${people.map((p, i) => `
      <details class="card mini-person ${bought.includes(p.id) ? 'bought' : ''}">
        <summary>${avatarHtml(p, 40)}<span class="mp-name"><b>${esc(fullName(p))} ${wornHtml(p)}</b><small>${isKid(p) ? 'Junior · ' : isGuest(p) ? 'Invité · ' : ''}${lists[i].length} idée${lists[i].length > 1 ? 's' : ''}</small></span>
          <label class="check" onclick="event.stopPropagation()"><input type="checkbox" data-pid="${esc(p.id)}" ${bought.includes(p.id) ? 'checked' : ''}><span>Acheté</span></label></summary>
        <a class="see-profile" href="#/joueur/${esc(p.id)}">👤 Voir le profil de ${esc(p.firstName)} ›</a>
        ${listNoteHtml(p.profile?.miniNote)}
        ${profileFacts(p)}
        <div class="wishes">${lists[i].map((w) => wishCard(w, false, claimBar(p.id, w, i))).join('') || `<p class="muted">${esc(p.firstName)} n’a encore rien mis dans sa liste.</p>`}</div>
      </details>`).join('')}
    ${secret}
    ${!people.length && !secret ? '<p class="muted">Personne d’autre pour l’instant.</p>' : ''}`, { title: open || !kids.length ? 'Les mini-cadeaux' : 'Les listes hors tirage' });
  const keepOpen = () => [...document.querySelectorAll('details.mini-person[open]')].map((d) => d.querySelector('.check input')?.dataset.pid);
  const reopen = (ids) => document.querySelectorAll('details.mini-person').forEach((d) => { if (ids.includes(d.querySelector('.check input')?.dataset.pid)) d.open = true; });
  bindClaims(async () => { const o = keepOpen(); await render(); reopen(o); });
  document.querySelectorAll('.take-check input').forEach((c) => c.addEventListener('change', () => {
    const set = new Set(boughtItems);
    if (c.checked) set.add(c.dataset.key); else set.delete(c.dataset.key);
    localStorage.setItem(boughtItemsKey(), JSON.stringify([...set]));
    // Tout ce que j'ai pris pour cette personne est acheté : elle est cochée « Acheté » aussi.
    const owner = c.dataset.key.split('/')[0];
    if (c.checked && mine.filter((m) => m.p.id === owner).every((m) => set.has(m.key)) && !bought.includes(owner)) {
      localStorage.setItem(boughtKey(), JSON.stringify([...bought, owner]));
    }
    sfx(c.checked ? 'success' : 'click');
    const o = keepOpen(); render().then(() => reopen(o));
  }));
  document.querySelectorAll('.take-go').forEach((a) => a.addEventListener('click', () => {
    const d = [...document.querySelectorAll('details.mini-person')].find((x) => x.querySelector('.check input')?.dataset.pid === a.dataset.pid);
    if (!d) return;
    d.open = true;
    const card = d.querySelector(`.wish[data-id="${CSS.escape(a.dataset.wid || '')}"]`) || d;
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    card.classList.add('flash'); setTimeout(() => card.classList.remove('flash'), 1600);
  }));
  document.querySelectorAll('.check input').forEach((c) => c.addEventListener('change', () => {
    const set = new Set(bought);
    if (c.checked) set.add(c.dataset.pid); else set.delete(c.dataset.pid);
    bought = [...set];
    localStorage.setItem(boughtKey(), JSON.stringify(bought));
    sfx(c.checked ? 'success' : 'click');
    render();
  }));
}

// Ajoute « https:// » quand on colle un lien sans.
function fixUrl(v) {
  const t = String(v || '').trim();
  if (!t || /^data:/i.test(t)) return t;
  if (/^https?:\/\//i.test(t)) return t;
  if (/^\/\//.test(t)) return 'https:' + t;
  return /^[\w-]+(\.[\w-]+)+/.test(t) ? 'https://' + t : t;
}
// Aperçu d'un lien (titre, image) via un service public compatible navigateur.
async function fetchPreview(url) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9000);
    const r = await fetch(`https://api.microlink.io/?url=${encodeURIComponent(url)}`, { signal: ctrl.signal });
    clearTimeout(timer);
    const j = await r.json();
    if (j.status !== 'success' || !j.data) return null;
    const d = j.data;
    const image = safeUrl(d.image?.url || d.logo?.url || '');
    const title = (d.title || '').replace(/\s+/g, ' ').trim();
    const m = /(\d+[.,]\d{2})\s?€|€\s?(\d+[.,]\d{2})/.exec(`${d.description || ''} ${title}`);
    return { title, image, price: m ? (m[1] || m[2]).replace('.', ',') : '' };
  } catch { return null; }
}

function wishForm(base, w = {}, { max = null } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `
    <form class="modal card stack" id="wf">
      <h3>${w.id ? 'Modifier' : 'Nouvelle envie'}</h3>
      <label class="field"><span>Lien du produit</span><input name="url" inputmode="url" autocomplete="off" value="${esc(w.url || '')}" placeholder="Colle le lien : on récupère le titre et l’image"></label>
      <p class="small muted" id="fetch-status"></p>
      <label class="field"><span>Titre *</span><input name="title" required maxlength="120" value="${esc(w.title || '')}" placeholder="Ex : Casque audio rétro"></label>
      <label class="field"><span>${max ? `Prix (€, ${max} € maximum) *` : 'Prix indicatif (€)'}</span><input name="price" inputmode="decimal" maxlength="12" value="${esc(w.price || '')}" ${max ? 'required' : ''}></label>
      ${base.startsWith('minilists/') ? `<label class="field"><span>Combien de personnes peuvent l’offrir ?</span><select name="qty">${[1, 2, 3, 4, 5, 6, 8, 10].map((n) => `<option value="${n}" ${itemQty(w) === n ? 'selected' : ''}>${n === 1 ? '1 seule personne' : `${n} personnes (ex : carte cadeau)`}</option>`).join('')}</select></label>` : ''}
      <label class="field"><span>💬 Commentaire / directives</span><textarea name="note" rows="3" maxlength="500" placeholder="Taille, couleur, où l’acheter, alternative si épuisé...">${esc(w.note || '')}</textarea></label>
      <div class="field"><span>Image</span>
        <div class="img-pick">
          <div class="wish-img" id="prev">${safeImg(w.image) ? `<img src="${esc(safeImg(w.image))}" alt="">` : '<span>🎁</span>'}</div>
          <div class="stack">
            <label class="btn small">📷 Choisir une photo<input type="file" accept="image/*" id="file" hidden></label>
            <input name="imageUrl" inputmode="url" aria-label="Adresse d’une image" placeholder="...ou colle l’adresse d’une image" value="${esc(w.image && !w.image.startsWith('data:') ? w.image : '')}">
          </div>
        </div>
      </div>
      <div class="row end"><button type="button" class="btn ghost" id="wcancel">Annuler</button><button class="btn primary" type="submit">Enregistrer</button></div>
    </form>`;
  document.body.append(wrap);
  let image = w.image || '';
  const prev = $('#prev', wrap);
  const showPrev = (src) => { prev.innerHTML = safeImg(src) ? `<img src="${esc(safeImg(src))}" alt="">` : '<span>🎁</span>'; };
  $('#file', wrap).addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { image = await resizeImage(f); showPrev(image); $('[name=imageUrl]', wrap).value = ''; } catch (err) { toast(err.message, 'error'); }
  });
  $('[name=imageUrl]', wrap).addEventListener('input', (e) => { image = fixUrl(e.target.value); showPrev(image); });
  // Lien : ajoute https:// tout seul, puis récupère titre et image automatiquement.
  const urlInput = $('[name=url]', wrap);
  const status = $('#fetch-status', wrap);
  let lastFetched = '';
  const onUrl = async () => {
    const u = fixUrl(urlInput.value);
    if (u !== urlInput.value.trim()) urlInput.value = u;
    if (!safeUrl(u) || u === lastFetched) return;
    lastFetched = u;
    status.textContent = '🔍 Recherche du titre et de l’image...';
    const info = await fetchPreview(u);
    if (!info) { status.textContent = 'Pas pu récupérer les infos automatiquement : ajoute le titre et l’image à la main.'; return; }
    const got = [];
    if (info.title && !$('[name=title]', wrap).value.trim()) { $('[name=title]', wrap).value = info.title.slice(0, 120); got.push('titre'); }
    if (info.image && !image) { image = info.image; showPrev(image); $('[name=imageUrl]', wrap).value = info.image; got.push('image'); }
    if (info.price && !$('[name=price]', wrap).value.trim()) { $('[name=price]', wrap).value = info.price; got.push('prix'); }
    status.textContent = got.length ? `✓ Récupéré : ${got.join(', ')}. Tu peux modifier si besoin.` : 'Lien vérifié.';
  };
  urlInput.addEventListener('change', onUrl);
  urlInput.addEventListener('blur', onUrl);
  urlInput.addEventListener('paste', () => setTimeout(onUrl, 50));
  $('#wcancel', wrap).addEventListener('click', () => wrap.remove());
  $('#wf', wrap).addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const url = fixUrl(f.url.value);
    if (url && !safeUrl(url)) return toast('Ce lien ne semble pas valide.', 'error');
    if (max) {
      const price = Number(f.price.value.replace(',', '.').replace(/[^0-9.]/g, ''));
      if (!price) return toast('Indique le prix.', 'error');
      if (price > max) return toast(`Trop cher pour la mini-liste : ${max} € maximum.`, 'error');
    }
    const data = {
      title: f.title.value.trim(), url, price: f.price.value.trim(), note: f.note.value.trim(),
      image: safeImg(image) ? image : '', createdAt: w.createdAt || new Date().toISOString(),
    };
    if (f.qty) data.qty = Number(f.qty.value) || 1;
    try {
      await backend.set(`${base}/${w.id || newId()}`, data);
      wrap.remove(); toast('Enregistré', 'ok'); render();
    } catch (err) { toast(err.message, 'error'); }
  });
}

async function pageTheirList() {
  if (outOfDraw(state.me.participant)) { view().innerHTML = shell(`<div class="card center"><h2>${isKid(state.me.participant) ? '🧒 Agent junior' : '🎟️ Invité du Club'}</h2><p>Toi, tu ne participes pas au tirage des cadeaux : tu es là pour <b>résoudre les énigmes</b> et gagner des points ! Et tout le monde peut voir ta liste de cadeaux.</p><a class="btn primary" href="#/enigmes">Aux énigmes</a></div>`, { title: 'Le Tirage' }); return; }
  const r = cachedReveal(state.me.pid);
  if (!r) {
    const draw = await drawStatus();
    const people = await backend.list('participants');
    const rv = revealState(state.config, people, state.me.pid);
    const nv = nameState(state.config, people, state.me.pid);
    const open = rv.open;
    view().innerHTML = shell(`${listsNav('theirs')}<div class="card center"><h2>🔒 Liste secrète</h2>
      <p>${draw && open ? 'C’est le moment ! Ouvre ton dossier de tirage avec ton code secret : tu verras ensuite ici la liste de la personne que tu dois gâter.' : !draw ? 'Le tirage n’a pas encore eu lieu. Tu découvriras ici la liste d’envies de la personne que tu dois gâter.' : `Le tirage est fait ! Sa liste se dévoilera ${rv.at ? `le <b>${esc(formatDate(rv.at.toISOString()))}</b>, ` : ''}quand tout le groupe aura résolu les chapitres 1 à 3.`}</p>
      ${draw && open ? '<a class="btn primary" href="#/tirage">Ouvrir mon tirage</a>' : '<a class="btn" href="#/enigmes">Aux chapitres</a>'}</div>
      ${howItWorksHtml({ draw, rv, nv })}`, { title: 'Sa liste' });
    return;
  }
  const nv = await namesInfo();
  const to = nv.open ? await backend.get(`participants/${r.to}`) : null;
  const wishes = r.lid ? sortWishes(await backend.list(`wishlists/${r.lid}/wishes`)) : [];
  r.profile = to || await backend.get(`participants/${r.to}`).catch(() => null);
  view().innerHTML = shell(`
    ${listsNav('theirs')}
    <section class="card mission">
      <p class="eyebrow">🎯 Ta mission secrète</p>
      <div class="mission-who">${nv.open ? `<span class="mission-ic">🎁</span><b>${esc(to ? fullName(to) : '???')}</b>` : '<span class="mission-ic">🕵️</span><b>Une personne mystère</b>'}</div>
      <div class="mission-facts">
        <div><small>💶 Budget</small><b>${esc(state.config.event.budget)} €</b></div>
        <div><small>🔓 Son prénom</small><b>${nv.open ? 'Dévoilé !' : nv.at ? esc(formatDate(nv.at.toISOString()).replace(/^(\S+) /, (m, w) => w.slice(0, 3) + '. ')) : 'Plus tard'}</b>${nv.open ? '' : `<em>${nv.finished}/${nv.total} ont fini les chapitres 4 à 6</em>`}</div>
      </div>
      <div class="mission-act"><a class="btn primary" href="#/tchat?c=protege">📻 Lui écrire (anonyme)</a><a class="btn" href="#/symbole">✏️ Mon symbole</a></div>
    </section>
    ${listNoteHtml(r.profile?.profile?.santaNote, '📝 Son mot pour toi')}
    ${(() => { const f = profileFacts(r.profile); return f ? `<div class="card"><p class="eyebrow">Ses tailles et ses goûts</p>${f}</div>` : ''; })()}
    <h3 class="section">🎁 Ses envies${wishes.length ? ` <small class="muted">(${wishes.length})</small>` : ''}</h3>
    <div class="wishes">${wishes.map((w) => wishCard(w, false)).join('') || `<div class="card empty-wish"><span>📭</span><p><b>Sa liste est encore vide.</b><br>Repasse plus tard, ou demande-lui une idée dans le talkie : tes messages restent anonymes.</p><a class="btn small" href="#/tchat?c=protege">💬 Lui demander</a></div>`}</div>
    ${howItWorksHtml({ draw: true, rv: { open: true }, nv, unlocked: true, open: !nv.open })}`, { title: 'Sa liste d’envies' });
}

async function pageDossier() {
  if (state.me) await recoverRewards(state.me);
  const story = await loadStory();
  const rewards = localRewards(state.me.pid);
  const entries = story.steps.map((s) => ({ id: s.id, r: rewards[s.id] }));
  view().innerHTML = shell(`
    <article class="card doc"><p class="eyebrow">Déclassifié</p><h3>${esc(PROLOGUE.title)}</h3><p>${PROLOGUE.text}</p></article>
    ${entries.map(({ r }, i) => r ? `<article class="card doc"><p class="eyebrow">Déclassifié</p><h3>${esc(r.title || `Dossier ${String(i + 1).padStart(2, '0')}`)}</h3><p>${r.text}</p></article>`
      : `<article class="card doc classified"><p class="eyebrow">Classifié</p><h3>Dossier ${String(i + 1).padStart(2, '0')}</h3><p class="redacted">████ ███████ ██ ████████ ███ ██████ ████ ██████████ ██ ███</p></article>`).join('')}
    ${state.me.participant.progress?.finale ? `<article class="card doc"><p class="eyebrow">Épilogue</p><p>${EPILOGUE}</p></article>` : ''}`, { title: 'Le Dossier Hawkins' });
}

// ---------- Énigmes ----------
const LEGEND_HELP = `<details class="legend-help"><summary>❓ Comment ça marche ?</summary>
  <ol class="lg-how">
    <li><span>🎁</span><p>Le soir de la fête, chaque cadeau porte <b>un symbole</b> et <b>une lettre</b>.</p></li>
    <li><span>🔢</span><p>Ta légende dit <b>où va la lettre</b> : la lettre du cadeau <b>❄</b> va en case <b>1</b>.</p></li>
    <li><span>💡</span><p>Toutes les lettres à leur place forment le <b>mot final</b>, qui déclenche la grande révélation.</p></li>
  </ol>
  <p class="lg-tip">Tu gagnes un symbole de plus au fil des chapitres, dès le 1er. Les cases se remplissent dans le désordre et chacun n’a pas les mêmes : à la fête, mettez vos légendes en commun !</p>
</details>`;
function legendTable(map, highlight = null) {
  const rows = [...map.entries()].sort((a, b) => a[0] - b[0]);
  if (!rows.length) return '<p class="muted">Aucune page de légende pour l’instant.</p>';
  return `<div class="legend">${rows.map(([pos, sym]) => `<div class="legend-item ${highlight === sym ? 'hl' : ''}"><span class="glyph">${esc(SYMBOLS[sym]?.glyph || '?')}</span><span>${esc(SYMBOLS[sym]?.name || sym)}</span><b>${pos}</b></div>`).join('')}</div>`;
}
// « Ta légende » : les 15 places du mot final, celles qu'on n'a pas encore en « ? ».
const LEGEND_SLOTS = 15;
function legendBoard(map, at = 0, slots = LEGEND_SLOTS) {
  const have = [...map.keys()].filter((k) => k <= slots).length;
  const tiles = Array.from({ length: slots }, (_, i) => {
    const sym = map.get(i + 1);
    const s = sym && SYMBOLS[sym];
    return s ? `<div class="lg-tile"><b>${i + 1}</b><span class="lg-glyph">${esc(s.glyph)}</span><small>${esc(s.name.replace('Note de musique', 'Note'))}</small></div>`
      : `<div class="lg-tile off"><b>${i + 1}</b><span class="lg-glyph">?</span><small>à trouver</small></div>`;
  }).join('');
  const pct = Math.round((have / slots) * 100);
  const sub = have >= slots ? (slots < LEGEND_SLOTS ? `✅ Complète pour votre mot de ${slots} lettres !` : '✅ Légende complète !')
    : at ? `🔦 Prochain symbole à ton ${ordinal(at)} chapitre résolu` : '';
  return `<div class="lg-head"><span><b>${have}</b> / ${slots} symboles</span><small>${sub}</small></div>
    <div class="lg-bar"><i style="width:${pct}%"></i></div>
    <div class="lg-grid">${tiles}</div>`;
}
const ordinal = (n) => (n === 1 ? '1er' : `${n}e`);
function myLegendCard(fin = null) {
  const slots = Math.min(LEGEND_SLOTS, Number(fin?.length) || LEGEND_SLOTS);
  const full = state.config.game.legendFull;
  const lp = legendProgress(state.me.participant, state.me.pid, slots);
  return `<div class="card legend-card">${legendBoard(full ? fullLegend() : lp.map, full ? 0 : lp.at, slots)}${LEGEND_HELP}</div>`;
}
function rewardHtml(r) {
  return `<div class="reward card glow">${r.title ? `<p class="eyebrow">${esc(r.title)}</p>` : ''}<p>${r.text}</p></div>`;
}

// Historique des énigmes résolues par le joueur (date, points, joker).
async function historyHtml(story, allBonus) {
  const p = state.me.participant;
  const prog = p.progress || {};
  const jokers = new Set(p.jokers || []);
  let lines = [];
  try { lines = scoreBoard(await backend.list('participants'), state.config).get(state.me.pid)?.lines || []; } catch { /* sans points */ }
  const ptsOf = (k) => lines.filter((l) => l[2] === k).reduce((n, l) => n + l[1], 0);
  const title = (k) => {
    const st = story.steps.find((x) => x.id === k);
    if (st) return st.title;
    const b = allBonus.find((x) => x.id === k);
    return b ? `🎲 ${String(b.title || '').replace(/^🎲\s*/u, '')}` : null;
  };
  const items = Object.entries(prog)
    .filter(([k, v]) => typeof v === 'string' && (k.startsWith('act') || ALL_CHAPTERS.includes(k) || k.startsWith('b_')) && title(k))
    .sort((a, b) => String(b[1]).localeCompare(String(a[1])));
  if (!items.length) return `<h3 class="section">📜 Mon historique</h3><div class="card"><p class="muted">Aucune énigme résolue pour l’instant. À toi de jouer !</p></div>`;
  const total = items.reduce((n, [k]) => n + ptsOf(k), 0);
  const fmt = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };
  return `<h3 class="section">📜 Mon historique <small class="muted">(${items.length} résolue${items.length > 1 ? 's' : ''} · ${total} pts)</small></h3>
    <div class="card history">${(() => {
      const li = ([k, at]) => {
        const pts = ptsOf(k); const open = !k.startsWith('b_') || allBonus.find((b) => b.id === k)?.open;
        const inner = `<span class="h-ico">${jokers.has(k) ? '🃏' : '✅'}</span><span class="h-body"><b>${esc(title(k))}</b><small>${esc(fmt(at))}${jokers.has(k) ? ' · avec un joker' : ''}</small></span><span class="h-pts ${pts < 0 ? 'neg' : ''}">${pts ? `${pts > 0 ? '+' : ''}${pts}` : ''}</span>`;
        return `<li>${open ? `<a href="#/enigme/${esc(k)}">${inner}</a>` : `<div>${inner}</div>`}</li>`;
      };
      const first = items.slice(0, 3), rest = items.slice(3);
      return `<ol>${first.map(li).join('')}</ol>${rest.length ? `<details class="h-more"><summary>Voir tout l’historique (${items.length})</summary><ol>${rest.map(li).join('')}</ol></details>` : ''}`;
    })()}</div>`;
}

// Une ligne de chapitre : « Chapitre III » en petit, le nom en grand, et un état lisible à droite.
function actRow(c, icon, game, progress) {
  const [num, ...rest] = c.title.split(' · ');
  const name = rest.join(' · ');
  const [cls, label] = progress[c.id] ? ['ok', '✓ Résolu'] : game[c.id] ? ['go', 'À jouer ›'] : ['off', '🔒 Fermé'];
  return `<span class="act-n">${icon}</span><span class="act-body">${name ? `<small>${esc(num)}</small>` : ''}<b>${esc(name || c.title)}</b></span>
          <span class="act-tag ${cls}">${label}</span>`;
}
async function pageRiddles() {
  if (state.me) await recoverRewards(state.me);
  const [story, allBonus] = await Promise.all([loadStory(), backend.list('bonus')]);
  const { game } = state.config;
  const progress = state.me.participant.progress || {};
  const bonus = allBonus.filter((b) => b.open);
  const chapters = story.steps.filter((s) => s.kind === 'chapter' && !s.expert);
  const experts = story.steps.filter((s) => s.expert);
  let coopHtml = '';
  if (coopOpen()) { const C = await import('./coop.js'); coopHtml = C.coopListHtml(await backend.list('coop').catch(() => []), progress); }
  view().innerHTML = shell(`
    ${isKid(state.me.participant) ? `<details class="card gains"><summary><span>💡 Ce que rapporte un chapitre</span></summary>
      <ul><li>🔣 Des <b>symboles de légende</b>, gagnés au fil des chapitres : ils serviront à trouver le mot final le soir de la fête</li>
      <li>🏆 <b>+${POINTS.step} points</b> au tableau de Hawkins</li>
      <li>🃏 Bloqué ? Utilise les indices, ou un joker.</li></ul></details>` : isGuest(state.me.participant) ? `<details class="card gains"><summary><span>💡 Ce que rapporte un chapitre</span></summary>
      <ul><li>🔣 Des <b>symboles de légende</b>, gagnés au fil des 9 chapitres : indispensables pour trouver le mot final à la fête</li>
      <li>🏆 Des points : <b>+${POINTS.rank[0]}</b> si tu es le 1er, +${POINTS.rank[1]} le 2e, +${POINTS.rank[2]} le 3e, +${POINTS.step} ensuite. Fonce !</li></ul></details>` : `<details class="card gains"><summary><span>💡 Ce que rapporte un chapitre</span></summary>
      <ul><li>🔣 Des <b>symboles de légende</b>, gagnés au fil des 9 chapitres : indispensables pour trouver le mot final à la fête</li>
      <li>🎁 Chapitres 1 à 3 : ils ouvrent la <b>révélation du tirage</b> (la liste de la personne que tu gâtes)</li>
      <li>🏆 Des points : <b>+${POINTS.rank[0]}</b> si tu es le 1er, +${POINTS.rank[1]} le 2e, +${POINTS.rank[2]} le 3e, +${POINTS.step} ensuite. Fonce !</li>
      <li>🔓 Chapitres 4 à 6 : ils dévoilent le <b>prénom</b> de la personne que tu gâtes</li>
      <li>📖 Chapitres 7 à 9 : la suite de l’histoire, et les derniers symboles de la légende</li></ul></details>`}
    ${chapters.some((c) => game[c.id]) ? '' : '<div class="card center locked-note"><p>🔒 <b>Les chapitres ne sont pas encore ouverts.</b><br>L’organisateur lance la course bientôt : reviens vite, les premiers arrivés gagnent le plus de points ! En attendant, remplis tes listes et ton profil.</p></div>'}
    <h3 class="section">📖 Les chapitres <small class="muted">${chapters.filter((c) => progress[c.id]).length} / ${chapters.length} résolus</small></h3>
    <div class="acts">
      ${chapters.map((c) => `
        <a class="act card ${game[c.id] ? '' : 'locked'} ${progress[c.id] ? 'done' : ''}" href="${game[c.id] ? `#/enigme/${c.id}` : '#/enigmes'}">
          ${actRow(c, '🔦', game, progress)}
        </a>`).join('')}
    </div>
    ${experts.length ? `<h3 class="section">🔥 Niveau expert ${experts.some((c) => game[c.id]) ? '' : '<small class="muted">(bientôt)</small>'}</h3>
    <p class="small muted expert-note">Plus durs, pour les cerveaux. Pas de page de légende, mais plus de points : <b>+${POINTS.expertRank[0]}</b> au 1er, +${POINTS.expertRank[1]}, +${POINTS.expertRank[2]}, puis +${POINTS.expert}.</p>
    <div class="acts expert">
      ${experts.map((c) => `
        <a class="act card ${game[c.id] ? '' : 'locked'} ${progress[c.id] ? 'done' : ''}" href="${game[c.id] ? `#/enigme/${c.id}` : '#/enigmes'}">
          ${actRow(c, '🔥', game, progress)}
        </a>`).join('')}
    </div>` : ''}
    ${coopHtml}
    ${(() => { const todo = bonus.filter((b) => !progress[b.id]); const doneN = bonus.length - todo.length; if (!bonus.length) return '';
      return `<h3 class="section sur-h">Énigmes bonus & surprises${todo.length ? `<b class="pill-n" aria-label="${todo.length} à résoudre">${todo.length}</b>` : ''}</h3>${todo.length ? `<div class="sur-list">${todo.map((b) => `
      <a class="sur-card" href="#/enigme/${esc(b.id)}"><span class="sur-dice">🎲</span><span class="sur-body"><em class="sur-tag">● À RÉSOUDRE</em><b>${esc(b.title.replace(/^🎲\s*/, ''))}</b><small>+${POINTS.bonusRank[0]} pts au 1er · +${POINTS.bonusRank[1]} au 2e · +${POINTS.bonusRank[2]} au 3e</small></span><span class="sur-go">Jouer ›</span><b class="pill-n abs">1</b></a>`).join('')}</div>` : '<p class="muted small">✅ Aucune énigme surprise en attente. La prochaine peut tomber à tout moment !</p>'}${doneN ? `<p class="muted small">${doneN} déjà résolue${doneN > 1 ? 's' : ''} : retrouve-les dans ton historique ci-dessous.</p>` : ''}`; })()}
    ${await historyHtml(story, allBonus)}
    <h3 class="section">🔣 Ta légende</h3>
    ${myLegendCard(await drawStatus().catch(() => null))}`, { title: 'Les énigmes' });
  document.querySelectorAll('.act.locked').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); toast('Ce chapitre n’est pas encore ouvert.'); }));
}

async function pageRiddle(id, { onSolvedHref } = {}) {
  if (state.me) await recoverRewards(state.me);
  const story = await loadStory();
  let base = story.steps.find((s) => s.id === id);
  let salt = story.salt;
  if (!base && id?.startsWith('b_')) {
    const b = await backend.get(`bonus/${id}`);
    const solved = (state.me.participant.progress || {})[id];
    if (b?.kind === 'surprise' && (b.open || solved)) ({ step: base, salt } = await surpriseFor({ ...b, id }, state.me.pid, !!state.me.participant.noST, isKid(state.me.participant)));
    else if (b?.open) { base = { ...b, id, kind: 'bonus', intro: '', hint: '' }; salt = b.salt; }
  }
  if (!base) throw new Error('Énigme introuvable.');
  const kid = isKid(state.me.participant);
  const solo = outOfDraw(state.me.participant); // enfant ou invité : hors tirage
  const actOpen = base.id === 'act2' && revealState(state.config, await backend.list('participants'), state.me.pid).open;
  if (base.kind !== 'bonus' && !state.config.game[base.id] && !actOpen) throw new Error('Ce passage n’est pas encore ouvert.');
  const step = { ...base, ...pickVariant(base, state.me.pid, !!state.me.participant.noST, kid) };
  const cfg = step.game ? JSON.parse(unhide(step.game)) : null;
  const noForm = cfg?.type === 'lock';
  const hints = step.hints || (step.hint ? [step.hint] : []);
  const jokersLeft = jokersRemaining(state.me.participant, state.config.game);
  const solvedReward = localRewards(state.me.pid)[step.id];
  let legendNote = '';
  if (solvedReward && CHAPTERS.includes(step.id) && !state.config.game.legendFull) {
    const fin = await drawStatus().catch(() => null);
    const slots = Math.min(15, Number(fin?.length) || 15);
    const lp = legendProgress(state.me.participant, state.me.pid, slots);
    legendNote = `<a class="card note-clue lg-note" href="#/enigmes"><span>🔣 Ta légende : <b>${lp.count} / ${slots}</b> symboles</span><small>${lp.at ? `Prochain symbole à ton ${ordinal(lp.at)} chapitre résolu` : 'Légende complète !'}</small><b class="lg-note-go">›</b></a>`;
  }
  const gain = solvedReward && (step.kind === 'chapter' || step.kind === 'bonus')
    ? stepGain(await backend.list('participants'), state.config, state.me.pid, step.id) : null;
  view().innerHTML = shell(`
    <a href="${step.kind === 'chapter' || step.kind === 'bonus' ? '#/enigmes' : '#/'}" class="back">‹ Retour</a>
    <section class="riddle card">
      <p class="eyebrow">${step.expert ? '🔥 Niveau expert' : step.kind === 'chapter' ? 'Acte II · Chapitre' : step.kind === 'bonus' ? 'Énigme bonus' : `Acte ${step.act === 1 ? 'I' : 'III'}`}</p>
      <h2>${esc(step.title)}</h2>
      ${step.intro ? `<p class="intro">${step.intro}</p>` : ''}
      <div class="question">${step.kind === 'bonus' ? esc(step.question).replace(/\n/g, '<br>') : step.question}</div>
      ${cfg && !solvedReward ? '<div id="game" class="game"></div>' : ''}
      <div id="answer-zone">
        ${solvedReward ? rewardHtml(solvedReward) + (!solo && (gain || CLUE_CHAPTERS.includes(step.id)) ? `<p class="card note-clue">${CLUE_CHAPTERS.includes(step.id) ? '🎁 Un pas de plus vers la <b>révélation du tirage</b>. ' : ''}${NAME_CHAPTERS.includes(step.id) ? '🔓 Un pas de plus vers le <b>prénom</b> de ton protégé. ' : ''}${gain ? `🏆 <b>${gain[1] > 0 ? '+' : ''}${gain[1]} pts</b> · ${esc(gain[0])}` : ''} <a href="#/">Voir au QG ›</a></p>` : '') : `
        ${noForm ? '' : `<form id="ans" class="row">
          <input name="a" aria-label="Ta réponse" placeholder="Ta réponse" autocomplete="off" autocapitalize="characters" required>
          <button class="btn primary">Valider</button>
        </form>`}
        <div class="helpers">
          ${hints.length ? `<div id="hint-list" class="hint-list"></div><button class="btn small ghost" type="button" id="hint"></button>` : ''}
          ${step.j ? `<button class="btn small joker" type="button" id="joker" ${jokersLeft ? '' : 'disabled'}>🃏 Utiliser un joker (${jokersLeft} restant${jokersLeft > 1 ? 's' : ''})</button>` : step.kind === 'bonus' ? '<p class="small muted joker-note">🃏 Pas de joker sur cette énigme.</p>' : ''}
        </div>`}
      </div>
      ${legendNote}
      ${solvedReward && solo && gain ? `<p class="card note-clue">🏆 <b>+${gain[1]} pts</b> · bravo ! <a href="#/">Voir au QG ›</a></p>` : ''}
      ${solvedReward && onSolvedHref ? `<a class="btn primary big" href="${onSolvedHref}">Continuer</a>` : ''}
    </section>`, { nav: true });
  const hintKey = `hk-hints-${DEMO ? 'demo-' : ''}${state.me.pid}-${step.id}`;
  let shown = Math.min(hints.length, Number(localStorage.getItem(hintKey) || 0));
  const drawHints = () => {
    const list = $('#hint-list'); const btn = $('#hint');
    if (!list) return;
    list.innerHTML = hints.slice(0, shown).map((h, i) => `<p class="hint"><b>💡 Indice ${i + 1}</b> ${esc(h)}</p>`).join('');
    if (shown >= hints.length) btn.hidden = true;
    else btn.textContent = shown ? `💡 Indice suivant (${shown + 1}/${hints.length})` : `💡 Besoin d’un indice ? (1/${hints.length})`;
  };
  drawHints();
  $('#hint')?.addEventListener('click', () => { shown++; localStorage.setItem(hintKey, shown); sfx('bulb'); drawHints(); });
  $('#joker')?.addEventListener('click', async () => {
    if (!await modal({ title: 'Utiliser un joker ?', body: `<p>Le joker résout ce passage à ta place et te donne sa récompense. Il te reste <b>${jokersLeft}</b> joker${jokersLeft > 1 ? 's' : ''} pour toute la partie.</p>${step.kind === 'bonus' ? `<p class="small muted">Sur une énigme surprise, le joker rapporte <b>+${POINTS.joker} pts</b> (pas de place sur le podium).</p>` : ''}`, confirm: '🃏 Utiliser' })) return;
    try {
      await useJoker(state.me, step, salt);
      toast('Joker utilisé !', 'ok'); sfx('success');
      if (step.id === 'act2' && !kid) { if (location.hash === '#/tirage') render(); else location.hash = '#/tirage'; return; }
      await pageRiddle(id, { onSolvedHref: step.id === 'act1' ? (solo ? '#/mini' : '#/liste') : null });
      bindCommon();
    } catch (err) { toast(err.message, 'error'); }
  });
  let busy = false;
  const submit = async (answer, formEl) => {
    if (busy) return false;
    busy = true;
    try {
      const reward = await solveStep(state.me, step, answer, salt);
      if (!reward) {
        sfx('error');
        if (formEl) { formEl.classList.add('shake'); setTimeout(() => formEl.classList.remove('shake'), 500); }
        toast(noForm ? 'Le cadenas ne bouge pas...' : 'Ce n’est pas ça... les lumières restent éteintes.', 'error');
        return false;
      }
      toast('Bonne réponse !', 'ok');
      sfx('success'); setTimeout(() => sfx('walkie'), 500);
      if (step.id === 'act2' && !kid) { if (location.hash === '#/tirage') render(); else location.hash = '#/tirage'; return true; }
      await pageRiddle(id, { onSolvedHref: step.id === 'act1' ? (solo ? '#/mini' : '#/liste') : null });
      bindCommon();
      typeReveal($('.reward'));
      return true;
    } catch (err) { toast(err.message, 'error'); return false; } finally { busy = false; }
  };
  if (cfg && $('#game')) mountGame($('#game'), cfg, { submit });
  $('#ans')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button');
    btn.disabled = true;
    await submit(e.target.a.value, e.target);
    if (btn.isConnected) btn.disabled = false;
  });
}

// ---------- Acte II : le tirage ----------
function fragmentHtml(r) {
  const sym = r.s === 'joker' ? JOKER : SYMBOLS[r.s];
  return `
    <div class="fragment card glow">
      <p class="eyebrow">Ton fragment secret</p>
      <div class="frag-big"><span class="glyph">${esc(sym.glyph)}</span>${r.l ? `<span class="letter">${esc(r.l)}</span>` : ''}</div>
      <p>Dessine ce <b>symbole (${esc(sym.name)})</b>${r.l ? ` et la <b>lettre ${esc(r.l)}</b>` : ''} bien visibles sur le papier cadeau.</p>
      <p class="muted small">Ne le montre à personne avant la soirée : c’est une pièce du puzzle final.</p>
    </div>`;
}
// Accès direct au symbole + lettre à dessiner sur le paquet (sans afficher le prénom du protégé).
const SYMBOL_HOW = `<div class="card sym-how"><h3>Comment ça marche ?</h3><ol class="lg-how">
  <li><span>✏️</span><p>Dessine ce <b>symbole</b> et cette <b>lettre</b> sur le papier du cadeau que tu offres, bien gros et bien visibles.</p></li>
  <li><span>🤫</span><p>Ne les montre à <b>personne</b> d’ici la fête : chacun a un symbole et une lettre différents.</p></li>
  <li><span>🎄</span><p>À la fête, on pose tous les cadeaux ensemble. Grâce à la <b>légende</b>, on range chaque lettre à sa place (❄ = case 1…) et on trouve le <b>mot final</b>.</p></li>
  <li><span>💡</span><p>On tape le mot sur la guirlande (page <b>La Soirée</b>) : le site dévoile alors <b>qui était le Secret Santa de qui</b>.</p></li>
</ol><a class="btn small" href="#/enigmes">Voir ma légende ›</a></div>`;
async function pageSymbol() {
  if (outOfDraw(state.me.participant)) { location.hash = '#/'; return; }
  const draw = await drawStatus();
  const rv = draw ? revealState(state.config, await backend.list('participants'), state.me.pid) : null;
  const solved = localRewards(state.me.pid).act2 || (state.me.participant.progress || {}).act2;
  if (!draw || !rv.open || !solved) {
    view().innerHTML = shell(`<a href="#/" class="back">‹ QG</a><div class="card center"><h2>Pas encore...</h2><p>Ton symbole pour le paquet apparaîtra ici quand tu auras ouvert ton tirage.</p><a class="btn primary" href="#/tirage">Mon tirage</a></div>${SYMBOL_HOW}`, { title: 'Mon symbole' });
    return;
  }
  const show = (r) => { view().innerHTML = shell(`<a href="#/" class="back">‹ QG</a>${fragmentHtml(r)}${SYMBOL_HOW}`, { title: 'Mon symbole' }); };
  const cached = cachedReveal(state.me.pid);
  if (cached) return show(cached);
  view().innerHTML = shell(`<a href="#/" class="back">‹ QG</a>
    <section class="card narrow center"><h2>Ton symbole pour le paquet</h2><p>Il est chiffré : entre ton code secret pour l’afficher.</p>
      <form id="rv" class="stack"><input type="password" name="pin" aria-label="Ton code secret" placeholder="Ton code secret" required autocomplete="current-password"><button class="btn primary big">Afficher</button></form>
    </section>${SYMBOL_HOW}`, { title: 'Mon symbole' });
  $('#rv').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button'); btn.disabled = true;
    try { show(await revealMine(state.me.pid, e.target.pin.value)); bindCommon(); }
    catch (err) { sfx('error'); toast(err.message, 'error'); btn.disabled = false; }
  });
}
async function pageDraw() {
  if (outOfDraw(state.me.participant)) { view().innerHTML = shell(`<div class="card center"><h2>${isKid(state.me.participant) ? '🧒 Agent junior' : '🎟️ Invité du Club'}</h2><p>Toi, tu ne participes pas au tirage des cadeaux : tu es là pour <b>résoudre les énigmes</b> et gagner des points ! Et tout le monde peut voir ta liste de cadeaux.</p><a class="btn primary" href="#/enigmes">Aux énigmes</a></div>`, { title: 'Le Tirage' }); return; }
  const { game } = state.config;
  const draw = await drawStatus();
  if (!draw) { view().innerHTML = shell('<div class="card center"><h2>Patience...</h2><p>Le tirage n’a pas encore eu lieu. Remplis ta liste en attendant !</p><a class="btn" href="#/liste">Ma liste</a></div>' + howItWorksHtml({ draw: null }), { title: 'Le Tirage' }); return; }
  const rv = revealState(state.config, await backend.list('participants'), state.me.pid);
  if (!rv.open) { view().innerHTML = shell(`<div class="card center"><h2>Le portail est fermé</h2><p>Le tirage est fait ! Il se révélera ${rv.at ? `le <b>${esc(formatDate(rv.at.toISOString()))}</b>` : 'bientôt'}, ${rv.mode === 'solo' ? 'si tu as résolu les 3 premiers chapitres' : 'quand tout le monde aura résolu les 3 premiers chapitres'}.</p><p class="muted">${esc(revealWaitText(rv))}</p><a class="btn" href="#/enigmes">Aux chapitres</a></div>${howItWorksHtml({ draw, rv, nv: nameState(state.config, await backend.list('participants'), state.me.pid) })}`, { title: 'Le Tirage' }); return; }
  const solved = localRewards(state.me.pid).act2 || (state.me.participant.progress || {}).act2;
  if (!solved) return pageRiddle('act2');
  const cached = cachedReveal(state.me.pid);
  if (cached) {
    // Première fois sur cet appareil : on garde l'effet de révélation.
    const seenKey = `hk-seen-reveal-${state.me.pid}`;
    const first = !localStorage.getItem(seenKey);
    localStorage.setItem(seenKey, '1');
    if (first) { sfx('rumble'); sfx('reveal'); }
    return showReveal(cached, first);
  }
  view().innerHTML = shell(`
    <section class="card narrow center">
      <p class="eyebrow">Acte III</p>
      <h2>Qui vas-tu gâter ?</h2>
      <p>Ton tirage est chiffré : seul ton code secret peut l’ouvrir.</p>
      <form id="rv" class="stack">
        <input type="password" name="pin" aria-label="Ton code secret" placeholder="Ton code secret" required autocomplete="current-password">
        <button class="btn primary big">Révéler</button>
      </form>
    </section>`, { title: 'Le Tirage' });
  $('#rv').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button');
    btn.disabled = true; btn.textContent = 'Ouverture du portail...';
    try { const r = await revealMine(state.me.pid, e.target.pin.value); localStorage.setItem(`hk-seen-reveal-${state.me.pid}`, '1'); sfx('rumble'); sfx('reveal'); await showReveal(r, true); bindCommon(); }
    catch (err) { sfx('error'); toast(err.message, 'error'); btn.disabled = false; btn.textContent = 'Révéler'; }
  });
}
async function namesInfo() {
  return nameState(state.config, await backend.list('participants'), state.me.pid);
}
function namesWaitText(nv) {
  return `Son prénom se dévoilera ${nv.at ? `le <b>${esc(formatDate(nv.at.toISOString()))}</b>` : 'plus tard'}, quand tout le groupe aura fini les <b>chapitres 4 à 6</b> (${nv.finished}/${nv.total} prêts).`;
}
async function showReveal(r, animate = false) {
  const nv = await namesInfo();
  const to = nv.open ? await backend.get(`participants/${r.to}`) : null;
  view().innerHTML = shell(`
    <section class="reveal ${animate ? 'animate' : ''}">
      ${nv.open ? `<p class="eyebrow">Tu es le Secret Santa de...</p>
      <h1 class="title big name">${esc(to ? fullName(to) : '???')}</h1>` : `<p class="eyebrow">Ta mission secrète</p>
      <div class="mystery name">🎁 <span>? ? ?</span></div>
      <p>Tu dois gâter une <b>personne mystère</b>. Tu as déjà sa liste d’envies, et tu peux lui écrire anonymement pour en savoir plus.</p>
      <p class="muted">${namesWaitText(nv)}</p>`}
      <a class="btn primary" href="#/sa-liste">Voir sa liste d’envies</a>
      <a class="btn" href="#/tchat?c=protege">📻 Lui écrire (anonyme)</a>
      ${fragmentHtml(r)}
      <p class="muted small center">Cette page se referme quand tu te déconnectes. Tu pourras la rouvrir avec ton code.</p>
    </section>`, { title: '' });
}

// ---------- Acte IV : la soirée ----------
async function pageParty() {
  if (state.me) await recoverRewards(state.me);
  const { event, game } = state.config;
  if (!game.act4) {
    const cd = countdown(event.date);
    view().innerHTML = shell(`
      <div class="card center">
        <h2>Pas encore...</h2>
        <p>Le dernier acte se jouera le soir de la fête, tous ensemble, cadeaux en main.</p>
        ${event.date ? `<p><b>${esc(formatDate(event.date))}</b></p>` : ''}${cd ? `<div class="countdown">${esc(cd)}</div>` : ''}
        <p class="muted small">D’ici là : résous les chapitres pour récupérer la légende, et n’oublie pas ton fragment sur le papier cadeau.</p>
      </div>`, { title: 'La Soirée' });
    return;
  }
  const final = await drawStatus();
  view().innerHTML = shell(`
    <section class="card">
      <p class="eyebrow">Acte IV</p>
      <h2>Les lumières de Hawkins</h2>
      <ol class="steps">
        <li>Rassemblez <b>tous les cadeaux</b> au même endroit, sans les ouvrir.</li>
        <li>Sur chaque paquet : un <b>symbole</b> et une <b>lettre</b>.</li>
        <li>La <b>légende</b> donne la place de chaque symbole dans le mot final${final ? ` (<b>${final.length} lettres</b>)` : ''}. Il vous manque des symboles ? Mettez vos légendes en commun !</li>
        <li>Tapez le mot sur la guirlande pour déclencher la révélation.</li>
      </ol>
    </section>
    <h3 class="section">Ta légende</h3>
    ${myLegendCard(final)}
    <h3 class="section">La guirlande</h3>
    <div id="wall"></div>
    <div class="row center"><button class="btn primary big" id="go">Allumer !</button></div>`, { title: 'La Soirée' });
  const wall = lightsWall($('#wall'), { typing: true, max: 16 });
  $('#go').addEventListener('click', async () => {
    const word = wall.value;
    if (!word) return toast('Touche les lettres de la guirlande pour écrire le mot.', 'error');
    try {
      const res = await tryFinal(word);
      if (!res) { sfx('error'); toast('Rien ne se passe... ce n’est pas le bon mot.', 'error'); wall.clear(); return; }
      const p = await backend.get(`participants/${state.me.pid}`);
      if (!(p.progress || {}).finale) await backend.update(`participants/${state.me.pid}`, { progress: { ...(p.progress || {}), finale: nowIso() } });
      await wall.spell(res.word, { on: 500, off: 150 });
      sfx('reveal');
      finale(res);
    } catch (err) { toast(err.message, 'error'); }
  });
}
function finale(res) {
  const msg = state.config.event.finalMessage;
  let i = -1;
  view().innerHTML = shell(`
    <section class="finale center">
      <p class="eyebrow">Le portail se referme...</p>
      <h1 class="title big flicker-text">${esc(res.word)}</h1>
      <div class="card doc"><p>${EPILOGUE}</p></div>
      <div class="card pairs"><h3>Qui était le Secret Santa de qui ?</h3><div id="pair"></div>
      <button class="btn primary big" id="next">Révéler le premier</button></div>
      ${msg ? `<div class="card glow"><p>${esc(msg).replace(/\n/g, '<br>')}</p></div>` : ''}
    </section>`, { title: '' });
  bindCommon();
  $('#next').addEventListener('click', () => {
    i++;
    const box = $('#pair');
    if (i < res.pairs.length) {
      const [g, r] = res.pairs[i];
      box.innerHTML = `<div class="pair pop"><span>${esc(g)}</span><span class="arrow">🎁 ➜</span><span>${esc(r)}</span></div><p class="muted small">${i + 1} / ${res.pairs.length}</p>`;
      $('#next').textContent = i + 1 < res.pairs.length ? 'Suivant' : 'Tout afficher';
    } else {
      box.innerHTML = res.pairs.map(([g, r]) => `<div class="pair"><span>${esc(g)}</span><span class="arrow">➜</span><span>${esc(r)}</span></div>`).join('');
      $('#next').remove();
    }
  });
}

// ---------- Règles ----------
async function pageRules() {
  const { event } = state.config;
  view().innerHTML = shell(`
    <div class="card prose">
      <h3>Le principe</h3>
      <p>Chacun offre un cadeau à une seule personne, tirée au sort en secret. Budget : <b>${esc(event.budget)} €</b>.</p>
      <h3>Le déroulé</h3>
      ${event.miniEnabled ? `<p><b>🍬 Les mini-cadeaux</b> : en plus, chacun remplit une mini-liste (${esc(event.miniBudget)} € max par objet), dévoilée à tous au moment de la révélation du tirage. Elle est <b>facultative</b> : elle sert si tu veux faire un autre p’tit cadeau à quelqu’un d’autre que ton protégé.</p>` : ''}
      <p><b>Acte I · Le Portail</b> : ouvre ton lien d’invitation, choisis ton code secret, résous la première énigme et remplis ta liste d’envies. Seule la personne qui doit te gâter pourra la voir.</p>
      <p><b>Acte II · Les chapitres 1 à 3</b> : chacun fait avancer l’histoire (Dossier Hawkins), donne une page de la <b>légende</b>, des points, et ensemble ils ouvrent la <b>révélation du tirage</b>. <b>Ton propre Secret Santa reste secret jusqu’à la soirée</b> : tu le découvres quand il te remet ton cadeau !</p>
      <p><b>Acte III · Le Tirage</b> : ${event.revealAt ? `le <b>${esc(formatDate(event.revealAt))}</b>` : 'à la date fixée par l’organisateur'}, si tout le groupe a fini les chapitres 1 à 3, chacun découvre la <b>liste d’envies</b> de la personne qu’il gâte (mais pas encore son prénom !), peut lui <b>écrire anonymement</b>, et les mini-listes se dévoilent. Tu reçois aussi ton <b>sceau</b> (un symbole et une lettre) à dessiner sur ton papier cadeau.</p>
      <p><b>Les chapitres 4 à 6</b> : encore des symboles de légende et des points. ${event.nameRevealAt ? `Le <b>${esc(formatDate(event.nameRevealAt))}</b>` : 'À la 2e date'}, si tout le groupe les a finis, le <b>prénom</b> de la personne que tu gâtes se dévoile.</p>
      <p><b>Acte IV · La Soirée</b> : chacun remet son cadeau en main propre... et c’est là que tu découvres <b>ton Secret Santa</b> ! Sur les paquets, les sceaux forment le mot final. La légende dit à quelle place va chaque symbole : on remet les lettres dans l’ordre, on tape le mot sur la guirlande... et la grande révélation affiche qui a offert quoi à qui.</p>
      <h3>Les points 🏆</h3>
      <p>C’est une course : le 1er à résoudre un chapitre gagne +${POINTS.rank[0]}, le 2e +${POINTS.rank[1]}, le 3e +${POINTS.rank[2]}, les suivants +${POINTS.step}. Un chapitre pas fini quand une révélation s’ouvre : ${POINTS.missed}. Des <b>énigmes surprises</b> tombent de temps en temps pour gagner des bonus. Le podium est récompensé le soir de la fête !</p>
      <h3>Le talkie-walkie 📻</h3>
      <p>Un tchat de groupe, plus deux canaux anonymes : un avec ton Secret Santa, un avec la personne que tu gâtes.</p>
      <h3>Anti-triche</h3>
      <p>Le tirage est chiffré pour chaque joueur avec son propre code : même l’organisateur ne peut pas le lire. Les réponses des énigmes ne sont stockées nulle part en clair.</p>
    </div>`, { title: 'Règles du jeu', nav: !!state.me });
}

// ---------- Démarrage ----------
async function boot() {
  startSnow();
  initSound();
  startOverlays();
  loading();
  try {
    await initBackend();
    await loadSession();
  } catch (e) {
    view().innerHTML = `<main class="container"><div class="card error"><h2>Connexion impossible</h2><p>${esc(e.message)}</p></div></main>`;
    return;
  }
  addEventListener('hashchange', render);
  registerSW();
  startUpdateWatch();
  await render();
  // L'intro ne s'affiche plus pour ceux qui ont déjà franchi le Portail (ni pour l'organisateur).
  if (!state.me?.participant?.progress?.act1 && !state.me?.parent?.progress?.act1 && !state.isAdmin) bootIntro(esc(state.config?.event.name || 'Christmas in the Upside Down'));
}
export const reloadSession = loadSession;
export { shell, legendTable, tryAnswer };
boot();
