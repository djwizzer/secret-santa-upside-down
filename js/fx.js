// Effets visuels façon années 80 : écran de démarrage, grain VHS, particules de l'Envers, transitions.
import { sfx, unlockAudio } from './sound.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Grain, lignes de balayage et vignette (couches fixes au-dessus de tout).
export function startOverlays() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); const img = g.createImageData(128, 128);
  for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 20; }
  g.putImageData(img, 0, 0);
  document.documentElement.style.setProperty('--grain', `url(${c.toDataURL()})`);
  for (const cls of ['fx-grain', 'fx-scan', 'fx-vignette']) {
    const d = document.createElement('div'); d.className = `fx ${cls}`; d.setAttribute('aria-hidden', 'true'); document.body.append(d);
  }
}

// Petite transition « parasite » à chaque changement de page.
export function pageGlitch(el) {
  if (reduce()) return;
  el.classList.remove('glitch-in'); void el.offsetWidth; el.classList.add('glitch-in');
  sfx('static');
}

// Révélation façon machine à écrire pour les dossiers.
export function typeReveal(el) {
  if (!el || reduce()) return;
  el.classList.add('typing');
  let n = 0;
  const t = setInterval(() => { sfx('type'); if (++n > 14) clearInterval(t); }, 70);
}

// Écran de démarrage (une fois par session).
export async function bootIntro(title) {
  if (sessionStorage.getItem('hk-intro')) return;
  const box = document.createElement('div');
  box.className = 'boot';
  box.innerHTML = `
    <div class="boot-term"></div>
    <div class="boot-title" hidden><span class="bt-line"></span><h1>${title}</h1><span class="bt-line"></span><p>Un Secret Santa venu de l’Upside Down</p></div>
    <button class="btn primary big boot-go" hidden>▶ Entrer à Hawkins</button>
    <button class="linklike boot-skip">Passer</button>`;
  document.body.append(box);
  const term = box.querySelector('.boot-term');
  let skipped = false;
  const finish = () => { sessionStorage.setItem('hk-intro', '1'); box.classList.add('out'); setTimeout(() => box.remove(), 600); };
  box.querySelector('.boot-skip').addEventListener('click', () => { skipped = true; unlockAudio(); finish(); });
  const lines = [
    'HAWKINS NATIONAL LABORATORY · TERMINAL 11',
    '> Connexion au réseau............ OK',
    '> Analyse des guirlandes......... ANORMAL',
    '> Activité détectée dans l’Upside Down : KRAMPUS',
    '> Protocole Guirlande............ ACTIVÉ',
  ];
  for (const line of lines) {
    if (skipped) return;
    const p = document.createElement('p'); term.append(p);
    for (const ch of line) { if (skipped) return; p.textContent += ch; await wait(reduce() ? 0 : 14); }
    await wait(reduce() ? 0 : 220);
  }
  if (skipped) return;
  await wait(300);
  box.querySelector('.boot-title').hidden = false;
  box.querySelector('.boot-go').hidden = false;
  box.querySelector('.boot-go').addEventListener('click', () => { unlockAudio(); sfx('rumble'); finish(); }, { once: true });
}
