// Histoire du MODE TEST : vrai lore et vrais mini-jeux, mais avec des contenus de démonstration.
// Réponses : DEMO partout, sauf le cadenas (123).
import { STORY_SOURCE as REAL } from './story-source.mjs';
const demoGame = (g) => {
  if (!g) return undefined;
  if (g.type === 'lock') return { type: 'lock', code: '123' };
  if (g.type === 'wheel') return { type: 'wheel', word: 'DEMO', shift: 4 };
  if (g.type === 'simon') return { type: 'simon', word: 'DEMO', rounds: 3 };
  return { ...g, word: 'DEMO' };
};
export const STORY_SOURCE = {
  steps: REAL.steps.map((s) => {
    const v = s.variants[0];
    const game = demoGame(v.game);
    return {
      ...s,
      intro: 'Mode test : le vrai texte de ce passage reste secret. Le mini-jeu est le vrai, avec un contenu de démonstration.',
      variants: [{
        question: game ? v.question : 'Énigme cachée en mode test. Réponds <b>DEMO</b>.',
        hints: [game ? v.hints[0] : 'Indice 1 (mode test) : dans la vraie partie, il met sur la piste.', 'Indice 2 (mode test) : dans la vraie partie, cet indice donne une méthode plus détaillée.', game?.type === 'lock' ? 'En mode test, le code est 123.' : 'En mode test, la réponse est toujours DEMO.'],
        answers: [game?.type === 'lock' ? '123' : 'DEMO'],
        ...(game ? { game } : {}),
      }],
    };
  }),
};
