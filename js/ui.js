// Petits outils d'interface : échappement, toasts, modales, neige, guirlande, mur de lettres.
import { sfx } from './sound.js';
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export function safeUrl(u) {
  try {
    const url = new URL(u);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch { return ''; }
}
export function safeImg(u) {
  if (typeof u !== 'string') return '';
  if (/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(u)) return u;
  return safeUrl(u);
}

export function toast(msg, kind = 'info') {
  let box = $('#toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.append(box); }
  const t = document.createElement('div');
  t.className = `toast toast-${kind}`;
  t.textContent = msg;
  box.append(t);
  setTimeout(() => t.classList.add('out'), 3200);
  setTimeout(() => t.remove(), 3800);
}

// Modale de confirmation (remplace alert/confirm). Renvoie une promesse.
export function modal({ title, body = '', confirm = 'OK', cancel = 'Annuler', danger = false, requireText = null, input = null }) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'modal-wrap';
    wrap.innerHTML = `
      <div class="modal card">
        <h3>${esc(title)}</h3>
        <div class="modal-body">${body}</div>
        ${requireText ? `<label class="field"><span>Tape <b>${esc(requireText)}</b> pour confirmer</span><input class="m-req" autocomplete="off"></label>` : ''}
        ${input ? `<label class="field"><span>${esc(input.label)}</span><input class="m-input" value="${esc(input.value || '')}"></label>` : ''}
        <div class="row end">
          ${cancel ? `<button class="btn ghost m-cancel">${esc(cancel)}</button>` : ''}
          <button class="btn ${danger ? 'danger' : 'primary'} m-ok">${esc(confirm)}</button>
        </div>
      </div>`;
    document.body.append(wrap);
    const done = (v) => { wrap.remove(); resolve(v); };
    const ok = $('.m-ok', wrap);
    if (requireText) {
      ok.disabled = true;
      $('.m-req', wrap).addEventListener('input', (e) => { ok.disabled = e.target.value.trim().toUpperCase() !== requireText.toUpperCase(); });
    }
    ok.addEventListener('click', () => done(input ? $('.m-input', wrap).value : true));
    $('.m-cancel', wrap)?.addEventListener('click', () => done(false));
    wrap.addEventListener('click', (e) => { if (e.target === wrap && cancel) done(false); });
    ($('.m-input', wrap) || $('.m-req', wrap) || ok).focus();
  });
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('Copié !', 'ok'); }
  catch {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.append(ta); ta.select();
    try { document.execCommand('copy'); toast('Copié !', 'ok'); } catch { toast('Copie impossible', 'error'); }
    ta.remove();
  }
}

export function formatDate(iso, withTime = true) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}) });
}
export function countdown(iso) {
  const ms = new Date(iso) - Date.now();
  if (!iso || isNaN(ms)) return null;
  if (ms <= 0) return 'C’est le grand soir !';
  const d = Math.floor(ms / 86400000);
  const h = Math.floor((ms % 86400000) / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return d > 0 ? `J-${d} · ${h} h ${m} min` : `${h} h ${m} min`;
}

// Redimensionne une photo en JPEG léger (stockée directement dans la base).
export function resizeImage(file, max = 480, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const r = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Image illisible')); };
    img.src = url;
  });
}

// ---------- Décor : neige et guirlande ----------
export function startSnow() {
  const c = document.createElement('canvas');
  c.id = 'snow';
  document.body.prepend(c);
  const ctx = c.getContext('2d', { alpha: true });
  let flakes = [];
  const resize = () => {
    c.width = innerWidth; c.height = innerHeight;
    const n = Math.min(60, Math.round(innerWidth / 14));
    flakes = Array.from({ length: n }, (_, i) => ({ spore: i % 4 === 0, x: Math.random() * c.width, y: Math.random() * c.height, r: Math.random() * 2 + 0.6, s: Math.random() * 0.6 + 0.25, d: Math.random() * 6.28 }));
  };
  resize();
  // Pas de recalcul à chaque pixel de redimensionnement (clavier mobile, barre d'adresse).
  let rt = null;
  addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(resize, 200); });
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // ~30 images/seconde suffisent pour la neige : deux fois moins de travail pour le téléphone.
  let last = 0;
  const draw = (k) => {
    ctx.clearRect(0, 0, c.width, c.height);
    // Un seul tracé par couleur au lieu d'un par flocon.
    for (const spore of [false, true]) {
      ctx.beginPath();
      for (const f of flakes) {
        if (f.spore !== spore) continue;
        f.d += 0.01 * k;
        if (spore) {
          // Particules de l'Upside Down : elles montent doucement
          f.y -= f.s * 0.35 * k; f.x += Math.sin(f.d * 0.7) * 0.25 * k;
          if (f.y < -5) { f.y = c.height + 5; f.x = Math.random() * c.width; }
        } else {
          f.y += f.s * k; f.x += Math.sin(f.d) * 0.3 * k;
          if (f.y > c.height + 5) { f.y = -5; f.x = Math.random() * c.width; }
        }
        ctx.moveTo(f.x + f.r, f.y); ctx.arc(f.x, f.y, f.r, 0, 6.28);
      }
      ctx.fillStyle = spore ? 'rgba(200,180,190,0.35)' : 'rgba(230,230,255,0.75)';
      ctx.fill();
    }
  };
  const tick = (t) => {
    if (reduce) return;
    requestAnimationFrame(tick);
    if (document.hidden || t - last < 32) return;
    const k = last ? Math.min(3, (t - last) / 16.7) : 1;
    last = t;
    draw(k);
  };
  draw(1);
  if (!reduce) requestAnimationFrame(tick);
}

const BULB_COLORS = ['#ff3b3b', '#ffd23b', '#3bb2ff', '#3bff7a', '#ff6bd6', '#ff9a3b'];
export function garland(n = 16) {
  let s = '<div class="garland" aria-hidden="true">';
  for (let i = 0; i < n; i++) s += `<span class="bulb" style="--c:${BULB_COLORS[i % BULB_COLORS.length]};--d:${(i * 0.37) % 2.2}s"></span>`;
  return s + '</div>';
}

// ---------- Le mur de lettres lumineuses ----------
const ROWS = ['ABCDEFGH', 'IJKLMNOPQ', 'RSTUVWXYZ'];
export function lightsWall(el, { typing = false, max = 20, onChange } = {}) {
  let typed = '';
  const colorOf = (ch) => BULB_COLORS[(ch.charCodeAt(0) * 7) % BULB_COLORS.length];
  el.classList.add('wall');
  el.innerHTML = `
    ${typing ? '<div class="wall-typed" aria-live="polite"></div>' : ''}
    <div class="wall-board">
      ${ROWS.map((r) => `<div class="wall-row">${[...r].map((ch, i) => `
        <button type="button" class="wall-cell" data-ch="${ch}" ${typing ? '' : 'tabindex="-1"'} style="--c:${colorOf(ch)};--tilt:${((ch.charCodeAt(0) * 13) % 9) - 4}deg">
          <span class="wall-bulb"></span><span class="wall-letter">${ch}</span>
        </button>`).join('')}</div>`).join('')}
    </div>
    ${typing ? '<div class="row center wall-actions"><button type="button" class="btn ghost w-back">⌫ Effacer</button><button type="button" class="btn ghost w-clear">Tout effacer</button></div>' : ''}`;
  const cells = Object.fromEntries([...el.querySelectorAll('.wall-cell')].map((b) => [b.dataset.ch, b]));
  const render = () => {
    const t = el.querySelector('.wall-typed');
    if (t) t.innerHTML = typed ? [...typed].map((c) => `<span>${c}</span>`).join('') : '<em>Touche les lettres...</em>';
    onChange?.(typed);
  };
  const flash = (ch, ms = 700) => {
    const b = cells[ch]; if (!b) return;
    b.classList.add('on');
    setTimeout(() => b.classList.remove('on'), ms);
  };
  if (typing) {
    el.addEventListener('click', (e) => {
      const cell = e.target.closest('.wall-cell');
      if (cell && typed.length < max) { typed += cell.dataset.ch; flash(cell.dataset.ch, 350); render(); }
      if (e.target.closest('.w-back')) { typed = typed.slice(0, -1); render(); }
      if (e.target.closest('.w-clear')) { typed = ''; render(); }
    });
    render();
  }
  // Petit scintillement d'ambiance
  const ambient = setInterval(() => {
    if (!el.isConnected) return clearInterval(ambient);
    const keys = Object.keys(cells);
    const b = cells[keys[Math.floor(Math.random() * keys.length)]];
    b.classList.add('flicker'); setTimeout(() => b.classList.remove('flicker'), 260);
  }, 900);
  let playing = false;
  return {
    get value() { return typed; },
    clear() { typed = ''; render(); },
    async spell(word, { on = 1100, off = 450 } = {}) {
      if (playing) return; playing = true;
      el.classList.add('spelling');
      await new Promise((r) => setTimeout(r, 600));
      for (const ch of word.toUpperCase()) {
        if (!el.isConnected) break;
        if (cells[ch]) { cells[ch].classList.add('on'); sfx('bulb'); await new Promise((r) => setTimeout(r, on)); cells[ch].classList.remove('on'); }
        await new Promise((r) => setTimeout(r, off));
      }
      el.classList.remove('spelling'); playing = false;
    },
    allOn() { Object.values(cells).forEach((b) => b.classList.add('on')); },
  };
}
