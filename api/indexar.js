import { documentos } from '../scripts/documentos.js';
import { atualizar, indexar } from './elastic.js';

// --manter: só atualiza os documentos publicados, sem apagar os laudos enviados. É o jeito certo com o site no ar.
const total = await (process.argv.includes('--manter') ? atualizar : indexar)(documentos);
console.log(`${total} páginas indexadas`);
