// Duel du jour : tableau des affrontements, partie unique, classement des duellistes.
import { nowIso } from './clock.js';
import { backend } from './backend.js';
import { $, esc, toast, modal } from './ui.js';
import { sfx } from './sound.js';
import { avatarHtml } from './profile.js';
import { ARCADE_META, POINTS, logPlay, ymdOf, setDuelData, getDuelData, duelOutcomes, duelStats, duelEligible, ensureDuelDay } from './game.js';
import { botSay } from './bot.js';

const LOOK = { reflexes: '⚡', cadeaux: '🎁', guirlande: '💡', calcul: '🧮', monstre: '👾', gaufres: '🧇', velo: '🚲', briques: '🧊', qmusique: '🎸', qpays: '🌍', qcinema: '🎬', qnoel: '🎄', qsciences: '🔬', qsport: '⚽' };
const UNIT = { reflexes: 'ms', guirlande: 'niv.', gaufres: 'étages', velo: 'm' };
const fmtScore = (gid, v) => `${v} ${UNIT[gid] || 'pts'}`;
const ddmm = (d) => `${d.slice(6, 8)}/${d.slice(4, 6)}`;

export async function loadDuels() {
  const [days, res] = await Promise.all([backend.list('duels').catch(() => []), backend.list('duelres').catch(() => [])]);
  setDuelData(days.map((x) => ({ ...x, d: x.d || x.id })), res);
  return getDuelData();
}

function side(p, r, reveal, gid, win) {
  const st = !r ? '<small class="d-st wait">⏳ pas encore joué</small>'
    : !r.done ? '<small class="d-st">🏳️ partie abandonnée</small>'
    : reveal ? `<b class="d-sc">${esc(fmtScore(gid, r.score))}</b>` : '<small class="d-st ok">✅ a joué</small>';
  return `<div class="d-side ${win ? 'win' : ''}">${avatarHtml(p, 56)}<b>${esc(p?.firstName || '?')}</b>${st}${win ? '<em>🏆 Vainqueur</em>' : ''}</div>`;
}
function matchHtml(o, people, big = false) {
  const pa = people.find((p) => p.id === o.a), pb = people.find((p) => p.id === o.b);
  const reveal = o.state !== 'wait';
  const label = o.state === 'done' ? (o.winner === 'tie' ? `🤝 Égalité · +${POINTS.duelTie} pts chacun` : `🏆 ${esc(people.find((p) => p.id === o.winner)?.firstName || '?')} gagne +${POINTS.duel} pts`) : o.state === 'void' ? '💤 Pas joué à temps : pas grave !' : '⏳ En cours';
  return `<div class="duel-match ${big ? 'big' : ''} ${o.state}">${side(pa, o.ra, reveal, o.game.id, o.winner === o.a)}<span class="vs">VS</span>${side(pb, o.rb, reveal, o.game.id, o.winner === o.b)}<p class="d-res">${label}</p></div>`;
}

export async function duelPage(me, people, cfg) {
  await loadDuels();
  await ensureDuelDay(people, cfg);
  const data = getDuelData();
  const today = ymdOf();
  const day = data.days.find((x) => x.d === today);
  const outs = day ? duelOutcomes(day, data.res) : [];
  const mine = outs.find((o) => o.a === me.pid || o.b === me.pid);
  const g = day ? ARCADE_META.find((x) => x.id === day.game) : null;
  const myRes = mine ? (mine.a === me.pid ? mine.ra : mine.rb) : null;
  const opp = mine ? people.find((p) => p.id === (mine.a === me.pid ? mine.b : mine.a)) : null;
  const board = duelEligible(people).map((p) => ({ p, s: duelStats(p.id) })).filter((x) => x.s.played)
    .sort((a, b) => (b.s.w * POINTS.duel + b.s.t * POINTS.duelTie) - (a.s.w * POINTS.duel + a.s.t * POINTS.duelTie) || b.s.w - a.s.w);
  const past = data.days.filter((x) => x.d < today).sort((a, b) => b.d.localeCompare(a.d)).slice(0, 7);
  let me_ = '';
  if (!day) me_ = '<div class="card center"><p>Pas encore assez de joueurs entrés dans le Portail pour un duel. Reviens demain !</p></div>';
  else if (mine) {
    me_ = `<div class="duel-me">
      <p class="eyebrow">Ton adversaire du jour</p>
      ${matchHtml(mine, people, true)}
      ${!myRes ? `<button type="button" class="ps-btn duel-go" id="duel-play">⚔️ JOUER MON DUEL</button><p class="small muted center">Une seule tentative : prends ton temps avant d’appuyer !</p>`
        : !myRes.done ? '<p class="small muted center">Tu as quitté la partie avant la fin : elle compte pour 0.</p>'
        : mine.state === 'wait' ? `<p class="small center">Ton score est enregistré. On attend ${esc(opp?.firstName || 'ton adversaire')}… (son score reste secret jusqu’à la fin)</p>` : ''}
    </div>
    <div class="cab-big duel-cab" id="duel-cab" hidden style="--c:#ff3b3b"><div class="cab-marquee big"><span>${LOOK[g.id]}</span> ${esc(g.n)}</div><div class="crt"><div id="arc-stage" class="arc-stage"></div></div></div>`;
  } else if (day.bye === me.pid) me_ = '<div class="card center"><p>🎟️ Nombre impair aujourd’hui : <b>tu es exempté</b>. Repos ! Nouveau tirage demain.</p></div>';
  else me_ = '<div class="card center"><p>Tu n’es pas dans le tirage d’aujourd’hui. Franchis le Portail et tu seras dans les duels de demain.</p></div>';
  return `<div class="arcade duel">
    <header class="arc-marquee"><span class="neon-1">⚔️ DUEL</span><span class="neon-2">DU JOUR</span><small>${day ? `${LOOK[g.id]} Jeu du jour : ${esc(g.n)}` : 'Tirage chaque jour'}</small></header>
    <div class="arc-rules"><b>Chaque jour, un nouveau tirage au sort : deux joueurs s’affrontent sur le même jeu.</b>
      <span>Une seule tentative chacun. Meilleur score : <b>+${POINTS.duel} pts</b> au tableau de Hawkins (égalité : +${POINTS.duelTie} chacun).</span>
      <span>Pas joué avant minuit ? Pas grave : le duel est annulé et on retire au sort le lendemain.${cfg.game.duel ? '' : ' <i>(Duels en test : les points compteront à l’ouverture.)</i>'}</span></div>
    ${me_}
    ${outs.length ? `<h3 class="arc-h">📋 Tous les duels du jour</h3><div class="duel-list">${outs.map((o) => matchHtml(o, people)).join('')}</div>` : ''}
    ${day?.bye ? `<p class="small muted center">Exempté aujourd’hui : ${esc(people.find((p) => p.id === day.bye)?.firstName || '?')}</p>` : ''}
    <h3 class="arc-h">🏅 Classement des duellistes</h3>
    <div class="hiscores">${board.length ? `<ol>${board.map(({ p, s }, i) => `<li class="${p.id === me.pid ? 'me' : ''}"><i>${['🥇', '🥈', '🥉'][i] || `${i + 1}.`}</i>${avatarHtml(p, 28)}<span>${esc(p.firstName.toUpperCase())}</span><b>${s.w}V ${s.t}N ${s.l}D</b><em>+${s.w * POINTS.duel + s.t * POINTS.duelTie}</em></li>`).join('')}</ol>` : '<p class="muted">Aucun duel terminé pour l’instant.</p>'}</div>
    ${past.length ? `<h3 class="arc-h">📜 Les jours précédents</h3>${past.map((dd) => { const gg = ARCADE_META.find((x) => x.id === dd.game); return `<details class="duel-past"><summary><b>${ddmm(dd.d)}</b> · ${LOOK[dd.game] || ''} ${esc(gg?.n || '')}</summary><div class="duel-list">${duelOutcomes(dd, data.res).map((o) => matchHtml(o, people)).join('')}</div></details>`; }).join('')}` : ''}
  </div>`;
}

export function bindDuelPage(me, people, cfg, rerender) {
  $('#duel-play')?.addEventListener('click', async () => {
    const data = getDuelData();
    const d = ymdOf();
    const day = data.days.find((x) => x.d === d);
    if (!day) return;
    const g = ARCADE_META.find((x) => x.id === day.game);
    if (!await modal({ title: '⚔️ Prêt pour le duel ?', body: `<p>Jeu : <b>${esc(g.n)}</b>.</p><p><b>Une seule tentative.</b> Si tu quittes la page pendant la partie, elle compte pour 0.</p>`, confirm: 'C’est parti !' })) return;
    const id = `${d}_${me.pid}`;
    try {
      if (await backend.get(`duelres/${id}`)) { toast('Tu as déjà joué ton duel aujourd’hui.', 'error'); return rerender(); }
      await backend.set(`duelres/${id}`, { d, pid: me.pid, game: g.id, score: 0, done: false, at: nowIso() });
    } catch (err) { toast(err.message, 'error'); return; }
    $('#duel-play').remove();
    const cab = $('#duel-cab'); cab.hidden = false;
    const stage = $('#arc-stage'); stage.classList.add('playing');
    setTimeout(() => cab.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    const { runGame } = await import('./arcade.js');
    const score = await runGame(stage, g.id);
    if (score == null || !stage.isConnected) return;
    logPlay(me.pid, g.id, score, 'duel');
    try {
      await backend.update(`duelres/${id}`, { score: Math.max(0, Math.round(score)), done: true, at: nowIso() });
      sfx('success');
      toast(`Score enregistré : ${fmtScore(g.id, score)}`, 'ok');
      const fresh = await loadDuels();
      const o = duelOutcomes(day, fresh.res).find((x) => x.a === me.pid || x.b === me.pid);
      if (o?.state === 'done') {
        const nm = (pid) => people.find((p) => p.id === pid)?.firstName || '?';
        const txt = o.winner === 'tie' ? `⚔️ Duel ${nm(o.a)} contre ${nm(o.b)} : égalité parfaite !` : `⚔️ Duel ${nm(o.a)} contre ${nm(o.b)} : victoire de ${nm(o.winner)} (+${POINTS.duel} pts) !`;
        botSay(cfg, `dres_${d}_${o.a}_${o.b}`, txt, '#/duel');
      }
    } catch (err) { toast('Score non enregistré : ' + err.message, 'error'); }
    rerender();
  });
}
