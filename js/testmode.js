// Mode test (uniquement en mode démo) : génère une partie complète avec de faux joueurs.
import { backend, DEMO, newId } from './backend.js';
import { EMAIL_DOMAIN, FIREBASE_CONFIG } from './config.js';
import { state, shell, render, fullName } from './app.js';
import { $, esc, toast, modal } from './ui.js';
import { claimAccount, runDraw, DEFAULT_GAME, CHAPTERS, drawStatus, localRewards } from './game.js';
import { randomId, shuffle } from './crypto.js';

export const TEST_PIN = '000000';
const ADMIN = { email: 'admin@test.demo', pw: 'admin1234' };
const NAMES = [['Mike', 'Wheeler'], ['Dustin', 'Henderson'], ['Lucas', 'Sinclair'], ['Max', 'Mayfield'], ['Nancy', 'Wheeler'], ['Steve', 'Harrington'], ['Robin', 'Buckley'], ['Jonathan', 'Byers'], ['Joyce', 'Byers'], ['Jim', 'Hopper'], ['Erica', 'Sinclair'], ['Argyle', 'Smith']];
const GIFTS = [
  ['🎧', 'Casque audio rétro', 89], ['📚', 'Coffret de romans fantastiques', 45], ['🎲', 'Jeu de rôle « Donjons » édition collector', 60],
  ['📻', 'Talkie-walkie longue portée', 70], ['🧇', 'Gaufrier vintage', 55], ['🧣', 'Écharpe en laine rouge', 35],
  ['🕹️', 'Console de jeux rétro', 99], ['🔦', 'Lampe torche indestructible', 30], ['🎄', 'Guirlande lumineuse 200 LED', 25],
  ['🛹', 'Skateboard 80s', 85], ['📷', 'Appareil photo instantané', 79], ['🍫', 'Coffret chocolats fins', 30],
];
const COLORS = ['#7a0f16', '#1b2a5a', '#1d4d2b', '#5a3a12', '#40185a', '#0f4c5a'];

function giftImage(emoji, i) {
  const c = document.createElement('canvas'); c.width = c.height = 200;
  const g = c.getContext('2d');
  g.fillStyle = COLORS[i % COLORS.length]; g.fillRect(0, 0, 200, 200);
  g.font = '110px serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(emoji, 100, 110);
  return c.toDataURL('image/png');
}
async function signInAdmin() {
  try { await backend.signIn(ADMIN.email, ADMIN.pw); } catch {
    const lock = await backend.get('meta/adminLock');
    if (lock) throw new Error('Un autre compte admin existe déjà dans cette démo. Efface d’abord les données de démo.');
    const u = await backend.signUp(ADMIN.email, ADMIN.pw);
    await backend.batch([
      { type: 'set', path: `admins/${u.uid}`, data: { email: ADMIN.email } },
      { type: 'set', path: 'meta/adminLock', data: { uid: u.uid } },
    ]);
    await backend.set('config/game', DEFAULT_GAME, true);
  }
}

async function generate(n, { draw, openAll, progress }) {
  backend.reset();
  Object.keys(localStorage).filter((k) => k.startsWith('hk-') && k !== 'hk-sound').forEach((k) => localStorage.removeItem(k));
  await signInAdmin();
  const date = new Date(Date.now() + 10 * 86400000); date.setHours(19, 30, 0, 0);
  await backend.set('config/event', { name: 'Christmas in the Upside Down', date: date.toISOString(), place: 'Le bunker de Hawkins', budget: 100, miniEnabled: true, miniBudget: 20, max: Math.max(10, n), finalMessage: 'Merci à tous d’avoir sauvé Noël ! (message de test : l’organisateur peut écrire le sien)', exclusions: [] }, true);
  const people = [];
  const gifts = shuffle(GIFTS);
  // + une joueuse enfant (hors tirage) pour tester le mode junior
  // + un invité (hors tirage, joue quand même)
  for (let i = 0; i <= n + 1; i++) {
    const kid = i === n;
    const guest = i === n + 1;
    const [firstName, lastName] = kid ? ['Holly', 'Wheeler'] : guest ? ['Eddie', 'Munson'] : NAMES[i % NAMES.length];
    const pid = newId(); const key = randomId(24); const listId = randomId(24);
    await backend.batch([
      { type: 'set', path: `invites/${pid}`, data: { key, listId } },
      { type: 'set', path: `wishlists/${listId}`, data: { pid } },
      { type: 'set', path: `participants/${pid}`, data: { firstName, lastName, uid: null, publicKey: null, encPrivKey: null, joinedAt: null, noST: i === 1, ...(kid ? { kid: true } : {}), ...(guest ? { guest: true } : {}), progress: {}, createdAt: new Date(Date.now() + i).toISOString() } },
    ]);
    people.push({ pid, key, listId, firstName });
  }
  for (const [i, p] of people.entries()) {
    await backend.signUp(`${p.key}@${EMAIL_DOMAIN}`, TEST_PIN);
    await claimAccount(p.pid, TEST_PIN);
    for (let k = 0; k < 2; k++) {
      const [emoji, title, price] = gifts[(i * 2 + k) % gifts.length];
      await backend.set(`wishlists/${p.listId}/wishes/${newId()}`, { title, url: 'https://example.com', price: String(price), note: 'Article de test', image: giftImage(emoji, i + k), createdAt: new Date().toISOString() });
    }
    const MINIS = [['🧦', 'Chaussettes de Noël moches', 8], ['🍪', 'Boîte de cookies', 6], ['☕', 'Mug « Friends don’t lie »', 12], ['🕯️', 'Bougie parfum sapin', 10], ['🎲', 'Jeu de cartes', 9], ['🧴', 'Baume à lèvres', 5], ['🍫', 'Tablette de chocolat', 4], ['🔑', 'Porte-clés gaufre', 7]];
    for (let k = 0; k < 2; k++) {
      const [emoji, title, price] = MINIS[(i * 2 + k) % MINIS.length];
      await backend.set(`minilists/${p.pid}/items/${newId()}`, { title, url: '', price: String(price), note: '', image: giftImage(emoji, i + k + 3), createdAt: new Date().toISOString() });
    }
    if (progress) {
      const done = ['act1', ...CHAPTERS.slice(0, i % (CHAPTERS.length + 1))];
      await backend.update(`participants/${p.pid}`, { progress: Object.fromEntries(done.map((d) => [d, new Date(Date.now() - Math.floor(Math.random() * 3e8)).toISOString()])) });
    }
    await backend.signOut();
  }
  await signInAdmin();
  // Holly (enfant) est rattachée à Mike : il peut jouer pour elle depuis son compte.
  await backend.update(`participants/${people[n].pid}`, { parent: people[0].pid });
  if (draw) await runDraw();
  if (openAll) await backend.set('config/game', { act1: true, act2: !!draw, ...Object.fromEntries([...CHAPTERS, 'ch7', 'ch8', 'ch9'].map((c) => [c, true])), act4: !!draw, names: !!draw, act2At: draw ? new Date().toISOString() : null, namesAt: draw ? new Date().toISOString() : null }, true);
  await backend.signOut();
}

async function playAs(pid) {
  const inv = await backend.get(`invites/${pid}`);
  await backend.signOut();
  await backend.signIn(`${inv.key}@${EMAIL_DOMAIN}`, TEST_PIN);
  localStorage.setItem('hk-player-demo', JSON.stringify({ pid, k: inv.key }));
  location.hash = '#/'; location.reload();
}
async function playAdmin() {
  await backend.signOut();
  await signInAdmin();
  location.hash = '#/admin'; location.reload();
}

export async function pageTest() {
  if (!DEMO) throw new Error('Le mode test n’existe qu’en mode démo. Ajoute ?demo=1 à l’adresse du site.');
  const people = (await backend.list('participants')).sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
  const draw = await drawStatus();
  const word = draw ? localStorage.getItem('hk-demo-word') : null;
  const fragments = [];
  view().innerHTML = shell(`
    <div class="card info">
      <p><b>🧪 Mode test.</b> Tout se passe dans ce navigateur, sans toucher à la vraie partie. Les mini-jeux sont les vrais, avec un contenu de démonstration (réponse : <b>DEMO</b>, cadenas : <b>123</b>), mais <b>l’histoire est la vraie</b> : si tu veux la découvrir en jouant, n’y lis pas les dossiers.</p>
      <p class="small">Code secret de tous les faux joueurs : <b>${TEST_PIN}</b></p>
    </div>
    <form id="gen" class="card stack">
      <h3>Générer une partie</h3>
      <label class="field"><span>Nombre de faux joueurs</span><input type="number" name="n" min="3" max="12" value="${people.filter((p) => !p.kid && !p.guest).length || 9}"></label>
      <label class="toggle"><span><b>Faire le tirage</b><small>et ouvrir l’Acte II et la Soirée</small></span><input type="checkbox" name="draw" checked><i></i></label>
      <label class="toggle"><span><b>Ouvrir tous les chapitres</b></span><input type="checkbox" name="open" checked><i></i></label>
      <label class="toggle"><span><b>Simuler de la progression</b><small>certains joueurs ont déjà résolu des chapitres</small></span><input type="checkbox" name="progress" checked><i></i></label>
      <button class="btn primary big">⚡ Générer (efface la démo actuelle)</button>
    </form>
    ${people.length ? `
    <h3 class="section">Incarner quelqu’un</h3>
    <div class="card stack">
      <button class="btn" id="as-admin">⚙️ Tableau de bord admin</button>
      ${people.map((p) => `<button class="btn ghost as-player" data-pid="${esc(p.id)}">${p.kid ? "🧒" : p.guest ? "🎟️" : "🎮"} ${esc(fullName(p))}${p.kid ? " (enfant)" : p.guest ? " (invité)" : ""}${p.uid ? '' : ' (pas inscrit)'}</button>`).join('')}
    </div>` : ''}
    ${word ? `
    <h3 class="section">Antisèche de la soirée</h3>
    <div class="card"><p>Mot final de cette partie test : <b class="code">${esc(word)}</b></p>
    <p class="small muted">Dans la vraie partie, personne ne le connaît : il faut réunir les cadeaux.</p></div>` : ''}
    <button class="btn ghost danger-text" id="wipe">Effacer toutes les données de test</button>
    ${FIREBASE_CONFIG ? '<a class="btn" href="?demo=0#/">Quitter le mode test (revenir à la vraie partie)</a>' : ''}`, { title: 'Mode test', nav: !!state.me });
  $('#gen').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const n = Math.min(12, Math.max(3, Number(f.n.value) || 9));
    if (people.length && !await modal({ title: 'Regénérer ?', body: '<p>La partie de test actuelle sera effacée.</p>', confirm: 'Générer' })) return;
    const btn = f.querySelector('button.big');
    btn.disabled = true; btn.textContent = 'Les faux joueurs arrivent à Hawkins...';
    try {
      await generate(n, { draw: f.draw.checked, openAll: f.open.checked, progress: f.progress.checked });
      toast(`Partie générée avec ${n} joueurs !`, 'ok');
      location.reload();
    } catch (err) { toast(err.message, 'error'); btn.disabled = false; btn.textContent = '⚡ Générer'; }
  });
  $('#as-admin')?.addEventListener('click', playAdmin);
  document.querySelectorAll('.as-player').forEach((b) => b.addEventListener('click', () => playAs(b.dataset.pid)));
  $('#wipe').addEventListener('click', async () => {
    if (!await modal({ title: 'Tout effacer ?', confirm: 'Effacer', danger: true })) return;
    backend.reset(); Object.keys(localStorage).filter((k) => k.startsWith('hk-') && k !== 'hk-sound').forEach((k) => localStorage.removeItem(k));
    location.hash = '#/test'; location.reload();
  });
}
const view = () => $('#view');
