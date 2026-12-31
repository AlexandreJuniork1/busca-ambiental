// Responde um pedido de busca. As rotas e a busca automática do Netlify usam esta mesma regra.
import { lerFiltros, FiltroInvalido } from '../site/consulta.js';
import { buscar } from './elastic.js';

export async function responderBusca(params, indice, visitante) {
  try {
    // Lê e confere os filtros antes de chamar a busca.
    return { status: 200, corpo: await buscar(lerFiltros(params), indice, visitante) };
  } catch (erro) {
    // Filtro errado é problema do pedido (400), com uma mensagem que ensina a corrigir.
    if (erro instanceof FiltroInvalido) return { status: 400, corpo: { erro: erro.message } };
    // O detalhe técnico fica no registro do servidor; a pessoa recebe uma mensagem simples.
    console.error(erro);
    return { status: 503, corpo: { erro: 'A busca está fora do ar. Tente de novo em alguns minutos.' } };
  }
}
