// Le Dr Winter poste tout seul dans le talkie de groupe quand il se passe quelque chose
// (surprise lancée, duel tiré au sort, nouveau sondage...). Seulement si l'organisateur l'a activé.
// Chaque annonce a un identifiant fixe (bot_...) : elle n'est jamais postée deux fois.
import { backend } from './backend.js';

export const BOT = { pid: 'winter', name: 'Dr Winter' };
const clean = (s) => String(s).replace(/[^A-Za-z0-9_]/g, '_').slice(0, 80);

export async function botSay(cfg, key, text, go = '') {
  if (!cfg?.game?.bot) return false;
  const id = `bot_${clean(key)}`;
  try {
    if (await backend.get(`chat/${id}`)) return false;
    const doc = { pid: BOT.pid, name: BOT.name, text: String(text).slice(0, 300), at: new Date().toISOString(), bot: true };
    if (go) doc.go = go;
    await backend.set(`chat/${id}`, doc);
    return true;
  } catch { return false; } // déjà postée par quelqu'un d'autre
}
