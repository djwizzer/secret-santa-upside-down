// Effets sonores et musique d'ambiance, synthétisés en direct (aucun fichier requis).
// L'organisateur peut remplacer la musique par la sienne depuis l'admin.
import { backend } from './backend.js';

const PREF = 'hk-sound';
const prefs = (() => { try { return { sfx: true, music: false, ...JSON.parse(localStorage.getItem(PREF) || '{}') }; } catch { return { sfx: true, music: false }; } })();
const savePrefs = () => localStorage.setItem(PREF, JSON.stringify(prefs));

let ctx = null;
let master = null;
function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

function tone({ freq, type = 'sine', t = 0, dur = 0.15, vol = 0.2, attack = 0.005, to = null, dest = null, filter = null }) {
  const c = ac(); if (!c) return;
  const start = c.currentTime + t;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, start);
  if (to) o.frequency.exponentialRampToValueAtTime(to, start + dur);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(vol, start + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  let node = o;
  if (filter) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filter; o.connect(f); node = f; }
  node.connect(g); g.connect(dest || master);
  o.start(start); o.stop(start + dur + 0.05);
}
function noise({ t = 0, dur = 0.2, vol = 0.1, hp = 2000, dest = null }) {
  const c = ac(); if (!c) return;
  const start = c.currentTime + t;
  const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource(); src.buffer = buf;
  const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, start); g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  src.connect(f); f.connect(g); g.connect(dest || master);
  src.start(start);
}

const SFX = {
  click: () => tone({ freq: 1200, to: 700, type: 'square', dur: 0.05, vol: 0.06, filter: 3000 }),
  zap: () => { tone({ freq: 90, type: 'sawtooth', dur: 0.12, vol: 0.08, filter: 600 }); noise({ dur: 0.06, vol: 0.05, hp: 5000 }); },
  success: () => { [72, 76, 79, 84].forEach((m, i) => tone({ freq: mtof(m), type: 'sawtooth', t: i * 0.08, dur: 0.45, vol: 0.06, filter: 2400 })); [72, 79].forEach((m) => tone({ freq: mtof(m - 12), type: 'triangle', dur: 0.6, vol: 0.08 })); },
  error: () => { tone({ freq: 110, to: 70, type: 'sawtooth', dur: 0.35, vol: 0.12, filter: 500 }); tone({ freq: 116, to: 74, type: 'square', dur: 0.35, vol: 0.06, filter: 400 }); },
  reveal: () => {
    tone({ freq: 55, type: 'sawtooth', dur: 2.2, vol: 0.12, attack: 0.6, filter: 300 });
    [69, 72, 76, 81, 84, 88].forEach((m, i) => tone({ freq: mtof(m), type: 'sine', t: 0.4 + i * 0.12, dur: 1.2, vol: 0.08 }));
    for (let i = 0; i < 8; i++) noise({ t: 0.4 + i * 0.1, dur: 0.08, vol: 0.03, hp: 7000 });
  },
  bulb: () => tone({ freq: 1760, type: 'sine', dur: 0.25, vol: 0.05 }),
  // Grésillement radio bref (changement de page)
  static: () => noise({ dur: 0.18, vol: 0.035, hp: 1200 }),
  // Talkie-walkie : « kshh » + double bip
  walkie: () => { noise({ dur: 0.22, vol: 0.06, hp: 1800 }); tone({ freq: 1320, type: 'square', t: 0.22, dur: 0.06, vol: 0.05, filter: 2500 }); tone({ freq: 1760, type: 'square', t: 0.3, dur: 0.07, vol: 0.05, filter: 2500 }); },
  // Touche de machine à écrire
  type: () => { noise({ dur: 0.03, vol: 0.05, hp: 3500 }); tone({ freq: 180 + Math.random() * 60, type: 'square', dur: 0.02, vol: 0.02, filter: 900 }); },
  // Grondement de l'Envers
  rumble: () => {
    tone({ freq: 42, type: 'sawtooth', dur: 2.4, vol: 0.22, attack: 0.4, filter: 160 });
    tone({ freq: 63, type: 'sine', dur: 2.2, vol: 0.12, attack: 0.5 });
    noise({ dur: 1.6, vol: 0.05, hp: 80 });
    [57, 60, 64, 67].forEach((m, i) => tone({ freq: mtof(m), type: 'sawtooth', t: 0.6 + i * 0.05, dur: 2.2, vol: 0.035, attack: 0.8, filter: 1200 }));
  },
};
export function unlockAudio() { ac(); }
export function sfx(name) {
  if (!prefs.sfx) return;
  try { SFX[name]?.(); } catch { /* pas de son, pas grave */ }
}

// ---------- Musique d'ambiance originale (synthwave hivernale) ----------
let music = null;
function synthMusic() {
  const c = ac(); if (!c) return null;
  const out = c.createGain(); out.gain.value = 0; out.connect(master);
  out.gain.linearRampToValueAtTime(0.5, c.currentTime + 2);
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400; lp.Q.value = 4; lp.connect(out);
  const lfo = c.createOscillator(); const lfoG = c.createGain(); lfo.frequency.value = 0.07; lfoG.gain.value = 700;
  lfo.connect(lfoG); lfoG.connect(lp.frequency); lfo.start();
  // Progression : Ré mineur, Si bémol, Fa, Do (2 mesures chacun)
  const chords = [[50, 53, 57], [46, 50, 53], [41, 45, 48], [48, 52, 55]];
  const arp = [0, 2, 1, 2, 0, 2, 1, 3];
  const bpm = 92;
  const step = 60 / bpm / 2; // croches
  let n = 0;
  let next = c.currentTime + 0.1;
  const tick = () => {
    while (next < c.currentTime + 0.2) {
      const chord = chords[Math.floor(n / 16) % chords.length];
      const idx = arp[n % 8];
      const note = idx === 3 ? chord[0] + 12 : chord[idx];
      tone({ freq: mtof(note + 12), type: 'sawtooth', t: next - c.currentTime, dur: step * 0.9, vol: 0.05, dest: lp });
      if (n % 4 === 0) tone({ freq: mtof(chord[0] - 12), type: 'triangle', t: next - c.currentTime, dur: step * 3.5, vol: 0.13, dest: out });
      if (n % 16 === 0) chord.forEach((m) => {
        tone({ freq: mtof(m), type: 'sawtooth', t: next - c.currentTime, dur: step * 16, vol: 0.025, attack: 1.2, dest: lp });
        tone({ freq: mtof(m) * 1.004, type: 'sawtooth', t: next - c.currentTime, dur: step * 16, vol: 0.025, attack: 1.2, dest: lp });
      });
      if (n % 32 === 28) { // petites clochettes
        for (let k = 0; k < 3; k++) tone({ freq: mtof(chord[k % 3] + 36), type: 'sine', t: next - c.currentTime + k * 0.08, dur: 0.9, vol: 0.035, dest: out });
      }
      next += step; n++;
    }
  };
  const timer = setInterval(tick, 40);
  tick();
  return { stop() { clearInterval(timer); out.gain.cancelScheduledValues(c.currentTime); out.gain.setValueAtTime(out.gain.value, c.currentTime); out.gain.linearRampToValueAtTime(0, c.currentTime + 0.8); setTimeout(() => { lp.disconnect(); out.disconnect(); lfo.stop(); }, 1000); } };
}

let customSrc; // undefined = pas encore cherché, null = aucune
async function customMusicUrl() {
  if (customSrc !== undefined) return customSrc;
  customSrc = null;
  try {
    const meta = await backend.get('config/audio');
    if (meta?.url) customSrc = meta.url;
    else if (meta?.chunks) {
      const parts = await Promise.all(Array.from({ length: meta.chunks }, (_, i) => backend.get(`audio/${meta.v}_${i}`)));
      const b64 = parts.map((p) => p?.d || '').join('');
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      customSrc = URL.createObjectURL(new Blob([bytes], { type: meta.mime || 'audio/mpeg' }));
    }
  } catch (e) { console.warn('Musique perso indisponible', e); }
  return customSrc;
}
export function resetCustomMusic() { customSrc = undefined; }

async function startMusic() {
  if (music) return;
  const url = await customMusicUrl();
  if (url) {
    const a = new Audio(url); a.loop = true; a.volume = 0.45;
    music = { stop() { a.pause(); } };
    a.play().catch(() => { music = null; prefs.music = false; savePrefs(); refreshButtons(); });
  } else {
    music = synthMusic();
  }
}
function stopMusic() { music?.stop(); music = null; }

export function soundButton() {
  return `<button class="chip snd" data-snd="sfx" title="Effets sonores" aria-label="Effets sonores" aria-pressed="${!!prefs.sfx}">${prefs.sfx ? '🔊' : '🔇'}</button>
    <button class="chip snd ${prefs.music ? 'on' : ''}" data-snd="music" title="Musique d’ambiance" aria-label="Musique d’ambiance" aria-pressed="${!!prefs.music}">🎵</button>`;
}
function refreshButtons() {
  document.querySelectorAll('[data-snd=sfx]').forEach((b) => { b.textContent = prefs.sfx ? '🔊' : '🔇'; b.setAttribute('aria-pressed', String(!!prefs.sfx)); });
  document.querySelectorAll('[data-snd=music]').forEach((b) => { b.classList.toggle('on', prefs.music); b.setAttribute('aria-pressed', String(!!prefs.music)); });
}
export function bindSoundButton() {
  document.querySelectorAll('[data-snd]').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const k = b.dataset.snd;
    prefs[k] = !prefs[k]; savePrefs();
    if (k === 'music') { if (prefs.music) startMusic(); else stopMusic(); }
    if (k === 'sfx' && prefs.sfx) sfx('click');
    refreshButtons();
  }));
}

// Sons automatiques sur les boutons, et reprise de la musique au premier toucher
// (les navigateurs interdisent le son avant une interaction).
let armed = false;
export function initSound() {
  if (armed) return; armed = true;
  document.addEventListener('pointerdown', () => { if (prefs.music && !music) startMusic(); }, { once: true });
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-snd]')) return;
    if (e.target.closest('.wall-cell')) return sfx('zap');
    if (e.target.closest('.btn, .act, .tabbar a, .admin-tabs a, .toggle, .person')) sfx('click');
  }, true);
}

// ---------- Sons des mini-jeux (toujours actifs : ils font partie de l'énigme) ----------
export function beep(freq, dur, type = 'sine', vol = 0.18) {
  try { tone({ freq, type, dur, vol, attack: 0.01 }); } catch { /* rien */ }
}
const DTMF = { 1: [697, 1209], 2: [697, 1336], 3: [697, 1477], 4: [770, 1209], 5: [770, 1336], 6: [770, 1477], 7: [852, 1209], 8: [852, 1336], 9: [852, 1477], '*': [941, 1209], 0: [941, 1336], '#': [941, 1477] };
export function dtmf(key, dur = 0.16) {
  const f = DTMF[key]; if (!f) return;
  f.forEach((x) => beep(x, dur, 'sine', 0.1));
}

// Pour la radio : accès au contexte audio et arrêt de la musique d'ambiance.
export function audioOut() { const c = ac(); return c ? { c, master } : null; }
export function pauseAmbient() { if (music) { stopMusic(); prefs.music = false; savePrefs(); refreshButtons(); } }
