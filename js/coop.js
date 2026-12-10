// Énigmes collectives : un code découpé en morceaux. Chaque agent reçoit UN chiffre et SA place,
// il faut tout mettre en commun (dans le talkie) pour reconstituer le code. Facultatif, +15 pts par agent qui valide.
// coop/{id} = { open, len, salt, hash, n, createdAt } ; coop/{id}/frags/{pid} = { pos, digit } (lisible par le joueur seulement).
import { nowIso } from './clock.js';
import { backend } from './backend.js';
import { $, esc, toast } from './ui.js';
import { sfx } from './sound.js';
import { hashAnswer, randomId, randomInt } from './crypto.js';
import { isKid } from './game.js';

export const COOP = [
  { id: 'c1', after: 'chapitres 1 à 3', e: '🔐', t: 'Le Coffre du Club',
    intro: 'Le Dr Winter a rangé les gaufres de secours dans un coffre. Par sécurité, elle a découpé le code en morceaux et en a confié <b>un à chaque agent</b>. Seul, personne ne peut l’ouvrir. Ensemble, si !',
    win: 'Clac ! Le coffre s’ouvre : 47 gaufres, une lampe torche et un mot : « Bravo l’équipe. Je savais que vous sauriez parler entre vous (pour une fois). »' },
  { id: 'c2', after: 'chapitres 4 à 6', e: '📡', t: 'La Fréquence perdue',
    intro: 'Le Krampus brouille les ondes. Pour joindre le Dr Winter, il faut régler la radio sur la bonne fréquence... mais chaque agent n’en a capté <b>qu’un seul chiffre</b>. Mettez tout en commun !',
    win: 'Kshhh... « Ici Winter, je vous reçois 5 sur 5 ! Le Krampus vient de perdre son antenne. Et ses moufles. » Bien joué, le Club !' },
  { id: 'c3', after: 'chapitres 7 à 9', e: '🌀', t: 'La Combinaison du Portail',
    intro: 'Dernière étape : le portail de l’Upside Down se referme avec une combinaison géante. Chaque agent en détient <b>un morceau</b>. Si un seul manque, le portail reste ouvert...',
    win: 'Le portail se referme dans un grand « VLOUF ». Les guirlandes se rallument partout à Hawkins. Le Club des Lumières a sauvé Noël, tous ensemble !' },
];
export const coopKey = (id) => `coop_${id}`;
const notesKey = (id, pid) => `hk-coop-${id}-${pid}`;

export function coopPlayers(people) { return people.filter((p) => p.firstName && (p.uid || (isKid(p) && p.parent))); }

// ---------- Organisateur ----------
export async function launchCoop(id) {
  const people = coopPlayers(await backend.list('participants'));
  if (!people.length) throw new Error('Aucun joueur inscrit.');
  const len = Math.max(4, Math.min(12, people.length));
  const code = Array.from({ length: len }, () => String(randomInt(10))).join('');
  const salt = randomId(16);
  const order = people.map((p) => [Math.random(), p]).sort((a, b) => a[0] - b[0]).map(([, p]) => p);
  // Supprime les anciens morceaux (relance), puis distribue : chaque joueur a 1 morceau (plus si moins de 4 joueurs).
  const old = await backend.list(`coop/${id}/frags`).catch(() => []);
  const ops = old.map((f) => ({ type: 'delete', path: `coop/${id}/frags/${f.id}` }));
  const frags = {};
  order.forEach((p, i) => { frags[p.id] = [i % len]; });
  for (let pos = order.length; pos < len; pos++) frags[order[pos % order.length].id].push(pos);
  for (const [pid, list] of Object.entries(frags)) ops.push({ type: 'set', path: `coop/${id}/frags/${pid}`, data: { parts: list.map((pos) => ({ pos: pos + 1, digit: code[pos] })) } });
  ops.push({ type: 'set', path: `coop/${id}`, data: { open: true, len, salt, hash: await hashAnswer(code, salt), n: people.length, createdAt: new Date().toISOString() } });
  await backend.batch(ops);
}

// ---------- Joueur ----------
export function coopListHtml(docs, progress) {
  return `<h3 class="section">🤝 Énigmes collectives <small class="muted">(facultatives)</small></h3>
    <p class="small muted expert-note">Chaque agent reçoit <b>un chiffre et sa place</b>. Partagez-les dans le talkie pour reconstituer le code ensemble. <b>+15 pts</b> pour chaque agent qui valide.</p>
    <div class="acts coop">${COOP.map((c) => {
      const d = docs.find((x) => x.id === c.id);
      const open = d?.open;
      return `<a class="act card ${open ? '' : 'locked'} ${progress[coopKey(c.id)] ? 'done' : ''}" href="${open ? `#/coop/${c.id}` : '#/enigmes'}">
        <span class="act-n">${c.e}</span><span class="act-body"><b>${esc(c.t)}</b><small>${progress[coopKey(c.id)] ? 'Code trouvé ✓' : open ? 'Disponible : à faire ensemble !' : `Après les ${c.after}`}</small></span>
        <span class="act-state">${progress[coopKey(c.id)] ? '✓' : open ? '›' : '🔒'}</span></a>`;
    }).join('')}</div>`;
}

export async function coopPage(me, id) {
  const c = COOP.find((x) => x.id === id);
  const d = c && await backend.get(`coop/${id}`);
  if (!c || !d?.open) throw new Error('Cette énigme collective n’est pas encore ouverte.');
  const frag = await backend.get(`coop/${id}/frags/${me.pid}`).catch(() => null);
  const parts = frag?.parts || [];
  let notes = {};
  try { notes = JSON.parse(localStorage.getItem(notesKey(id, me.pid)) || '{}'); } catch { /* rien */ }
  parts.forEach((x) => { notes[x.pos] = x.digit; });
  const people = coopPlayers(await backend.list('participants'));
  const solvedBy = people.filter((p) => p.progress?.[coopKey(id)]);
  const done = me.participant.progress?.[coopKey(id)];
  const share = parts.map((x) => `case ${x.pos} = ${x.digit}`).join(', ');
  return `<a href="#/enigmes" class="back">‹ Retour</a>
    <div class="card coop-card">
      <p class="eyebrow">🤝 Énigme collective</p>
      <h2>${c.e} ${esc(c.t)}</h2>
      <p>${c.intro}</p>
      ${parts.length ? `<div class="my-frag">${parts.map((x) => `<div><small>Ta case</small><b>${x.pos}</b></div><div><small>Ton chiffre</small><b class="dg">${x.digit}</b></div>`).join('')}</div>
        <a class="btn" href="#/tchat?msg=${encodeURIComponent(`🤝 ${c.t} : mon morceau → ${share} #/coop/${id}`)}">📻 Partager mon morceau dans le talkie</a>`
        : '<p class="card note-clue">Tu es arrivé après la distribution des morceaux : tu n’en as pas, mais tu peux aider à les rassembler dans le talkie !</p>'}
    </div>
    <button type="button" class="btn ghost share-inline" data-share="#/coop/${id}">🔗 Inviter le groupe sur cette énigme</button>
    <div class="card">
      <p class="eyebrow">🧩 Le code (${d.len} chiffres)</p>
      <p class="small muted">Note ici les chiffres partagés par les autres (c’est enregistré sur ton téléphone), puis valide.</p>
      <form id="coop-form">
        <div class="code-grid" style="--n:${d.len}">${Array.from({ length: d.len }, (_, i) => {
          const pos = i + 1; const mine = parts.some((x) => x.pos === pos);
          return `<label><small>${pos}</small><input inputmode="numeric" maxlength="1" pattern="[0-9]" data-pos="${pos}" value="${esc(notes[pos] ?? '')}" ${mine ? 'readonly class="mine"' : ''} aria-label="Case ${pos}"></label>`;
        }).join('')}</div>
        ${done ? `<p class="card note-clue">✅ Code trouvé ! ${c.win}</p>` : '<button class="btn primary big">Valider le code</button>'}
      </form>
      <p class="small muted">${solvedBy.length}/${people.length} agents ont déjà validé${solvedBy.length ? ` : ${solvedBy.map((p) => esc(p.firstName)).join(', ')}` : ''}.</p>
    </div>`;
}

export function bindCoopPage(me, id, rerender) {
  const inputs = [...document.querySelectorAll('.code-grid input')];
  const save = () => {
    const notes = {};
    inputs.forEach((i) => { if (i.value) notes[i.dataset.pos] = i.value; });
    localStorage.setItem(notesKey(id, me.pid), JSON.stringify(notes));
  };
  inputs.forEach((inp, k) => inp.addEventListener('input', () => {
    inp.value = inp.value.replace(/\D/g, '').slice(-1);
    save();
    if (inp.value) { const next = inputs.slice(k + 1).find((x) => !x.readOnly); next?.focus(); }
  }));
  $('#coop-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = inputs.map((i) => i.value).join('');
    if (code.length !== inputs.length) { toast('Il manque des chiffres : demandez-les dans le talkie !'); return; }
    const d = await backend.get(`coop/${id}`);
    if (await hashAnswer(code, d.salt) !== d.hash) { sfx('error'); toast('Ce n’est pas le bon code... vérifiez vos morceaux !', 'error'); return; }
    const p = await backend.get(`participants/${me.pid}`);
    const progress = { ...(p.progress || {}), [coopKey(id)]: nowIso() };
    try { await backend.update(`participants/${me.pid}`, { progress }); me.participant.progress = progress; sfx('success'); toast('🎉 Code trouvé ! +15 pts', 'ok'); rerender(); }
    catch (err) { toast(err.message, 'error'); }
  });
}
