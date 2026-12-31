// Entrada da análise de laudos no site publicado. O banco vem do Netlify; LEITOR_URL e LEITOR_SEGREDO ficam no painel.
import { abrirBanco } from '../../api/banco-online.js';
import { leitorOnline } from '../../api/leitor.js';
import { responder } from '../../api/rotas.js';

export default (pedido) => responder(pedido, { abrirBanco, ler: leitorOnline() });

export const config = {
  path: ['/api/laudos', '/api/laudos/*'],
  // No máximo 30 pedidos por minuto de cada endereço, para ninguém gastar a cota grátis.
  rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
