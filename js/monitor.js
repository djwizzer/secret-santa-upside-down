// Moniteur des révélations (qui a fini les chapitres, combien il en manque) et comptes à rebours en direct.
import { esc, formatDate } from './ui.js';
import { avatarHtml } from './profile.js';
import { revealState, nameState, CLUE_CHAPTERS, NAME_CHAPTERS, outOfDraw, autoSlots } from './game.js';

// Compte à rebours en direct : tout élément [data-cd="ISO"] est mis à jour chaque seconde.
export function cdText(iso) {
  const ms = new Date(iso) - Date.now();
  if (!iso || isNaN(ms)) return '';
  if (ms <= 0) return 'Maintenant !';
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  const p = (n) => String(n).padStart(2, '0');
  return d > 0 ? `J-${d} · ${p(h)} h ${p(m)} min ${p(x)} s` : `${p(h)} h ${p(m)} min ${p(x)} s`;
}
let ticker = null;
export function startTicker() {
  const tick = () => {
    const els = document.querySelectorAll('[data-cd]');
    if (!els.length) { clearInterval(ticker); ticker = null; return; }
    els.forEach((el) => { el.textContent = cdText(el.dataset.cd); });
  };
  tick();
  if (!ticker) ticker = setInterval(tick, 1000);
}

function phaseBlock(st, people, { icon, title, what, list }, meId, chips = true) {
  const players = people.filter((p) => p.uid && !outOfDraw(p));
  const done = (p) => list.filter((c) => (p.progress || {})[c]).length;
  const sorted = players.slice().sort((a, b) => done(b) - done(a) || a.firstName.localeCompare(b.firstName));
  const pct = st.total ? Math.round((st.finished / st.total) * 100) : 0;
  const missing = st.total - st.finished;
  let status;
  if (st.open) status = `<p class="mon-st ok">✅ Révélée${st.openedAt ? ` le ${esc(formatDate(st.openedAt))}` : ''} !</p>`;
  else if (st.allDone && st.at && !st.dateOk) status = `<p class="mon-st">Tout le monde est prêt 🎉 Ouverture le <b>${esc(formatDate(st.at.toISOString()))}</b></p>`;
  else if (st.at && !st.dateOk) status = `<p class="mon-st">Ouverture le <b>${esc(formatDate(st.at.toISOString()))}</b>… si tout le monde a fini (encore <b>${missing}</b> joueur${missing > 1 ? 's' : ''})</p>`;
  else status = `<p class="mon-st">S’ouvre dès que tout le monde a fini : encore <b>${missing}</b> joueur${missing > 1 ? 's' : ''} !</p>`;
  const cd = !st.open && st.at && !st.dateOk ? `<div class="countdown mon-cd" data-cd="${esc(st.at.toISOString())}"></div>` : '';
  return `<div class="mon-phase ${st.open ? 'open' : ''}">
    <p class="mon-t"><span>${icon}</span><b>${title}</b></p>
    <p class="small muted">${what}</p>
    ${cd}${status}
    <div class="mon-bar"><i style="width:${pct}%"></i><span>${st.finished} / ${st.total} prêts</span></div>
    ${st.open || !chips ? '' : `<div class="mon-chips">${sorted.map((p) => { const n = done(p); return `<span class="mon-chip ${n === list.length ? 'ok' : ''} ${p.id === meId ? 'me' : ''}">${avatarHtml(p, 22)}${esc(p.firstName)}<em>${n === list.length ? '✅' : `${n}/${list.length}`}</em></span>`; }).join('')}</div>`}
  </div>`;
}

export function monitorHtml(cfg, people, meId = '') {
  const rv = revealState(cfg, people, meId), nv = nameState(cfg, people, meId);
  if (rv.open && nv.open) return '';
  return `<div class="card monitor">
    ${phaseBlock(rv, people, { icon: '🎁', title: 'Révélation du tirage', what: 'Tout le monde découvre en même temps la liste de la personne à gâter, le talkie anonyme et les mini-listes.', list: CLUE_CHAPTERS }, meId)}
    ${phaseBlock(nv, people, { icon: '🔓', title: 'Révélation des prénoms', what: 'Le prénom de la personne à gâter (chapitres 4 à 6).', list: NAME_CHAPTERS }, meId, rv.open)}
  </div>`;
}

// Tous les prochains événements avec leur compte à rebours.
export function upcomingEvents(cfg, { duel = false } = {}) {
  const { event, game } = cfg;
  const now = new Date();
  const out = [];
  const add = (e, t, at, sub = '') => { if (at && !isNaN(new Date(at)) && new Date(at) > now) out.push({ e, t, at: new Date(at).toISOString(), sub }); };
  if (event.revealAt) add('🎁', 'Révélation du tirage', event.revealAt, 'si tout le monde a fini les chapitres 1 à 3');
  if (event.nameRevealAt) add('🔓', 'Révélation des prénoms', event.nameRevealAt, 'si tout le monde a fini les chapitres 4 à 6');
  const slots = [...autoSlots(cfg), ...autoSlots(cfg, new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))].filter((s) => s.at > now && (!game.autoSurprise?.since || s.at >= new Date(game.autoSurprise.since)));
  if (slots[0]) { const h = new Date(slots[0].at); h.setMinutes(0, 0, 0); add('🎲', 'Prochaine énigme surprise', h > now ? h : slots[0].at, 'dans l’heure qui suit : l’heure exacte reste une surprise !'); }
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (now.getMonth() === 11 && now.getDate() < 24) add('🗓️', `Porte n°${now.getDate() + 1} du calendrier`, tomorrow);
  if (duel) add('⚔️', 'Nouveau duel du jour', tomorrow, 'nouveau tirage au sort à minuit');
  if (event.date) add('🎄', 'La Soirée', event.date, event.place ? `📍 ${event.place}` : '');
  return out.sort((a, b) => a.at.localeCompare(b.at));
}
export function eventsHtml(cfg, opts = {}) {
  const list = upcomingEvents(cfg, opts);
  if (!list.length) return '';
  return `<div class="card events">${list.map((x) => `<div class="ev-row"><span class="ev-e">${x.e}</span><span class="ev-b"><b>${esc(x.t)}</b><small>${esc(formatDate(x.at))}${x.sub ? ` · ${esc(x.sub)}` : ''}</small></span><span class="ev-cd" data-cd="${esc(x.at)}"></span></div>`).join('')}</div>`;
}
