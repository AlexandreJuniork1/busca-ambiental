// Entrada da busca no site publicado. O endereço e a senha ficam em ELASTIC_URL, no painel do Netlify.
import { responder } from '../../api/rotas.js';

export default (pedido) => responder(pedido);

export const config = {
  path: '/api/busca',
  method: 'GET',
  // No máximo 60 buscas por minuto de cada endereço, para ninguém gastar a cota grátis.
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
