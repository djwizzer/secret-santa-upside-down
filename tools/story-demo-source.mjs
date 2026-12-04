// Histoire du MODE TEST : le vrai lore (récompenses), mais énigmes remplacées (réponse « DEMO »).
// Généré depuis la vraie source (non publiée) : node tools/build-story.mjs tools/story-demo-source.mjs js/story-demo.js
import { STORY_SOURCE as REAL } from './story-source.mjs';
export const STORY_SOURCE = {
  steps: REAL.steps.map((s) => ({
    ...s,
    intro: 'Mode test : l’introduction et l’énigme de ce passage restent secrètes pour la vraie partie.',
    question: s.lights ? 'Lis les lettres qui s’allument sur la guirlande (en mode test : <b>DEMO</b>).' : 'Énigme cachée en mode test. Réponds <b>DEMO</b>.',
    hint: 'En mode test, la réponse est toujours DEMO.',
    answers: ['DEMO'],
    ...(s.lights ? { lights: 'DEMO' } : {}),
  })),
};
