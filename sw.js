// Service worker : appli installable, hors-ligne de secours, clics sur les notifications, rappel quotidien.
const CACHE = 'hk-shell-v2';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE && k !== 'hk-state') await caches.delete(k);
  await self.clients.claim();
})()));

// Réseau d'abord (le site reste toujours à jour), copie locale si pas de connexion.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    try {
      // « no-cache » : on revalide toujours auprès du serveur, pour ne jamais garder une vieille version du site.
      const res = await fetch(req, { cache: 'no-cache' });
      if (res.ok) { const c = await caches.open(CACHE); c.put(req, res.clone()); }
      return res;
    } catch {
      return (await caches.match(req)) || (await caches.match('./index.html')) || Response.error();
    }
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '#/', self.registration.scope).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) { if ('focus' in w) { await w.focus(); w.navigate?.(url).catch(() => {}); return; } }
    await self.clients.openWindow(url);
  })());
});

// Rappel quotidien (Chrome Android, appli installée) : un des « À faire » mémorisés, ou la porte du calendrier.
self.addEventListener('periodicsync', (e) => {
  if (e.tag !== 'hk-daily') return;
  e.waitUntil((async () => {
    let list = [];
    try { const r = await (await caches.open('hk-state')).match('reminders.json'); if (r) list = (await r.json()).list || []; } catch { /* rien */ }
    const now = new Date();
    if (!list.length && now.getMonth() === 11 && now.getDate() <= 24) list = [{ href: '#/avent', text: `🗓️ La porte n°${now.getDate()} du calendrier t’attend` }];
    if (!list.length) return;
    const pick = list[now.getDate() % list.length];
    await self.registration.showNotification('🎄 Christmas in the Upside Down', { body: pick.text, icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', tag: 'daily', data: { url: pick.href } });
  })());
});
