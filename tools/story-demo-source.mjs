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
export const STORY_SOURCE = {
  steps: [
    base('act1', 1, 'main', 'Le Portail', { reward: { text: 'Bravo, le portail est franchi (démo).' } }),
    base('act2', 2, 'main', 'Les lumières parlent', { lights: 'DEMO', question: 'Lis les lettres qui s’allument (indice : DEMO).', reward: { text: 'Entre ton code secret pour découvrir ton destinataire (démo).' } }),
    base('ch1', 3, 'chapter', 'Chapitre I · Le Laboratoire', { reward: { text: 'Légende, page 1 (démo).', legend: part(1, 5) } }),
    base('ch2', 3, 'chapter', 'Chapitre II · La Radio', { reward: { text: 'Légende, page 2 (démo).', legend: part(6, 10) } }),
    base('ch3', 3, 'chapter', 'Chapitre III · L’Horloge', { reward: { text: 'Légende, page 3 (démo).', legend: part(11, 15) } }),
  ],
};
