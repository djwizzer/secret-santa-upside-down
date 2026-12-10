// Application installable (PWA) et notifications.
// Sans serveur, les notifications partent tant que l'appli tourne (ouverte ou en arrière-plan) ;
// un rappel quotidien est aussi programmé quand le navigateur le permet (Chrome Android, appli installée).
import { DEMO } from './backend.js';
import { syncClockFrom } from './clock.js';
import { $, toast, modal } from './ui.js';

let deferred = window.__hkInstall || null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; });
window.addEventListener('appinstalled', () => { deferred = null; window.__hkInstall = null; toast('Appli installée 🎄 Retrouve-la sur ton écran d’accueil !', 'ok'); });

export const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const NKEY = 'hk-notif';

export async function registerSW() {
  if (!('serviceWorker' in navigator)) return null;
  try {
    // Quand une nouvelle version du site est installée, on recharge une fois pour l'afficher.
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!had || sessionStorage.getItem('hk-swreload')) return;
      sessionStorage.setItem('hk-swreload', '1'); location.reload();
    });
    const reg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
    reg.update().catch(() => {});
    return reg;
  } catch { return null; }
}
// ---------- Mise à jour obligatoire ----------
// version.json change à chaque publication. On le relit régulièrement : si la version a changé,
// l'appli se recharge toute seule (ou dès que possible si la personne est en train d'écrire ou de jouer).
let bootVersion = null;
let pending = null;
async function readVersion() {
  const r = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
  if (!r.ok) throw new Error('version');
  const v = String((await r.json()).v || '');
  syncClockFrom(r); // réponse fraîche du serveur (une copie hors-ligne ne serait pas du JSON)
  return v;
}
function busy() {
  const a = document.activeElement;
  const typing = a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && a.type !== 'checkbox' && a.type !== 'radio')) && a.value;
  return !!(typing || document.querySelector('.arc-stage.playing, .show-stage.live'));
}
async function applyUpdate(v) {
  // Garde-fou : une seule tentative par version, pour ne jamais boucler.
  if (sessionStorage.getItem('hk-upd') === v) { showUpdateBar(v, true); return; }
  if (busy() && document.visibilityState === 'visible') { showUpdateBar(v); return; }
  sessionStorage.setItem('hk-upd', v);
  try { const reg = await navigator.serviceWorker?.getRegistration(); await reg?.update(); } catch { /* rien */ }
  try { for (const k of await caches.keys()) if (k !== 'hk-state') await caches.delete(k); } catch { /* rien */ }
  location.reload();
}
function showUpdateBar(v, manual = false) {
  pending = v;
  if (document.getElementById('upd-bar')) return;
  const b = document.createElement('button');
  b.id = 'upd-bar'; b.type = 'button'; b.className = 'upd-bar';
  b.innerHTML = '✨ <b>Nouvelle version du site !</b> Touche ici pour la charger';
  b.addEventListener('click', () => { sessionStorage.removeItem('hk-upd'); applyUpdate(v); });
  document.body.appendChild(b);
  if (!manual) setTimeout(() => { if (pending && !busy()) applyUpdate(pending); }, 20000);
}
async function checkVersion() {
  try {
    const v = await readVersion();
    if (!bootVersion) { bootVersion = v; return; }
    if (v && v !== bootVersion) applyUpdate(v);
  } catch { /* hors ligne : on réessaiera */ }
}
export function startUpdateWatch() {
  checkVersion();
  setInterval(checkVersion, 90 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') { if (pending && !document.querySelector('.show-stage.live')) applyUpdate(pending); return; }
    checkVersion();
  });
}

export function notifState() {
  if (!('Notification' in window)) return 'unsupported';
  return Notification.permission === 'granted' && localStorage.getItem(NKEY) === '0' ? 'off' : Notification.permission;
}
export const notifOn = () => notifState() === 'granted';

// Affiche une notification système quand l'appli n'est pas au premier plan.
export async function notify(title, body, url = '#/', tag = undefined) {
  if (!notifOn() || document.visibilityState === 'visible') return;
  const opts = { body, icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', tag, renotify: !!tag, data: { url } };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, opts); else new Notification(title, opts);
  } catch { /* pas grave */ }
}
export function setAppBadge(n) {
  if (!('setAppBadge' in navigator)) return;
  (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
}
// Mémorise les rappels du moment pour le rappel quotidien du service worker.
export async function saveReminders(list) {
  if (!('caches' in window) || DEMO) return;
  try {
    const c = await caches.open('hk-state');
    await c.put('reminders.json', new Response(JSON.stringify({ at: Date.now(), list: list.slice(0, 6).map(([href, text]) => ({ href, text })) }), { headers: { 'content-type': 'application/json' } }));
  } catch { /* rien */ }
}
async function enableNotif() {
  if (!('Notification' in window)) return toast('Ton navigateur ne gère pas les notifications. Installe d’abord l’appli sur ton écran d’accueil.', 'error');
  localStorage.removeItem(NKEY);
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return toast('Notifications refusées. Tu peux les autoriser dans les réglages du navigateur.', 'error');
  const reg = await registerSW();
  try { await reg?.periodicSync?.register('hk-daily', { minInterval: 12 * 3600e3 }); } catch { /* pas dispo */ }
  try { await reg?.showNotification('🔔 Notifications activées', { body: 'Tu seras prévenu des messages de ton Secret Santa, des mentions et des réactions.', icon: 'icons/icon-192.png', badge: 'icons/badge-96.png' }); } catch { /* rien */ }
  toast('Notifications activées 🔔', 'ok');
}

export function appCardsHtml() {
  const st = notifState();
  const install = isStandalone() ? '' : `
    <div class="card app-card">
      <span class="app-ico">📲</span>
      <div><b>Installer l’appli</b><small>${isIOS() ? 'Sur iPhone : touche <b>Partager</b> <span aria-hidden="true">⎋</span> puis <b>« Sur l’écran d’accueil »</b>.' : 'Ajoute Christmas in the Upside Down sur ton écran d’accueil, comme une vraie appli.'}</small></div>
      <button type="button" class="btn small primary install-btn">Installer</button>
    </div>`;
  const notif = st === 'unsupported' ? (isIOS() && !isStandalone() ? `<div class="card app-card"><span class="app-ico">🔔</span><div><b>Notifications</b><small>Sur iPhone, installe d’abord l’appli (ci-dessus) puis reviens ici pour les activer.</small></div></div>` : '') : `
    <div class="card app-card">
      <span class="app-ico">🔔</span>
      <div><b>Notifications</b><small>${st === 'granted' ? 'Activées : messages de ton Santa ou protégé, mentions @, réactions et rappels.' : st === 'denied' ? 'Bloquées dans les réglages du navigateur.' : 'Sois prévenu quand ton Santa t’écrit, quand on te mentionne, et pour les rappels.'}</small></div>
      ${st === 'granted' ? '<button type="button" class="btn small ghost notif-off">Couper</button>' : st === 'denied' ? '' : '<button type="button" class="btn small primary notif-on">Activer</button>'}
    </div>`;
  return install || notif ? `<h3 class="section" id="app-cards">📱 Appli et notifications</h3>${install}${notif}` : '';
}
export function bindAppCards(rerender = () => location.reload()) {
  document.querySelectorAll('.install-btn').forEach((b) => b.addEventListener('click', async () => {
    deferred = deferred || window.__hkInstall || null;
    if (deferred) {
      window.__hkInstall = null;
      deferred.prompt();
      const r = await deferred.userChoice.catch(() => null);
      deferred = null;
      if (r?.outcome === 'accepted') b.hidden = true;
      return;
    }
    // Pas de fenêtre d'installation automatique : on explique comment faire à la main.
    const ua = navigator.userAgent;
    const steps = isIOS()
      ? '<ol class="install-steps"><li>Ouvre le site dans <b>Safari</b>.</li><li>Touche le bouton <b>Partager</b> (le carré avec une flèche ↑).</li><li>Choisis <b>« Sur l’écran d’accueil »</b> puis <b>Ajouter</b>.</li></ol>'
      : /SamsungBrowser/i.test(ua)
        ? '<ol class="install-steps"><li>Touche le menu <b>☰</b> en bas à droite.</li><li>Choisis <b>« Ajouter la page à »</b> puis <b>« Écran d’accueil »</b>.</li></ol>'
        : /Firefox/i.test(ua)
          ? '<ol class="install-steps"><li>Touche le menu <b>⋮</b>.</li><li>Choisis <b>« Installer »</b> ou <b>« Ajouter à l’écran d’accueil »</b>.</li></ol>'
          : '<ol class="install-steps"><li>Touche le menu <b>⋮</b> en haut à droite de Chrome.</li><li>Choisis <b>« Ajouter à l’écran d’accueil »</b> puis <b>Installer</b>.</li></ol><p class="small muted">Si Chrome affiche « Impossible d’installer cette appli » : ferme l’onglet, rouvre le site, attends 10 secondes et réessaie. Sinon, « Créer un raccourci » marche aussi.</p>';
    await modal({ title: '📲 Installer l’appli', body: `${steps}<p class="small muted">L’icône 🎄 apparaîtra sur ton écran d’accueil. Ouvre ensuite l’appli depuis cette icône.</p>`, confirm: 'Compris', cancel: null });
  }));
  $('.notif-on')?.addEventListener('click', async () => { await enableNotif(); rerender(); });
  $('.notif-off')?.addEventListener('click', () => { localStorage.setItem(NKEY, '0'); toast('Notifications coupées', 'ok'); rerender(); });
}
