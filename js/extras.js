// Calendrier de l'Avent, succès (badges) et rappels « À faire ».
import { clockNow } from './clock.js';
import { CHAPTERS, EXPERT, ALL_CHAPTERS, ARCADE_META, arcadeBoard, duelStats, isKid } from './game.js';
import { cachedPolls } from './polls.js';

// ---------- Calendrier de l'Avent ----------
// Une porte par jour du 1er au 24 décembre. Ouvrir une porte = +1 pt (une fois).
export const ADVENT = [
  { t: '🎄 Le saviez-vous ?', x: 'Le premier sapin de Noël décoré aurait été dressé en Alsace, au XVIe siècle. Le Krampus, lui, préfère les sapins en plastique : ils ne piquent pas.' },
  { t: '😂 Blague du jour', x: 'Pourquoi le Père Noël n’a jamais froid ? Parce qu’il a des rennes chauffantes.' },
  { t: '🔦 Dossier Hawkins', x: 'Rappel du Dr Winter : en cas de lumières qui clignotent toutes seules, ne pas paniquer. Prendre une gaufre. Puis paniquer.' },
  { t: '🦌 Le saviez-vous ?', x: 'Chez les rennes, les femelles gardent leurs bois en hiver. Donc les rennes du Père Noël... sont sûrement des filles !' },
  { t: '😂 Blague du jour', x: 'Qu’est-ce qu’un sapin qui fait du sport ? Un sapin qui se muscle les épines.' },
  { t: '🧇 Recette de Hawkins', x: 'Gaufre officielle du Club : une gaufre, de la chantilly, des bonbons, encore de la chantilly. Le reste est facultatif.' },
  { t: '🎁 Astuce Secret Santa', x: 'Si ton protégé t’a laissé un mot sur sa liste, lis-le deux fois. Puis demande-lui une précision dans le talkie : il ne saura jamais que c’est toi.' },
  { t: '⛄ Le saviez-vous ?', x: 'Le plus grand bonhomme de neige jamais construit mesurait plus de 37 mètres. Le Krampus n’a jamais réussi à le renverser.' },
  { t: '😂 Blague du jour', x: 'Que dit un flocon de neige à un autre flocon ? « On se reverra au printemps... ou pas. »' },
  { t: '📻 Message intercepté', x: '« Ici Winter. Le Krampus a été vu au rayon chocolat du Starcourt. Il a pris les calendriers de l’Avent. Tous. Terminé. » Kshhh.' },
  { t: '🎶 Le saviez-vous ?', x: '« Vive le vent » est l’adaptation française de « Jingle Bells », une chanson écrite à l’origine... pour Thanksgiving !' },
  { t: '🧝 Mission du jour', x: 'Envoie un message gentil dans le talkie-walkie de groupe. Les lutins notent tout (non, pas vraiment).' },
  { t: '😂 Blague du jour', x: 'Comment s’appelle un chat tombé dans un pot de peinture le jour de Noël ? Un chat-peint de Noël.' },
  { t: '🔦 Dossier Hawkins', x: 'Selon nos calculs, 87 % des guirlandes sont emmêlées à l’ouverture du carton. Les 13 % restants sont dans l’Upside Down.' },
  { t: '🌟 Le saviez-vous ?', x: 'La bûche de Noël vient d’une vraie bûche qu’on brûlait dans la cheminée la nuit de Noël. Aujourd’hui, on la mange : c’est mieux.' },
  { t: '🎁 Astuce Secret Santa', x: 'Pense au papier cadeau ! Et n’oublie pas de dessiner ton sceau dessus : il servira pour le mot final.' },
  { t: '😂 Blague du jour', x: 'Que fait le Père Noël quand il est en retard ? Il prend un raccourci par la cheminée d’à côté.' },
  { t: '🧭 Le saviez-vous ?', x: 'Le Père Noël doit visiter environ 2 milliards d’enfants en une nuit : environ 800 maisons par milliseconde. Il est rapide, le bougre.' },
  { t: '👹 Dossier Hawkins', x: 'Le Krampus a écrit sa liste au Père Noël. Elle contient une seule ligne : « que personne ne trouve le Mot de Fermeture ». Raté.' },
  { t: '😂 Blague du jour', x: 'Pourquoi les bonshommes de neige sont-ils nuls aux devinettes ? Parce qu’ils perdent vite la boule.' },
  { t: '🍪 Le saviez-vous ?', x: 'Aux États-Unis, on laisse des cookies et du lait au Père Noël. Au Royaume-Uni, c’est une tourte et un petit verre. Chacun ses priorités.' },
  { t: '🎄 Mission du jour', x: 'Vérifie que ta liste est à jour, et que tes mini-cadeaux sont prêts. Le grand soir approche !' },
  { t: '📻 Message intercepté', x: '« Ici Winter. Tous les signaux sont au vert. Demain, on referme le portail. Apportez des gaufres. Beaucoup de gaufres. »' },
  { t: '✨ Joyeux réveillon !', x: 'Ce soir, toutes les guirlandes de Hawkins brillent pour vous. Merci d’avoir joué. Le Club des Lumières vous souhaite un joyeux Noël !' },
];
// Jour de décembre (1..31) côté joueur, ou 0 avant décembre.
export function adventToday(now = clockNow()) {
  return now.getMonth() === 11 ? now.getDate() : (now.getMonth() < 11 ? 0 : 31);
}
export const adventKey = (n) => `av_${n}`;
export function adventOpened(p) { return Object.keys(p?.progress || {}).filter((k) => /^av_\d+$/.test(k)).length; }

// ---------- Succès ----------
// Chaque succès se calcule à partir des données du joueur (et de son tableau de points).
const hourOf = (iso) => new Date(iso).getHours();
export const ACHIEVEMENTS = [
  { id: 'recrue', e: '🚪', n: 'Recrue', d: 'Franchir le Portail (Acte I).', ok: (p) => !!p.progress?.act1 },
  { id: 'look', e: '🎨', n: 'Look d’enfer', d: 'Choisir un avatar ou mettre sa photo.', ok: (p) => !!p.avatar },
  { id: 'santafriendly', e: '📏', n: 'Santa-friendly', d: 'Remplir au moins 4 infos du profil (tailles, goûts...).', ok: (p) => Object.values(p.profile || {}).filter(Boolean).length >= 4 },
  { id: 'detective', e: '🔦', n: 'Détective', d: 'Résoudre 3 chapitres.', ok: (p) => CHAPTERS.filter((c) => p.progress?.[c]).length >= 3 },
  { id: 'cerveau', e: '🧠', n: 'Cerveau de Hawkins', d: 'Résoudre les 9 chapitres.', ok: (p) => CHAPTERS.every((c) => p.progress?.[c]) },
  { id: 'eclair', e: '⚡', n: 'Éclair', d: 'Arriver 1er sur un chapitre ou une énigme bonus.', ok: (p, s) => (s?.lines || []).some(([l]) => /\(1er\)/.test(l)) },
  { id: 'sansfilet', e: '🎯', n: 'Sans filet', d: 'Résoudre les 9 chapitres sans aucun joker.', ok: (p) => CHAPTERS.every((c) => p.progress?.[c]) && !(p.jokers || []).length },
  { id: 'expert', e: '🔥', n: 'Expert de Hawkins', d: 'Résoudre les 3 chapitres du niveau expert.', ok: (p) => EXPERT.every((c) => p.progress?.[c]) },
  { id: 'surprise', e: '🎲', n: 'Chasseur de surprises', d: 'Résoudre 3 énigmes bonus.', ok: (p) => Object.keys(p.progress || {}).filter((k) => k.startsWith('b_')).length >= 3 },
  { id: 'nuit', e: '🌙', n: 'Oiseau de nuit', d: 'Résoudre une énigme entre minuit et 5 h du matin.', ok: (p) => Object.entries(p.progress || {}).some(([k, v]) => (ALL_CHAPTERS.includes(k) || k.startsWith('b_')) && typeof v === 'string' && hourOf(v) < 5) },
  { id: 'avent10', e: '🗓️', n: 'Fidèle au poste', d: 'Ouvrir 10 portes du calendrier de l’Avent.', ok: (p) => adventOpened(p) >= 10 },
  { id: 'avent24', e: '🎄', n: 'Calendrier complet', d: 'Ouvrir les 24 portes du calendrier.', ok: (p) => adventOpened(p) >= 24 },
  { id: 'podium', e: '🏆', n: 'Sur le podium', d: 'Être dans le top 3 du tableau de Hawkins.', ok: (p, s, rank) => rank >= 0 && rank < 3 && (s?.pts || 0) > 0 },
  { id: 'sauveur', e: '🎉', n: 'Sauveur de Noël', d: 'Trouver le Mot de Fermeture le soir de la fête.', ok: (p) => !!p.progress?.finale },
  { id: 'equipe', e: '🤝', n: 'Esprit d’équipe', d: 'Résoudre une énigme collective.', need: 'coop', ok: (p) => Object.keys(p.progress || {}).some((k) => k.startsWith('coop_')) },
  { id: 'arcking', e: '👑', n: 'Roi de l’arcade', d: 'Être 1er sur une borne d’arcade.', need: 'arcade', ok: (p) => ARCADE_META.filter((g) => !g.quiz).some((g) => arcadeBoard(g)[0]?.pid === p.id) },
  { id: 'encyclo', e: '📚', n: 'Encyclopédie vivante', d: 'Être sur le podium de 3 quiz différents.', need: 'arcade', ok: (p) => ARCADE_META.filter((g) => g.quiz && arcadeBoard(g).slice(0, 3).some((x) => x.pid === p.id)).length >= 3 },
  { id: 'duel1', e: '⚔️', n: 'Premier sang', d: 'Gagner un duel du jour.', need: 'duel', ok: (p) => duelStats(p.id).w >= 1 },
  { id: 'duel5', e: '🤺', n: 'Maître d’armes', d: 'Gagner 5 duels du jour.', need: 'duel', ok: (p) => duelStats(p.id).w >= 5 },
  { id: 'sondeur', e: '📊', n: 'Sondeur', d: 'Créer un sondage.', need: 'polls', ok: (p) => cachedPolls().some((x) => x.pid === p.id) },
  { id: 'citoyen', e: '🗳️', n: 'Citoyen modèle', d: 'Voter à 5 sondages.', need: 'polls', ok: (p) => !!p.uid && cachedPolls().filter((x) => (x.votes || {})[p.uid] != null).length >= 5 },
];
// Succès visibles : ceux des fonctions ouvertes (on(key) dit si l'Arcade, les duels... sont actifs).
export function visibleAchievements(on = () => true) { return ACHIEVEMENTS.filter((a) => !a.need || on(a.need)); }
// Renvoie la liste des succès débloqués (ids). score = { pts, lines } ; rank = place au podium (ou -1).
export function unlocked(p, score, rank = -1, on = () => true) {
  return visibleAchievements(on).filter((a) => { try { return a.ok(p, score, rank); } catch { return false; } }).map((a) => a.id);
}

// Badges portés (2 max) affichés à côté du prénom.
export function wornHtml(p) {
  const ids = (p?.wear || []).slice(0, 2);
  const list = ids.map((id) => ACHIEVEMENTS.find((a) => a.id === id)).filter(Boolean);
  return list.length ? `<span class="worn" aria-label="Badges : ${list.map((a) => a.n).join(', ')}">${list.map((a) => `<i title="${a.n}">${a.e}</i>`).join('')}</span>` : '';
}

// ---------- Trophées ----------
// Titres honorifiques : le (ou les) meilleur(s) de chaque catégorie, en direct. Remis le soir de la fête.
const nightSolves = (p) => Object.entries(p.progress || {}).filter(([k, v]) => (ALL_CHAPTERS.includes(k) || k.startsWith('b_')) && typeof v === 'string' && new Date(v).getHours() < 5).length;
export const TROPHIES = [
  { id: 'champion', e: '🏆', n: 'Champion de Hawkins', d: 'Le plus de points au tableau', v: (p, s) => s?.pts || 0, u: 'pts' },
  { id: 'eclair', e: '⚡', n: 'L’Éclair', d: 'Le plus de 1res places sur les énigmes', v: (p, s) => (s?.lines || []).filter(([l]) => /\(1er\)/.test(l) && !/🕹️/.test(l)).length, u: '1res places' },
  { id: 'surprise', e: '🎲', n: 'Chasseur de surprises', d: 'Le plus d’énigmes surprises résolues', v: (p) => Object.keys(p.progress || {}).filter((k) => k.startsWith('b_')).length, u: 'surprises' },
  { id: 'arcade', e: '🕹️', n: 'Roi de l’Arcade', d: 'Le plus de points gagnés à l’arcade', need: 'arcade', v: (p, s) => (s?.lines || []).filter((l) => String(l[2]).startsWith('arc_')).reduce((a, l) => a + l[1], 0), u: 'pts' },
  { id: 'duel', e: '⚔️', n: 'Champion des duels', d: 'Le plus de duels gagnés', need: 'duel', v: (p) => duelStats(p.id).w, u: 'victoires' },
  { id: 'expert', e: '🔥', n: 'Cerveau d’élite', d: 'Le plus de chapitres experts résolus', v: (p) => EXPERT.filter((c) => p.progress?.[c]).length, u: 'experts' },
  { id: 'nuit', e: '🌙', n: 'Oiseau de nuit', d: 'Le plus d’énigmes résolues entre minuit et 5 h', v: nightSolves, u: 'énigmes' },
  { id: 'avent', e: '🗓️', n: 'Le plus fidèle', d: 'Le plus de portes du calendrier ouvertes', v: (p) => adventOpened(p), u: 'portes' },
  { id: 'voix', e: '🗳️', n: 'La voix du peuple', d: 'Le plus de votes aux sondages', need: 'polls', v: (p) => (p.uid ? cachedPolls().filter((x) => (x.votes || {})[p.uid] != null).length : 0), u: 'votes' },
];
export function trophies(people, sb, on = () => true) {
  const ranked = people.filter((p) => (p.uid || (isKid(p) && p.parent)) && !isKid(p));
  return TROPHIES.filter((t) => !t.need || on(t.need)).map((t) => {
    const vals = ranked.map((p) => [p, (() => { try { return t.v(p, sb.get(p.id)) || 0; } catch { return 0; } })()]);
    const best = Math.max(0, ...vals.map((x) => x[1]));
    return { ...t, best, holders: best > 0 ? vals.filter((x) => x[1] === best).map((x) => x[0]) : [] };
  });
}
