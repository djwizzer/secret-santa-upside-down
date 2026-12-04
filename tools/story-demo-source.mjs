// Histoire de DÉMONSTRATION (réponses publiques : toutes les réponses sont « DEMO »).
import { LEGEND } from '../js/symbols.js';
const part = (from, to) => LEGEND.slice(from - 1, to).map((s, i) => [from + i, s]);
const base = (id, act, kind, title, extra = {}) => ({
  id, act, kind, title,
  intro: 'Mode démo : cette énigme remplace la vraie, qui reste secrète.',
  question: 'Réponds <b>DEMO</b> pour continuer.',
  hint: 'La réponse est DEMO.',
  answers: ['DEMO'],
  ...extra,
});
const ch = (n, title, from, to) => base(`ch${n}`, 3, 'chapter', title, { reward: { title: `Dossier démo ${n + 2}`, text: `Légende, page ${n} (démo).`, legend: part(from, to) } });
export const STORY_SOURCE = {
  steps: [
    base('act1', 1, 'main', 'Le Portail', { reward: { title: 'Dossier démo 01', text: 'Bravo, le portail est franchi (démo).' } }),
    base('act2', 2, 'main', 'Les lumières parlent', { lights: 'DEMO', question: 'Lis les lettres qui s’allument (indice : DEMO).', reward: { title: 'Dossier démo 02', text: 'Entre ton code secret pour découvrir ton destinataire (démo).' } }),
    ch(1, 'Chapitre I · Le Laboratoire', 1, 3),
    ch(2, 'Chapitre II · La Radio', 4, 6),
    ch(3, 'Chapitre III · La Maison Hantée', 7, 9),
    { ...ch(4, 'Chapitre IV · Le Mur à l’envers', 10, 11), lights: 'DEMO' },
    ch(5, 'Chapitre V · Le Casier du Starcourt', 12, 13),
    ch(6, 'Chapitre VI · La Cabine', 14, 15),
  ],
};
