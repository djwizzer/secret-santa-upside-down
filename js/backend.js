// Couche d'accès aux données : Firebase en vrai, ou localStorage en mode démo.
import { FIREBASE_CONFIG } from './config.js';
import { randomId } from './crypto.js';

const params = new URLSearchParams(location.search);
if (params.has('demo')) sessionStorage.setItem('hk-demo', params.get('demo') === '0' ? '0' : '1');
const forcedDemo = sessionStorage.getItem('hk-demo') === '1';

export const DEMO = !FIREBASE_CONFIG || forcedDemo;
// Valeur spéciale : « l'heure du serveur » (impossible à truquer depuis le téléphone). Relue comme une date ISO.
export const SERVER_NOW = '__server_now__';
const fromTs = (d) => { for (const k of Object.keys(d)) if (d[k] && typeof d[k].toDate === 'function') d[k] = d[k].toDate().toISOString(); return d; };

let impl;

function friendlyError(e) {
  const code = e && e.code ? e.code : '';
  const map = {
    'auth/invalid-credential': 'Code secret incorrect.',
    'auth/wrong-password': 'Code secret incorrect.',
    'auth/user-not-found': 'Compte introuvable.',
    'auth/email-already-in-use': 'Ce compte existe déjà : connecte-toi avec ton code secret.',
    'auth/weak-password': 'Code trop court (6 caractères minimum).',
    'auth/too-many-requests': 'Trop d’essais. Patiente quelques minutes.',
    'auth/network-request-failed': 'Connexion internet indisponible.',
    'permission-denied': 'Action refusée par les règles de sécurité.',
  };
  const err = new Error(map[code] || (e && e.message) || 'Erreur inconnue');
  err.code = code;
  return err;
}

// ---------- Firebase ----------
async function firebaseImpl() {
  const fb = await import('./vendor/firebase.js');
  const app = fb.initializeApp(FIREBASE_CONFIG);
  const auth = fb.getAuth(app);
  const db = fb.getFirestore(app);
  const wrap = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { throw friendlyError(e); } };
  let currentUser = null;
  const ready = new Promise((res) => {
    fb.onAuthStateChanged(auth, (u) => { currentUser = u ? { uid: u.uid, email: u.email } : null; res(); });
  });
  await ready;
  return {
    user: () => currentUser,
    signUp: wrap(async (email, pw) => {
      const c = await fb.createUserWithEmailAndPassword(auth, email, pw);
      currentUser = { uid: c.user.uid, email: c.user.email };
      return currentUser;
    }),
    signIn: wrap(async (email, pw) => {
      const c = await fb.signInWithEmailAndPassword(auth, email, pw);
      currentUser = { uid: c.user.uid, email: c.user.email };
      return currentUser;
    }),
    signOut: wrap(async () => { await fb.signOut(auth); currentUser = null; }),
    get: wrap(async (path) => {
      const s = await fb.getDoc(fb.doc(db, path));
      return s.exists() ? fromTs({ id: s.id, ...s.data() }) : null;
    }),
    list: wrap(async (path) => {
      const s = await fb.getDocs(fb.collection(db, path));
      return s.docs.map((d) => fromTs({ id: d.id, ...d.data() }));
    }),
    set: wrap((path, data, merge = false) => {
      const d = { ...data }; for (const k of Object.keys(d)) if (d[k] === SERVER_NOW) d[k] = fb.serverTimestamp();
      return fb.setDoc(fb.doc(db, path), d, { merge });
    }),
    // Écoute en temps réel les n derniers documents d'une collection (triés par « at »).
    watch: (path, n, cb, onErr) => fb.onSnapshot(
      fb.query(fb.collection(db, path), fb.orderBy('at', 'desc'), fb.limit(n)),
      (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })).reverse()),
      (e) => onErr?.(friendlyError(e)),
    ),
    update: wrap((path, data) => fb.updateDoc(fb.doc(db, path), data)),
    del: wrap((path) => fb.deleteDoc(fb.doc(db, path))),
    batch: wrap(async (ops) => {
      // Firestore limite à 500 écritures par lot.
      for (let i = 0; i < ops.length; i += 450) {
        const b = fb.writeBatch(db);
        for (const op of ops.slice(i, i + 450)) {
          const ref = fb.doc(db, op.path);
          if (op.type === 'set') b.set(ref, op.data, { merge: !!op.merge });
          else if (op.type === 'update') b.update(ref, op.data);
          else if (op.type === 'delete') b.delete(ref);
        }
        await b.commit();
      }
    }),
  };
}

// ---------- Démo (localStorage) ----------
function demoImpl() {
  const KEY = 'hk-demo-db';
  const load = () => JSON.parse(localStorage.getItem(KEY) || '{"docs":{},"users":{},"session":null}');
  const save = (s) => localStorage.setItem(KEY, JSON.stringify(s));
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const isDirectChild = (docPath, coll) => {
    if (!docPath.startsWith(coll + '/')) return false;
    return !docPath.slice(coll.length + 1).includes('/');
  };
  const delay = () => new Promise((r) => setTimeout(r, 60));
  const err = (code) => { const e = new Error(code); e.code = code; return friendlyError(e); };
  const applyOp = (s, op) => {
    if (op.type === 'set') for (const k of Object.keys(op.data || {})) if (op.data[k] === SERVER_NOW) op.data = { ...op.data, [k]: new Date().toISOString() };
    if (op.type === 'set') s.docs[op.path] = op.merge ? { ...(s.docs[op.path] || {}), ...clone(op.data) } : clone(op.data);
    else if (op.type === 'update') {
      if (!s.docs[op.path]) throw err('not-found');
      const d = { ...s.docs[op.path] };
      for (const [k, v] of Object.entries(clone(op.data))) {
        if (!k.includes('.')) { d[k] = v; continue; }
        const parts = k.split('.'); let o = d;
        for (const p of parts.slice(0, -1)) { o[p] = o[p] && typeof o[p] === 'object' ? { ...o[p] } : {}; o = o[p]; }
        o[parts[parts.length - 1]] = v;
      }
      s.docs[op.path] = d;
    } else if (op.type === 'delete') delete s.docs[op.path];
  };
  return {
    user: () => load().session,
    signUp: async (email, pw) => {
      await delay();
      const s = load();
      if (pw.length < 6) throw err('auth/weak-password');
      if (s.users[email]) throw err('auth/email-already-in-use');
      const uid = 'u_' + randomId(12);
      s.users[email] = { uid, pw };
      s.session = { uid, email };
      save(s);
      return s.session;
    },
    signIn: async (email, pw) => {
      await delay();
      const s = load();
      const u = s.users[email];
      if (!u || u.pw !== pw) throw err('auth/invalid-credential');
      s.session = { uid: u.uid, email };
      save(s);
      return s.session;
    },
    signOut: async () => { const s = load(); s.session = null; save(s); },
    get: async (path) => { const d = load().docs[path]; return d ? { id: path.split('/').pop(), ...clone(d) } : null; },
    list: async (path) => {
      const s = load();
      return Object.keys(s.docs).filter((p) => isDirectChild(p, path)).map((p) => ({ id: p.split('/').pop(), ...clone(s.docs[p]) }));
    },
    set: async (path, data, merge = false) => { const s = load(); applyOp(s, { type: 'set', path, data, merge }); save(s); },
    update: async (path, data) => { const s = load(); applyOp(s, { type: 'update', path, data }); save(s); },
    del: async (path) => { const s = load(); applyOp(s, { type: 'delete', path }); save(s); },
    batch: async (ops) => { await delay(); const s = load(); ops.forEach((op) => applyOp(s, op)); save(s); },
    reset: () => localStorage.removeItem(KEY),
    watch: (path, n, cb) => {
      let last = '';
      const tick = () => {
        const s = load();
        const docs = Object.keys(s.docs).filter((p) => isDirectChild(p, path)).map((p) => ({ id: p.split('/').pop(), ...clone(s.docs[p]) }))
          .sort((a, b) => String(a.at).localeCompare(String(b.at))).slice(-n);
        const sig = JSON.stringify(docs);
        if (sig !== last) { last = sig; cb(docs); }
      };
      tick();
      const t = setInterval(tick, 1500);
      return () => clearInterval(t);
    },
  };
}

export async function initBackend() {
  impl = DEMO ? demoImpl() : await firebaseImpl();
  return impl;
}
export const backend = new Proxy({}, { get: (_, k) => impl[k] });
export function newId() { return randomId(20); }
