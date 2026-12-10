// Radio Hawkins : des chants de Noël traditionnels (libres de droits) et deux morceaux originaux,
// joués en direct par un petit synthétiseur façon années 80. Aucun fichier audio.
import { audioOut, pauseAmbient } from './sound.js';
import { esc } from './ui.js';

// Accords : nom -> [fondamentale MIDI, mineur ?]
const CH = { C: [48, 0], D: [50, 0], E: [52, 0], F: [53, 0], G: [55, 0], A: [57, 0], Bb: [58, 0], Am: [57, 1], Dm: [50, 1], Em: [52, 1] };
const triad = (n) => { const [r, m] = CH[n]; return [r, r + (m ? 3 : 4), r + 7]; };

// Mélodies : [note MIDI (0 = silence), durée en temps]
const JB = [[64,1],[64,1],[64,2], [64,1],[64,1],[64,2], [64,1],[67,1],[60,1.5],[62,.5], [64,4],
  [65,1],[65,1],[65,1.5],[65,.5], [65,1],[64,1],[64,1],[64,.5],[64,.5], [64,1],[62,1],[62,1],[64,1], [62,2],[67,2],
  [64,1],[64,1],[64,2], [64,1],[64,1],[64,2], [64,1],[67,1],[60,1.5],[62,.5], [64,4],
  [65,1],[65,1],[65,1.5],[65,.5], [65,1],[64,1],[64,1],[64,.5],[64,.5], [67,1],[67,1],[65,1],[62,1], [60,4]];
const SN = [[67,1.5],[69,.5],[67,1],[64,3], [67,1.5],[69,.5],[67,1],[64,3], [74,2],[74,1],[71,3], [72,2],[72,1],[67,3],
  [69,2],[69,1],[72,1.5],[71,.5],[69,1], [67,1.5],[69,.5],[67,1],[64,3], [69,2],[69,1],[72,1.5],[71,.5],[69,1], [67,1.5],[69,.5],[67,1],[64,3],
  [74,2],[74,1],[77,1.5],[74,.5],[71,1], [72,3],[76,3], [72,1],[67,1],[64,1],[67,1.5],[65,.5],[62,1], [60,6]];
const DH_A = [[67,1.5],[65,.5],[64,1],[62,1], [60,1],[62,1],[64,1],[60,1], [62,.5],[64,.5],[65,.5],[62,.5],[64,1.5],[62,.5], [60,1],[59,1],[60,2]];
const DH = [...DH_A, ...DH_A, [62,1.5],[64,.5],[65,1],[62,1], [64,1.5],[65,.5],[67,1],[62,1], [64,.5],[66,.5],[67,1],[64,.5],[66,.5],[67,.5],[69,.5], [71,.5],[72,.5],[71,1],[69,1],[67,1],
  [67,1.5],[65,.5],[64,1],[62,1], [60,1],[62,1],[64,1],[60,1], [69,.5],[69,.5],[69,.5],[69,.5],[67,1.5],[65,.5], [64,1],[62,1],[60,2]];
// Morceaux originaux, composés au hasard une fois pour toutes (graine fixe).
function compose(seed, chords, scale, pattern) {
  let x = seed; const rnd = () => (x = (x * 1103515245 + 12345) % 2147483648) / 2147483648;
  const phrase = () => chords.flatMap((c) => pattern.map((d) => [rnd() < 0.12 ? 0 : scale[Math.floor(rnd() * scale.length)], d]));
  const a = phrase(), b = phrase();
  return [...a, ...a, ...b, ...a];
}
const HN_CH = ['Am', 'F', 'C', 'G'];
const HN = compose(1985, HN_CH, [69, 72, 74, 76, 79, 81], [1, .5, .5, 1, 1]);
const UD_CH = ['Dm', 'Bb', 'C', 'A'];
const UD = compose(1983, UD_CH, [62, 65, 67, 69, 72, 74], [.5, .5, 1, .5, .5, 1]);

// Blind test du jeu télé : mélodies traditionnelles (libres de droits), notes à plat [midi, temps, midi, temps...].
const WW = [[62,1],[67,1],[67,.5],[69,.5],[67,.5],[66,.5],[64,1],[64,1],[64,1],[69,1],[69,.5],[71,.5],[69,.5],[67,.5],[66,1],[62,1],[62,1],
  [71,1],[71,.5],[72,.5],[71,.5],[69,.5],[67,1],[64,1],[62,.5],[62,.5],[64,1],[69,1],[66,1],[67,3]];
const TB = [[62,1],[67,.75],[67,.25],[67,1.5],[69,.5],[71,.75],[71,.25],[71,1.5],[71,.5],[69,.5],[71,.5],[72,1],[66,1],[69,1],[67,2],
  [74,.5],[74,.5],[71,.5],[76,1.5],[74,.5],[74,.5],[72,.5],[72,1.5],[72,.5],[72,.5],[69,.5],[74,1.5],[72,.5],[72,.5],[71,.5],[71,2]];
const flat = (m) => m.flat();
export const MELODIES = [
  { id: 'jb', t: 'Vive le vent', bpm: 150, notes: flat(JB) },
  { id: 'sn', t: 'Douce nuit', bpm: 150, notes: flat(SN) },
  { id: 'dh', t: 'Deck the Halls', bpm: 150, notes: flat(DH) },
  { id: 'ww', t: 'We Wish You a Merry Christmas', bpm: 150, notes: flat(WW) },
  { id: 'tb', t: 'Mon beau sapin', bpm: 110, notes: flat(TB) },
];

export const STATIONS = [
  { t: '🔔 Vive le vent · version 8-bit', bpm: 132, bar: 4, mel: JB, ch: ['C','C','C','C','F','C','D','G','C','C','C','C','F','C','G','C'], style: 'chip' },
  { t: '🌙 Douce nuit · version synthwave', bpm: 168, bar: 3, mel: SN, ch: ['C','C','C','C','G','G','C','C','F','F','C','C','F','F','C','C','G','G','C','C','C','G','C','C'], style: 'synth' },
  { t: '🔦 Hawkins Nights · morceau original', bpm: 100, bar: 4, mel: HN, ch: [...HN_CH, ...HN_CH, ...HN_CH, ...HN_CH], style: 'synth' },
  { t: '🎄 Deck the Halls · version arcade', bpm: 140, bar: 4, mel: DH, ch: ['C','C','G','C','C','C','G','C','G','C','G','G','C','C','F','C'], style: 'chip' },
  { t: '👹 Upside Down Drive · morceau original', bpm: 118, bar: 4, mel: UD, ch: [...UD_CH, ...UD_CH, ...UD_CH, ...UD_CH], style: 'synth' },
];

let cur = null; // { bus, timer, i }
let station = Number(localStorage.getItem('hk-radio-st') || 0) % STATIONS.length;
let volume = Number(localStorage.getItem('hk-radio-vol') || 0.6);
let noiseBuf = null;

function play(i) {
  const o = audioOut(); if (!o) return;
  stop(true);
  pauseAmbient();
  station = (i + STATIONS.length) % STATIONS.length;
  localStorage.setItem('hk-radio-st', String(station));
  const { c, master } = o;
  const s = STATIONS[station];
  const spb = 60 / s.bpm;
  const bus = c.createGain(); bus.gain.value = 0; bus.gain.linearRampToValueAtTime(volume * 0.9, c.currentTime + 0.6); bus.connect(master);
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = s.style === 'synth' ? 2600 : 6000; lp.connect(bus);
  if (!noiseBuf) { noiseBuf = c.createBuffer(1, c.sampleRate * 0.5, c.sampleRate); const d = noiseBuf.getChannelData(0); for (let k = 0; k < d.length; k++) d[k] = Math.random() * 2 - 1; }
  const tone = (f, t, d, type, v, dest = lp, a = 0.01) => {
    const os = c.createOscillator(), g = c.createGain();
    os.type = type; os.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.setTargetAtTime(0, t + Math.max(a, d * 0.85), 0.04);
    os.connect(g); g.connect(dest); os.start(t); os.stop(t + d + 0.3);
  };
  const drum = (t, kind) => {
    if (kind === 'kick') { const os = c.createOscillator(), g = c.createGain(); os.frequency.setValueAtTime(150, t); os.frequency.exponentialRampToValueAtTime(40, t + 0.15); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2); os.connect(g); g.connect(bus); os.start(t); os.stop(t + 0.25); return; }
    const n = c.createBufferSource(); n.buffer = noiseBuf; const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = kind === 'hat' ? 7000 : 1500; const g = c.createGain();
    g.gain.setValueAtTime(kind === 'hat' ? 0.05 : 0.14, t); g.gain.exponentialRampToValueAtTime(0.001, t + (kind === 'hat' ? 0.05 : 0.16)); n.connect(f); f.connect(g); g.connect(bus); n.start(t); n.stop(t + 0.2);
  };
  // Une « passe » du morceau = liste d'événements datés en temps.
  const ev = [];
  let b = 0; for (const [m, d] of s.mel) { if (m) ev.push([b, 'mel', m, d]); b += d; }
  const len = Math.ceil(b / s.bar) * s.bar;
  s.ch.forEach((n, k) => { if (k * s.bar < len) ev.push([k * s.bar, 'ch', n]); });
  for (let q = 0; q < len; q += 0.5) ev.push([q, 'beat', q]);
  ev.sort((x, y) => x[0] - y[0]);
  const t0 = c.currentTime + 0.15;
  let k = 0, pass = 0;
  const sched = () => {
    while (true) {
      const e = ev[k]; const t = t0 + (pass * len + e[0]) * spb;
      if (t > c.currentTime + 0.3) break;
      if (e[1] === 'mel') {
        const f = 440 * 2 ** ((e[2] + (s.style === 'chip' ? 12 : 0) - 69) / 12);
        if (s.style === 'chip') tone(f, t, e[3] * spb * 0.9, 'square', 0.06);
        else { tone(f, t, e[3] * spb * 0.95, 'sawtooth', 0.05); tone(f * 1.006, t, e[3] * spb * 0.95, 'sawtooth', 0.03); }
      } else if (e[1] === 'ch') {
        const tr = triad(e[2]);
        if (s.style === 'synth') tr.forEach((m) => tone(440 * 2 ** ((m + 12 - 69) / 12), t, s.bar * spb, 'sawtooth', 0.018, lp, 0.4));
        cur.chord = tr;
      } else {
        const q = e[2] % s.bar, tr = cur.chord || [48, 52, 55];
        if (s.style === 'chip') {
          if (q % 1 === 0) tone(440 * 2 ** ((tr[q % 2 ? 2 : 0] - 12 - 69) / 12), t, spb * 0.8, 'triangle', 0.16, bus);
          if (q % 1 === 0.5) drum(t, 'hat');
          if (q === 0) drum(t, 'kick');
        } else {
          tone(440 * 2 ** ((tr[0] - 12 - 69) / 12), t, spb * 0.45, 'sawtooth', 0.06);
          drum(t, 'hat');
          if (q % 2 === 0) drum(t, 'kick'); else if (q % 1 === 0) drum(t, 'snare');
        }
      }
      k++;
      if (k >= ev.length) { k = 0; pass++; if (pass >= 2) { setTimeout(() => cur?.bus === bus && play(station + 1), Math.max(0, (t0 + pass * len * spb - c.currentTime) * 1000)); clearInterval(cur.timer); return; } }
    }
  };
  cur = { bus, timer: 0, chord: null };
  cur.timer = setInterval(sched, 60);
  sched();
  ui();
}
function stop(quick = false) {
  if (!cur) return;
  const o = audioOut(); const { bus, timer } = cur; clearInterval(timer); cur = null;
  if (o) { bus.gain.cancelScheduledValues(o.c.currentTime); bus.gain.setValueAtTime(bus.gain.value, o.c.currentTime); bus.gain.linearRampToValueAtTime(0, o.c.currentTime + (quick ? 0.1 : 0.5)); }
  setTimeout(() => bus.disconnect(), 700);
  ui();
}
export const radioPlaying = () => !!cur;

function ui() {
  const el = document.getElementById('hk-radio'); if (!el) return;
  el.querySelector('.rd-name').textContent = STATIONS[station].t;
  el.querySelector('[data-rd=play]').textContent = cur ? '⏸' : '▶';
  el.classList.toggle('on', !!cur);
  document.querySelectorAll('.radio-btn').forEach((b) => b.classList.toggle('on', !!cur));
}
export function mountRadio() {
  let el = document.getElementById('hk-radio');
  if (!el) {
    el = document.createElement('div');
    el.id = 'hk-radio'; el.className = 'hk-radio'; el.hidden = true;
    el.innerHTML = `<div class="rd-top"><b>📻 RADIO HAWKINS <small>98.6 FM</small></b><button type="button" data-rd="x" aria-label="Fermer">✕</button></div>
      <div class="rd-screen"><span class="rd-name"></span></div>
      <div class="rd-ctrl"><button type="button" data-rd="prev" aria-label="Station précédente">⏮</button><button type="button" data-rd="play" class="rd-play" aria-label="Lecture / pause">▶</button><button type="button" data-rd="next" aria-label="Station suivante">⏭</button>
      <input type="range" min="0" max="1" step="0.05" value="${esc(String(volume))}" aria-label="Volume"></div>
      <ol class="rd-list">${STATIONS.map((s, i) => `<li><button type="button" data-st="${i}">${esc(s.t)}</button></li>`).join('')}</ol>`;
    document.body.appendChild(el);
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.st) return play(Number(b.dataset.st));
      const a = b.dataset.rd;
      if (a === 'x') el.hidden = true;
      if (a === 'play') { if (cur) stop(); else play(station); }
      if (a === 'next') play(station + 1);
      if (a === 'prev') play(station - 1);
    });
    el.querySelector('input').addEventListener('input', (e) => {
      volume = Number(e.target.value); localStorage.setItem('hk-radio-vol', String(volume));
      const o = audioOut(); if (cur && o) cur.bus.gain.setTargetAtTime(volume * 0.9, o.c.currentTime, 0.05);
    });
  }
  document.querySelectorAll('.radio-btn').forEach((b) => { if (b.dataset.bound) return; b.dataset.bound = '1'; b.addEventListener('click', () => { el.hidden = !el.hidden; ui(); }); });
  ui();
}
