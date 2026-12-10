// Partage : un bouton 🔗 en haut des pages partageables (énigme, collective, jeu d'arcade, duel, sondages...).
// On peut envoyer la page dans le talkie du groupe (le message devient une carte cliquable), copier le lien
// ou l'envoyer ailleurs (WhatsApp, SMS...). Les pages personnelles (tirage, listes, symbole, dossier) ne se partagent pas.
import { backend, newId } from './backend.js';
import { $, esc, toast, modal } from './ui.js';
import { sfx } from './sound.js';
import { ARCADE_META } from './game.js';
import { nowIso } from './clock.js';

const COOP = { c1: 'Le Coffre du Club', c2: 'La Fréquence perdue', c3: 'La Combinaison du Portail' };
const PAGES = {
  enigmes: '🔦 Les énigmes', avent: '🗓️ Calendrier de l’Avent', duel: '⚔️ Duel du jour', sondages: '📊 Sondages',
  trophees: '🏆 Trophées', regles: '📜 Règles du jeu', minis: '🎁 Les mini-listes', arcade: '🕹️ Salle d’arcade',
  portail: '🚪 Le Portail', soiree: '🎄 La soirée', '': '🏠 Le QG',
};

// Titre lisible d'un lien interne (#/...), ou null s'il ne se partage pas.
export function linkLabel(hash, nameOf = () => '') {
  const m = /^#\/([a-z-]*)(?:\/([A-Za-z0-9_-]+))?/.exec(hash || '');
  if (!m) return null;
  const [, page, id] = m;
  if (page === 'enigme' && id) {
    let c = /^ch(\d)$/.exec(id); if (c) return `🔦 Chapitre ${c[1]}`;
    c = /^ex(\d)$/.exec(id); if (c) return `🔥 Expert ${c[1]}`;
    if (id.startsWith('b_')) return '🎲 Énigme surprise';
    if (id === 'act1') return PAGES.portail;
    return null;
  }
  if (page === 'coop') return id ? `🤝 ${COOP[id] || 'Énigme collective'}` : null;
  if (page === 'arcade' && id) { const g = ARCADE_META.find((x) => x.id === id); return g ? `🕹️ ${g.n}` : null; }
  if (page === 'joueur' && id) { const n = nameOf(id); return n ? `👤 Profil de ${n}` : '👤 Profil'; }
  if (id) return null;
  return PAGES[page] ?? null;
}
const fullUrl = (hash) => `${location.origin}${location.pathname}${hash}`;

// Liens internes dans un message (déjà échappé) : #/... ou l'adresse complète du site → carte cliquable.
export function linkify(html, nameOf) {
  const base = esc(`${location.origin}${location.pathname}`).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:${base})?(#\\/[A-Za-z0-9_/-]*)`, 'g');
  return html.replace(re, (all, hash) => {
    const clean = hash.replace(/\/+$/, '') || '#/';
    const label = linkLabel(clean, nameOf);
    return label ? `<a class="share-card" href="${clean}"><span>${esc(label)}</span><b>Y aller ›</b></a>` : all;
  });
}

// Bouton de la barre du haut (seulement sur une page partageable, pour un joueur connecté).
export function shareButtonHtml(me) {
  const hash = (location.hash || '#/').split('?')[0];
  if (!me || hash === '#/' || !linkLabel(hash)) return '';
  return '<button type="button" class="chip share-btn" id="share-btn" title="Partager cette page" aria-label="Partager cette page">🔗</button>';
}

export function bindShare(me, nameOf) {
  $('#share-btn')?.addEventListener('click', () => openShare(me, (location.hash || '#/').split('?')[0], nameOf));
  document.querySelectorAll('[data-share]').forEach((b) => b.addEventListener('click', () => openShare(me, b.dataset.share, nameOf)));
}

export async function openShare(me, hash, nameOf) {
  const label = linkLabel(hash, nameOf) || 'Cette page';
  const native = !!navigator.share;
  const p = modal({
    title: '🔗 Partager',
    body: `<p class="share-prev"><b>${esc(label)}</b></p>
      <label class="field"><span>Ton message (facultatif)</span><textarea class="sh-msg" rows="2" maxlength="300" placeholder="Ex. : on s’y met ensemble ce soir ?"></textarea></label>
      <p class="small muted">Dans le talkie, le lien devient une carte : un clic et on y est.</p>
      <div class="row wrap"><button type="button" class="btn small sh-copy">📋 Copier le lien</button>${native ? '<button type="button" class="btn small sh-native">📲 WhatsApp, SMS…</button>' : ''}</div>`,
    confirm: '💬 Envoyer dans le talkie',
    cancel: 'Fermer',
  });
  const wrap = document.querySelector('.modal-wrap:last-of-type');
  const msg = $('.sh-msg', wrap);
  $('.sh-copy', wrap)?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(fullUrl(hash)); toast('Lien copié !', 'ok'); } catch { toast(fullUrl(hash)); }
  });
  $('.sh-native', wrap)?.addEventListener('click', async () => {
    try { await navigator.share({ title: label.replace(/^\S+\s/u, ''), text: msg.value.trim() || label, url: fullUrl(hash) }); } catch { /* annulé */ }
  });
  if (!await p) return;
  const text = `${msg.value.trim().slice(0, 300)}${msg.value.trim() ? '\n' : ''}${hash}`;
  try {
    await backend.set(`chat/${newId()}`, { pid: me.pid, name: me.participant.firstName, text, at: nowIso() });
    sfx('click');
    toast('Envoyé dans le talkie !', 'ok');
  } catch (err) { toast(err.message, 'error'); }
}
