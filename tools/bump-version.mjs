// À lancer avant chaque publication : change version.json pour que les téléphones se mettent à jour.
import { writeFileSync, readFileSync } from 'node:fs';
const v = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);
writeFileSync(new URL('../version.json', import.meta.url), JSON.stringify({ v }) + '\n');
// La feuille de style porte la version : un téléphone ne garde jamais l'ancienne en cache.
const idx = new URL('../index.html', import.meta.url);
writeFileSync(idx, readFileSync(idx, 'utf8').replace(/href="css\/style\.css(\?v=\d+)?"/, `href="css/style.css?v=${v}"`));
console.log('version', v);
