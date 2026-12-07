// En ligne / hors ligne : chaque joueur signale sa présence (presence/{pid} = { at }) toutes les minutes
// tant que le site est ouvert et visible. « En ligne » = signe de vie depuis moins de 5 minutes.
// Anonymat : les canaux Santa ⇄ protégé n'affichent jamais de pastille, et leurs messages arrivent
// avec un retard aléatoire (voir chat.js), pour qu'on ne puisse pas deviner qui répond selon qui est en ligne.
import { backend, DEMO } from './backend.js';

const ONLINE_MS = 5 * 60e3;
const HIDE_KEY = DEMO ? 'hk-invisible-demo' : 'hk-invisible';
let mePid = null;
let beat = null;
let poll = null;
let cache = { at: 0, map: {} };

export const isInvisible = () => localStorage.getItem(HIDE_KEY) === '1';

async function ping() {
  if (!mePid || document.visibilityState !== 'visible') return;
  try { await backend.set(`presence/${mePid}`, { at: isInvisible() ? '' : new Date().toISOString() }); } catch { /* règles pas encore collées : pas grave */ }
}
export function startPresence(pid) {
  if (mePid === pid && beat) return;
  stopPresence();
  mePid = pid;
  ping();
  beat = setInterval(ping, 60e3);
  document.addEventListener('visibilitychange', onVis);
  if (!poll) poll = setInterval(() => refreshPresence(true), 90e3);
}
function onVis() { if (document.visibilityState === 'visible') { ping(); refreshPresence(true); } }
export function stopPresence() {
  clearInterval(beat); beat = null; mePid = null;
  document.removeEventListener('visibilitychange', onVis);
}
export async function setInvisible(on) {
  if (on) localStorage.setItem(HIDE_KEY, '1'); else localStorage.removeItem(HIDE_KEY);
  await ping();
  await refreshPresence(true);
}

export async function loadPresence(force = false) {
  if (!force && Date.now() - cache.at < 30e3) return cache.map;
  try {
    const list = await backend.list('presence');
    cache = { at: Date.now(), map: Object.fromEntries(list.map((x) => [x.id, x.at || ''])) };
  } catch { cache = { at: Date.now(), map: cache.map }; }
  return cache.map;
}
export function isOnline(pid) {
  if (pid === mePid) return !isInvisible();
  const at = cache.map[pid];
  return !!at && Date.now() - new Date(at).getTime() < ONLINE_MS;
}
export function onlineCount(pids) { return pids.filter(isOnline).length; }

// Pastille : <i data-pres="pid">. Mise à jour en place, sans redessiner la page.
export const dot = (pid) => `<i class="pdot ${isOnline(pid) ? 'on' : 'off'}" data-pres="${pid}" title="${isOnline(pid) ? 'En ligne' : 'Hors ligne'}" aria-label="${isOnline(pid) ? 'En ligne' : 'Hors ligne'}"></i>`;
export function paintDots() {
  document.querySelectorAll('[data-pres]').forEach((el) => {
    const on = isOnline(el.dataset.pres);
    el.classList.toggle('on', on); el.classList.toggle('off', !on);
    el.title = on ? 'En ligne' : 'Hors ligne'; el.setAttribute('aria-label', el.title);
  });
  document.querySelectorAll('[data-online-count]').forEach((el) => {
    const pids = (el.dataset.onlineCount || '').split(',').filter(Boolean);
    el.textContent = String(onlineCount(pids));
  });
}
export async function refreshPresence(force = false) { await loadPresence(force); paintDots(); }
