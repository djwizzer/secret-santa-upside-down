// Le talkie-walkie : tchat de groupe + canaux anonymes Secret Santa ⇄ protégé, en temps réel.
// Les canaux anonymes utilisent un identifiant secret (cid) tiré au sort avec le tirage et livré
// chiffré aux deux personnes : ni le protégé ni l'organisateur ne savent qui est le Santa.
import { backend, DEMO, newId } from './backend.js';
import { $, esc, toast, modal } from './ui.js';
import { sfx } from './sound.js';
import { cachedReveal, cachedClues, outOfDraw } from './game.js';
import { avatarHtml } from './profile.js';
import { wornHtml } from './extras.js';
import { notify, setAppBadge } from './pwa.js';
let peopleById = {};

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
  return c.msgs.filter((m) => !isMine(k, m) && m.at > seen).length;
}
function markSeen(k) {
  const c = channels[k];
  if (c?.msgs.length) localStorage.setItem(seenKey(k), c.msgs[c.msgs.length - 1].at);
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
  c.unsub = backend.watch(path, MAX, (list) => {
    const before = c.msgs.length ? c.msgs[c.msgs.length - 1].at : '';
    const prevMsgs = c.msgs;
    c.msgs = list;
    const fresh = !first && list.some((m) => m.at > before && !isMine(k, m));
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
      const news = list.filter((m) => m.at > before && !isMine(k, m));
      const last = news[news.length - 1];
      if (ping) notify(`📣 ${ping.name} t’a mentionné`, ping.text, '#/tchat', 'chat-group');
      else if (last && k === 'santa') notify('🎅 Ton Secret Santa t’a écrit', last.text, '#/tchat?c=santa', 'chat-santa');
      else if (last && k === 'protege') notify('🎁 Ton protégé t’a répondu', last.text, '#/tchat?c=protege', 'chat-protege');
      else if (last) notify(`📻 ${last.name} dans le talkie`, last.text, '#/tchat', 'chat-group');
    }
    first = false;
    if (currentKey() === k) { drawMessages(); markSeen(k); if (fresh) sfx('walkie'); } else if (fresh) sfx('click');
    updateChatBadge();
  }, (err) => console.warn('tchat', k, err.message));
}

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
function drawMessages() {
  const k = currentKey();
  const box = $('#chat-list');
  const c = channels[k];
  if (!box || !c) return;
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  let html = ''; let prev = null;
  for (const m of c.msgs) {
    const mine = isMine(k, m);
    if (!prev || dayKey(prev.at) !== dayKey(m.at)) { html += `<div class="day-sep"><span>${esc(dayLabel(m.at))}</span></div>`; prev = null; }
    const cont = !!prev && (k === 'group' ? prev.pid === m.pid : prev.side === m.side) && (new Date(m.at) - new Date(prev.at) < 5 * 60e3);
    const av = m.bot ? `<span class="msg-av">${cont ? '' : '<span class="bot-av">📻</span>'}</span>` : k === 'group' && !mine ? `<span class="msg-av">${cont ? '' : `<a href="#/joueur/${esc(m.pid)}" aria-label="Profil de ${esc(m.name)}">${avatarHtml(peopleById[m.pid] || { firstName: m.name }, 28)}</a>`}</span>` : '';
    const whoHtml = m.bot ? '<b class="who bot-who">📻 Dr Winter · annonce</b>' : k === 'group' ? `<a class="who" href="#/joueur/${esc(m.pid)}">${esc(m.name)}${wornHtml(peopleById[m.pid])}</a>` : `<b class="who">${esc(authorName(k, m))}</b>`;
    const quote = m.rep ? `<button type="button" class="quote" data-goto="${esc(m.rep.id)}"><b>${esc(m.rep.name)}</b><span>${esc(m.rep.text)}</span></button>` : '';
    const pinged = k === 'group' && mentionsMe(m);
    html += `<div class="msg-row ${mine ? 'mine' : ''} ${cont ? 'cont' : ''} ${selected === m.id ? 'sel' : ''}" data-id="${esc(m.id)}">${av}
      <div class="msg-col">
        <div class="msg ${mine ? 'mine' : ''}${pinged ? ' pinged' : ''}${m.bot ? ' bot' : ''}" tabindex="0" aria-haspopup="menu">${mine || cont ? '' : whoHtml}${quote}<p>${k === 'group' ? withMentions(m.text) : esc(m.text)}</p>${m.bot && /^#\/[a-z0-9/_-]*$/i.test(m.go || '') ? `<a class="btn small bot-go" href="${esc(m.go)}">Y aller ›</a>` : ''}<small>${esc(time(m.at))}</small></div>
        ${reactsHtml(k, m)}
        ${selected === m.id ? menuHtml(k, m) : ''}
      </div></div>`;
    prev = m;
  }
  box.innerHTML = html || `<p class="muted center">${k === 'group' ? 'Silence radio... Lance la conversation !' : k === 'santa' ? 'Pose une question à ton Secret Santa : ta taille, tes goûts, une envie précise...' : 'Écris à ton protégé : il ne saura pas que c’est toi.'}</p>`;
  if (atBottom || !box.dataset.init) { box.scrollTop = box.scrollHeight; box.dataset.init = '1'; $('#chat-new')?.setAttribute('hidden', ''); }
  else if (c.msgs.length && c.msgs[c.msgs.length - 1].at > (box.dataset.lastAt || '')) $('#chat-new')?.removeAttribute('hidden');
  if (c.msgs.length) box.dataset.lastAt = c.msgs[c.msgs.length - 1].at;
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

const TABS = [['group', '📻 Groupe'], ['santa', '🎅 Mon Santa'], ['protege', '🎁 Mon protégé']];
export async function chatPage(player, namesOpen = true) {
  startChat(player);
  try { peopleById = Object.fromEntries((await backend.list('participants')).map((p) => [p.id, p])); } catch { /* sans avatars */ }
  const solo = outOfDraw(player.participant);
  const k = solo ? 'group' : (currentKey() || 'group');
  let intro = '';
  let locked = '';
  if (k === 'group') {
    intro = solo ? 'Le canal de tous les joueurs : entraide, indices, chambrage... Les discussions secrètes avec un Santa ou un protégé ne concernent que ceux qui sont dans le tirage.' : 'Le canal de tous les joueurs : entraide, indices, chambrage... <b>Ne dévoile pas ton tirage !</b>';
  } else if (k === 'santa') {
    otherLabel = '🎅 Ton Secret Santa';
    intro = 'Discussion <b>anonyme</b> avec la personne qui t’a tirée au sort. Tu ne sais pas qui c’est, et l’organisateur non plus.';
    if (!channels.santa) locked = 'Pour ouvrir ce canal, décode tes indices au QG (avec ton code secret). Il faut que le tirage ait eu lieu.';
  } else {
    intro = 'Discussion avec la personne que tu gâtes. <b>Elle ne sait pas que c’est toi</b> : tes messages arrivent signés « Ton Secret Santa ».';
    if (!channels.protege) locked = 'Ce canal s’ouvre quand tu as découvert ton tirage (après la révélation).';
    else if (!namesOpen) {
      otherLabel = '🎁 Ton protégé';
      intro = 'Discussion avec la <b>personne mystère</b> que tu gâtes (son prénom se dévoilera plus tard). Elle ne sait pas que c’est toi : tes messages arrivent signés « Ton Secret Santa ».';
    } else {
      const r = cachedReveal(player.pid);
      const to = await backend.get(`participants/${r.to}`).catch(() => null);
      otherLabel = to?.firstName || 'Ton protégé';
      intro = `Discussion avec <b>${esc(otherLabel)}</b>, la personne que tu gâtes. Elle ne sait pas que c’est toi : tes messages arrivent signés « Ton Secret Santa ».`;
    }
  }
  return `
    ${solo ? '' : `<div class="seg chat-tabs">${TABS.map(([id, l]) => `<a href="#/tchat?c=${id}" class="${id === k ? 'active' : ''}">${l}<b class="badge" data-tab-badge="${id}" hidden></b></a>`).join('')}</div>`}
    <p class="lead small">${intro}</p>
    ${locked ? `<div class="card center"><p>🔒 ${locked}</p><a class="btn" href="${k === 'santa' ? '#/' : '#/tirage'}">${k === 'santa' ? 'Aller au QG' : 'Mon tirage'}</a></div>` : `
    <div class="card chat">
      <div id="chat-list" class="chat-list" aria-live="polite"></div>
      <button type="button" id="chat-new" class="chat-new" hidden>↓ Nouveaux messages</button>
      <div id="reply-bar" class="reply-bar" hidden></div>
      <div id="emoji-pad" class="emoji-pad" hidden>${EMOJIS.map((e) => `<button type="button" data-emo="${e}" aria-label="${e}">${e}</button>`).join('')}</div>
      ${k === 'group' ? '<div id="mention-sug" class="mention-sug" role="listbox" aria-label="Mentionner quelqu’un" hidden></div>' : ''}
      <form id="chat-form" class="chat-form">
        <button type="button" class="btn ghost emo-btn" id="emo-btn" aria-label="Émojis" aria-expanded="false">😊</button>
        <input name="t" aria-label="Ton message" maxlength="500" autocomplete="off" placeholder="${k === 'group' ? 'Ton message... (@prénom pour mentionner)' : 'Ton message...'}" required>
        <button class="btn primary" aria-label="Envoyer">📻</button>
      </form>
    </div>`}`;
}
export function bindChatPage() {
  const k = currentKey() || 'group';
  drawMessages();
  markSeen(k);
  updateChatBadge();
  bindMentions();
  bindMessageActions(k);
  const pre = new URLSearchParams(location.hash.split('?')[1] || '').get('mention');
  if (pre && k === 'group') { const i = $('#chat-form [name=t]'); if (i) { i.value = `@${pre} `; i.focus(); } }
  const preMsg = new URLSearchParams(location.hash.split('?')[1] || '').get('msg');
  if (preMsg && k === 'group') { const i = $('#chat-form [name=t]'); if (i) { i.value = preMsg.slice(0, 500); i.focus(); } }
  $('#chat-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = e.target.t;
    const text = input.value.trim().slice(0, 500);
    const c = channels[k];
    if (!text || !me || !c) return;
    input.value = '';
    const at = new Date().toISOString();
    const data = k === 'group' ? { pid: me.pid, name: me.participant.firstName, text, at } : { side: c.side, text, at };
    const rep = replyTo; if (rep) data.rep = rep;
    replyTo = null; showReply(); $('#emoji-pad').hidden = true;
    const box = $('#chat-list'); if (box) box.scrollTop = box.scrollHeight;
    try { await backend.set(`${c.path}/${newId()}`, data); sfx('click'); } catch (err) { input.value = text; replyTo = rep; showReply(); toast(err.message, 'error'); }
  });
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
    input.value = input.value.slice(0, at.start) + ins + input.value.slice(end);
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
    const refit = () => { if (!document.body.classList.contains('chat-mode')) return; window.scrollTo(0, 0); const b = $('#chat-list'); if (b && b.scrollHeight - b.scrollTop - b.clientHeight < 200) b.scrollTop = b.scrollHeight; };
    window.addEventListener('resize', refit);
    window.visualViewport?.addEventListener('resize', refit);
    // Pendant qu'on écrit : on cache les onglets et le titre pour laisser la place au clavier.
    document.addEventListener('focusin', (e) => { if (document.body.classList.contains('chat-mode') && e.target.closest?.('#chat-form')) { document.body.classList.add('typing'); setTimeout(refit, 250); } });
    document.addEventListener('focusout', (e) => { if (e.target.closest?.('#chat-form')) setTimeout(() => { if (!document.activeElement?.closest?.('#chat-form')) document.body.classList.remove('typing'); }, 150); });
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
        replyTo = { id: m.id, name: authorName(k, m).slice(0, 40), text: m.text.slice(0, 120) };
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
      if (selected) box.querySelector('.msg-row.sel .msg-menu')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      return;
    }
    if (selected) { selected = null; drawMessages(); }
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
    input.value = input.value.slice(0, pos) + b.dataset.emo + input.value.slice(input.selectionEnd ?? pos);
    const np = pos + b.dataset.emo.length; input.focus(); input.setSelectionRange(np, np);
  });
}
