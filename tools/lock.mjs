// Génère des indices de cadenas (façon « Mastermind ») menant à une seule solution.
// Univers : codes à 3 chiffres tous différents.
const ALL = [];
for (let n = 0; n < 1000; n++) { const s = String(n).padStart(3, '0'); if (new Set(s).size === 3) ALL.push(s); }
export function feedback(guess, code) {
  let w = 0, m = 0;
  for (let i = 0; i < 3; i++) { if (guess[i] === code[i]) w++; else if (code.includes(guess[i])) m++; }
  return [w, m];
}
function rnd(a) { return a[Math.floor(Math.random() * a.length)]; }
const solutions = (clues) => ALL.filter((c) => clues.every(([g, w, m]) => { const f = feedback(g, c); return f[0] === w && f[1] === m; }));
// Cherche 4 ou 5 indices, tous indispensables, sans indice trop généreux.
export function makeLockClues(code, { tries = 200000 } = {}) {
  for (let t = 0; t < tries; t++) {
    const n = 4 + (t % 2);
    const clues = [];
    while (clues.length < n) {
      const g = rnd(ALL);
      if (g === code || clues.some((c) => c[0] === g)) continue;
      const [w, m] = feedback(g, code);
      if (w + m === 3) continue;
      if (w === 0 && m === 0 && clues.some((c) => c[1] + c[2] === 0)) continue;
      clues.push([g, w, m]);
    }
    const sol = solutions(clues);
    if (sol.length !== 1 || sol[0] !== code) continue;
    if (clues.every((_, i) => solutions(clues.filter((__, j) => j !== i)).length > 1)) return clues;
  }
  throw new Error('Pas de jeu d’indices unique pour ' + code);
}
