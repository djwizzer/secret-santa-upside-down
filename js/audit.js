// Onglet « 🏆 Points » de l'organisateur : d'où vient chaque point de chaque joueur, avec sa date.
// Tout est recalculé à partir des données (comme le Tableau de Hawkins) : rien n'est modifié ici.
// Des alertes signalent ce qui ressemble à une triche (horloge du téléphone trafiquée, score d'arcade
// écrit sans partie jouée, joker en double...).
import { backend } from './backend.js';
import { state } from './app.js';
import { $, esc } from './ui.js';
import { avatarHtml } from './profile.js';
import { scoreBoard, setArcadeScores, arcadeBoard, ARCADE_META, getDuelData, duelOutcomes, isKid, isGuest, CHAPTERS, EXPERT, POINTS } from './game.js';

const CATS = [
  ['aventure', '🚪', 'Aventure'], ['chap', '🔦', 'Chapitres'], ['bonus', '🎲', 'Surprises'], ['coop', '🤝', 'Collectives'],
  ['avent', '🗓️', 'Calendrier'], ['arcade', '🕹️', 'Arcade'], ['duel', '⚔️', 'Duels'], ['adj', '⚖️', 'Ajustements'],
];
const catOf = (key, label) => {
  if (!key) return label.startsWith('⚖️') ? 'adj' : 'avent';
  if (key === 'act1' || key === 'act2' || key === 'finale') return 'aventure';
  if (CHAPTERS.includes(key) || EXPERT.includes(key)) return 'chap';
  if (key.startsWith('b_')) return 'bonus';
  if (key.startsWith('coop_')) return 'coop';
  if (key.startsWith('arc_')) return 'arcade';
  if (key.startsWith('duel_')) return 'duel';
  return 'aventure';
};
const fmtAt = (iso) => {
  const d = new Date(iso);
  if (!iso || isNaN(d)) return '—';
  return d.toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });
};
const dayKey = (iso) => { const d = new Date(iso); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; };
const unitOf = (g) => (g.quiz ? 'pts' : ({ reflexes: 'ms', guirlande: 'niv.', gaufres: 'étages', velo: 'm' })[g.id] || 'pts');

async function loadAll() {
  const [people, arcade, plays, bonus] = await Promise.all([
    backend.list('participants'),
    backend.list('arcade').catch(() => []),
    backend.list('plays').catch(() => null), // null : journal pas encore autorisé (règles pas recollées)
    backend.list('bonus').catch(() => []),
  ]);
  setArcadeScores(arcade);
  try { await (await import('./duel.js')).loadDuels(); } catch { /* sans duels */ }
  return { people, arcade, plays, bonus };
}

// Toutes les lignes de points d'un joueur, chacune avec sa date et sa catégorie.
function eventsFor(p, lines, { arcade, duel, bonusTitle }) {
  const prog = p.progress || {};
  const adj = Array.isArray(p.adj) ? p.adj.filter((a) => Math.round(Number(a?.n) || 0)) : [];
  let ai = 0;
  const out = [];
  for (const [label, n, key] of lines) {
    const cat = catOf(key, label);
    if (cat === 'avent') {
      for (const [k, at] of Object.entries(prog)) if (/^av_\d+$/.test(k)) out.push({ cat, n: POINTS.advent, label: `Calendrier : porte n°${k.slice(3)}`, at, key: k });
      continue;
    }
    let at = null; let lab = label;
    if (cat === 'adj') at = adj[ai++]?.at || null;
    else if (cat === 'arcade') at = arcade.find((x) => x.id === `${key.slice(4)}_${p.id}`)?.at || null;
    else if (cat === 'duel') at = duel.res.find((x) => x.id === `${key.slice(5)}_${p.id}`)?.at || null;
    else at = typeof prog[key] === 'string' ? prog[key] : null;
    if (cat === 'bonus') lab = `${label} · ${bonusTitle(key)}`;
    out.push({ cat, n, label: lab, at, key });
  }
  return out.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
}

// Ce qui mérite un coup d'œil (jamais une preuve : à vérifier avec le joueur).
function alertsFor(p, { arcade, plays, duel, people }) {
  const prog = p.progress || {};
  const out = [];
  const soon = Date.now() + 10 * 60 * 1000;
  for (const [k, at] of Object.entries(prog)) {
    if (typeof at !== 'string') continue;
    const t = new Date(at).getTime();
    if (t > soon) out.push(`${k} daté dans le futur (${fmtAt(at)}) : horloge du téléphone avancée ?`);
    const m = /^av_(\d+)$/.exec(k);
    if (m) { const d = new Date(at); if (d.getMonth() === 11 && d.getDate() < Number(m[1])) out.push(`Porte n°${m[1]} du calendrier ouverte le ${d.getDate()}/12, avant son jour : horloge du téléphone avancée ?`); }
    const b = /^b_auto_(\d{8})_/.exec(k);
    if (b && dayKey(at) < b[1]) out.push(`Surprise du ${b[1].slice(6, 8)}/${b[1].slice(4, 6)} résolue le ${fmtAt(at)}, avant sa sortie : horloge du téléphone reculée ?`);
  }
  const j = p.jokers || [];
  const dup = j.filter((x, i) => j.indexOf(x) !== i);
  if (dup.length) out.push(`Joker utilisé 2 fois sur ${[...new Set(dup)].join(', ')} (bug corrigé : ça lui a coûté un joker, pas rapporté de points).`);
  const ids = new Set(people.map((x) => x.id));
  const logStart = plays?.length ? plays.map((x) => x.at).sort()[0] : null;
  for (const g of ARCADE_META) {
    const mine = arcade.find((x) => x.id === `${g.id}_${p.id}`);
    if (!mine) continue;
    if (g.id === 'reflexes' && mine.best > 0 && mine.best < 140) out.push(`Réflexes : moyenne de ${mine.best} ms, quasi impossible pour un humain (record à vérifier).`);
    const others = arcade.filter((x) => x.game === g.id && x.pid !== p.id && ids.has(x.pid) && x.best > 0).map((x) => x.best).sort((a, b) => (g.low ? a - b : b - a));
    if (!g.low && others.length && mine.best > 3 * others[0] && mine.best - others[0] > 20) out.push(`${g.n} : record de ${mine.best} ${unitOf(g)}, plus de 3 fois le 2e (${others[0]}).`);
    if (logStart && mine.at > logStart && plays && !plays.some((x) => x.pid === p.id && x.game === g.id && x.score === mine.best)) out.push(`${g.n} : record de ${mine.best} ${unitOf(g)} enregistré sans partie correspondante dans le journal (écrit à la main ?).`);
  }
  if (logStart && plays) for (const r of duel.res.filter((x) => x.pid === p.id && x.done && x.at > logStart)) {
    if (!plays.some((x) => x.pid === p.id && x.ctx === 'duel' && x.score === r.score)) out.push(`Duel du ${r.d.slice(6, 8)}/${r.d.slice(4, 6)} : score ${r.score} sans partie correspondante dans le journal.`);
  }
  return out;
}

export async function auditTab() {
  const data = await loadAll();
  const { people, arcade, plays, bonus } = data;
  const duel = getDuelData();
  const sb = scoreBoard(people, state.config);
  const bonusTitle = (k) => {
    const a = /^b_auto_(\d{8})_(\d)/.exec(k);
    if (a) return `surprise auto du ${a[1].slice(6, 8)}/${a[1].slice(4, 6)} (n°${Number(a[2]) + 1})`;
    const b = bonus.find((x) => x.id === k);
    return b ? String(b.title || 'surprise').replace(/^🎲\s*/u, '') : 'surprise';
  };
  const players = people.filter((p) => sb.has(p.id)).sort((a, b) => sb.get(b.id).pts - sb.get(a.id).pts);
  const rows = players.map((p) => {
    const ev = eventsFor(p, sb.get(p.id).lines, { arcade, duel, bonusTitle });
    const by = Object.fromEntries(CATS.map(([c]) => [c, ev.filter((e) => e.cat === c).reduce((n, e) => n + e.n, 0)]));
    const al = alertsFor(p, { ...data, duel });
    return { p, pts: sb.get(p.id).pts, ev, by, al };
  });
  const tag = (p) => (isKid(p) ? ' <small class="muted">(enfant)</small>' : isGuest(p) ? ' <small class="muted">(invité)</small>' : '');
  const allAlerts = rows.flatMap((r) => r.al.map((a) => `<li><b>${esc(r.p.firstName)}</b> · ${esc(a)}</li>`));

  const summary = `<div class="card scroll-x"><table class="progress au-sum"><thead><tr><th>Joueur</th><th>Total</th>${CATS.map(([, e, l]) => `<th title="${l}">${e}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr><td><button type="button" class="linklike au-go" data-pid="${esc(r.p.id)}">${esc(r.p.firstName)}</button>${r.al.length ? ' ⚠️' : ''}</td><td><b>${r.pts}</b></td>${CATS.map(([c]) => `<td>${r.by[c] || ''}</td>`).join('')}</tr>`).join('')}</tbody></table>
    <p class="small muted">${CATS.map(([, e, l]) => `${e} ${l}`).join(' · ')}</p></div>`;

  const arcadeHtml = (p) => {
    const mine = ARCADE_META.map((g) => ({ g, r: arcade.find((x) => x.id === `${g.id}_${p.id}`) })).filter((x) => x.r);
    if (!mine.length) return '';
    return `<p class="eyebrow">🕹️ Records d’arcade</p><div class="scroll-x"><table class="progress au-arc"><thead><tr><th>Jeu</th><th>Record</th><th>Place</th><th>Parties</th><th>Date</th></tr></thead><tbody>${mine.map(({ g, r }) => {
      const b = arcadeBoard(g, arcade).filter((x) => sb.has(x.pid));
      const rank = b.findIndex((x) => x.pid === p.id);
      const runs = plays ? plays.filter((x) => x.pid === p.id && x.game === g.id && x.ctx !== 'duel').length : null;
      return `<tr><td>${esc(g.n)}</td><td>${esc(String(r.best))} ${unitOf(g)}</td><td>${rank >= 0 ? rank + 1 : '—'}</td><td>${runs == null ? '?' : runs}</td><td><small>${esc(fmtAt(r.at))}</small></td></tr>`;
    }).join('')}</tbody></table></div>`;
  };
  const duelHtml = (p) => {
    const list = duel.days.flatMap((day) => duelOutcomes(day, duel.res).filter((o) => o.a === p.id || o.b === p.id).map((o) => ({ day, o }))).sort((a, b) => b.day.d.localeCompare(a.day.d));
    if (!list.length) return '';
    const nm = (pid) => people.find((x) => x.id === pid)?.firstName || '?';
    return `<p class="eyebrow">⚔️ Duels</p><ul class="au-list">${list.map(({ day, o }) => {
      const meR = o.a === p.id ? o.ra : o.rb; const opR = o.a === p.id ? o.rb : o.ra; const op = o.a === p.id ? o.b : o.a;
      const res = o.state !== 'done' ? (o.state === 'void' ? 'annulé' : 'en attente') : o.winner === p.id ? 'gagné' : o.winner === 'tie' ? 'égalité' : 'perdu';
      return `<li><span>${day.d.slice(6, 8)}/${day.d.slice(4, 6)} contre ${esc(nm(op))} · ${esc(o.game.n)} : <b>${meR?.done ? esc(String(meR.score)) : '—'}</b> contre ${opR?.done ? esc(String(opR.score)) : '—'} → ${res}</span></li>`;
    }).join('')}</ul>`;
  };
  const detail = (r) => `<details class="adm-sec au-player" id="au-${esc(r.p.id)}"><summary><span class="row">${avatarHtml(r.p, 28)} ${esc(r.p.firstName)}${tag(r.p)}${r.al.length ? ' ⚠️' : ''}</span><b>${r.pts} pts</b></summary><div class="adm-sec-body">
    <div class="au-chips">${CATS.filter(([c]) => r.by[c]).map(([c, e, l]) => `<span class="chip">${e} ${l} <b>${r.by[c] > 0 ? '+' : ''}${r.by[c]}</b></span>`).join('')}</div>
    ${r.al.length ? `<div class="card warn au-alerts"><b>⚠️ À vérifier</b><ul>${r.al.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></div>` : ''}
    <p class="eyebrow">📜 Historique (du plus récent au plus ancien)</p>
    <ol class="au-list">${r.ev.map((e) => `<li><span class="au-n ${e.n < 0 ? 'neg' : ''}">${e.n > 0 ? '+' : ''}${e.n}</span><span class="au-l">${CATS.find(([c]) => c === e.cat)?.[1] || ''} ${esc(e.label)}<small>${esc(fmtAt(e.at))}</small></span></li>`).join('') || '<li class="muted">Aucun point pour l’instant.</li>'}</ol>
    ${arcadeHtml(r.p)}${duelHtml(r.p)}
  </div></details>`;

  return `
    <div class="card"><p class="small muted">Chaque point du Tableau de Hawkins, joueur par joueur, avec sa source et sa date. Chaque énigme, porte ou collective ne compte qu’une fois ; à l’arcade, seuls les 3 meilleurs records de chaque jeu rapportent des points (${POINTS.arcade.join('/')} par jeu, ${POINTS.quiz.join('/')} par quiz) ; un duel gagné vaut +${POINTS.duel}.${plays == null ? ' <b>Journal des parties d’arcade pas encore actif</b> : recolle les règles Firestore pour voir le nombre de parties jouées.' : plays.length ? '' : ' Journal des parties d’arcade actif depuis cette mise à jour : le nombre de parties se remplira au fil du jeu.'}</p></div>
    ${summary}
    <div class="card ${allAlerts.length ? 'warn' : ''}"><b>${allAlerts.length ? `⚠️ ${allAlerts.length} point${allAlerts.length > 1 ? 's' : ''} à vérifier` : '✅ Aucune anomalie détectée'}</b>${allAlerts.length ? `<ul class="au-alerts">${allAlerts.join('')}</ul>` : '<p class="small muted">Pas d’heure trafiquée, pas de score d’arcade sans partie, pas de joker en double.</p>'}</div>
    ${rows.map(detail).join('')}`;
}

export function bindAudit() {
  document.querySelectorAll('.au-go').forEach((b) => b.addEventListener('click', () => {
    const d = $(`#au-${CSS.escape(b.dataset.pid)}`);
    if (!d) return;
    d.open = true;
    d.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
}
