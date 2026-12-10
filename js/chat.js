// Le talkie-walkie : tchat de groupe + canaux anonymes Secret Santa ⇄ protégé, en temps réel.
// Les canaux anonymes utilisent un identifiant secret (cid) tiré au sort avec le tirage et livré
// chiffré aux deux personnes : ni le protégé ni l'organisateur ne savent qui est le Santa.
import { backend, DEMO, newId } from './backend.js';
import { $, esc, toast, modal, resizeImage } from './ui.js';
import { sfx } from './sound.js';
import { cachedReveal, cachedClues, outOfDraw } from './game.js';
import { avatarHtml } from './profile.js';
import { linkify } from './share.js';
import { wornHtml } from './extras.js';
import { notify, setAppBadge } from './pwa.js';
import { dot as presDot, isOnline, isInvisible, setInvisible, refreshPresence, loadPresence } from './presence.js';
let peopleById = {};
// Options venues de l'app (fonctions activées par l'organisateur).
let opts = { presence: false };
export function setChatOptions(o) { opts = { ...opts, ...o }; }
const nowIso = () => new Date().toISOString();
// Dernier message déjà « arrivé » (les messages anonymes peuvent être datés dans le futur : livraison retardée).
const lastArrived = (msgs) => { const n = nowIso(); for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i].at <= n) return msgs[i]; return null; };

const MAX = 80;

// ---------- Mentions @Prénom (canal de groupe) ----------
const fold = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const reEsc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function mentionNames() {
  const names = new Set(Object.values(peopleById).map((p) => p.firstName).filter(Boolean));
  if (me?.participant?.firstName) names.add(me.participant.firstName);
  return [...names].sort((a, b) => b.length - a.length);
}
export const mentionsMe = (m) => {
  const n = me?.participant?.firstName;
  return !!n && m.pid !== me?.pid && new RegExp(`@${reEsc(fold(n))}(?![\\p{L}\\d])`, 'u').test(fold(m.text));
};
function withMentions(text) {
  const names = mentionNames();
  const html = esc(text);
  if (!names.length) return html;
  const myName = fold(me?.participant?.firstName);
  const re = new RegExp(`@(${names.map((n) => reEsc(esc(n))).join('|')})(?![\\p{L}\\d])`, 'giu');
  return html.replace(re, (all, n) => `<b class="mention${fold(n) === fold(esc(myName)) ? ' me' : ''}">@${n}</b>`);
}
const SEEN = DEMO ? 'hk-chat-seen-demo' : 'hk-chat-seen';
let me = null;
const channels = {}; // key -> { path, side, unsub, msgs }

const pid = () => me?.pid;
const seenKey = (k) => `${SEEN}-${pid()}-${k}`;
const isMine = (k, m) => (k === 'group' ? m.pid === pid() : m.side === channels[k]?.side);
const currentKey = () => {
  if ((location.hash || '').split('?')[0] !== '#/tchat') return null;
  return new URLSearchParams((location.hash.split('?')[1] || '')).get('c') || 'group';
};

function unread(k) {
  const c = channels[k];
  if (!c) return 0;
  const seen = localStorage.getItem(seenKey(k)) || '';
  return c.msgs.filter((m) => !m.bot && !isMine(k, m) && m.at > seen).length;
}
function markSeen(k) {
  const c = channels[k];
  const last = c && lastArrived(c.msgs);
  if (last) localStorage.setItem(seenKey(k), last.at);
}
export function updateChatBadge() {
  const total = Object.keys(channels).reduce((n, k) => n + unread(k), 0);
  const b = $('#chat-badge');
  if (b) { b.hidden = !total; b.textContent = total > 9 ? '9+' : String(total); }
  setAppBadge(total);
  for (const k of Object.keys(channels)) {
    const t = document.querySelector(`[data-tab-badge="${k}"]`);
    if (t) { const n = unread(k); t.hidden = !n; t.textContent = String(n); }
  }
}

function open(k, path, side) {
  if (channels[k]?.path === path) return;
  channels[k]?.unsub?.();
  const c = { path, side, msgs: [], unsub: null };
  channels[k] = c;
  let first = true;
  // Canaux anonymes : un message de l'autre n'apparaît qu'à son heure de livraison (retard aléatoire).
  const visible = (list) => (k === 'group' ? list : list.filter((m) => isMine(k, m) || m.at <= nowIso()));
  c.recheck = () => { if (c.raw && visible(c.raw).length !== c.msgs.length) handle(c.raw); };
  const handle = (raw) => {
    c.raw = raw;
    const list = visible(raw);
    const before = lastArrived(c.msgs)?.at || '';
    const prevMsgs = c.msgs;
    c.msgs = list;
    const fresh = !first && list.some((m) => !m.bot && m.at > before && !isMine(k, m));
    const ping = k === 'group' && !first && list.find((m) => m.at > before && mentionsMe(m));
    if (!first) {
      const old = Object.fromEntries(prevMsgs.map((m) => [m.id, m.re || {}]));
      const mk = k === 'group' ? backend.user()?.uid : side;
      for (const m of list) {
        if (!isMine(k, m) || !old[m.id]) continue;
        const nu = Object.entries(m.re || {}).find(([w, e]) => e && w !== mk && old[m.id][w] !== e);
        if (nu) { notify('❤️ Nouvelle réaction', `${k === 'group' ? reactorName(k, nu[0]) : (k === 'santa' ? 'Ton Santa' : 'Ton protégé')} a réagi ${nu[1]} à ton message`, `#/tchat?c=${k}`, 'react'); toast(`${nu[1]} ${k === 'group' ? reactorName(k, nu[0]) : (k === 'santa' ? 'Ton Santa' : 'Ton protégé')} a réagi à ton message`); break; }
      }
    }
    if (ping && currentKey() !== 'group') toast(`📣 ${ping.name} t’a mentionné dans le talkie !`);
    if (!first) {
      const news = list.filter((m) => !m.bot && m.at > before && !isMine(k, m));
      const last = news[news.length - 1];
      if (ping) notify(`📣 ${ping.name} t’a mentionné`, ping.text, '#/tchat', 'chat-group');
      else if (last && k === 'santa') notify('🎅 Ton Secret Santa t’a écrit', (last.text || (last.att?.kind === 'img' ? '📷 Photo' : '📄 Document')), '#/tchat?c=santa', 'chat-santa');
      else if (last && k === 'protege') notify('🎁 Ton protégé t’a répondu', (last.text || (last.att?.kind === 'img' ? '📷 Photo' : '📄 Document')), '#/tchat?c=protege', 'chat-protege');
      else if (last) notify(`📻 ${last.name} dans le talkie`, (last.text || (last.att?.kind === 'img' ? '📷 Photo' : '📄 Document')), '#/tchat', 'chat-group');
    }
    first = false;
    if (currentKey() === k) { drawMessages(); markSeen(k); if (fresh) sfx('walkie'); } else if (fresh) sfx('click');
    updateChatBadge();
  };
  c.unsub = backend.watch(path, MAX, handle, (err) => console.warn('tchat', k, err.message));
}
// Vérifie régulièrement si un message retardé est « arrivé ».
setInterval(() => { for (const k of ['santa', 'protege']) channels[k]?.recheck?.(); }, 15e3);

// Ouvre les canaux disponibles. Appelé à chaque page : les canaux anonymes
// apparaissent dès que les indices (protégé) ou le tirage (Santa) ont été déchiffrés.
export function startChat(player) {
  if (me && me.pid !== player.pid) stopChat();
  me = player;
  open('group', 'chat', null);
  const secret = cachedClues(player.pid);
  if (secret?.cid) open('santa', `santa/${secret.cid}/msgs`, 'kid');
  const r = cachedReveal(player.pid);
  if (r?.cid) open('protege', `santa/${r.cid}/msgs`, 'santa');
}
export function stopChat() {
  for (const k of Object.keys(channels)) { channels[k].unsub?.(); delete channels[k]; }
  me = null;
}

function time(iso) {
  const d = new Date(iso);
  const hm = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return new Date().toDateString() === d.toDateString() ? hm : `${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} ${hm}`;
}
let otherLabel = '';
const QUICK = ['👍', '❤️', '😂', '😮', '😢', '🎄', '🔥', '🎅'];
const EMOJIS = ['😀', '😂', '🤣', '😍', '🥰', '😎', '🤔', '😱', '😭', '😡', '🥳', '🤫', '👍', '👏', '🙏', '💪', '❤️', '🔥', '✨', '🎄', '🎅', '🤶', '🦌', '⛄', '❄️', '🎁', '🍪', '🥂', '🔦', '📻', '👾', '🧇'];
let selected = null;   // id du message dont le menu est ouvert
let replyTo = null;    // { id, name, text }
let lastTap = { id: null, t: 0 };

const myKey = (k) => (k === 'group' ? backend.user()?.uid : channels[k]?.side);
const authorName = (k, m) => (k === 'group' ? m.name : isMine(k, m) ? 'Toi' : otherLabel);
const dayKey = (iso) => new Date(iso).toDateString();
function dayLabel(iso) {
  const d = new Date(iso); const today = new Date(); const y = new Date(); y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Aujourd’hui';
  if (d.toDateString() === y.toDateString()) return 'Hier';
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}
function reactorName(k, key) {
  if (k !== 'group') return key === channels[k]?.side ? 'Toi' : otherLabel || 'L’autre';
  if (key === backend.user()?.uid) return 'Toi';
  return Object.values(peopleById).find((p) => p.uid === key && !p.kid)?.firstName || '?';
}
function reactsHtml(k, m) {
  const by = {};
  for (const [who, e] of Object.entries(m.re || {})) if (e) (by[e] ||= []).push(who);
  const list = Object.entries(by);
  if (!list.length) return '';
  const mk = myKey(k);
  return `<div class="reacts">${list.map(([e, ws]) => `<button type="button" class="react ${ws.includes(mk) ? 'mine' : ''}" data-id="${esc(m.id)}" data-e="${esc(e)}" title="${esc(ws.map((w) => reactorName(k, w)).join(', '))}" aria-label="${esc(e)} ${ws.length} : ${esc(ws.map((w) => reactorName(k, w)).join(', '))}">${esc(e)}${ws.length > 1 ? `<span>${ws.length}</span>` : ''}</button>`).join('')}</div>`;
}
function menuHtml(k, m) {
  const mine = isMine(k, m);
  const cur = (m.re || {})[myKey(k)] || '';
  return `<div class="msg-menu" role="menu">
    <div class="quick">${QUICK.map((e) => `<button type="button" class="q ${cur === e ? 'on' : ''}" data-q="${e}" aria-label="Réagir ${e}">${e}</button>`).join('')}</div>
    <div class="mm-acts">
      <button type="button" data-act="reply">↩️ Répondre</button>
      <button type="button" data-act="copy">📋 Copier</button>
      ${k === 'group' && mine ? '<button type="button" data-act="del" class="danger">🗑️ Supprimer</button>' : ''}
    </div></div>`;
}
// Annonces du Dr Winter : un seul bandeau fin au-dessus des messages (la plus récente, les autres repliées),
// qui s'efface tout seul après quelques heures ou quand on le ferme. Elles ne comptent pas comme messages non lus.
const WINTER_TTL = 6 * 3600e3;
const winterKey = () => `${SEEN}-${pid()}-winter`;
function winterBar(k, c) {
  const bar = $('#winter-bar');
  if (!bar) return;
  const since = new Date(Date.now() - WINTER_TTL).toISOString();
  const closed = localStorage.getItem(winterKey()) || '';
  const list = k === 'group' ? c.msgs.filter((m) => m.bot && m.at > since && m.at > closed && m.at <= nowIso()).reverse() : [];
  bar.hidden = !list.length;
  bar.style.display = list.length ? '' : 'none';
  if (!list.length) { bar.innerHTML = ''; return; }
  const open = bar.classList.contains('open');
  // Styles essentiels en ligne : le bandeau reste une petite ligne même si l'ancienne feuille de style est en cache.
  const row = 'display:flex;align-items:center;gap:6px;min-width:0;white-space:nowrap;overflow:hidden';
  const tx = 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis';
  const go = (m) => (/^#\/[a-z0-9/_-]*$/i.test(m.go || '') ? `<a class="sys-go" href="${esc(m.go)}" style="flex:none;color:var(--gold);font-weight:600;text-decoration:none">›</a>` : '');
  const line = (m) => `<div style="${row}"><span style="${tx}">${esc(m.text)}</span>${go(m)}</div>`;
  const [last, ...more] = list;
  bar.innerHTML = `<div style="${row}"><span style="flex:none">📻</span><span style="${tx}">${esc(last.text)}</span>${go(last)}${more.length ? `<button type="button" class="wb-more" style="flex:none;background:none;border:0;padding:0 4px;color:#ff8a8a;font-size:inherit">+${more.length}</button>` : ''}<button type="button" class="wb-x" aria-label="Masquer les annonces" style="flex:none;background:none;border:0;padding:0 2px;color:var(--muted);font-size:inherit">✕</button></div>
    ${open && more.length ? `<div style="padding:2px 0 0 22px;max-height:84px;overflow:auto">${more.map(line).join('')}</div>` : ''}`;
  bar.querySelector('.wb-more')?.addEventListener('click', () => { bar.classList.toggle('open'); winterBar(k, c); });
  bar.querySelector('.wb-x').addEventListener('click', () => { localStorage.setItem(winterKey(), last.at); bar.classList.remove('open'); bar.style.display = 'none'; bar.innerHTML = ''; });
}
function drawMessages() {
  const k = currentKey();
  const box = $('#chat-list');
  const c = channels[k];
  document.body.classList.toggle('msg-menu-open', !!(box && c && selected));
  if (!box || !c) return;
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  let html = ''; let prev = null;
  for (const m of c.msgs) {
    if (m.bot) continue;
    const mine = isMine(k, m);
    if (!prev || dayKey(prev.at) !== dayKey(m.at)) { html += `<div class="day-sep"><span>${esc(dayLabel(m.at))}</span></div>`; prev = null; }
    const cont = !!prev && (k === 'group' ? prev.pid === m.pid : prev.side === m.side) && (new Date(m.at) - new Date(prev.at) < 5 * 60e3);
    const av = m.bot ? `<span class="msg-av">${cont ? '' : '<span class="bot-av">📻</span>'}</span>` : k === 'group' && !mine ? `<span class="msg-av">${cont ? '' : `<a href="#/joueur/${esc(m.pid)}" aria-label="Profil de ${esc(m.name)}"><span class="av-wrap">${avatarHtml(peopleById[m.pid] || { firstName: m.name }, 28)}${opts.presence ? presDot(m.pid) : ''}</span></a>`}</span>` : '';
    const whoHtml = m.bot ? '<b class="who bot-who">📻 Dr Winter · annonce</b>' : k === 'group' ? `<a class="who" href="#/joueur/${esc(m.pid)}">${esc(m.name)}${wornHtml(peopleById[m.pid])}</a>` : `<b class="who">${esc(authorName(k, m))}</b>`;
    const quote = m.rep ? `<button type="button" class="quote" data-goto="${esc(m.rep.id)}"><b>${esc(m.rep.name)}</b><span>${esc(m.rep.text)}</span></button>` : '';
    const pinged = k === 'group' && mentionsMe(m);
    html += `<div class="msg-row ${mine ? 'mine' : ''} ${cont ? 'cont' : ''} ${selected === m.id ? 'sel' : ''}" data-id="${esc(m.id)}">${av}
      <div class="msg-col">
        <div class="msg ${mine ? 'mine' : ''}${pinged ? ' pinged' : ''}${m.bot ? ' bot' : ''}" tabindex="0" aria-haspopup="menu">${mine || cont ? '' : whoHtml}${quote}${attHtml(m)}${m.text ? `<p>${linkify(k === 'group' ? withMentions(m.text) : esc(m.text), (pid) => peopleById[pid]?.firstName)}</p>` : ''}${m.bot && /^#\/[a-z0-9/_-]*$/i.test(m.go || '') ? `<a class="btn small bot-go" href="${esc(m.go)}">Y aller ›</a>` : ''}<small>${mine && k !== 'group' && m.at > nowIso() ? `⏳ arrive vers ${esc(time(m.at))}` : esc(time(m.at))}</small></div>
        ${reactsHtml(k, m)}
        ${selected === m.id ? menuHtml(k, m) : ''}
      </div></div>`;
    prev = m;
  }
  winterBar(k, c);
  box.innerHTML = html || `<p class="muted center">${k === 'group' ? 'Silence radio... Lance la conversation !' : k === 'santa' ? 'Pose une question à ton Secret Santa : ta taille, tes goûts, une envie précise...' : 'Écris à ton protégé : il ne saura pas que c’est toi.'}</p>`;
  if (atBottom || !box.dataset.init) { box.scrollTop = box.scrollHeight; box.dataset.init = '1'; $('#chat-new')?.setAttribute('hidden', ''); }
  else if (lastArrived(c.msgs) && lastArrived(c.msgs).at > (box.dataset.lastAt || '')) $('#chat-new')?.removeAttribute('hidden');
  if (lastArrived(c.msgs)) box.dataset.lastAt = lastArrived(c.msgs).at;
}

async function toggleReact(k, id, e) {
  const c = channels[k]; const m = c?.msgs.find((x) => x.id === id); const mk = myKey(k);
  if (!m || !mk) return;
  const val = (m.re || {})[mk] === e ? '' : e;
  m.re = { ...(m.re || {}), [mk]: val };
  selected = null; drawMessages();
  if (val) sfx('click');
  try { await backend.update(`${c.path}/${id}`, { [`re.${mk}`]: val }); }
  catch (err) {
    m.re = { ...(m.re || {}), [mk]: val ? '' : e }; drawMessages();
    toast(/règles|permission/i.test(err.message) ? 'Les réactions ne sont pas encore activées par l’organisateur.' : err.message, 'error');
  }
}
function showReply() {
  const bar = $('#reply-bar');
  if (!bar) return;
  bar.hidden = !replyTo;
  bar.innerHTML = replyTo ? `<div><b>↩️ Réponse à ${esc(replyTo.name)}</b><span>${esc(replyTo.text)}</span></div><button type="button" class="x" aria-label="Annuler la réponse">✕</button>` : '';
}

// Qui est en ligne dans le groupe (jamais dans les canaux anonymes).
function onlineStrip() {
  const people = Object.values(peopleById).filter((p) => p.firstName && p.uid && p.id !== me?.pid);
  const on = people.filter((p) => isOnline(p.id));
  return `<div class="online-strip"><span class="os-n">${presDot(me?.pid)}<b>${on.length + (isInvisible() ? 0 : 1)}</b> en ligne</span>
    <span class="os-avs">${on.slice(0, 8).map((p) => `<a href="#/joueur/${esc(p.id)}" title="${esc(p.firstName)}"><span class="av-wrap">${avatarHtml(p, 24)}${presDot(p.id)}</span></a>`).join('')}</span>
    <label class="os-me"><input type="checkbox" id="pres-me" ${isInvisible() ? '' : 'checked'}><span>Me montrer</span></label></div>`;
}
const TABS = [['group', '📻 Groupe'], ['santa', '🎅 Mon Santa'], ['protege', '🎁 Mon protégé']];
export async function chatPage(player, namesOpen = true) {
  startChat(player);
  try { peopleById = Object.fromEntries((await backend.list('participants')).map((p) => [p.id, p])); } catch { /* sans avatars */ }
  const solo = outOfDraw(player.participant);
  const k = solo ? 'group' : (currentKey() || 'group');
  let intro = '';
  let locked = '';
  if (k === 'group') {
    intro = solo ? 'Tout le groupe : entraide, indices, chambrage…' : 'Tout le groupe : entraide, indices, chambrage… <b>🤫 Ne dévoile pas ton tirage !</b>';
  } else if (k === 'santa') {
    otherLabel = '🎅 Ton Secret Santa';
    intro = '<b>Anonyme</b> : la personne qui t’a tiré au sort. Ni toi ni l’organisateur ne savez qui c’est.';
    if (!channels.santa) locked = 'Pour ouvrir ce canal, décode tes indices au QG (avec ton code secret). Il faut que le tirage ait eu lieu.';
  } else {
    intro = 'La personne que tu gâtes. <b>Elle ne sait pas que c’est toi</b> : tu signes « Ton Secret Santa ».';
    if (!channels.protege) locked = 'Ce canal s’ouvre quand tu as découvert ton tirage (après la révélation).';
    else if (!namesOpen) {
      otherLabel = '🎁 Ton protégé';
      intro = 'La <b>personne mystère</b> que tu gâtes. Elle ne sait pas que c’est toi : tu signes « Ton Secret Santa ».';
    } else {
      const r = cachedReveal(player.pid);
      const to = await backend.get(`participants/${r.to}`).catch(() => null);
      otherLabel = to?.firstName || 'Ton protégé';
      intro = `<b>${esc(otherLabel)}</b> ne sait pas que c’est toi : tu signes « Ton Secret Santa ».`;
    }
  }
  return `
    ${solo ? '' : `<nav class="chan-tabs" aria-label="Canaux">${TABS.map(([id, l]) => { const [e, ...t] = l.split(' '); return `<a href="#/tchat?c=${id}" class="${id === k ? 'active' : ''}" ${id === k ? 'aria-current="page"' : ''}><span class="ct-e">${e}</span><span class="ct-l">${t.join(' ')}</span><b class="badge" data-tab-badge="${id}" hidden></b></a>`; }).join('')}</nav>`}
    ${locked ? `<div class="card center"><p class="small muted">${intro}</p><p>🔒 ${locked}</p><a class="btn" href="${k === 'santa' ? '#/' : '#/tirage'}">${k === 'santa' ? 'Aller au QG' : 'Mon tirage'}</a></div>` : `
    <div class="card chat">
      <p class="chat-info">${intro}</p>
      ${k === 'group' && opts.presence ? onlineStrip() : ''}
      <button type="button" id="chat-exit" class="chat-exit">⌄ Fermer le clavier</button>
      ${k === 'group' ? '<div id="winter-bar" class="winter-bar" style="display:none;flex:none;margin:0 0 6px;padding:4px 8px;border-radius:10px;border:1px dashed rgba(255,90,90,.35);background:rgba(255,43,43,.06);font-size:.74rem;line-height:1.35;color:var(--muted);overflow:hidden;min-width:0;max-width:100%;box-sizing:border-box;contain:inline-size"></div>' : ''}
      <div id="chat-list" class="chat-list" aria-live="polite"></div>
      <button type="button" id="chat-new" class="chat-new" hidden>↓ Nouveaux messages</button>
      <div id="reply-bar" class="reply-bar" hidden></div>
      <div id="emoji-pad" class="emoji-pad" hidden>${EMOJIS.map((e) => `<button type="button" data-emo="${e}" aria-label="${e}">${e}</button>`).join('')}</div>
      ${k === 'group' ? '<div id="mention-sug" class="mention-sug" role="listbox" aria-label="Mentionner quelqu’un" hidden></div>' : ''}
      <div id="att-bar" class="att-bar" hidden></div>
      <form id="chat-form" class="chat-form">
        <button type="button" class="btn ghost emo-btn" id="emo-btn" aria-label="Émojis" aria-expanded="false">😊</button>
        <label class="btn ghost att-btn" aria-label="Joindre une photo ou un document">📎<input type="file" id="att-file" accept="image/*,application/pdf,.pdf,.doc,.docx,.txt,.odt" hidden></label>
        <textarea name="t" rows="1" aria-label="Ton message" maxlength="500" autocomplete="off" enterkeyhint="enter" placeholder="${k === 'group' ? 'Ton message... (@prénom)' : 'Ton message...'}"></textarea>
        <button class="btn primary" aria-label="Envoyer">📻</button>
      </form>
    </div>`}`;
}
export function bindChatPage() {
  // Zone de saisie comme WhatsApp : elle grandit avec le texte (jusqu'à 6 lignes, ensuite on défile dedans).
  // Sur téléphone, Entrée va à la ligne (on envoie avec le bouton) ; sur ordinateur, Entrée envoie et Maj+Entrée va à la ligne.
  const ta = $('#chat-form [name=t]');
  if (ta) {
    const grow = () => { if (!ta.value) { ta.style.height = ''; ta.style.overflowY = 'hidden'; return; } ta.style.height = 'auto'; ta.style.height = `${Math.min(ta.scrollHeight, 140)}px`; ta.style.overflowY = ta.scrollHeight > 140 ? 'auto' : 'hidden'; };
    ta.addEventListener('input', grow);
    ta.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing || !matchMedia('(pointer: fine)').matches) return;
      if (!$('#mention-sug') || $('#mention-sug').hidden) { e.preventDefault(); $('#chat-form').requestSubmit(); }
    });
    ta._grow = grow;
    setTimeout(grow, 0);
  }
  const k = currentKey() || 'group';
  $('#pres-me')?.addEventListener('change', async (e) => { await setInvisible(!e.target.checked); toast(e.target.checked ? '🟢 Les autres te voient en ligne' : '🔴 Tu apparais hors ligne', 'ok'); const strip = document.querySelector('.online-strip'); if (strip) strip.outerHTML = onlineStrip(); bindChatPage.rebind?.(); });
  drawMessages();
  markSeen(k);
  updateChatBadge();
  bindMentions();
  bindMessageActions(k);
  const pre = new URLSearchParams(location.hash.split('?')[1] || '').get('mention');
  if (pre && k === 'group') { const i = $('#chat-form [name=t]'); if (i) { i.value = `@${pre} `; i._grow?.(); i.focus(); } }
  const preMsg = new URLSearchParams(location.hash.split('?')[1] || '').get('msg');
  if (preMsg && k === 'group') { const i = $('#chat-form [name=t]'); if (i) { i.value = preMsg.slice(0, 500); i._grow?.(); i.focus(); } }
  $('#chat-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = e.target.t;
    const text = input.value.trim().slice(0, 500);
    const c = channels[k];
    const att = pendingAtt;
    if ((!text && !att) || !me || !c) return;
    input.value = ''; input._grow?.();
    if (document.body.classList.contains('typing')) input.focus(); // le clavier reste ouvert pour enchaîner
    pendingAtt = null; showAtt();
    // Avec les pastilles « en ligne », les messages anonymes partent avec 3 à 15 min de retard au hasard.
    const delay = k !== 'group' && opts.presence ? Math.round((3 + Math.random() * 12) * 60e3) : 0;
    const at = new Date(Date.now() + delay).toISOString();
    const data = k === 'group' ? { pid: me.pid, name: me.participant.firstName, text, at } : { side: c.side, text, at };
    const rep = replyTo; if (rep) data.rep = rep;
    if (att) {
      // Le fichier complet va dans files/{id} (sans auteur : l'anonymat est gardé) ; le message n'emporte qu'une miniature.
      const fid = newId();
      try { await backend.set(`files/${fid}`, { data: att.data, name: att.name, type: att.type, at: nowIso() }); }
      catch (err) { input.value = text; input._grow?.(); pendingAtt = att; showAtt(); return toast(/permission|règles/i.test(err.message) ? 'Les pièces jointes ne sont pas encore activées par l’organisateur.' : err.message, 'error'); }
      data.att = { id: fid, kind: att.kind, name: att.name, size: att.size, ...(att.thumb ? { thumb: att.thumb } : {}) };
    }
    replyTo = null; showReply(); $('#emoji-pad').hidden = true;
    const box = $('#chat-list'); if (box) box.scrollTop = box.scrollHeight;
    try { await backend.set(`${c.path}/${newId()}`, data); sfx('click'); if (delay) toast(`📡 Message en route : il arrivera vers ${time(at)} (retard au hasard pour garder l’anonymat).`); } catch (err) { input.value = text; input._grow?.(); replyTo = rep; showReply(); toast(err.message, 'error'); }
  });
  bindAttach();
  $('#chat-exit')?.addEventListener('click', () => { document.activeElement?.blur?.(); document.body.classList.remove('typing'); });
  // Le bouton Envoyer ne vole pas le focus : le clavier ne se ferme pas à chaque message.
  $('#chat-form .btn.primary')?.addEventListener('mousedown', (e) => e.preventDefault());
}

// ---------- Pièces jointes (photos, petits documents) ----------
// Sans serveur de fichiers (offre gratuite) : la photo est réduite puis rangée dans Firestore (1 Mo max par document).
const FILE_MAX = 700 * 1024;
let pendingAtt = null;
const kb = (n) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`);
function readAsDataUrl(f) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('Fichier illisible')); r.readAsDataURL(f); }); }
function showAtt() {
  const bar = $('#att-bar');
  if (!bar) return;
  bar.hidden = !pendingAtt;
  bar.innerHTML = pendingAtt ? `${pendingAtt.thumb ? `<img src="${esc(pendingAtt.thumb)}" alt="">` : '<span class="att-ic">📄</span>'}<div><b>${esc(pendingAtt.name)}</b><small>${kb(pendingAtt.size)} · prêt à envoyer</small></div><button type="button" class="x" aria-label="Retirer la pièce jointe">✕</button>` : '';
  bar.querySelector('.x')?.addEventListener('click', () => { pendingAtt = null; showAtt(); });
}
function bindAttach() {
  const inp = $('#att-file');
  if (!inp) return;
  showAtt();
  inp.addEventListener('change', async () => {
    const f = inp.files[0]; inp.value = '';
    if (!f) return;
    try {
      if (f.type.startsWith('image/')) {
        let q = 0.8; let max = 1600; let data = await resizeImage(f, max, q);
        while (data.length > 950000 && max > 600) { max -= 300; q -= 0.08; data = await resizeImage(f, max, q); }
        const thumb = await resizeImage(f, 360, 0.6);
        pendingAtt = { kind: 'img', name: (f.name || 'photo.jpg').slice(0, 80), type: 'image/jpeg', data, thumb, size: Math.round(data.length * 0.75) };
      } else {
        if (f.size > FILE_MAX) return toast(`Fichier trop lourd (${kb(f.size)}) : 700 Ko maximum. Pour un gros document, envoie plutôt une photo ou un lien.`, 'error');
        const data = await readAsDataUrl(f);
        pendingAtt = { kind: 'file', name: (f.name || 'document').slice(0, 80), type: (f.type || 'application/octet-stream').slice(0, 80), data, size: f.size };
      }
      showAtt(); $('#chat-form [name=t]')?.focus();
    } catch (err) { toast(err.message, 'error'); }
  });
}
async function openAttachment(id, name) {
  toast('Ouverture…');
  const f = await backend.get(`files/${id}`).catch(() => null);
  if (!f?.data || !/^data:[-\w.+/]+;base64,/.test(f.data)) return toast('Pièce jointe introuvable.', 'error');
  if (/^data:image\//.test(f.data)) {
    const wrap = document.createElement('div');
    wrap.className = 'att-view';
    wrap.innerHTML = `<img src="${esc(f.data)}" alt=""><div class="row center"><a class="btn small" href="${esc(f.data)}" download="${esc(name || f.name || 'photo.jpg')}">⬇️ Enregistrer</a><button type="button" class="btn small primary">Fermer</button></div>`;
    wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('.primary')) wrap.remove(); });
    document.body.append(wrap);
    return;
  }
  const a = document.createElement('a');
  a.href = f.data; a.download = name || f.name || 'document'; document.body.append(a); a.click(); a.remove();
}
function attHtml(m) {
  const a = m.att;
  if (!a?.id) return '';
  if (a.kind === 'img') return `<button type="button" class="att-img" data-file="${esc(a.id)}" data-name="${esc(a.name || '')}" aria-label="Voir la photo"><img src="${esc(/^data:image\//.test(a.thumb || '') ? a.thumb : '')}" alt="" loading="lazy"></button>`;
  return `<button type="button" class="att-file" data-file="${esc(a.id)}" data-name="${esc(a.name || '')}"><span>📄</span><b>${esc(a.name || 'document')}</b><small>${a.size ? kb(a.size) : ''} · télécharger</small></button>`;
}

// Suggestions quand on tape « @ » dans le canal de groupe.
function bindMentions() {
  const box = $('#mention-sug');
  const input = $('#chat-form [name=t]');
  if (!box || !input) return;
  const people = Object.values(peopleById).filter((p) => p.firstName && p.id !== me?.pid && (p.uid || p.kid || p.guest));
  const query = () => {
    const upto = input.value.slice(0, input.selectionStart ?? input.value.length);
    const m = upto.match(/(?:^|\s)@([\p{L}\d-]*)$/u);
    return m ? { q: m[1], start: upto.length - m[1].length - 1 } : null;
  };
  const refresh = () => {
    const at = query();
    const list = at ? people.filter((p) => fold(p.firstName).startsWith(fold(at.q))).slice(0, 6) : [];
    box.hidden = !list.length;
    box.innerHTML = list.map((p) => `<button type="button" class="sug" data-name="${esc(p.firstName)}">${avatarHtml(p, 24)}<span>${esc(p.firstName)}</span></button>`).join('');
  };
  input.addEventListener('input', refresh);
  input.addEventListener('click', refresh);
  box.addEventListener('mousedown', (e) => e.preventDefault());
  box.addEventListener('click', (e) => {
    const b = e.target.closest('.sug'); const at = query();
    if (!b || !at) return;
    const end = input.selectionStart ?? input.value.length;
    const ins = `@${b.dataset.name} `;
    input.value = input.value.slice(0, at.start) + ins + input.value.slice(end); input._grow?.();
    const pos = at.start + ins.length; input.setSelectionRange(pos, pos); input.focus();
    box.hidden = true;
  });
  $('#chat-form').addEventListener('submit', () => { box.hidden = true; });
}

// Le talkie occupe exactement l'écran (entre le haut de la carte et la barre du bas) :
// seule la liste des messages défile, plus besoin de faire défiler toute la page.
let fitBound = false;
export function fitChat() {
  // La hauteur est gérée en CSS (body.chat-mode) ; ici on mesure juste la barre d'onglets et on colle la liste en bas.
  const tab = document.querySelector('.tabbar');
  if (tab) document.body.style.setProperty('--tabh', `${tab.offsetHeight}px`);
  const box = $('#chat-list');
  const stick = () => { if (box && box.isConnected) box.scrollTop = box.scrollHeight; };
  stick(); requestAnimationFrame(stick); setTimeout(stick, 300);
  if (!fitBound) {
    fitBound = true;
    // La page fait exactement la hauteur visible (clavier compris, même si le navigateur ne redimensionne pas la page).
    const setVh = () => { const vv = window.visualViewport; document.documentElement.style.setProperty('--vvh', `${Math.round(vv ? vv.height : window.innerHeight)}px`); document.documentElement.style.setProperty('--vvt', `${Math.round(vv ? Math.max(0, vv.offsetTop) : 0)}px`); };
    // Android : fermer le clavier avec la flèche ne retire pas le curseur du champ. On le détecte (la zone visible
    // regrandit) et on quitte le mode « clavier » pour retrouver le titre, les onglets et la barre du bas.
    let fullH = window.visualViewport?.height || window.innerHeight; let kbSeen = false;
    const kbWatch = () => {
      const h = window.visualViewport?.height || window.innerHeight;
      if (!document.body.classList.contains('typing')) { fullH = Math.max(fullH, h); kbSeen = false; return; }
      if (h < fullH * 0.78) kbSeen = true;
      else if (kbSeen && h > fullH * 0.9) { kbSeen = false; document.body.classList.remove('typing'); document.activeElement?.blur?.(); }
    };
    const refit = () => { kbWatch(); setVh(); if (!document.body.classList.contains('chat-mode')) return; window.scrollTo(0, 0); const b = $('#chat-list'); if (b && b.scrollHeight - b.scrollTop - b.clientHeight < 200) b.scrollTop = b.scrollHeight; };
    setVh();
    window.visualViewport?.addEventListener('scroll', () => { setVh(); if (document.body.classList.contains('chat-mode')) window.scrollTo(0, 0); });
    window.addEventListener('resize', refit);
    window.visualViewport?.addEventListener('resize', refit);
    // Pendant qu'on écrit : on cache les onglets et le titre pour laisser la place au clavier.
    document.addEventListener('focusin', (e) => { if (document.body.classList.contains('chat-mode') && e.target.closest?.('#chat-form')) { document.body.classList.add('typing'); refit(); setTimeout(refit, 150); setTimeout(refit, 400); setTimeout(refit, 800); } });
    document.addEventListener('focusout', (e) => { if (e.target.closest?.('#chat-form')) setTimeout(() => { if (!document.activeElement?.closest?.('#chat-form')) { document.body.classList.remove('typing'); setTimeout(refit, 300); } }, 150); });
  }
}

// Menu d'un message (réactions, répondre, copier, supprimer), double-tap = ❤️.
function bindMessageActions(k) {
  const box = $('#chat-list');
  const input = $('#chat-form [name=t]');
  if (!box) return;
  selected = null; replyTo = null; showReply();
  box.addEventListener('click', async (e) => {
    const c = channels[k];
    const attEl = e.target.closest('[data-file]');
    if (attEl) return openAttachment(attEl.dataset.file, attEl.dataset.name);
    const react = e.target.closest('.react');
    if (react) return toggleReact(k, react.dataset.id, react.dataset.e);
    const q = e.target.closest('[data-q]');
    if (q) return toggleReact(k, selected, q.dataset.q);
    const goto = e.target.closest('.quote');
    if (goto) {
      const row = box.querySelector(`.msg-row[data-id="${CSS.escape(goto.dataset.goto)}"]`);
      if (!row) return toast('Ce message est trop ancien ou a été supprimé.');
      row.scrollIntoView({ block: 'center', behavior: 'smooth' }); row.classList.add('flash'); setTimeout(() => row.classList.remove('flash'), 1400);
      return;
    }
    const act = e.target.closest('[data-act]');
    if (act) {
      const m = c?.msgs.find((x) => x.id === selected);
      selected = null;
      if (!m) return drawMessages();
      if (act.dataset.act === 'reply') {
        replyTo = { id: m.id, name: authorName(k, m).slice(0, 40), text: (m.text || (m.att?.kind === 'img' ? '📷 Photo' : '📄 Document')).slice(0, 120) };
        showReply(); input?.focus();
      } else if (act.dataset.act === 'copy') {
        try { await navigator.clipboard.writeText(m.text); toast('Message copié 📋'); } catch { toast('Copie impossible sur cet appareil.', 'error'); }
      } else if (act.dataset.act === 'del') {
        drawMessages();
        if (await modal({ title: 'Supprimer ce message ?', body: '<p>Il disparaîtra pour tout le monde.</p>', confirm: 'Supprimer', danger: true })) {
          try { await backend.del(`${c.path}/${m.id}`); c.msgs = c.msgs.filter((x) => x.id !== m.id); toast('Message supprimé'); } catch (err) { toast(err.message, 'error'); }
        }
      }
      return drawMessages();
    }
    const bubble = e.target.closest('.msg');
    if (bubble) {
      if (e.target.closest('a')) return;
      const id = bubble.closest('.msg-row').dataset.id;
      const now = Date.now();
      if (lastTap.id === id && now - lastTap.t < 320) { lastTap = { id: null, t: 0 }; selected = null; return toggleReact(k, id, '❤️'); }
      lastTap = { id, t: now };
      selected = selected === id ? null : id;
      drawMessages();
      document.body.classList.toggle('msg-menu-open', !!selected);
      return;
    }
    if (selected) { selected = null; drawMessages(); }
    document.body.classList.toggle('msg-menu-open', !!selected);
  });
  // Toucher en dehors du menu le ferme.
  document.addEventListener('pointerdown', (e) => {
    if (!selected || !box.isConnected || e.target.closest('.msg-menu') || e.target.closest('.msg')) return;
    selected = null; document.body.classList.remove('msg-menu-open'); drawMessages();
  });
  box.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('msg')) { e.preventDefault(); e.target.click(); }
    if (e.key === 'Escape' && selected) { selected = null; drawMessages(); }
  });
  box.addEventListener('scroll', () => { if (box.scrollHeight - box.scrollTop - box.clientHeight < 80) $('#chat-new')?.setAttribute('hidden', ''); });
  $('#chat-new')?.addEventListener('click', () => { box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' }); $('#chat-new').hidden = true; });
  $('#reply-bar')?.addEventListener('click', (e) => { if (e.target.closest('.x')) { replyTo = null; showReply(); } });
  const pad = $('#emoji-pad'); const eb = $('#emo-btn');
  eb?.addEventListener('click', () => { pad.hidden = !pad.hidden; eb.setAttribute('aria-expanded', String(!pad.hidden)); });
  pad?.addEventListener('mousedown', (e) => e.preventDefault());
  pad?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-emo]'); if (!b || !input) return;
    const pos = input.selectionStart ?? input.value.length;
    input.value = input.value.slice(0, pos) + b.dataset.emo + input.value.slice(input.selectionEnd ?? pos); input._grow?.();
    const np = pos + b.dataset.emo.length; input.focus(); input.setSelectionRange(np, np);
  });
}
