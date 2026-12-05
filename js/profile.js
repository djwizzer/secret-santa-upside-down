// Profils : avatar (prédéfini ou photo), tailles et goûts — pour aider son Secret Santa.
import { backend } from './backend.js';
import { $, esc, toast } from './ui.js';
import { sfx } from './sound.js';

// Avatars prédéfinis, univers Noël × Stranger Things.
export const AVATARS = [
  { e: '🎅', n: 'Père Noël', bg: '#b3132b' },
  { e: '🧝', n: 'Lutin', bg: '#1f7a3a' },
  { e: '🦌', n: 'Renne', bg: '#7a4a1f' },
  { e: '⛄', n: 'Bonhomme de neige', bg: '#3a6ea5' },
  { e: '🎄', n: 'Sapin', bg: '#145c32' },
  { e: '🧇', n: 'Gaufre', bg: '#c58a1a' },
  { e: '🚲', n: 'Vélo de Hawkins', bg: '#4b2a7a' },
  { e: '🔦', n: 'Lampe torche', bg: '#2a2a40' },
  { e: '👹', n: 'Krampus', bg: '#5a0f12' },
  { e: '📻', n: 'Talkie-walkie', bg: '#3d4a2a' },
  { e: '🎲', n: 'Dé de D&D', bg: '#6a1a5a' },
  { e: '💡', n: 'Guirlande', bg: '#8a6a00' },
];

// Petit rond d'avatar. size en px.
export function avatarHtml(p, size = 40) {
  const a = p?.avatar || '';
  const style = `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.55)}px`;
  if (a.startsWith('data:image/')) return `<span class="av" style="${style}"><img src="${esc(a)}" alt=""></span>`;
  const m = /^p:(\d+)$/.exec(a);
  if (m && AVATARS[+m[1]]) { const av = AVATARS[+m[1]]; return `<span class="av" style="${style};background:${av.bg}">${av.e}</span>`; }
  const letter = (p?.firstName || '?')[0];
  return `<span class="av letter" style="${style}">${esc(letter)}</span>`;
}

// Réduit une photo à 160×160 (JPEG), pour rester léger dans la base.
async function shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = url; });
    const S = 160;
    const c = document.createElement('canvas'); c.width = S; c.height = S;
    const side = Math.min(img.width, img.height);
    c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, S, S);
    let q = 0.82; let out = c.toDataURL('image/jpeg', q);
    while (out.length > 60000 && q > 0.3) { q -= 0.1; out = c.toDataURL('image/jpeg', q); }
    return out;
  } finally { URL.revokeObjectURL(url); }
}

export const PROFILE_FIELDS = [
  ['top', '👕 Taille haut', 'ex. M, 40...'],
  ['bottom', '👖 Taille bas', 'ex. 38, L...'],
  ['shoes', '👟 Pointure', 'ex. 42'],
  ['color', '🎨 Couleur préférée', 'ex. vert sapin'],
  ['likes', '💚 J’adore', 'ex. chocolat noir, jeux de société, BD...'],
  ['dislikes', '🚫 Je n’aime pas / allergies', 'ex. noix, parfums forts...'],
];
const MAXLEN = { likes: 200, dislikes: 200 };

// Résumé des tailles et goûts (sans nom ni photo : on peut le montrer sans dévoiler qui c'est).
export function profileFacts(p) {
  const pr = p?.profile || {};
  const rows = PROFILE_FIELDS.filter(([k]) => pr[k]).map(([k, l]) => `<li><span>${l}</span><b>${esc(pr[k])}</b></li>`);
  return rows.length ? `<ul class="facts-list">${rows.join('')}</ul>` : '';
}

export function profilePage(me) {
  const p = me.participant;
  const pr = p.profile || {};
  return `
    <section class="card profile-card center">
      <div id="av-preview">${avatarHtml(p, 96)}</div>
      <h2>${esc(p.firstName)} ${esc(p.lastName || '')}</h2>
      <p class="muted small">Ton avatar apparaît au classement, dans le talkie-walkie et sur les listes.</p>
    </section>
    <h3 class="section">Choisis ton avatar</h3>
    <div class="card">
      <div class="av-grid">
        ${AVATARS.map((a, i) => `<button type="button" class="av-pick ${p.avatar === `p:${i}` ? 'on' : ''}" data-av="p:${i}" title="${esc(a.n)}" style="background:${a.bg}">${a.e}</button>`).join('')}
      </div>
      <div class="row wrap center">
        <label class="btn small"><input type="file" accept="image/*" id="av-file" hidden>📷 Ma propre photo</label>
        ${p.avatar ? '<button type="button" class="btn small ghost" id="av-clear">Retirer l’avatar</button>' : ''}
      </div>
    </div>
    <h3 class="section">Pour aider ton Secret Santa</h3>
    <form id="profile-form" class="card stack">
      <p class="muted small">Facultatif. Tout le monde peut lire ces infos (sans savoir qui offre à qui) : la personne qui te gâte pourra viser juste !</p>
      ${PROFILE_FIELDS.map(([k, l, ph]) => `<label class="field"><span>${l}</span>${MAXLEN[k]
        ? `<textarea name="${k}" maxlength="${MAXLEN[k]}" rows="2" placeholder="${esc(ph)}">${esc(pr[k] || '')}</textarea>`
        : `<input name="${k}" maxlength="30" placeholder="${esc(ph)}" value="${esc(pr[k] || '')}">`}</label>`).join('')}
      <button class="btn primary">Enregistrer</button>
    </form>`;
}

export function bindProfilePage(me, rerender) {
  const save = async (data, msg) => {
    try {
      await backend.update(`participants/${me.pid}`, data);
      Object.assign(me.participant, data);
      sfx('success'); toast(msg, 'ok'); rerender();
    } catch (err) { toast(err.message, 'error'); }
  };
  document.querySelectorAll('.av-pick').forEach((b) => b.addEventListener('click', () => save({ avatar: b.dataset.av }, 'Avatar enregistré !')));
  $('#av-clear')?.addEventListener('click', () => save({ avatar: '' }, 'Avatar retiré'));
  $('#av-file')?.addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try { save({ avatar: await shrinkPhoto(f) }, 'Photo enregistrée !'); } catch { toast('Impossible de lire cette image.', 'error'); }
  });
  $('#profile-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target;
    const profile = { ...(me.participant.profile || {}), ...Object.fromEntries(PROFILE_FIELDS.map(([k]) => [k, f[k].value.trim().slice(0, MAXLEN[k] || 30)])) };
    save({ profile }, 'Profil enregistré !');
  });
}

// Petit mot laissé en haut d'une liste (directives pour son Secret Santa, ou pour tous sur la mini-liste).
export function listNoteHtml(note, title = '📝 Son mot') {
  return note ? `<div class="card list-note"><p class="eyebrow">${title}</p><p>${esc(note).replace(/\n/g, '<br>')}</p></div>` : '';
}
