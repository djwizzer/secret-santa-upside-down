// Tableau de bord de l'organisateur. Il gère tout... sans jamais voir les secrets.
import { backend, DEMO, newId } from './backend.js';
import { state, shell, render, logout, fullName, signOutClean } from './app.js';
import { $, esc, toast, modal, copyText, formatDate } from './ui.js';
import { avatarHtml } from './profile.js';
import { loadStory, runDraw, resetDraw, drawStatus, createBonus, DEFAULT_GAME, CHAPTERS, EXPERT, LATE_CHAPTERS, CLUE_CHAPTERS, NAME_CHAPTERS, revealState, nameState, scoreBoard, launchSurprise, SURPRISE_TOPICS, autoSlots } from './game.js';
import { randomId } from './crypto.js';
import { MAX_WORD } from './words.js';
import { resetCustomMusic } from './sound.js';
import { botSay } from './bot.js';
import { monitorHtml, eventsHtml, startTicker } from './monitor.js';
import { ymdOf, duelDraw, duelEligible, ARCADE_META, isKid } from './game.js';

const view = () => $('#view');
const TABS = [
  ['accueil', '🏠', 'Accueil'], ['joueurs', '👥', 'Joueurs'], ['points', '🏆', 'Points'], ['enigmes', '🔦', 'Énigmes'], ['animations', '🎮', 'Animations'],
  ['tirage', '🎲', 'Tirage'], ['stats', '📊', 'Stats'], ['reglages', '⚙️', 'Réglages'],
];
// Anciennes adresses (liens déjà ouverts) → nouveaux onglets.
const ALIAS = { apercu: 'accueil', participants: 'joueurs', jeu: 'enigmes', evenement: 'reglages', compte: 'reglages' };
const TAB_HELP = {
  accueil: 'Où en est la partie, et la prochaine chose à faire.',
  joueurs: 'Inscriptions, liens d’invitation, points et progression.',
  points: 'D’où vient chaque point de chaque joueur, avec la date. Pour repérer une triche.',
  enigmes: 'Ouvrir les chapitres, lancer les surprises, énigmes collectives.',
  animations: 'Duels, arcade, sondages, radio, mode soirée, Dr Winter.',
  tirage: 'Le tirage au sort des Secret Santa.',
  stats: 'Connexions et activité des joueurs.',
  reglages: 'Date, lieu, budget, messages, musique, ton compte.',
};
// Découpe la grosse page « Jeu » en sections réutilisées par plusieurs onglets.
const pick = (html, tags) => tags.map((t) => { const m = html.split(`<!--S:${t}-->`)[1]; return m ? m.split('<!--S:')[0].replace(/<h3 class="section">[^<]*<\/h3>/g, '') : ''; }).join('');
const sec = (title, inner, open = true) => `<details class="adm-sec" ${open ? 'open' : ''}><summary>${title}</summary><div class="adm-sec-body">${inner}</div></details>`;
const inviteLink = (pid, key) => `${location.origin}${location.pathname}#/rejoindre?p=${pid}&k=${key}`;

export async function pageAdmin(tab = 'apercu') {
  if (!state.isAdmin) return adminGate();
  tab = ALIAS[tab] || tab;
  if (!TABS.some(([id]) => id === tab)) tab = 'accueil';
  const stats = async () => (await import('./stats.js')).statsTab();
  const points = async () => (await import('./audit.js')).auditTab();
  const joueurs = async () => `${await participants()}${sec('📈 Progression et points', pick(await jeu(), ['progress', 'adj']), false)}`;
  const enigmes = async () => { const j = await jeu(); return `${sec('🔓 Ouvrir les chapitres', pick(j, ['open', 'open3', 'open2']))}${sec('🎲 Énigmes surprises et bonus', pick(j, ['bonus']))}${sec('🤝 Énigmes collectives', pick(j, ['coop']), false)}`; };
  const animations = async () => { const j = await jeu(); const S = await import('./show.js'); return `${sec('🎬 Événement spécial : jeu télé', S.adminShowHtml(state.config))}${sec('✨ Fonctions du jeu (visibles ou cachées)', pick(j, ['news']))}${sec('⚔️ Duels du jour', pick(j, ['duel']))}${sec('🕹️ Salle d’arcade', pick(j, ['arcade']))}`; };
  const reglages = async () => `${sec('📅 La soirée et les messages', await evenement())}${sec('🔑 Mon compte', await compte(), false)}`;
  const body = await ({ accueil: apercu, joueurs, points, enigmes, animations, tirage, stats, reglages }[tab])();
  const cur = TABS.find(([id]) => id === tab);
  view().innerHTML = shell(`
    <nav class="admin-nav" aria-label="Menu admin">${TABS.map(([id, e, l]) => `<a href="#/admin/${id}" class="${id === tab ? 'active' : ''}" ${id === tab ? 'aria-current="page"' : ''}><span>${e}</span><b>${l}</b></a>`).join('')}<a href="${DEMO ? '#/test' : '?demo=1#/test'}" class="test-tab"><span>🧪</span><b>Test</b></a></nav>
    <header class="adm-head"><h2>${cur[1]} ${cur[2]}</h2><p>${TAB_HELP[tab]}</p></header>
    ${body}`, { title: '', nav: false });
  if (tab === 'stats') (await import('./stats.js')).bindStats();
  else if (tab === 'points') (await import('./audit.js')).bindAudit();
  else if (tab === 'joueurs') { bind.participants(); bind.jeu(); }
  else if (tab === 'enigmes' || tab === 'animations') bind.jeu();
  if (tab === 'animations') bindShowAdmin();
  else if (tab === 'reglages') { bind.evenement(); bind.compte(); }
  else bind[tab]?.();
  startTicker();
  $('#logout')?.addEventListener('click', logout);
}

// ---------- Connexion / création du compte admin ----------
async function adminGate() {
  const lock = await backend.get('meta/adminLock');
  const creating = !lock;
  view().innerHTML = shell(`
    <section class="card narrow">
      <p class="eyebrow">Organisateur</p>
      <h2>${creating ? 'Créer le compte admin' : 'Connexion admin'}</h2>
      ${creating ? '<p>Ce compte est unique : le premier créé devient l’organisateur. Utilise ton vrai e-mail et un mot de passe solide.</p>' : ''}
      ${state.me ? '<p class="warn">Tu es connecté comme joueur : en entrant ici, tu passes directement en admin (ton compte joueur est déconnecté de cet appareil, tu pourras t’y reconnecter ensuite).</p>' : ''}
      <form id="ag" class="stack">
        <label class="field"><span>E-mail</span><input type="email" name="email" required autocomplete="username"></label>
        <label class="field"><span>Mot de passe</span><input type="password" name="pw" minlength="8" required autocomplete="${creating ? 'new-password' : 'current-password'}"></label>
        <button class="btn primary big">${creating ? 'Créer et entrer' : 'Entrer'}</button>
      </form>
    </section>`, { nav: false });
  $('#ag').addEventListener('submit', async (e) => {
    e.preventDefault();
    const { email, pw } = e.target;
    try {
      const btn = e.target.querySelector('button'); btn.disabled = true; btn.textContent = 'Connexion…';
      // Joueur connecté sur cet appareil : on le déconnecte proprement avant d'entrer en admin (une seule connexion suffit).
      if (backend.user() || state.me) await signOutClean();
      if (creating) {
        if (pw.value.length < 8) throw new Error('8 caractères minimum.');
        let u;
        try { u = await backend.signUp(email.value.trim(), pw.value); } catch (err) {
          // Compte créé lors d'un essai précédent interrompu : on s'y connecte et on termine la création.
          if (err.code !== 'auth/email-already-in-use') throw err;
          u = await backend.signIn(email.value.trim(), pw.value);
        }
        await backend.batch([
          { type: 'set', path: `admins/${u.uid}`, data: { email: email.value.trim(), at: new Date().toISOString() } },
          { type: 'set', path: 'meta/adminLock', data: { uid: u.uid } },
        ]);
        await backend.set('config/game', DEFAULT_GAME, true);
      } else {
        try { await backend.signIn(email.value.trim(), pw.value); }
        catch (err) {
          if (/credential|password|user-not-found|invalid-email/i.test(err.code || err.message)) throw err;
          await new Promise((r) => setTimeout(r, 600));
          await backend.signIn(email.value.trim(), pw.value); // un 2e essai automatique si la 1re tentative a buté sur la déconnexion
        }
      }
      // On attend que la session admin soit bien enregistrée avant de recharger.
      for (let i = 0; i < 20 && !backend.user(); i++) await new Promise((r) => setTimeout(r, 100));
      location.hash = '#/admin';
      location.reload();
    } catch (err) { const b = e.target.querySelector('button'); if (b) { b.disabled = false; b.textContent = creating ? 'Créer et entrer' : 'Entrer'; } toast(err.message, 'error'); }
  });
}

// ---------- Données ----------
async function loadPeople() {
  const [people, invites] = await Promise.all([backend.list('participants'), backend.list('invites')]);
  const inv = Object.fromEntries(invites.map((i) => [i.id, i]));
  const counts = await Promise.all(people.map((p) => (inv[p.id]?.listId ? backend.list(`wishlists/${inv[p.id].listId}/wishes`).then((w) => w.length).catch(() => 0) : 0)));
  const minis = await Promise.all(people.map((p) => backend.list(`minilists/${p.id}/items`).then((w) => w.length).catch(() => 0)));
  return people.map((p, i) => ({ ...p, key: inv[p.id]?.key, listId: inv[p.id]?.listId, wishes: counts[i], minis: minis[i] }))
    .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
}

// ---------- Aperçu ----------
async function apercu() {
  const { event, game } = state.config;
  const people = await loadPeople();
  const draw = await drawStatus();
  const joined = people.filter((p) => p.uid || (p.kid && p.parent)).length;
  const steps = [
    [!!event.date, 'Configurer l’événement (date, lieu, budget)', 'reglages'],
    [people.length >= 3, `Ajouter les participants (${people.length}/${event.max})`, 'joueurs'],
    [people.length > 0 && joined === people.length, `Tout le monde inscrit (${joined}/${people.length})`, 'joueurs'],
    [game.act1, 'Acte I ouvert (portail + listes)', 'enigmes'],
    [!!draw, 'Tirage effectué (quand tout le monde est inscrit)', 'tirage'],
    [!!event.revealAt, `Date de révélation du tirage choisie${event.revealAt ? ` (${formatDate(event.revealAt)})` : ''}`, 'reglages'],
    [CLUE_CHAPTERS.every((c) => game[c]), `Chapitres 1 à 3 ouverts (${CLUE_CHAPTERS.filter((c) => game[c]).length}/3)`, 'enigmes'],
    [revealState(state.config, people, '').open, `Tirage révélé à tous (${revealState(state.config, people, '').finished}/${joined} ont fini les 3 premiers chapitres)`, 'enigmes'],
    [nameState(state.config, people, '').open, `Prénoms révélés (${nameState(state.config, people, '').finished}/${joined} ont fini les chapitres 4 à 6)`, 'enigmes'],
    [CHAPTERS.every((c) => game[c]), `Tous les chapitres ouverts (${CHAPTERS.filter((c) => game[c]).length}/${CHAPTERS.length})`, 'enigmes'],
    [game.act4, 'Acte IV lancé le soir de la fête', 'enigmes'],
  ];
  const next = steps.find(([ok]) => !ok);
  const doneN = steps.filter(([ok]) => ok).length;
  const mon = monitorHtml(state.config, people);
  const evs = eventsHtml(state.config, { duel: !!game.duel });
  const openBonus = (await backend.list('bonus').catch(() => [])).filter((x) => x.open).length;
  const tile = (href, e, t, d, id = '') => `<${id ? `button type="button" id="${id}"` : `a href="${href}"`} class="adm-tile"><span>${e}</span><b>${t}</b><small>${d}</small></${id ? 'button' : 'a'}>`;
  return `
    <div class="adm-kpis">
      <div><b>${joined}/${people.length}</b><span>inscrits</span></div>
      <div><b>${people.reduce((n, p) => n + (p.wishes || 0), 0)}</b><span>envies</span></div>
      <div><b>${CHAPTERS.filter((c) => game[c]).length}/${CHAPTERS.length}</b><span>chapitres ouverts</span></div>
      <div><b>${draw ? '✓' : '–'}</b><span>tirage</span></div>
    </div>
    ${next ? `<a class="adm-next" href="#/admin/${next[2]}"><small>👉 Prochaine étape (${doneN}/${steps.length})</small><b>${esc(next[1])}</b><span>Y aller ›</span></a>` : '<div class="adm-next ok"><small>🎉 Tout est prêt</small><b>Toutes les étapes sont faites. Profite de la soirée !</b></div>'}
    <h3 class="section">⚡ Actions rapides</h3>
    <div class="adm-tiles">
      ${tile('', '🎲', 'Lancer une surprise', `${openBonus} ouverte${openBonus > 1 ? 's' : ''} en ce moment`, 'q-surprise')}
      ${tile('#/admin/enigmes', '🔓', 'Ouvrir des chapitres', `${CHAPTERS.filter((c) => game[c]).length}/${CHAPTERS.length} ouverts`)}
      ${tile('#/admin/joueurs', '✉️', 'Liens d’invitation', `${people.length - joined} en attente`)}
      ${tile('#/admin/reglages', '📣', 'Message à tous', event.announce ? 'Un message est affiché' : 'Aucun message')}
      ${tile('#/admin/animations', '⚔️', 'Duels et arcade', game.duel ? 'Duels actifs' : 'Duels cachés')}
      ${tile('#/tv', '📺', 'Mode soirée', 'Écran pour la télé')}
    </div>
    <details class="adm-sec"><summary>✅ Toutes les étapes (${doneN}/${steps.length})</summary><div class="adm-sec-body"><div class="card checklist">${steps.map(([ok, label, tab]) => `<a href="#/admin/${tab}" class="${ok ? 'ok' : ''}"><span>${ok ? '✓' : '○'}</span>${esc(label)}</a>`).join('')}</div></div></details>
    ${mon ? `<details class="adm-sec"><summary>📡 Moniteur des révélations</summary><div class="adm-sec-body">${mon}</div></details>` : ''}
    ${evs ? `<details class="adm-sec"><summary>⏳ Comptes à rebours</summary><div class="adm-sec-body">${evs}</div></details>` : ''}
    <p class="small muted adm-note">🛡️ Anti-triche : ce tableau ne montre jamais le tirage ni les réponses. Pour jouer, utilise ton compte joueur.</p>`;
}

// ---------- Événement ----------
async function evenement() {
  const e = state.config.event;
  const audio = await backend.get('config/audio');
  const toLocal = (iso) => { if (!iso) return ''; const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
  const local = e.date ? e.date.slice(0, 16) : '';
  const revealLocal = toLocal(e.revealAt);
  return `
    <form id="ev" class="card stack">
      <label class="field"><span>Nom de l’événement</span><input name="name" value="${esc(e.name)}" maxlength="60"></label>
      <label class="field"><span>Date et heure de la soirée</span><input type="datetime-local" name="date" value="${esc(local)}"></label>
      <label class="field"><span>🎁 Date de révélation du tirage (pour tout le monde en même temps)</span><input type="datetime-local" name="revealAt" value="${esc(revealLocal)}"><small class="muted">À cette date, si tout le groupe a résolu les 3 premiers chapitres, chacun découvre la <b>liste</b> de la personne qu’il gâte (sans son prénom), peut lui écrire anonymement, et les mini-listes se dévoilent. Tu peux aussi forcer l’ouverture dans l’onglet Énigmes.</small></label>
      <label class="field"><span>🔓 Date de révélation des prénoms</span><input type="datetime-local" name="nameRevealAt" value="${esc(toLocal(e.nameRevealAt))}"><small class="muted">Au tirage, chacun découvre la <b>liste</b> de la personne qu’il gâte (sans son prénom) et peut lui écrire anonymement. Le prénom se dévoile à cette 2e date, quand tout le groupe a fini les chapitres 4 à 6.</small></label>
      <label class="field"><span>Lieu</span><input name="place" value="${esc(e.place)}" maxlength="120"></label>
      <label class="field"><span>Budget par cadeau (€)</span><input type="number" min="0" name="budget" value="${esc(e.budget)}"></label>
      <label class="toggle"><span><b>🍬 Mini-cadeaux</b><small>Chacun peut remplir une mini-liste (facultative) visible par tous, pour qui veut offrir un p’tit cadeau en plus à quelqu’un d’autre que son protégé.</small></span><input type="checkbox" name="miniEnabled" ${e.miniEnabled ? 'checked' : ''}><i></i></label>
      <label class="field"><span>Budget max d’un mini-cadeau (€)</span><input type="number" min="1" name="miniBudget" value="${esc(e.miniBudget)}"></label>
      <label class="field"><span>Nombre maximum de participants</span><input type="number" min="3" max="40" name="max" value="${esc(e.max)}"></label>
      <label class="field"><span>🏆 Récompenses du top 3 au tableau de Hawkins</span><input name="boardPrize" maxlength="200" value="${esc(e.boardPrize || '')}" placeholder="Ex. : 🥇 mug Stranger Things · 🥈 chaussettes moches · 🥉 guirlande"></label>
      <label class="field"><span>📣 Message de l’organisateur (directives affichées sur l’accueil de tous les joueurs)</span><textarea name="announce" rows="3" maxlength="800" placeholder="Ex. : Pensez à remplir vos listes avant dimanche ! Rendez-vous à 19h, tenue de Noël exigée 🎄">${esc(e.announce || '')}</textarea></label>
      <label class="field"><span>Message final (affiché après la grande révélation)</span><textarea name="finalMessage" rows="4" maxlength="1000">${esc(e.finalMessage)}</textarea></label>
      <button class="btn primary">Enregistrer</button>
    </form>
    <h3 class="section">Musique d’ambiance</h3>
    <div class="card stack">
      <p class="small muted">Par défaut, le site joue une musique synthwave originale. Tu peux la remplacer par la tienne : un fichier MP3 (5 Mo maximum) ou l’adresse d’un fichier audio en ligne. Chaque joueur active ou coupe la musique dans le menu ☰, en haut de l’écran.</p>
      ${audio ? `<p>🎵 Musique actuelle : <b>${esc(audio.name || audio.url || 'personnalisée')}</b></p>` : '<p>🎵 Musique actuelle : <b>synthwave d’origine</b></p>'}
      <label class="btn">📁 Envoyer un fichier audio<input type="file" accept="audio/*" id="mfile" hidden></label>
      <form id="murl" class="row"><input name="url" aria-label="Adresse de la musique" type="url" placeholder="...ou https://.../musique.mp3"><button class="btn small">OK</button></form>
      ${audio ? '<button class="btn ghost danger-text" id="mdel">Revenir à la musique d’origine</button>' : ''}
    </div>`;
}

// ---------- Participants ----------
async function participants() {
  const people = await loadPeople();
  const { event } = state.config;
  const draw = await drawStatus();
  const name = (id) => { const p = people.find((x) => x.id === id); return p ? fullName(p) : '?'; };
  // Compteur d'inscrits : un enfant géré par son parent compte comme prêt.
  const ready = (p) => !!p.uid || (p.kid && !!p.parent);
  const done = people.filter(ready);
  const waiting = people.filter((p) => !ready(p));
  return `
    <div class="card signup-count">
      <div class="row between"><b class="big-count">✅ ${done.length} / ${people.length} inscrits</b><button class="btn small ghost" id="refresh-p" type="button">🔄 Actualiser</button></div>
      <div class="bar"><i style="width:${people.length ? (done.length / people.length) * 100 : 0}%"></i></div>
      ${done.length ? `<p class="small">Prêts : ${done.map((p) => `<b>${esc(p.firstName)}</b>${p.joinedAt ? ` <span class="muted">(${esc(formatDate(p.joinedAt))})</span>` : ''}`).join(', ')}</p>` : ''}
      ${waiting.length ? `<p class="small muted">En attente : ${waiting.map((p) => esc(p.firstName)).join(', ')}</p>` : '<p class="small ok">Tout le monde est prêt 🎉</p>'}
      <p class="small muted">La liste se met à jour toute seule toutes les 20 secondes.</p>
    </div>
    ${people.length < event.max ? `
    <form id="addp" class="card row wrap">
      <input name="first" aria-label="Prénom" placeholder="Prénom" required maxlength="40">
      <input name="last" aria-label="Nom" placeholder="Nom" maxlength="40">
      <button class="btn primary">Ajouter</button>
    </form>` : `<div class="card info">Nombre maximum atteint (${event.max}). Modifie-le dans Réglages si besoin.</div>`}
    ${people.length > MAX_WORD ? `<div class="card warn">Au-delà de ${MAX_WORD} joueurs, les fragments en trop seront des « jokers ».</div>` : ''}
    <div class="plist">
      ${people.map((p) => `
        <div class="card prow" data-id="${esc(p.id)}">
          <div class="prow-head">
            ${avatarHtml(p, 40)}
            <div><b>${esc(fullName(p))}</b><small>${p.kid && p.parent ? `🧒 Géré par ${esc(name(p.parent))} · ${p.minis} idée(s) · ${Object.keys(p.progress || {}).length} énigme(s)${p.uid ? ' · a aussi son compte' : ''}` : p.uid ? `✓ Inscrit · ${p.wishes} envie${p.wishes > 1 ? 's' : ''} · ${p.minis} mini · ${Object.keys(p.progress || {}).length} énigme(s)` : '✉️ Invitation pas encore ouverte'}</small></div>
          </div>
          <div class="row wrap">
            ${p.kid && p.parent ? `<span class="small muted">🧒 Pas besoin de lien : ${esc(name(p.parent))} joue pour lui depuis son QG (« L’espace de ${esc(p.firstName)} »).</span>` : `<button class="btn small a-copy">Copier le lien</button>
            <button class="btn small a-share">Partager</button>`}
            <button class="btn small ghost a-rename">Renommer</button>
            <div class="prow-checks"><label class="check nost" title="Énigmes de culture générale au lieu de celles sur Stranger Things"><input type="checkbox" class="a-nost" ${p.noST ? 'checked' : ''}><span>Pas fan de Stranger Things</span></label>
            <label class="check nost" title="Enfant : énigmes adaptées, hors tirage des cadeaux, sa liste est visible par tous"><input type="checkbox" class="a-kid" ${p.kid ? 'checked' : ''} ${draw ? 'disabled' : ''}><span>🧒 Enfant (hors tirage)</span></label>
            ${p.kid ? '' : `<label class="check nost" title="Joue aux énigmes et a sa liste visible par tous, mais n’offre ni ne reçoit de cadeau Secret Santa"><input type="checkbox" class="a-guest" ${p.guest ? 'checked' : ''} ${draw ? 'disabled' : ''}><span>🎟️ Invité (hors tirage)</span></label>`}</div>
            ${p.kid ? `<label class="field inline a-parent-wrap"><span>👨‍👧 Enfant de</span><select class="a-parent"><option value="">— choisir le papa ou la maman —</option>${people.filter((x) => !x.kid).map((x) => `<option value="${esc(x.id)}" ${p.parent === x.id ? 'selected' : ''}>${esc(fullName(x))}</option>`).join('')}</select></label>` : ''}
            ${draw ? '' : `${p.uid ? '<button class="btn small ghost a-reset">Réinitialiser</button>' : ''}<button class="btn small ghost danger-text a-del">Supprimer</button>`}
          </div>
        </div>`).join('') || '<p class="muted">Aucun participant pour l’instant.</p>'}
    </div>
    <h3 class="section">Exclusions</h3>
    <div class="card">
      <p class="small muted">Deux personnes qui ne doivent pas se tirer l’une l’autre (un couple, par exemple).</p>
      ${(event.exclusions || []).map(([a, b], i) => `<div class="row between"><span>${esc(name(a))} ✕ ${esc(name(b))}</span><button class="btn small ghost x-del" data-i="${i}">Retirer</button></div>`).join('')}
      ${people.length >= 2 && !draw ? `
      <form id="exc" class="row wrap">
        <select name="a">${people.map((p) => `<option value="${esc(p.id)}">${esc(fullName(p))}</option>`).join('')}</select>
        <select name="b">${people.map((p, i) => `<option value="${esc(p.id)}" ${i === 1 ? 'selected' : ''}>${esc(fullName(p))}</option>`).join('')}</select>
        <button class="btn small">Ajouter</button>
      </form>` : ''}
    </div>`;
}

// ---------- Tirage ----------
async function tirage() {
  const all = await loadPeople();
  const kids = all.filter((p) => p.kid || p.guest);
  const people = all.filter((p) => !p.kid && !p.guest); // enfants et invités ne participent pas au tirage
  const draw = await drawStatus();
  const missing = people.filter((p) => !p.uid);
  return `
    <div class="card">
      ${draw ? `
        <h2>✓ Tirage effectué</h2>
        <p>${draw.count} participants, le ${esc(formatDate(draw.at))}.</p>
        <p class="muted">Chaque résultat est chiffré avec le code secret de son destinataire. Il n’existe nulle part en clair, et ce tableau ne peut pas le lire.</p>
        <p>Prochaine étape : ouvre les <b>chapitres 1 à 3</b> dans l’onglet Énigmes. Le tirage se révélera à tous à la date choisie dans Réglages, quand tout le groupe les aura résolus (ou si tu forces l’ouverture).</p>
        <button class="btn ghost danger-text" id="reset">Annuler et refaire le tirage</button>` : `
        <h2>Lancer le tirage</h2>
        <ul class="checks">
          <li class="${people.length >= 3 ? 'ok' : ''}">Au moins 3 participants (${people.length})</li>
          ${kids.length ? `<li class="ok">🎟️ Hors tirage (enfants et invités) : ${esc(kids.map((p) => p.firstName).join(', '))}</li>` : ''}
          <li class="${!missing.length && people.length ? 'ok' : ''}">Tout le monde inscrit${missing.length ? ` (manque : ${esc(missing.map((p) => p.firstName).join(', '))})` : ''}</li>
        </ul>
        <p class="muted small">Le tirage forme une grande chaîne (personne ne s’offre de cadeau à soi-même ni en échange direct), choisit le mot final et distribue les fragments. Tout est chiffré sur-le-champ : rien ne s’affiche, même pour toi.</p>
        <button class="btn primary big" id="go" ${people.length >= 3 && !missing.length ? '' : 'disabled'}>🎲 Lancer le tirage</button>`}
    </div>`;
}

// ---------- Jeu ----------
// Duels du jour : qui affronte qui aujourd'hui, qui n'est pas dedans, et bouton pour refaire le tirage avec tout le monde.
async function duelAdminCard(people) {
  const d = ymdOf();
  const day = await backend.get(`duels/${d}`).catch(() => null);
  const name = (pid) => people.find((p) => p.id === pid)?.firstName || '?';
  const elig = duelEligible(people);
  const inDraw = new Set(day ? [...day.pairs.flatMap((x) => [x.a, x.b]), ...(day.bye ? [day.bye] : [])] : []);
  const missing = day ? elig.filter((p) => !inDraw.has(p.id)) : [];
  const out = people.filter((p) => p.firstName && !isKid(p) && !p.progress?.act1);
  const g = day && ARCADE_META.find((x) => x.id === day.game);
  return `<div class="card quick-open duel-admin">
    <p class="eyebrow">⚔️ Duels du jour</p>
    ${day ? `<p class="small">Jeu du jour : <b>${esc(g?.n || day.game)}</b></p>
      <ul class="duel-adm-list">${day.pairs.map((x) => `<li>${esc(name(x.a))} <i>contre</i> ${esc(name(x.b))}</li>`).join('')}${day.bye ? `<li class="muted">${esc(name(day.bye))} : pas d’adversaire (nombre impair)</li>` : ''}</ul>
      ${missing.length ? `<p class="small warn">⚠️ Pas dans le tirage d’aujourd’hui : <b>${esc(missing.map((p) => p.firstName).join(', '))}</b> (arrivés après le tirage).</p>` : '<p class="small muted">✅ Tous les joueurs sont dans le tirage.</p>'}`
      : `<p class="small muted">Pas encore de tirage aujourd’hui : il se fait quand le premier joueur ouvre le site${game0().duel ? '' : ' (et seulement si le Duel du jour est ouvert)'}.</p>`}
    ${out.length ? `<p class="small muted">Pas encore éligibles (Portail pas franchi) : ${esc(out.map((p) => p.firstName).join(', '))}. Les enfants ne font pas de duels.</p>` : ''}
    <button type="button" class="btn ${missing.length ? 'primary' : 'ghost'} small" id="duel-redo">🔁 Refaire le tirage du jour avec tout le monde</button>
  </div>`;
}
function game0() { return state.config.game || {}; }
async function jeu() {
  const story = await loadStory();
  const { game } = state.config;
  const people = (await loadPeople()).filter((p) => p.uid);
  const bonus = await backend.list('bonus');
  const coopDocs = await backend.list('coop').catch(() => []);
  const draw = await drawStatus();
  const rv = revealState(state.config, people, '');
  const nv = nameState(state.config, people, '');
  const sb = scoreBoard(people, state.config);
  const items = [
    ['act1', 'Acte I · ' + story.steps.find((s) => s.id === 'act1').title, 'Énigme d’entrée. Ouvert par défaut.'],
    ...story.steps.filter((s) => s.kind === 'chapter').map((s) => [s.id, s.title, s.expert ? 'Niveau expert : plus de points, pas de légende.' : CLUE_CHAPTERS.includes(s.id) ? 'Ouvre la révélation du tirage. Symboles de légende au fil des chapitres.' : 'Symboles de légende au fil des chapitres.']),
    ['act2', 'Forcer la révélation du tirage maintenant', !draw ? '⚠️ Fais d’abord le tirage.' : `Sinon ça s’ouvre tout seul ${rv.at ? `le ${formatDate(rv.at.toISOString())}` : '(date à régler dans Réglages)'}, quand tout le monde a fini les 3 premiers chapitres (${rv.finished}/${rv.total} prêts). Ceux qui n’ont pas fini prennent un malus.`],
    ['names', 'Forcer la révélation des prénoms maintenant', !draw ? '⚠️ Fais d’abord le tirage.' : `Sinon ça s’ouvre tout seul ${nv.at ? `le ${formatDate(nv.at.toISOString())}` : '(date à régler dans Réglages)'}, quand tout le monde a fini les chapitres 4 à 6 (${nv.finished}/${nv.total} prêts). Ceux qui n’ont pas fini prennent un malus.`],
    ['act4', 'Acte IV · La Soirée', 'À ouvrir le soir même, cadeaux réunis.'],
    ['legendFull', 'Joker : légende complète pour tous', 'Si personne n’a résolu les chapitres le jour J.'],
  ];
  const cols = ['act1', ...CHAPTERS, ...EXPERT, 'act2', ...bonus.map((b) => b.id), 'finale'];
  const c13 = CLUE_CHAPTERS.every((c) => game[c]); const c46 = NAME_CHAPTERS.every((c) => game[c]); const c79 = LATE_CHAPTERS.every((c) => game[c]); const cex = EXPERT.every((c) => game[c]);
  return `
    <!--S:open-->
    <div class="card quick-open">
      <p class="eyebrow">🔦 Ouvrir les énigmes aux joueurs</p>
      <p class="small muted">Les chapitres restent fermés tant que tu ne les ouvres pas. Ouvre les 3 premiers dès que tu veux lancer la course (le tirage peut se faire avant ou après).</p>
      <div class="row wrap">
        <button type="button" class="btn ${c13 ? 'ghost' : 'primary'} open-ch" data-set="1-3" data-on="${c13 ? '0' : '1'}">${c13 ? '✅ Chapitres 1 à 3 ouverts · fermer' : '🔓 Ouvrir les chapitres 1 à 3'}</button>
        <button type="button" class="btn ${c46 ? 'ghost' : ''} open-ch" data-set="4-6" data-on="${c46 ? '0' : '1'}">${c46 ? '✅ Chapitres 4 à 6 ouverts · fermer' : '🔓 Ouvrir les chapitres 4 à 6'}</button>
        <button type="button" class="btn ${c79 ? 'ghost' : ''} open-ch" data-set="7-9" data-on="${c79 ? '0' : '1'}">${c79 ? '✅ Chapitres 7 à 9 ouverts · fermer' : '🔓 Ouvrir les chapitres 7 à 9'}</button>
        <button type="button" class="btn ${cex ? 'ghost' : ''} open-ch" data-set="ex" data-on="${cex ? '0' : '1'}">${cex ? '✅ Niveau expert ouvert · fermer' : '🔥 Ouvrir le niveau expert'}</button>
      </div>
    </div>
    <!--S:news-->
    <div class="card quick-open news-box">
      <p class="eyebrow">✨ Nouveautés</p>
      <p class="small muted">Chaque nouveauté reste cachée aux joueurs tant que tu ne l’ouvres pas. Pour tester avant : active le mode test sur ce téléphone, puis reconnecte-toi avec ton compte joueur.</p>
      ${[['duel', '⚔️ Duel du jour', 'Tirage au sort chaque jour, 2 joueurs s’affrontent sur un jeu d’arcade. +6 pts au gagnant.'], ['polls', '📊 Sondages', 'Chaque joueur peut créer son sondage, tout le monde vote.'], ['radio', '📻 Radio Hawkins', 'Chants de Noël version années 80, dans le menu ☰ en haut de l’écran.'], ['tv', '📺 Mode soirée', 'Écran pour la télé le jour J (à partir de l’heure choisie ci-dessous) : classement en direct, trophées, révélation finale du podium.'], ['presence', '🟢 En ligne / hors ligne', 'Pastille verte ou rouge au classement et dans le talkie. Anonymat protégé : les messages Santa ⇄ protégé arrivent avec 3 à 15 min de retard au hasard.'], ['bot', '🤖 Annonces du Dr Winter', 'Message automatique dans le talkie quand une surprise tombe, un chapitre s’ouvre, un duel est tiré au sort, un sondage est créé.']].map(([k, t, d]) => `<label class="toggle"><span><b>${t} ${game[k] ? '· ouvert' : '· caché'}</b><small>${d}</small></span><input type="checkbox" class="feat" data-k="${k}" ${game[k] ? 'checked' : ''}><i></i></label>`).join('')}
      <form id="tv-form" class="row wrap tv-when"><label class="field"><span>📺 Mode soirée visible par les joueurs le jour J à partir de</span><select name="from">${(() => { const d = state.config.event.date ? new Date(state.config.event.date) : null; const def = d ? `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` : '19:00'; const cur = game.tvFrom || def; return Array.from({ length: 48 }, (_, i) => `${Math.floor(i / 2)}:${i % 2 ? '30' : '00'}`).map((v) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${v.replace(':', ' h ')}</option>`).join(''); })()}</select></label><button class="btn small primary">OK</button>
        <small class="muted">${state.config.event.date ? `Jour J : ${esc(formatDate(state.config.event.date))}. Avant, seul toi le vois (bouton ci-dessous).` : '⚠️ Mets d’abord la date de la soirée dans l’onglet Réglages.'} Il disparaît le lendemain à 6 h.</small></form>
      <div class="row wrap">
        <button type="button" class="btn" id="beta-test">${localStorage.getItem('hk-beta-test') === '1' ? '🧪 Mode test actif sur ce téléphone · arrêter' : '🧪 Tester les nouveautés sur ce téléphone'}</button>
        <a class="btn ghost" href="#/tv">📺 Ouvrir le mode soirée</a>
      </div>
    </div>
    <!--S:duel-->
    ${await duelAdminCard(people)}
    <!--S:arcade-->
    <div class="card quick-open">
      <p class="eyebrow">🕹️ Salle d’arcade</p>
      <p class="small muted">${game.arcade ? 'Ouverte : tous les joueurs voient l’onglet Arcade.' : 'Fermée : les joueurs ne voient pas l’onglet. Pour tester avant, active le mode test sur ce téléphone puis reconnecte-toi avec ton compte joueur.'}</p>
      <div class="row wrap">
        <button type="button" class="btn ${game.arcade ? 'ghost' : 'primary'}" id="arcade-toggle" data-on="${game.arcade ? '0' : '1'}">${game.arcade ? '✅ Arcade ouverte · fermer' : '🔓 Ouvrir l’Arcade à tout le monde'}</button>
        ${game.arcade ? '' : `<button type="button" class="btn" id="arcade-test">${localStorage.getItem('hk-arcade-test') === '1' ? '🧪 Mode test actif sur ce téléphone · arrêter' : '🧪 Tester l’Arcade sur ce téléphone'}</button>`}
        <button type="button" class="btn ghost small" id="arcade-reset">🗑️ Effacer tous les scores</button>
      </div>
    </div>
    <!--S:coop-->
    <div class="card quick-open">
      <p class="eyebrow">🤝 Énigmes collectives</p>
      <p class="small muted">${game.coop ? 'Visibles par tous les joueurs dans l’onglet Énigmes.' : 'Cachées aux joueurs. Pour tester : active le mode test sur ce téléphone puis reconnecte-toi avec ton compte joueur.'} Au lancement, chaque joueur inscrit reçoit un chiffre et sa place (tu ne vois jamais le code).</p>
      <div class="row wrap">
        <button type="button" class="btn ${game.coop ? 'ghost' : 'primary'}" id="coop-toggle" data-on="${game.coop ? '0' : '1'}">${game.coop ? '✅ Visibles par tous · cacher' : '🔓 Rendre visibles à tout le monde'}</button>
        ${game.coop ? '' : `<button type="button" class="btn" id="coop-test">${localStorage.getItem('hk-coop-test') === '1' ? '🧪 Mode test actif sur ce téléphone · arrêter' : '🧪 Tester sur ce téléphone'}</button>`}
      </div>
      <div class="row wrap">${['c1', 'c2', 'c3'].map((id, i) => { const d = coopDocs.find((x) => x.id === id); return `<button type="button" class="btn small ${d?.open ? 'ghost' : ''} coop-launch" data-id="${id}" data-state="${d ? (d.open ? 'open' : 'closed') : 'new'}">${d?.open ? `✅ n°${i + 1} ouverte · fermer` : d ? `🔓 Rouvrir n°${i + 1}` : `🚀 Lancer n°${i + 1} (après ch. ${i * 3 + 1}-${i * 3 + 3})`}</button>`; }).join('')}</div>
      ${coopDocs.length ? '<p class="small muted"><button type="button" class="linklike" id="coop-redo">Relancer une énigme avec un nouveau code…</button></p>' : ''}
    </div>
    <!--S:open2-->
    <form id="jk" class="card row between">
      <span><b>🃏 Jokers par joueur</b><br><small class="muted">Un joker résout une énigme à la place du joueur.</small></span>
      <span class="row"><input type="number" name="n" min="0" max="10" value="${esc(game.jokers ?? 3)}" style="width:70px"><button class="btn small">OK</button></span>
    </form>
    <!--S:open3-->
    <div class="card toggles">
      ${items.map(([id, label, sub]) => `
        <label class="toggle"><span><b>${esc(label)}</b><small>${esc(sub)}</small></span>
          <input type="checkbox" data-g="${id}" ${game[id] ? 'checked' : ''} ${(id === 'act2' || id === 'names') && !draw ? 'disabled' : ''}><i></i></label>`).join('')}
    </div>
    <!--S:progress-->
    <h3 class="section">Progression des joueurs</h3>
    <div class="card scroll-x">
      <table class="progress"><thead><tr><th></th><th>Pts</th>${cols.map((c, i) => `<th title="${esc(c)}">${c === 'finale' ? '🎄' : c.startsWith('b_') ? '✦' + (i - 2 - CHAPTERS.length - EXPERT.length) : c.replace('act', 'A').replace('ch', 'C')}</th>`).join('')}</tr></thead>
      <tbody>${people.map((p) => `<tr><td>${esc(p.firstName)}</td><td><b>${sb.get(p.id)?.pts ?? 0}</b></td>${cols.map((c) => `<td>${(p.jokers || []).includes(c) ? '🃏' : (p.progress || {})[c] ? '✓' : ''}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${cols.length + 2}" class="muted">Personne n’est inscrit.</td></tr>`}</tbody></table>
    </div>
    <!--S:adj-->
    <h3 class="section">⚖️ Ajouter ou retirer des points</h3>
    <div class="card">
      <p class="small muted">Un bonus (+) ou une pénalité (−) sur le score d’un joueur. La raison s’affiche dans le détail de ses points, visible par tous.</p>
      <form id="adj-form" class="stack">
        <select name="pid" aria-label="Joueur" required><option value="">Choisis un joueur…</option>${people.map((p) => `<option value="${esc(p.id)}">${esc(p.firstName)} (${sb.get(p.id)?.pts ?? 0} pts)</option>`).join('')}</select>
        <div class="row"><input name="n" type="number" min="-100" max="100" step="1" value="-5" aria-label="Points (négatif pour retirer)" required style="width:110px"><input name="why" maxlength="60" placeholder="Raison (ex. : triche, retard, fair-play…)" aria-label="Raison" style="flex:1;min-width:0"></div>
        <div class="row wrap"><button type="button" class="btn small ghost adj-q" data-n="-10">−10</button><button type="button" class="btn small ghost adj-q" data-n="-5">−5</button><button type="button" class="btn small ghost adj-q" data-n="5">+5</button><button type="button" class="btn small ghost adj-q" data-n="10">+10</button><button class="btn primary small">Appliquer</button></div>
      </form>
      ${people.filter((p) => (p.adj || []).length).map((p) => (p.adj || []).map((a, i) => `<div class="row between adj-row"><span><b>${esc(p.firstName)}</b> ${a.n > 0 ? '+' : ''}${esc(a.n)} pts <small class="muted">${esc(a.why || '')}</small></span><button type="button" class="btn small ghost adj-del" data-pid="${esc(p.id)}" data-i="${i}">Annuler</button></div>`).join('')).join('')}
    </div>
    <!--S:bonus-->
    <h3 class="section">Énigmes bonus</h3>
    <div class="card">
      <p class="small muted">Dans le tableau : ✓ = résolu, 🃏 = résolu avec un joker.</p>
      <div class="surprise-box">
        <b>🎲 Énigmes surprises</b>
        <small class="muted">Chaque joueur reçoit une énigme différente, tirée d’une banque. Les 3 plus rapides gagnent le plus. Tu joues aussi : tu ne connais pas les réponses !</small>
        <div class="surprise-launch">
          <label class="field"><span>Sujet</span><select id="sur-topic">${SURPRISE_TOPICS.map(([id, l]) => `<option value="${id}">${l}</option>`).join('')}</select></label>
          <div class="row wrap"><button type="button" class="btn primary" id="surprise">🚀 Lancer maintenant</button><button type="button" class="btn" id="surprise-rnd">🎰 Lancer un sujet au hasard</button></div>
        </div>
        <form id="auto-form" class="auto-box">
          <label class="switch-row"><input type="checkbox" name="on" ${game.autoSurprise?.on ? 'checked' : ''}><span><b>⏰ Lancement automatique</b><br><small class="muted">Des surprises tombent toutes seules chaque jour, à une heure au hasard dans le créneau choisi.</small></span></label>
          <div class="auto-grid">
            <label class="field"><span>Par jour</span><select name="perDay">${[1, 2, 3, 4].map((n) => `<option ${Number(game.autoSurprise?.perDay || 1) === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
            <label class="field"><span>Entre</span><select name="from">${Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${Number(game.autoSurprise?.from ?? 10) === h ? 'selected' : ''}>${h} h</option>`).join('')}</select></label>
            <label class="field"><span>Et</span><select name="to">${Array.from({ length: 24 }, (_, h) => h + 1).map((h) => `<option value="${h}" ${Number(game.autoSurprise?.to ?? 21) === h ? 'selected' : ''}>${h} h</option>`).join('')}</select></label>
          </div>
          <label class="field"><span>Sujet des surprises automatiques</span><select name="topic"><option value="random" ${game.autoSurprise?.topic === 'random' ? 'selected' : ''}>🎰 Un sujet au hasard à chaque fois</option>${SURPRISE_TOPICS.map(([id, l]) => `<option value="${id}" ${(game.autoSurprise?.topic || 'mix') === id ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <button class="btn small primary">Enregistrer le réglage</button>
          ${game.autoSurprise?.on ? `<p class="small muted">Aujourd’hui : ${autoSlots(state.config).map((x) => `vers ${x.at.getHours()} h ${String(x.at.getMinutes()).padStart(2, '0')}${x.at <= new Date() ? ' (passée)' : ''}`).join(', ')}. Elles se lancent dès qu’un joueur ouvre le site après l’heure prévue.</p>` : ''}
        </form>
      </div>
      <p class="small muted">Tu peux aussi ajouter tes propres énigmes pour les autres (tu connais la réponse, donc elles ne comptent pas pour toi 😉).</p>
      ${bonus.map((b) => `
        <div class="row between bonus-row" data-id="${esc(b.id)}">
          <span><b>${esc(b.title)}</b></span>
          <span class="row"><label class="toggle mini"><input type="checkbox" class="b-open" ${b.open ? 'checked' : ''}><i></i></label><button class="btn small ghost b-del">Supprimer</button></span>
        </div>`).join('')}
      <form id="bf" class="stack">
        <input name="title" placeholder="Titre" required maxlength="60">
        <textarea name="question" placeholder="Énoncé" rows="3" required maxlength="1000"></textarea>
        <input name="answers" placeholder="Réponses acceptées, séparées par des virgules" required>
        <textarea name="reward" placeholder="Message affiché quand on trouve" rows="2" maxlength="500"></textarea>
        <button class="btn">Créer l’énigme (fermée)</button>
      </form>
    </div>`;
}

// ---------- Compte ----------
async function compte() {
  return `
    <div class="card stack">
      <p>Connecté en admin : <b>${esc(state.user.email)}</b></p>
      <p class="muted small">Pour jouer, déconnecte-toi ici puis ouvre ton propre lien d’invitation (idéalement sur ton téléphone).</p>
      <button class="btn" id="lo">Se déconnecter</button>
      ${DEMO ? '<hr><p class="small">Mode démo : tout est stocké dans ce navigateur.</p><button class="btn ghost danger-text" id="wipe">Effacer toutes les données de démo</button>' : ''}
    </div>`;
}

// ---------- Interactions ----------
// Jeu télé : planifier, tester, annuler, puis valider les points une fois terminé.
async function bindShowAdmin() {
  const S = await import('./show.js');
  const cfg = state.config;
  const save = async (next) => { await backend.set('config/game', { show: next }, true); state.config.game = { ...state.config.game, show: next }; };
  const savePts = async (s, data) => {
    const cur = (await backend.get('config/game')) || {};
    const patch = { show: { ...s, done: true } };
    if (data) patch.showPts = { ...(cur.showPts || {}), [s.sid]: data };
    await backend.set('config/game', patch, true);
    state.config.game = { ...state.config.game, ...patch };
    if (data) toast('🎬 Points du jeu télé ajoutés au tableau de Hawkins', 'ok');
    const st = document.querySelector('.show-adm-state b'); if (st) st.textContent = data ? '✅ Terminé, points validés.' : '✅ Partie d’essai terminée (aucun point).';
  };
  S.bindAdminShow(cfg, save, () => render(), (key, text, go) => botSay(state.config, key, text, go));
  S.adminShowResults(cfg, null, savePts).catch((e) => console.error(e));
}
const bind = {
  accueil() {
    $('#q-surprise')?.addEventListener('click', async () => {
      if (!await modal({ title: '🎲 Lancer une énigme surprise ?', body: '<p>Un sujet au hasard. Chaque joueur reçoit une énigme différente, les plus rapides gagnent le plus de points.</p>', confirm: 'Lancer' })) return;
      try { const t = await launchSurprise('random', state.config); toast(`${t} lancée !`, 'ok'); render(); } catch (err) { toast(err.message, 'error'); }
    });
  },
  evenement() {
    $('#ev').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      const data = {
        name: f.name.value.trim() || 'Christmas in the Upside Down',
        date: f.date.value ? new Date(f.date.value).toISOString() : '',
        place: f.place.value.trim(),
        budget: Number(f.budget.value) || 0,
        miniEnabled: f.miniEnabled.checked,
        miniBudget: Math.max(1, Number(f.miniBudget.value) || 20),
        max: Math.max(3, Number(f.max.value) || 10),
        finalMessage: f.finalMessage.value.trim(),
        announce: f.announce.value.trim(),
        boardPrize: f.boardPrize.value.trim(),
        revealAt: f.revealAt.value ? new Date(f.revealAt.value).toISOString() : '',
        nameRevealAt: f.nameRevealAt.value ? new Date(f.nameRevealAt.value).toISOString() : '',
      };
      try { await backend.set('config/event', data, true); toast('Enregistré', 'ok'); render(); } catch (err) { toast(err.message, 'error'); }
    });
    const clearOld = async () => {
      const old = await backend.list('audio');
      if (old.length) await backend.batch(old.map((d) => ({ type: 'delete', path: `audio/${d.id}` })));
    };
    $('#mfile').addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      if (f.size > 5 * 1024 * 1024) return toast('Fichier trop lourd (5 Mo maximum).', 'error');
      const label = e.target.closest('label');
      label.firstChild.textContent = '⏳ Envoi en cours... ';
      try {
        const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(f); });
        const size = 900000;
        const v = randomId(8);
        await clearOld();
        const n = Math.ceil(b64.length / size);
        for (let i = 0; i < n; i++) await backend.set(`audio/${v}_${i}`, { d: b64.slice(i * size, (i + 1) * size) });
        await backend.set('config/audio', { v, chunks: n, mime: f.type || 'audio/mpeg', name: f.name });
        resetCustomMusic(); toast('Musique enregistrée !', 'ok'); render();
      } catch (err) { toast(err.message, 'error'); label.firstChild.textContent = '📁 Envoyer un fichier audio'; }
    });
    $('#murl').addEventListener('submit', async (e) => {
      e.preventDefault();
      const url = e.target.url.value.trim();
      if (!/^https:\/\//.test(url)) return toast('L’adresse doit commencer par https://', 'error');
      await clearOld();
      await backend.set('config/audio', { url, name: url.split('/').pop() });
      resetCustomMusic(); toast('Musique enregistrée !', 'ok'); render();
    });
    $('#mdel')?.addEventListener('click', async () => {
      await clearOld();
      await backend.del('config/audio');
      resetCustomMusic(); toast('Musique d’origine rétablie', 'ok'); render();
    });
  },
  participants() {
    $('#refresh-p')?.addEventListener('click', () => render());
    // Rafraîchit le compteur tant qu'on reste sur cet onglet (sans gêner une saisie en cours).
    clearInterval(window.__hkSignupTimer);
    window.__hkSignupTimer = setInterval(() => {
      if (!/^#\/admin\/(participants|joueurs)/.test(location.hash) || !$('#refresh-p')) { clearInterval(window.__hkSignupTimer); return; }
      if (document.activeElement && ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
      if (document.querySelector('.modal')) return;
      const y = window.scrollY;
      render().then(() => window.scrollTo(0, y));
    }, 20000);
    $('#addp')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      const pid = newId();
      const listId = randomId(24);
      try {
        await backend.batch([
          { type: 'set', path: `invites/${pid}`, data: { key: randomId(24), listId } },
          { type: 'set', path: `wishlists/${listId}`, data: { pid } },
          { type: 'set', path: `participants/${pid}`, data: { firstName: f.first.value.trim(), lastName: f.last.value.trim(), uid: null, publicKey: null, encPrivKey: null, joinedAt: null, progress: {}, createdAt: new Date().toISOString() } },
        ]);
        toast('Ajouté', 'ok'); render();
      } catch (err) { toast(err.message, 'error'); }
    });
    const rowData = async (el) => (await loadPeople()).find((p) => p.id === el.closest('.prow').dataset.id);
    document.querySelectorAll('.a-copy').forEach((b) => b.addEventListener('click', async () => { const p = await rowData(b); copyText(inviteLink(p.id, p.key)); }));
    document.querySelectorAll('.a-share').forEach((b) => b.addEventListener('click', async () => {
      const p = await rowData(b);
      const text = `🎄 ${p.firstName}, tu es invité(e) au Secret Santa « ${state.config.event.name} » ! Ouvre ton lien personnel (ne le partage pas) :`;
      const url = inviteLink(p.id, p.key);
      if (navigator.share) { try { await navigator.share({ title: 'Secret Santa', text, url }); } catch { /* annulé */ } }
      else window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, '_blank', 'noopener');
    }));
    document.querySelectorAll('.a-parent').forEach((sel) => sel.addEventListener('change', async () => {
      const id = sel.closest('.prow').dataset.id;
      try {
        await backend.update(`participants/${id}`, { parent: sel.value });
        toast(sel.value ? `${sel.selectedOptions[0].textContent} peut maintenant gérer la liste et jouer pour l’enfant depuis son compte` : 'Parent retiré', 'ok');
        render();
      } catch (err) { toast(err.message, 'error'); }
    }));
    document.querySelectorAll('.a-guest').forEach((c) => c.addEventListener('change', async () => {
      const id = c.closest('.prow').dataset.id;
      try { await backend.update(`participants/${id}`, { guest: c.checked }); toast(c.checked ? 'Invité : il joue aux énigmes et a sa liste, mais pas de Secret Santa' : 'Joueur normal : il participe au tirage', 'ok'); }
      catch (err) { c.checked = !c.checked; toast(err.message, 'error'); }
    }));
    document.querySelectorAll('.a-kid').forEach((c) => c.addEventListener('change', async () => {
      const id = c.closest('.prow').dataset.id;
      try { await backend.update(`participants/${id}`, { kid: c.checked }); toast(c.checked ? 'Mode enfant : énigmes adaptées, pas de tirage, liste visible par tous' : 'Joueur adulte : il participe au tirage', 'ok'); }
      catch (err) { c.checked = !c.checked; toast(err.message, 'error'); }
    }));
    document.querySelectorAll('.a-nost').forEach((c) => c.addEventListener('change', async () => {
      const id = c.closest('.prow').dataset.id;
      try { await backend.update(`participants/${id}`, { noST: c.checked }); toast(c.checked ? 'Énigmes « culture générale » pour ce joueur' : 'Énigmes Stranger Things pour ce joueur', 'ok'); }
      catch (err) { c.checked = !c.checked; toast(err.message, 'error'); }
    }));
    document.querySelectorAll('.a-rename').forEach((b) => b.addEventListener('click', async () => {
      const p = await rowData(b);
      const v = await modal({ title: 'Renommer', input: { label: 'Prénom Nom', value: fullName(p) }, confirm: 'Enregistrer' });
      if (v === false) return;
      const [first, ...rest] = v.trim().split(/\s+/);
      if (!first) return;
      await backend.update(`participants/${p.id}`, { firstName: first, lastName: rest.join(' ') });
      render();
    }));
    document.querySelectorAll('.a-reset').forEach((b) => b.addEventListener('click', async () => {
      const p = await rowData(b);
      if (!await modal({ title: `Réinitialiser ${p.firstName} ?`, body: '<p>À utiliser si la personne a oublié son code secret. Elle recevra un <b>nouveau lien</b> et devra recréer son code. Sa liste d’envies est conservée.</p>', confirm: 'Réinitialiser', danger: true })) return;
      await backend.batch([
        { type: 'set', path: `invites/${p.id}`, data: { key: randomId(24) }, merge: true },
        { type: 'update', path: `participants/${p.id}`, data: { uid: null, publicKey: null, encPrivKey: null, joinedAt: null } },
      ]);
      toast('Réinitialisé : envoie-lui son nouveau lien.', 'ok'); render();
    }));
    document.querySelectorAll('.a-del').forEach((b) => b.addEventListener('click', async () => {
      const p = await rowData(b);
      if (!await modal({ title: `Supprimer ${p.firstName} ?`, body: '<p>Sa liste d’envies sera supprimée aussi.</p>', confirm: 'Supprimer', danger: true })) return;
      const wishes = p.listId ? await backend.list(`wishlists/${p.listId}/wishes`) : [];
      const minis = await backend.list(`minilists/${p.id}/items`);
      const ex = (state.config.event.exclusions || []).filter(([x, y]) => x !== p.id && y !== p.id);
      await backend.batch([
        ...wishes.map((w) => ({ type: 'delete', path: `wishlists/${p.listId}/wishes/${w.id}` })),
        ...(p.listId ? [{ type: 'delete', path: `wishlists/${p.listId}` }] : []),
        ...minis.map((w) => ({ type: 'delete', path: `minilists/${p.id}/items/${w.id}` })),
        { type: 'delete', path: `participants/${p.id}` },
        { type: 'delete', path: `invites/${p.id}` },
        { type: 'set', path: 'config/event', data: { exclusions: ex.flat() }, merge: true },
      ]);
      render();
    }));
    $('#exc')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const a = e.target.a.value;
      const b = e.target.b.value;
      if (a === b) return toast('Choisis deux personnes différentes.', 'error');
      const ex = [...(state.config.event.exclusions || []), [a, b]];
      await backend.set('config/event', { exclusions: ex.flat() }, true);
      render();
    });
    document.querySelectorAll('.x-del').forEach((b) => b.addEventListener('click', async () => {
      const ex = (state.config.event.exclusions || []).filter((_, i) => i !== Number(b.dataset.i));
      await backend.set('config/event', { exclusions: ex.flat() }, true);
      render();
    }));
  },
  tirage() {
    $('#go')?.addEventListener('click', async (e) => {
      if (!await modal({ title: 'Lancer le tirage ?', body: '<p>Le résultat sera chiffré immédiatement. <b>Rien ne s’affichera</b>, même pour toi. Les inscriptions seront figées (plus de suppression ni de réinitialisation).</p>', confirm: 'Lancer' })) return;
      e.target.disabled = true; e.target.textContent = 'Les dés roulent dans l’Upside Down...';
      try { const r = await runDraw(); toast(`Tirage effectué pour ${r.count} joueurs !`, 'ok'); render(); }
      catch (err) { toast(err.message, 'error'); e.target.disabled = false; e.target.textContent = '🎲 Lancer le tirage'; }
    });
    $('#reset')?.addEventListener('click', async () => {
      if (!await modal({ title: 'Refaire le tirage ?', body: '<p>Les tirages déjà découverts par les joueurs ne seront plus valables. Préviens tout le monde !</p>', confirm: 'Annuler le tirage', danger: true, requireText: 'RECOMMENCER' })) return;
      await resetDraw();
      await backend.set('config/game', { act2: false }, true);
      toast('Tirage annulé.', 'ok'); render();
    });
  },
  async jeu() {
    $('#jk')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const n = Math.max(0, Math.min(10, Number(e.target.n.value) || 0));
      await backend.set('config/game', { jokers: n }, true); toast(`${n} joker(s) par joueur`, 'ok');
    });
    document.querySelectorAll('.adj-q').forEach((b) => b.addEventListener('click', () => { $('#adj-form [name=n]').value = b.dataset.n; }));
    $('#adj-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target; const n = Math.round(Number(f.n.value)); const pid = f.pid.value;
      if (!pid || !n) return toast('Choisis un joueur et un nombre de points.', 'error');
      const p = await backend.get(`participants/${pid}`);
      const adj = [...(Array.isArray(p?.adj) ? p.adj : []), { n, why: f.why.value.trim().slice(0, 60), at: new Date().toISOString() }];
      try { await backend.update(`participants/${pid}`, { adj }); toast(`${n > 0 ? '+' : ''}${n} pts pour ${p.firstName}`, 'ok'); render(); }
      catch (err) { toast(/règles|permission/i.test(err.message) ? 'Refusé : recopie d’abord les nouvelles règles Firebase.' : err.message, 'error'); }
    });
    document.querySelectorAll('.adj-del').forEach((b) => b.addEventListener('click', async () => {
      const p = await backend.get(`participants/${b.dataset.pid}`);
      const adj = (p.adj || []).filter((_, i) => i !== Number(b.dataset.i));
      try { await backend.update(`participants/${b.dataset.pid}`, { adj }); toast('Ajustement annulé', 'ok'); render(); } catch (err) { toast(err.message, 'error'); }
    }));
    $('#coop-toggle')?.addEventListener('click', async (e) => {
      const on = e.currentTarget.dataset.on === '1';
      try { await backend.set('config/game', { coop: on }, true); state.config.game = { ...state.config.game, coop: on }; toast(on ? '🤝 Énigmes collectives visibles par tous' : 'Énigmes collectives cachées', 'ok'); } catch (err) { toast(err.message, 'error'); }
      render();
    });
    $('#coop-test')?.addEventListener('click', () => {
      const on = localStorage.getItem('hk-coop-test') !== '1';
      if (on) localStorage.setItem('hk-coop-test', '1'); else localStorage.removeItem('hk-coop-test');
      toast(on ? '🧪 Sur ce téléphone, les énigmes collectives s’affichent. Connecte-toi avec ton compte joueur.' : 'Mode test arrêté', 'ok');
      render();
    });
    const { launchCoop } = await import('./coop.js');
    document.querySelectorAll('.coop-launch').forEach((b) => b.addEventListener('click', async () => {
      const id = b.dataset.id;
      try {
        if (b.dataset.state === 'new') { await launchCoop(id); toast('🤝 Énigme lancée : chaque joueur a reçu son morceau !', 'ok'); }
        else await backend.update(`coop/${id}`, { open: b.dataset.state !== 'open' });
      } catch (err) { toast(err.message, 'error'); }
      render();
    }));
    $('#coop-redo')?.addEventListener('click', async () => {
      const n = await modal({ title: 'Relancer avec un nouveau code', body: '<p>Tout le monde reçoit un <b>nouveau morceau</b> (pratique si de nouveaux joueurs sont arrivés). Ceux qui ont déjà trouvé gardent leurs points.</p>', input: { label: 'Numéro de l’énigme (1, 2 ou 3)', value: '1' }, confirm: 'Relancer' });
      const id = { 1: 'c1', 2: 'c2', 3: 'c3' }[String(n).trim()];
      if (!id) return;
      try { await launchCoop(id); toast('Nouveau code distribué !', 'ok'); } catch (err) { toast(err.message, 'error'); }
      render();
    });
    document.querySelectorAll('.feat').forEach((c) => c.addEventListener('change', async () => {
      const k = c.dataset.k; const on = c.checked;
      try { await backend.set('config/game', { [k]: on }, true); state.config.game = { ...state.config.game, [k]: on }; toast(on ? 'Ouvert à tout le monde ✅' : 'Fermé (caché aux joueurs)', 'ok'); render(); }
      catch (err) { toast(err.message, 'error'); c.checked = !on; }
    }));
    $('#tv-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = e.target.from.value;
      try { await backend.set('config/game', { tvFrom: v }, true); state.config.game.tvFrom = v; toast(`📺 Mode soirée visible le jour J à partir de ${v.replace(':', ' h ')}`, 'ok'); } catch (err) { toast(err.message, 'error'); }
    });
    $('#beta-test')?.addEventListener('click', () => {
      const on = localStorage.getItem('hk-beta-test') !== '1';
      if (on) localStorage.setItem('hk-beta-test', '1'); else localStorage.removeItem('hk-beta-test');
      toast(on ? '🧪 Sur ce téléphone, toutes les nouveautés s’affichent. Connecte-toi avec ton compte joueur pour les essayer.' : 'Mode test arrêté', 'ok');
      render();
    });
    $('#duel-redo')?.addEventListener('click', async () => {
      if (!await modal({ title: 'Refaire le tirage du jour ?', body: '<p>Un nouveau tirage est fait tout de suite avec <b>tous les joueurs</b> entrés dans le Portail. Les duels déjà joués aujourd’hui sont effacés : chacun pourra rejouer.</p>', confirm: 'Refaire', danger: true })) return;
      const d = ymdOf();
      try {
        const people = (await backend.list('participants')).filter((p) => p.uid);
        const day = duelDraw(people, `${d}`);
        // Mélange différent du premier tirage : on décale l'ordre avec l'heure.
        const ids = duelEligible(people).map((p) => p.id).sort(() => Math.random() - 0.5);
        const pairs = []; for (let i = 0; i + 1 < ids.length; i += 2) pairs.push({ a: ids[i], b: ids[i + 1] });
        const res = (await backend.list('duelres')).filter((r) => r.d === d);
        await Promise.all(res.map((r) => backend.del(`duelres/${r.id}`)));
        if (!pairs.length) { await backend.del(`duels/${d}`); toast('Pas assez de joueurs pour un duel.', 'error'); return render(); }
        await backend.set(`duels/${d}`, { d, game: day.game, pairs, bye: ids.length % 2 ? ids[ids.length - 1] : null, at: new Date().toISOString() });
        toast(`Nouveau tirage : ${pairs.length} duel${pairs.length > 1 ? 's' : ''} ✅`, 'ok');
        render();
      } catch (err) { toast(err.message, 'error'); }
    });
    $('#arcade-test')?.addEventListener('click', () => {
      const on = localStorage.getItem('hk-arcade-test') !== '1';
      if (on) localStorage.setItem('hk-arcade-test', '1'); else localStorage.removeItem('hk-arcade-test');
      toast(on ? '🧪 Sur ce téléphone, l’onglet Arcade s’affiche même fermé. Connecte-toi avec ton compte joueur pour jouer.' : 'Mode test arrêté', 'ok');
      render();
    });
    $('#arcade-reset')?.addEventListener('click', async () => {
      if (!(await modal({ title: 'Effacer les scores ?', body: 'Tous les records de l’arcade seront supprimés (pratique après tes tests).', confirm: 'Effacer', danger: true }))) return;
      try { const all = await backend.list('arcade'); await Promise.all(all.map((x) => backend.del(`arcade/${x.id}`))); toast(`${all.length} score(s) effacé(s)`, 'ok'); }
      catch (err) { toast(err.message, 'error'); }
    });
    $('#arcade-toggle')?.addEventListener('click', async (e) => {
      const on = e.currentTarget.dataset.on === '1';
      try { await backend.set('config/game', { arcade: on }, true); state.config.game = { ...state.config.game, arcade: on }; toast(on ? '🕹️ Arcade ouverte à tout le monde !' : 'Arcade fermée (visible seulement par toi)', 'ok'); }
      catch (err) { toast(err.message, 'error'); }
      render();
    });
    document.querySelectorAll('.open-ch').forEach((b) => b.addEventListener('click', async () => {
      const ids = b.dataset.set === '1-3' ? CLUE_CHAPTERS : b.dataset.set === '7-9' ? LATE_CHAPTERS : b.dataset.set === 'ex' ? EXPERT : NAME_CHAPTERS;
      const on = b.dataset.on === '1';
      const data = Object.fromEntries(ids.map((c) => [c, on]));
      try { await backend.set('config/game', data, true); state.config.game = { ...state.config.game, ...data }; if (on) botSay(state.config, `open_${b.dataset.set.replace('-', '_')}`, b.dataset.set === 'ex' ? '🔥 Le niveau expert est ouvert ! Des énigmes plus dures, et plus de points à gagner.' : `🔦 Les chapitres ${b.dataset.set.replace('-', ' à ')} sont ouverts ! Les 3 premiers sur chaque chapitre gagnent le plus de points.`, '#/enigmes'); toast(b.dataset.set === 'ex' ? (on ? '🔥 Niveau expert ouvert !' : 'Niveau expert fermé') : on ? `Chapitres ${b.dataset.set} ouverts 🔦 Les joueurs peuvent jouer !` : `Chapitres ${b.dataset.set} fermés`, 'ok'); }
      catch (err) { toast(err.message, 'error'); }
      render();
    }));
    document.querySelectorAll('[data-g]').forEach((c) => c.addEventListener('change', async () => {
      const g = c.dataset.g;
      const extra = (g === 'act2' || g === 'names') ? { [`${g}At`]: c.checked ? new Date().toISOString() : null } : {};
      try { await backend.set('config/game', { [g]: c.checked, ...extra }, true); state.config.game = { ...state.config.game, [g]: c.checked, ...extra }; toast(c.checked ? 'Ouvert' : 'Fermé', 'ok'); }
      catch (err) { toast(err.message, 'error'); c.checked = !c.checked; }
    }));
    document.querySelectorAll('.b-open').forEach((c) => c.addEventListener('change', async () => {
      await backend.update(`bonus/${c.closest('.bonus-row').dataset.id}`, { open: c.checked });
      toast(c.checked ? 'Énigme ouverte' : 'Énigme fermée', 'ok');
    }));
    document.querySelectorAll('.b-del').forEach((b) => b.addEventListener('click', async () => {
      if (!await modal({ title: 'Supprimer cette énigme ?', confirm: 'Supprimer', danger: true })) return;
      await backend.del(`bonus/${b.closest('.bonus-row').dataset.id}`); render();
    }));
    $('#surprise')?.addEventListener('click', async () => {
      if (!await modal({ title: 'Lancer une énigme surprise ?', body: '<p>Elle apparaît tout de suite au QG de chaque joueur. Pense à prévenir dans le tchat 😉</p>', confirm: '🎲 Lancer' })) return;
      try { const t = await launchSurprise($('#sur-topic').value, state.config); toast(`${t} lancée !`, 'ok'); render(); } catch (err) { toast(err.message, 'error'); }
    });
    $('#surprise-rnd')?.addEventListener('click', async () => {
      if (!await modal({ title: 'Lancer un sujet au hasard ?', body: '<p>Le sujet est tiré au sort, même toi tu ne sais pas lequel ce sera 🎰</p>', confirm: '🎰 Lancer' })) return;
      try { const t = await launchSurprise('random', state.config); toast(`${t} lancée !`, 'ok'); render(); } catch (err) { toast(err.message, 'error'); }
    });
    $('#auto-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      const prev = state.config.game.autoSurprise || {};
      const on = f.on.checked;
      const from = Number(f.from.value);
      const a = { on, perDay: Number(f.perDay.value), from, to: Math.max(from + 1, Number(f.to.value)), topic: f.topic.value, since: on ? (prev.on && prev.since ? prev.since : new Date().toISOString()) : null };
      try {
        await backend.set('config/game', { autoSurprise: a }, true);
        state.config.game.autoSurprise = a;
        toast(on ? '⏰ Lancement automatique activé' : 'Lancement automatique coupé', 'ok'); render();
      } catch (err) { toast(err.message, 'error'); }
    });
    $('#bf')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      try {
        await createBonus({ title: f.title.value.trim(), question: f.question.value.trim(), answers: f.answers.value.split(','), reward: f.reward.value.trim() });
        toast('Énigme créée (fermée)', 'ok'); render();
      } catch (err) { toast(err.message, 'error'); }
    });
  },
  compte() {
    $('#lo')?.addEventListener('click', logout);
    $('#wipe')?.addEventListener('click', async () => {
      if (!await modal({ title: 'Tout effacer ?', confirm: 'Effacer', danger: true })) return;
      backend.reset(); Object.keys(localStorage).filter((k) => k.startsWith('hk-')).forEach((k) => localStorage.removeItem(k));
      location.hash = '#/'; location.reload();
    });
  },
};
