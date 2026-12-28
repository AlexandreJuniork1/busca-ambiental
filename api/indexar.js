import { documentos } from '../scripts/documentos.js';
import { indexar } from './elastic.js';

console.log(`${await indexar(documentos)} páginas indexadas`);
