// Outils cryptographiques (WebCrypto) : marche dans le navigateur et dans Node 20+.
const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();
const dec = new TextDecoder();

export function toB64(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromB64(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
export function randomBytes(n) {
  return globalThis.crypto.getRandomValues(new Uint8Array(n));
}
export function randomId(n = 20) {
  const alphabet = 'abcdefghijkmnopqrstuvwxyz23456789';
  const bytes = randomBytes(n);
  let s = '';
  for (const b of bytes) s += alphabet[b % alphabet.length];
  return s;
}
export function randomInt(max) {
  // entier uniforme dans [0, max)
  const lim = Math.floor(0x100000000 / max) * max;
  let x;
  do { x = globalThis.crypto.getRandomValues(new Uint32Array(1))[0]; } while (x >= lim);
  return x % max;
}
export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Normalise une réponse : majuscules, sans accents, sans espaces ni ponctuation.
export function normalize(answer) {
  return String(answer || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/Œ/g, 'OE').replace(/Æ/g, 'AE')
    .replace(/[^A-Z0-9]/g, '');
}

export async function sha256hex(str) {
  const h = await subtle.digest('SHA-256', enc.encode(str));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export async function hashAnswer(answer, salt) {
  return sha256hex(`${salt}:${normalize(answer)}`);
}

async function deriveKey(secret, salt, iterations) {
  const base = await subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

// Chiffre un texte avec un secret (mot de passe, réponse d'énigme...).
export async function encryptWithSecret(secret, text, iterations = 120000) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await deriveKey(secret, salt, iterations);
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text));
  return { s: toB64(salt), iv: toB64(iv), ct: toB64(ct), it: iterations };
}
export async function decryptWithSecret(secret, blob) {
  const key = await deriveKey(secret, fromB64(blob.s), blob.it || 120000);
  const pt = await subtle.decrypt({ name: 'AES-GCM', iv: fromB64(blob.iv) }, key, fromB64(blob.ct));
  return dec.decode(pt);
}

// Paires de clés RSA pour le tirage : chaque joueur a sa clé publique,
// sa clé privée est chiffrée avec son code secret.
const RSA = { name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };

export async function generateKeyPair() {
  const kp = await subtle.generateKey(RSA, true, ['encrypt', 'decrypt']);
  const publicKey = JSON.stringify(await subtle.exportKey('jwk', kp.publicKey));
  const pkcs8 = toB64(await subtle.exportKey('pkcs8', kp.privateKey));
  return { publicKey, pkcs8 };
}
export async function wrapPrivateKey(pkcs8, secret) {
  return encryptWithSecret(secret, pkcs8, 200000);
}
export async function unwrapPrivateKey(blob, secret) {
  const pkcs8 = await decryptWithSecret(secret, blob);
  return subtle.importKey('pkcs8', fromB64(pkcs8), RSA, false, ['decrypt']);
}
export async function rsaEncrypt(publicKeyJson, text) {
  const key = await subtle.importKey('jwk', JSON.parse(publicKeyJson), RSA, false, ['encrypt']);
  return toB64(await subtle.encrypt({ name: 'RSA-OAEP' }, key, enc.encode(text)));
}
export async function rsaDecrypt(privateKey, b64) {
  return dec.decode(await subtle.decrypt({ name: 'RSA-OAEP' }, privateKey, fromB64(b64)));
}

// Légère obfuscation (pas de la sécurité, juste pour ne pas lire par accident).
export function hide(str) { return btoa(unescape(encodeURIComponent([...str].reverse().join('')))); }
export function unhide(str) { return [...decodeURIComponent(escape(atob(str)))].reverse().join(''); }

// Chiffrement hybride (RSA + AES) pour les messages plus longs qu'une clé RSA ne peut porter.
export async function hybridEncrypt(publicKeyJson, text) {
  const raw = randomBytes(32);
  const key = await subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const iv = randomBytes(12);
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text));
  return { k: await rsaEncrypt(publicKeyJson, toB64(raw)), iv: toB64(iv), ct: toB64(ct) };
}
export async function hybridDecrypt(privateKey, blob) {
  const raw = fromB64(await rsaDecrypt(privateKey, blob.k));
  const key = await subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  return dec.decode(await subtle.decrypt({ name: 'AES-GCM', iv: fromB64(blob.iv) }, key, fromB64(blob.ct)));
}
