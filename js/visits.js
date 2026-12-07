// Suivi des connexions (pour le panneau Stats de l'organisateur).
// Un document par joueur et par jour : visits/{pid}_{AAAAMMJJ} = { p, d, n, h, m, first, last }
//   n = connexions (une nouvelle visite après 30 min d'absence), h = connexions par heure, m = minutes actives.
import { backend, DEMO } from './backend.js';

const GAP = 30 * 60e3; // 30 min sans activité = nouvelle connexion
const BEAT = 2 * 60e3; // toutes les 2 min tant que la page est visible
const ymd = (d = new Date()) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
const seenKey = (pid) => `hk-visit-${DEMO ? 'demo-' : ''}${pid}`;

let cur = null; // { pid, id, doc }
let timer = null;

async function load(pid) {
  const id = `${pid}_${ymd()}`;
  if (cur?.id === id) return cur;
  const doc = await backend.get(`visits/${id}`).catch(() => null);
  cur = { pid, id, doc: doc ? { p: doc.p, d: doc.d, n: doc.n || 0, h: doc.h || {}, m: doc.m || 0, first: doc.first, last: doc.last } : { p: pid, d: ymd(), n: 0, h: {}, m: 0, first: new Date().toISOString(), last: '' } };
  return cur;
}
async function tick(pid, { minutes = 0 } = {}) {
  if (document.visibilityState !== 'visible') return;
  try {
    const now = Date.now();
    const last = Number(localStorage.getItem(seenKey(pid)) || 0);
    const c = await load(pid);
    const fresh = now - last > GAP || !c.doc.n;
    if (fresh) {
      c.doc.n = Math.min(500, c.doc.n + 1);
      const hh = String(new Date().getHours()).padStart(2, '0');
      c.doc.h = { ...c.doc.h, [hh]: (c.doc.h[hh] || 0) + 1 };
    }
    c.doc.m = Math.min(1440, c.doc.m + minutes);
    c.doc.last = new Date().toISOString();
    localStorage.setItem(seenKey(pid), String(now));
    await backend.set(`visits/${c.id}`, c.doc);
  } catch { /* les stats ne doivent jamais gêner le jeu */ }
}
function onVis() { if (cur?.pid && document.visibilityState === 'visible') tick(cur.pid); }
export function trackVisit(pid) {
  if (!pid) return;
  if (cur?.pid === pid && timer) return;
  stopVisits();
  cur = { pid, id: '', doc: null };
  tick(pid);
  timer = setInterval(() => tick(pid, { minutes: 2 }), BEAT);
  document.addEventListener('visibilitychange', onVis);
}
export function stopVisits() {
  clearInterval(timer); timer = null; cur = null;
  document.removeEventListener('visibilitychange', onVis);
}
