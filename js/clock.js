// Heure de référence du site : l'heure du serveur (en-tête Date de version.json), pas celle du téléphone.
// Avancer ou reculer l'horloge du téléphone ne change donc ni l'ordre d'arrivée sur une énigme,
// ni les portes du calendrier de l'Avent. Sans réponse du serveur, on garde l'heure du téléphone.
let offset = 0;
try { offset = Number(sessionStorage.getItem('hk-clock')) || 0; } catch { /* sans */ }
export function syncClockFrom(res) {
  try {
    const t = Date.parse(res?.headers?.get('date') || '');
    if (!t) return;
    const off = t - Date.now();
    // L'en-tête est à la seconde près : on ignore les petits écarts.
    offset = Math.abs(off) > 90000 ? off : 0;
    sessionStorage.setItem('hk-clock', String(offset));
  } catch { /* sans */ }
}
export const clockNow = () => new Date(Date.now() + offset);
export const nowIso = () => clockNow().toISOString();
export const clockOffset = () => offset;
