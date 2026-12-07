// Panneau « 📊 Stats » de l'organisateur : connexions, heures, activité des énigmes, détail par joueur.
import { backend } from './backend.js';
import { esc } from './ui.js';

const DAYS = 14;
const ymd = (d) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
const dayLabel = (d) => d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' }).replace('.', '');
const fmtMin = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`);
const ago = (iso) => {
  if (!iso) return '—';
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 300) return 'à l’instant';
  if (s < 3600) return `il y a ${Math.round(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.round(s / 3600)} h`;
  return `il y a ${Math.round(s / 86400)} j`;
};

// Barres verticales en SVG (une seule série) : sommets arrondis posés sur la ligne de base, grille discrète, infobulle au survol.
function bars(items, { h = 150, every = 1, unit = '' } = {}) {
  const W = 340, top = 14, bottom = 22, left = 26, right = 4;
  const max = Math.max(1, ...items.map((x) => x.v));
  const step = max <= 5 ? 1 : max <= 10 ? 2 : max <= 25 ? 5 : max <= 50 ? 10 : Math.ceil(max / 5 / 10) * 10;
  const ymax = Math.ceil(max / step) * step;
  const ph = h - top - bottom, pw = W - left - right;
  const slot = pw / items.length, bw = Math.max(3, Math.min(22, slot - 2));
  const y = (v) => top + ph - (v / ymax) * ph;
  let grid = '';
  for (let v = 0; v <= ymax; v += step) grid += `<line x1="${left}" x2="${W - right}" y1="${y(v)}" y2="${y(v)}" class="st-grid${v ? '' : ' base'}"/><text x="${left - 5}" y="${y(v) + 3}" class="st-ax" text-anchor="end">${v}</text>`;
  const marks = items.map((x, i) => {
    const cx = left + slot * i + slot / 2, x0 = cx - bw / 2;
    const yy = y(x.v), r = Math.min(4, bw / 2, (top + ph - yy));
    const bar = x.v ? `<path d="M${x0},${top + ph} V${yy + r} Q${x0},${yy} ${x0 + r},${yy} H${x0 + bw - r} Q${x0 + bw},${yy} ${x0 + bw},${yy + r} V${top + ph} Z" class="st-bar${x.hl ? ' hl' : ''}"/>` : '';
    const lab = i % every === 0 ? `<text x="${cx}" y="${h - 7}" class="st-ax" text-anchor="middle">${esc(x.label)}</text>` : '';
    return `<g class="st-hit" data-tip="${esc(x.tip || `${x.label} : ${x.v}${unit}`)}">${bar}<rect x="${cx - slot / 2}" y="${top}" width="${slot}" height="${ph}" fill="transparent"/>${lab}</g>`;
  }).join('');
  return `<svg class="st-svg" viewBox="0 0 ${W} ${h}" role="img">${grid}${marks}</svg>`;
}

export async function statsTab() {
  const [people, visits] = await Promise.all([backend.list('participants'), backend.list('visits').catch(() => [])]);
  const players = people.filter((p) => p.firstName && (p.uid || p.parent));
  const byId = Object.fromEntries(players.map((p) => [p.id, p]));
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const days = Array.from({ length: DAYS }, (_, i) => { const d = new Date(today); d.setDate(d.getDate() - (DAYS - 1 - i)); return d; });
  const keys = days.map(ymd);
  const inWin = visits.filter((v) => keys.includes(v.d) && byId[v.p]);
  const firstTracked = visits.map((v) => v.first).filter(Boolean).sort()[0];

  // Connexions par jour
  const perDay = keys.map((k, i) => {
    const vs = inWin.filter((v) => v.d === k);
    const n = vs.reduce((a, v) => a + (v.n || 0), 0);
    return { label: dayLabel(days[i]), v: n, hl: i === DAYS - 1, tip: `${dayLabel(days[i])} : ${n} connexion${n > 1 ? 's' : ''} · ${vs.length} joueur${vs.length > 1 ? 's' : ''}` };
  });
  // Heures
  const hours = Array.from({ length: 24 }, (_, h) => {
    const n = inWin.reduce((a, v) => a + ((v.h || {})[String(h).padStart(2, '0')] || 0), 0);
    return { label: `${h}h`, v: n, tip: `${h}h – ${h + 1}h : ${n} connexion${n > 1 ? 's' : ''}` };
  });
  // Énigmes résolues par jour (depuis les dates de progression, disponibles depuis le début)
  const solved = keys.map((k, i) => {
    let n = 0;
    for (const p of players) for (const [id, at] of Object.entries(p.progress || {})) {
      if (!/^(act|ch|ex|b_|c\d|adv)/.test(id) || typeof at !== 'string') continue;
      const d = new Date(at); if (!Number.isNaN(d.getTime()) && ymd(d) === k) n++;
    }
    return { label: dayLabel(days[i]), v: n, hl: i === DAYS - 1, tip: `${dayLabel(days[i])} : ${n} énigme${n > 1 ? 's' : ''} résolue${n > 1 ? 's' : ''}` };
  });

  // Par joueur
  const rows = players.map((p) => {
    const vs = visits.filter((v) => v.p === p.id);
    const last = vs.map((v) => v.last).filter(Boolean).sort().pop() || '';
    const prog = Object.keys(p.progress || {});
    return {
      p, n: vs.reduce((a, v) => a + (v.n || 0), 0), days: vs.filter((v) => v.n).length, m: vs.reduce((a, v) => a + (v.m || 0), 0), last,
      ch: prog.filter((k) => /^ch\d$/.test(k)).length, bonus: prog.filter((k) => k.startsWith('b_')).length,
    };
  }).sort((a, b) => b.n - a.n || b.m - a.m || a.p.firstName.localeCompare(b.p.firstName));
  const maxN = Math.max(1, ...rows.map((r) => r.n));

  const todayKey = keys[DAYS - 1];
  const onToday = new Set(visits.filter((v) => v.d === todayKey && v.n).map((v) => v.p)).size;
  const on7 = new Set(visits.filter((v) => keys.slice(-7).includes(v.d) && v.n).map((v) => v.p)).size;
  const totN = inWin.reduce((a, v) => a + (v.n || 0), 0);
  const totM = inWin.reduce((a, v) => a + (v.m || 0), 0);
  const joined = people.filter((p) => p.firstName && p.uid).length;
  const allN = people.filter((p) => p.firstName && !p.parent).length;
  const peakH = hours.reduce((a, b) => (b.v > a.v ? b : a), hours[0]);
  const kpi = (v, l, s = '') => `<div class="st-kpi"><b>${v}</b><span>${l}</span>${s ? `<small>${s}</small>` : ''}</div>`;
  const table = rows.map((r) => `<tr>
      <th scope="row">${esc(r.p.firstName)}${r.p.kid ? ' <small>🧒</small>' : r.p.guest ? ' <small>🎟️</small>' : ''}</th>
      <td><span class="st-mini"><i style="width:${(r.n / maxN) * 100}%"></i></span><b>${r.n}</b></td>
      <td>${r.days}</td><td>${r.m ? fmtMin(r.m) : '—'}</td><td>${r.ch}/9${r.bonus ? ` <small>+${r.bonus}🎲</small>` : ''}</td><td class="st-last">${ago(r.last)}</td></tr>`).join('');

  return `<section class="stpanel">
    <p class="muted small">${firstTracked ? `Suivi des connexions depuis le ${esc(new Date(firstTracked).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }))}.` : 'Le suivi des connexions vient de démarrer : les chiffres arrivent dès que les joueurs ouvrent le site.'} Une connexion = une visite après 30 min d’absence. Les énigmes, elles, sont comptées depuis le début.</p>
    <div class="st-kpis">
      ${kpi(`${onToday}`, 'connectés aujourd’hui')}
      ${kpi(`${on7}`, 'actifs sur 7 jours', `sur ${players.length} joueurs`)}
      ${kpi(`${totN}`, `connexions (${DAYS} j)`)}
      ${kpi(fmtMin(totM), 'temps passé (total)')}
      ${kpi(`${joined}/${allN}`, 'comptes créés')}
      ${kpi(peakH.v ? `${peakH.label}` : '—', 'heure la plus active')}
    </div>
    <div class="card st-card"><h3>📈 Connexions par jour <small>${DAYS} derniers jours</small></h3>${bars(perDay, { every: 2 })}</div>
    <div class="card st-card"><h3>🕐 À quelle heure ? <small>connexions par heure, ${DAYS} j</small></h3>${bars(hours, { every: 3, h: 130 })}</div>
    <div class="card st-card"><h3>🔦 Énigmes résolues par jour <small>chapitres, surprises, calendrier…</small></h3>${bars(solved, { every: 2 })}</div>
    <div class="card st-card"><h3>👥 Par joueur</h3>
      <div class="st-table-wrap"><table class="st-table">
        <thead><tr><th>Joueur</th><th>Connexions</th><th>Jours</th><th>Temps</th><th>Chap.</th><th>Vu</th></tr></thead>
        <tbody>${table}</tbody></table></div>
    </div>
    <div class="st-tip" id="st-tip" hidden></div>
  </section>`;
}

export function bindStats() {
  const tip = document.getElementById('st-tip');
  if (!tip) return;
  const show = (g, x, y) => { tip.textContent = g.dataset.tip; tip.hidden = false; tip.style.left = `${Math.min(window.innerWidth - tip.offsetWidth - 8, Math.max(8, x - tip.offsetWidth / 2))}px`; tip.style.top = `${y - tip.offsetHeight - 12 + window.scrollY}px`; g.classList.add('on'); };
  const hide = () => { tip.hidden = true; document.querySelectorAll('.st-hit.on').forEach((g) => g.classList.remove('on')); };
  document.querySelectorAll('.st-hit').forEach((g) => {
    g.addEventListener('pointerenter', (e) => { hide(); show(g, e.clientX, e.clientY); });
    g.addEventListener('pointermove', (e) => show(g, e.clientX, e.clientY));
    g.addEventListener('pointerleave', hide);
    g.addEventListener('click', (e) => { hide(); show(g, e.clientX, e.clientY); });
  });
}
