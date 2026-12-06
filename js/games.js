// Mini-jeux des énigmes. Chaque jeu se monte dans un élément et appelle api.submit(réponse) au besoin.
import { $, esc, lightsWall } from './ui.js';
import { sfx, beep, dtmf } from './sound.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

const HOWTO = {
  lights: ['Appuie sur « Regarder la guirlande ».', 'Les ampoules s’allument une par une : note chaque lettre, dans l’ordre.', 'Tape le mot obtenu dans la case réponse.'],
  wheel: ['En jaune : le mot chiffré.', 'La roue montre, pour chaque lettre du haut, la lettre cachée en dessous. Appuie sur ◀ ▶ pour la tourner.', 'Quand les lettres du bas forment un vrai mot, tape-le dans la case réponse.'],
  morse: ['Appuie sur « Allumer la radio » (monte le son, ou regarde la diode rouge).', 'Chaque bip court = •, chaque bip long = —. Les groupes séparés par un espace sont des lettres.', 'Traduis chaque groupe avec la « Table morse », puis tape le mot.'],
  simon: ['Appuie sur « Commencer » et regarde les lampes qui s’allument.', 'Touche les mêmes lampes, dans le même ordre. Chaque manche en ajoute une.', 'Après la dernière manche, la guirlande épelle la réponse : note-la et tape-la.'],
  slide: ['Touche une tuile à côté de la case vide pour la faire glisser.', 'Reforme l’image du mur. Le mot est peint la tête en bas !', 'Lis le mot à l’endroit (bouton « Retourner ») et tape-le.'],
  lock: ['Chaque ligne d’indices compare un essai au vrai code.', 'Déduis les trois chiffres (tous différents), puis règle les molettes avec ▲ ▼.', 'Appuie sur « Ouvrir le cadenas ». Pas de pénalité si c’est faux.'],
  phone: ['Appuie sur « Décrocher » : les touches tapées s’affichent sur l’écran.', 'Chaque groupe de chiffres identiques = une lettre : 2 = A, 22 = B, 222 = C, etc.', 'Traduis chaque groupe et tape le mot. Tu peux essayer les touches toi-même.'],
};

export function mountGame(el, cfg, api) {
  const games = { lights, wheel, morse, simon, slide, lock, phone };
  const how = HOWTO[cfg.type];
  if (how) {
    const box = document.createElement('details');
    box.className = 'howto'; box.open = true;
    box.innerHTML = `<summary>🎮 Comment jouer</summary><ol>${how.map((h) => `<li>${esc(h)}</li>`).join('')}</ol>`;
    el.before(box);
  }
  (games[cfg.type] || (() => { el.textContent = 'Mini-jeu inconnu.'; }))(el, cfg, api);
}

// ---------- La guirlande qui parle ----------
function lights(el, cfg) {
  el.innerHTML = '<div class="g-wall"></div><div class="row center"><button class="btn g-play" type="button">▶ Regarder la guirlande</button></div>';
  const wall = lightsWall($('.g-wall', el));
  const btn = $('.g-play', el);
  let busy = false;
  const play = async () => { if (busy) return; busy = true; btn.disabled = true; try { await wall.spell(cfg.word); } finally { busy = false; btn.disabled = false; } };
  btn.addEventListener('click', play);
  setTimeout(() => el.isConnected && play(), 800);
}

// ---------- La roue de chiffrement ----------
function wheel(el, cfg) {
  let k = 0;
  const used = new Set(cfg.cipher);
  el.innerHTML = `
    <div class="cipher">${[...cfg.cipher].map((c) => `<span>${c}</span>`).join('')}</div>
    <div class="wheel">
      ${[ABC.slice(0, 13), ABC.slice(13)].map((half) => `
        <div class="wheel-block">
          <div class="wheel-row top">${[...half].map((c) => `<span class="${used.has(c) ? 'used' : ''}">${c}</span>`).join('')}</div>
          <div class="wheel-row bottom">${[...half].map((c) => `<span data-c="${c}"></span>`).join('')}</div>
        </div>`).join('')}
      <p class="small muted center">En haut : la lettre chiffrée. En bas : la lettre d’origine.</p>
    </div>
    <div class="row center wheel-ctl">
      <button class="btn" type="button" data-d="-1">◀</button>
      <span class="wheel-k">Cran <b>0</b></span>
      <button class="btn" type="button" data-d="1">▶</button>
    </div>`;
  const draw = () => {
    el.querySelectorAll('.wheel-row.bottom span').forEach((s) => {
      const i = ABC.indexOf(s.dataset.c);
      s.textContent = ABC[(i - k + 26) % 26];
    });
    $('.wheel-k b', el).textContent = k;
    $('.wheel', el).classList.remove('turn'); void el.offsetWidth; $('.wheel', el).classList.add('turn');
  };
  el.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', () => { k = (k + Number(b.dataset.d) + 26) % 26; beep(400 + k * 20, 0.05, 'square', 0.05); draw(); }));
  draw();
}

// ---------- La radio morse ----------
const MORSE = { A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..' };
function morse(el, cfg) {
  el.innerHTML = `
    <div class="radio">
      <div class="radio-top"><span class="led"></span><span class="radio-label">AM 3.33 MHz</span></div>
      <div class="morse-out" aria-live="polite">· · ·</div>
    </div>
    <div class="row center wrap">
      <button class="btn primary" type="button" id="m-play">▶ Allumer la radio</button>
      <button class="btn ghost" type="button" id="m-table">📖 Table morse</button>
    </div>
    <div class="morse-table" hidden>${Object.entries(MORSE).map(([l, c]) => `<span><b>${l}</b> ${c.replace(/\./g, '•').replace(/-/g, '—')}</span>`).join('')}</div>`;
  let playing = false;
  const led = $('.led', el);
  const out = $('.morse-out', el);
  const unit = 110;
  $('#m-table', el).addEventListener('click', () => { const t = $('.morse-table', el); t.hidden = !t.hidden; });
  $('#m-play', el).addEventListener('click', async () => {
    if (playing) return; playing = true;
    out.textContent = '';
    for (const [i, ch] of [...cfg.word].entries()) {
      for (const sym of MORSE[ch] || '') {
        if (!el.isConnected) return;
        const d = sym === '.' ? unit : unit * 3;
        led.classList.add('on'); beep(640, d / 1000, 'sine', 0.16);
        out.textContent += sym === '.' ? '•' : '—';
        await wait(d); led.classList.remove('on'); await wait(unit);
      }
      if (i < cfg.word.length - 1) out.textContent += '   ';
      await wait(unit * 3);
    }
    playing = false;
  });
}

// ---------- La mémoire de la maison hantée ----------
const SIMON_COLORS = [['#ff3b3b', 330], ['#3bff7a', 392], ['#3bb2ff', 494], ['#ffd23b', 587]];
function simon(el, cfg) {
  el.innerHTML = `
    <div class="simon-status">Prêt ? La maison va te montrer une séquence.</div>
    <div class="simon">${SIMON_COLORS.map(([c], i) => `<button type="button" class="simon-lamp" data-i="${i}" style="--c:${c}" disabled></button>`).join('')}</div>
    <div class="row center"><button class="btn primary" type="button" id="s-go">Commencer</button></div>
    <div class="simon-reveal" hidden><div class="g-wall"></div><div class="row center"><button class="btn" type="button" id="s-replay">▶ Revoir le message</button></div></div>`;
  const lamps = [...el.querySelectorAll('.simon-lamp')];
  const status = $('.simon-status', el);
  let seq = [];
  let pos = 0;
  let accepting = false;
  const flash = async (i, ms = 420) => {
    lamps[i].classList.add('on'); beep(SIMON_COLORS[i][1], ms / 1000, 'triangle', 0.16);
    await wait(ms); lamps[i].classList.remove('on');
  };
  const showSeq = async () => {
    accepting = false; lamps.forEach((l) => { l.disabled = true; });
    status.textContent = `Manche ${seq.length} / ${cfg.rounds} · regarde bien...`;
    await wait(700);
    for (const i of seq) { if (!el.isConnected) return; await flash(i, Math.max(260, 480 - seq.length * 25)); await wait(140); }
    status.textContent = `Manche ${seq.length} / ${cfg.rounds} · à toi !`;
    pos = 0; accepting = true; lamps.forEach((l) => { l.disabled = false; });
  };
  const start = () => { seq = [Math.floor(Math.random() * 4)]; $('#s-go', el).hidden = true; showSeq(); };
  $('#s-go', el).addEventListener('click', start);
  lamps.forEach((l) => l.addEventListener('click', async () => {
    if (!accepting) return;
    const i = Number(l.dataset.i);
    flash(i, 200);
    if (i !== seq[pos]) {
      accepting = false; sfx('error');
      status.textContent = 'Raté ! La maison se moque de toi... On recommence.';
      el.querySelector('.simon').classList.add('shake'); setTimeout(() => el.querySelector('.simon')?.classList.remove('shake'), 500);
      await wait(1200); if (el.isConnected) start();
      return;
    }
    pos++;
    if (pos < seq.length) return;
    accepting = false;
    if (seq.length >= cfg.rounds) {
      status.textContent = 'Toutes les lampes s’allument... puis la guirlande se met à parler.';
      sfx('reveal');
      lamps.forEach((x) => x.classList.add('on'));
      const box = $('.simon-reveal', el); box.hidden = false;
      const wall = lightsWall($('.g-wall', box));
      $('#s-replay', el).addEventListener('click', () => wall.spell(cfg.word));
      await wait(900); wall.spell(cfg.word);
      return;
    }
    seq.push(Math.floor(Math.random() * 4));
    await wait(500); showSeq();
  }));
}

// ---------- Le taquin du mur à l'envers ----------
async function slide(el, cfg) {
  el.innerHTML = '<div class="slide-status">Remets les morceaux du mur dans l’ordre.</div><div class="slide"></div><div class="row center"><button class="btn primary small" type="button" id="sl-flip" hidden>🔄 Retourner</button><button class="btn ghost small" type="button" id="sl-shuffle">Mélanger à nouveau</button></div>';
  try { await document.fonts.load('60px "Permanent Marker"'); } catch { /* police de secours */ }
  const c = document.createElement('canvas'); c.width = c.height = 600;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 600); grd.addColorStop(0, '#e7dcc4'); grd.addColorStop(1, '#bba97f');
  g.fillStyle = grd; g.fillRect(0, 0, 600, 600);
  g.strokeStyle = 'rgba(90,60,20,.25)'; g.lineWidth = 3;
  for (let y = 40; y < 600; y += 70) { g.beginPath(); g.moveTo(0, y); g.lineTo(600, y + 10); g.stroke(); }
  g.fillStyle = 'rgba(40,90,30,.55)';
  for (let i = 0; i < 40; i++) { g.beginPath(); g.ellipse(Math.random() * 600, Math.random() < 0.5 ? Math.random() * 90 : 510 + Math.random() * 90, 18, 9, Math.random() * 3, 0, 6.3); g.fill(); }
  g.save(); g.translate(300, 300); g.rotate(Math.PI);
  let size = 150; g.font = `${size}px "Permanent Marker", cursive`;
  while (g.measureText(cfg.word).width > 540 && size > 30) { size -= 6; g.font = `${size}px "Permanent Marker", cursive`; }
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#b3121a'; g.fillText(cfg.word, 0, 0);
  g.restore();
  // petites ampoules
  ['#ff3b3b', '#ffd23b', '#3bb2ff', '#3bff7a', '#ff6bd6'].forEach((col, i) => { g.fillStyle = col; g.beginPath(); g.arc(70 + i * 115, 470, 12, 0, 6.3); g.fill(); });
  const img = c.toDataURL('image/png');
  const board = $('.slide', el);
  let tiles = [0, 1, 2, 3, 4, 5, 6, 7, 8]; // 8 = vide
  const solved = () => tiles.every((t, i) => t === i);
  const neighbors = (i) => [i - 3, i + 3, i % 3 ? i - 1 : -1, i % 3 < 2 ? i + 1 : -1].filter((x) => x >= 0 && x < 9);
  const shuffleTiles = () => {
    tiles = [0, 1, 2, 3, 4, 5, 6, 7, 8];
    let empty = 8; let prev = -1;
    for (let n = 0; n < 36 || solved(); n++) {
      const opts = neighbors(empty).filter((x) => x !== prev);
      const pick = opts[Math.floor(Math.random() * opts.length)];
      [tiles[empty], tiles[pick]] = [tiles[pick], tiles[empty]]; prev = empty; empty = pick;
    }
  };
  const draw = (done = false) => {
    board.classList.toggle('done', done);
    board.innerHTML = tiles.map((t, i) => {
      if (t === 8 && !done) return `<div class="tile empty" data-i="${i}"></div>`;
      return `<button type="button" class="tile" data-i="${i}" style="background-image:url(${img});background-position:${(t % 3) * 50}% ${Math.floor(t / 3) * 50}%"></button>`;
    }).join('');
  };
  board.addEventListener('click', (e) => {
    const b = e.target.closest('.tile'); if (!b || board.classList.contains('done')) return;
    const i = Number(b.dataset.i); const empty = tiles.indexOf(8);
    if (!neighbors(empty).includes(i)) return;
    [tiles[empty], tiles[i]] = [tiles[i], tiles[empty]];
    beep(220 + Math.random() * 60, 0.05, 'square', 0.05);
    if (solved()) { draw(true); sfx('success'); $('.slide-status', el).textContent = 'Le mur est reconstitué ! Mais... tout est la tête en bas.'; $('#sl-flip', el).hidden = false; } else draw();
  });
  $('#sl-flip', el).addEventListener('click', () => board.classList.toggle('flipped'));
  $('#sl-shuffle', el).addEventListener('click', () => { shuffleTiles(); board.classList.remove('flipped'); $('#sl-flip', el).hidden = true; draw(); $('.slide-status', el).textContent = 'Remets les morceaux du mur dans l’ordre.'; });
  shuffleTiles(); draw();
}

// ---------- Le cadenas ----------
function clueText(w, m) {
  if (!w && !m) return 'aucun chiffre n’est bon';
  const parts = [];
  if (w) parts.push(`${w} chiffre${w > 1 ? 's' : ''} bon${w > 1 ? 's' : ''} et bien placé${w > 1 ? 's' : ''}`);
  if (m) parts.push(`${m} chiffre${m > 1 ? 's' : ''} bon${m > 1 ? 's' : ''} mais mal placé${m > 1 ? 's' : ''}`);
  return parts.join(', ');
}
function lock(el, cfg, api) {
  const digits = [0, 0, 0];
  el.innerHTML = `
    <div class="clues">${cfg.clues.map(([g, w, m]) => `<div class="clue"><span class="code">${[...g].join(' ')}</span><span>${esc(clueText(w, m))}</span></div>`).join('')}</div>
    <div class="padlock">
      <div class="shackle"></div>
      <div class="lock-body">${digits.map((_, i) => `
        <div class="dial" data-i="${i}">
          <button type="button" class="d-up" aria-label="Plus">▲</button>
          <span class="d-val">0</span>
          <button type="button" class="d-down" aria-label="Moins">▼</button>
        </div>`).join('')}</div>
    </div>
    <div class="row center"><button class="btn primary big" type="button" id="open-lock">🔓 Ouvrir le cadenas</button></div>`;
  el.querySelectorAll('.dial').forEach((d) => {
    const i = Number(d.dataset.i);
    const set = (delta) => { digits[i] = (digits[i] + delta + 10) % 10; $('.d-val', d).textContent = digits[i]; beep(900, 0.03, 'square', 0.05); };
    $('.d-up', d).addEventListener('click', () => set(1));
    $('.d-down', d).addEventListener('click', () => set(-1));
  });
  $('#open-lock', el).addEventListener('click', async () => {
    const ok = await api.submit(digits.join(''), $('.padlock', el));
    if (ok) $('.padlock', el)?.classList.add('open');
  });
}

// ---------- La cabine téléphonique ----------
const KEYS = [['1', ''], ['2', 'ABC'], ['3', 'DEF'], ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'], ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ'], ['*', ''], ['0', '␣'], ['#', '']];
function phone(el, cfg) {
  el.innerHTML = `
    <div class="phone">
      <div class="phone-screen"><div class="ps-call">— en attente —</div><div class="ps-mine" title="Tes essais"></div></div>
      <div class="keypad">${KEYS.map(([k, l]) => `<button type="button" class="key" data-k="${k}"><b>${k}</b><small>${l}</small></button>`).join('')}</div>
    </div>
    <div class="row center wrap">
      <button class="btn primary" type="button" id="p-call">📞 Décrocher</button>
      <button class="btn ghost small" type="button" id="p-clear">Effacer mes essais</button>
    </div>`;
  const keyEl = (k) => el.querySelector(`.key[data-k="${k}"]`);
  const callScreen = $('.ps-call', el);
  const mine = $('.ps-mine', el);
  let playing = false;
  $('#p-call', el).addEventListener('click', async () => {
    if (playing) return; playing = true;
    callScreen.textContent = '';
    for (const [gi, group] of cfg.seq.entries()) {
      for (const k of group) {
        if (!el.isConnected) return;
        const b = keyEl(k); b.classList.add('on'); dtmf(k);
        callScreen.textContent += k;
        await wait(170); b.classList.remove('on'); await wait(150);
      }
      if (gi < cfg.seq.length - 1) callScreen.textContent += ' · ';
      await wait(650);
    }
    callScreen.textContent += '   ☎';
    playing = false;
  });
  el.querySelectorAll('.key').forEach((b) => b.addEventListener('click', () => {
    if (playing) return;
    dtmf(b.dataset.k); mine.textContent += b.dataset.k;
  }));
  $('#p-clear', el).addEventListener('click', () => { mine.textContent = ''; });
}
