// Sondages : chaque joueur peut poser une question au groupe, tout le monde vote (et peut changer d'avis).
// polls/{id} = { q, opts[], uid, pid, name, at, anon, closed, votes: { uid: index } }
import { backend, newId } from './backend.js';
import { $, esc, toast, modal } from './ui.js';
import { avatarHtml } from './profile.js';
import { botSay } from './bot.js';

let cache = { at: 0, list: [] };
export function setPolls(list) { cache = { at: Date.now(), list: list || [] }; }
export function cachedPolls() { return cache.list; }
export async function loadPolls(force = false) {
  if (force || Date.now() - cache.at > 30000) setPolls(await backend.list('polls').catch(() => []));
  return cache.list;
}

function pollHtml(pl, me, people) {
  const votes = pl.votes || {};
  const total = Object.keys(votes).length;
  const myUid = backend.user()?.uid;
  const mineVote = votes[myUid];
  const counts = pl.opts.map((_, i) => Object.values(votes).filter((v) => v === i).length);
  const max = Math.max(1, ...counts);
  const who = (i) => pl.anon ? '' : people.filter((p) => p.uid && votes[p.uid] === i && !p.kid).map((p) => avatarHtml(p, 20)).join('');
  const isMine = pl.uid === myUid;
  const author = people.find((p) => p.id === pl.pid);
  return `<article class="card poll ${pl.closed ? 'closed' : ''}" data-id="${esc(pl.id)}">
    <header class="poll-h">${avatarHtml(author || { firstName: pl.name }, 32)}<span><b>${esc(pl.name)}</b> demande :<br><small class="muted">${esc(new Date(pl.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }))}${pl.anon ? ' · 🕶️ votes anonymes' : ''}${pl.closed ? ' · 🔒 terminé' : ''}</small></span></header>
    <h3 class="poll-q">${esc(pl.q)}</h3>
    <div class="poll-opts">${pl.opts.map((o, i) => `<button type="button" class="poll-opt ${mineVote === i ? 'mine' : ''} ${counts[i] === max && total ? 'lead' : ''}" data-i="${i}" ${pl.closed ? 'disabled' : ''}>
      <span class="bar" style="width:${total ? Math.round((counts[i] / total) * 100) : 0}%"></span>
      <span class="lbl">${mineVote === i ? '✔ ' : ''}${esc(o)}</span><span class="who">${who(i)}</span><b>${total ? Math.round((counts[i] / total) * 100) : 0}%</b></button>`).join('')}</div>
    <footer class="row between"><small class="muted">${total} vote${total > 1 ? 's' : ''}${pl.closed ? '' : ' · touche une réponse pour voter'}</small>
      <span class="row"><a class="btn small ghost" href="#/tchat?msg=${encodeURIComponent(`📊 À propos du sondage « ${pl.q.slice(0, 60)} » : `)}">💬 En parler</a>${isMine ? `<button type="button" class="btn small ghost poll-close">${pl.closed ? 'Rouvrir' : 'Terminer'}</button><button type="button" class="btn small ghost poll-del" aria-label="Supprimer">🗑️</button>` : ''}</span></footer>
  </article>`;
}

export async function pollsPage(me, people, cfg) {
  const list = (await loadPolls(true)).slice().sort((a, b) => (a.closed - b.closed) || String(b.at).localeCompare(String(a.at)));
  return `<p class="muted">Pose une question à tout le groupe : le menu de la soirée, le meilleur film de Noël, qui chantera au karaoké… Tout le monde vote, et chacun peut changer d’avis.${cfg.game.polls ? '' : ' <i>(Sondages en test : seuls les testeurs les voient.)</i>'}</p>
    <details class="card poll-new" ${list.length ? '' : 'open'}><summary><b>➕ Créer un sondage</b></summary>
      <form id="poll-form">
        <label class="field"><span>Ta question</span><input name="q" maxlength="140" required placeholder="Ex. : Bûche chocolat ou bûche glacée ?"></label>
        <div id="poll-opts">${[0, 1, 2].map((i) => `<label class="field"><span>Réponse ${i + 1}${i > 1 ? ' (facultatif)' : ''}</span><input name="o" maxlength="60" ${i < 2 ? 'required' : ''}></label>`).join('')}</div>
        <button type="button" class="btn small ghost" id="poll-more">+ Ajouter une réponse</button>
        <label class="switch-row"><input type="checkbox" name="anon"><span>🕶️ Votes anonymes <small class="muted">(on voit les pourcentages, pas qui a voté quoi)</small></span></label>
        <button class="btn primary">📊 Publier le sondage</button>
      </form></details>
    ${list.length ? list.map((pl) => pollHtml(pl, me, people)).join('') : '<p class="muted center">Aucun sondage pour l’instant. Lance le premier !</p>'}`;
}

export function bindPollsPage(me, cfg, render) {
  const rerender = async () => { const y = window.scrollY; await render(); window.scrollTo(0, y); };
  $('#poll-more')?.addEventListener('click', () => {
    const box = $('#poll-opts'); const n = box.querySelectorAll('input').length;
    if (n >= 6) return toast('6 réponses maximum', 'error');
    box.insertAdjacentHTML('beforeend', `<label class="field"><span>Réponse ${n + 1} (facultatif)</span><input name="o" maxlength="60"></label>`);
    if (n + 1 >= 6) $('#poll-more').remove();
  });
  $('#poll-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const q = f.q.value.trim();
    const opts = [...f.querySelectorAll('input[name=o]')].map((i) => i.value.trim()).filter(Boolean).slice(0, 6);
    if (!q || opts.length < 2) return toast('Il faut une question et au moins 2 réponses.', 'error');
    const id = 'p_' + newId().slice(0, 12);
    try {
      await backend.set(`polls/${id}`, { q, opts, uid: backend.user().uid, pid: me.pid, name: me.participant.firstName || '?', at: new Date().toISOString(), anon: !!f.anon.checked, closed: false, votes: {} });
      toast('📊 Sondage publié !', 'ok');
      botSay(cfg, `poll_${id}`, `📊 Nouveau sondage de ${me.participant.firstName} : « ${q} » Venez voter !`, '#/sondages');
    } catch (err) { return toast(err.message, 'error'); }
    rerender();
  });
  document.querySelectorAll('.poll').forEach((card) => {
    const id = card.dataset.id;
    const uid = backend.user()?.uid;
    card.querySelectorAll('.poll-opt').forEach((b) => b.addEventListener('click', async () => {
      try { await backend.update(`polls/${id}`, { [`votes.${uid}`]: Number(b.dataset.i) }); } catch (err) { return toast(err.message, 'error'); }
      rerender();
    }));
    card.querySelector('.poll-close')?.addEventListener('click', async () => {
      const pl = cachedPolls().find((x) => x.id === id);
      try { await backend.update(`polls/${id}`, { closed: !pl?.closed }); } catch (err) { return toast(err.message, 'error'); }
      rerender();
    });
    card.querySelector('.poll-del')?.addEventListener('click', async () => {
      if (!await modal({ title: 'Supprimer ce sondage ?', confirm: 'Supprimer', danger: true })) return;
      try { await backend.del(`polls/${id}`); } catch (err) { return toast(err.message, 'error'); }
      rerender();
    });
  });
}
