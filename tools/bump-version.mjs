// À lancer avant chaque publication : change version.json pour que les téléphones se mettent à jour.
import { writeFileSync } from 'node:fs';
const v = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);
writeFileSync(new URL('../version.json', import.meta.url), JSON.stringify({ v }) + '\n');
console.log('version', v);
