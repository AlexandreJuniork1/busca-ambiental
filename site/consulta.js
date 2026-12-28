// Regras da busca usadas pela API e pelo site: valida os filtros e monta a consulta do Elasticsearch.
export const TEMAS = ['fauna', 'vegetacao', 'agua', 'solo'];
export const TIPOS = ['Laudo', 'Licença', 'Parecer'];
export const ESTUDOS = ['EIA', 'RCA', 'PCA'];
export const ETAPAS = ['LP', 'LI', 'LO'];
// Marcas do trecho encontrado. Não são HTML: a tela troca por <mark> sem interpretar o texto.
export const ABRE = '\u27E6';
export const FECHA = '\u27E7';

// Erro de digitação: palavra de 4 a 7 letras aceita uma letra errada; de 8 em diante, duas.
// A primeira letra precisa estar certa, para não trazer palavra que não tem nada a ver.
// Compara com a palavra inteira (campo "escrita"): pela raiz, "pedriera" acharia "pedra", e não "pedreira".
const ERRO = { fuzziness: 'AUTO:4,8', prefix_length: 1 };

// Vale a melhor das duas notas: palavra certa (pela raiz) ou palavra com erro de digitação.
const procurar = (campo, query, boost) => ({
  dis_max: {
    queries: [{ match: { [campo]: { query } } }, { match: { [`${campo}.escrita`]: { query, ...ERRO } } }],
    boost,
    _name: campo,
  },
});

export class FiltroInvalido extends Error {}

// Lê os parâmetros da URL e recusa valor fora da lista, com uma mensagem que diz o que é aceito.
export function lerFiltros(params) {
  const lista = (nome, aceitos) => {
    const valores = (params.get(nome) || '').split(',').filter(Boolean);
    const errado = valores.find((v) => !aceitos.includes(v));
    if (errado) throw new FiltroInvalido(`Valor inválido em "${nome}". Use: ${aceitos.join(', ')}.`);
    return valores;
  };
  const ano = (nome) => {
    const valor = params.get(nome) || '';
    if (valor && !/^\d{4}$/.test(valor)) throw new FiltroInvalido(`"${nome}" deve ser um ano com 4 números.`);
    return valor;
  };
  const q = (params.get('q') || '').trim();
  if (q.length > 200) throw new FiltroInvalido('A busca aceita até 200 letras.');
  const filtros = {
    q,
    tema: lista('tema', TEMAS),
    tipo: lista('tipo', TIPOS),
    estudo: lista('estudo', ESTUDOS),
    etapa: lista('etapa', ETAPAS),
    municipio: (params.get('municipio') || '').slice(0, 80),
    de: ano('de'),
    ate: ano('ate'),
    vigente: params.get('vigente') === '1',
  };
  if (filtros.de && filtros.ate && filtros.de > filtros.ate) {
    throw new FiltroInvalido('O ano inicial deve ser menor ou igual ao final.');
  }
  return filtros;
}

// Monta a consulta do Elasticsearch a partir da busca e dos filtros da tela.
export function montarConsulta(f) {
  // Filtros: só dizem se o documento entra ou não. Não mudam a nota.
  const filter = [];
  for (const campo of ['tema', 'tipo', 'estudo', 'etapa']) {
    if (f[campo].length) filter.push({ terms: { [campo]: f[campo] } });
  }
  if (f.municipio) filter.push({ term: { municipio: f.municipio } });
  if (f.de || f.ate) {
    filter.push({ range: { data: { ...(f.de && { gte: `${f.de}-01-01` }), ...(f.ate && { lte: `${f.ate}-12-31` }) } } });
  }
  // Licença vigente: a validade é hoje ou depois. "now/d" é o dia de hoje.
  if (f.vigente) filter.push({ range: { validade: { gte: 'now/d' } } });

  // Palavra no título vale três vezes mais (boost). Basta achar em um dos dois campos.
  // O nome (_name) faz o Elasticsearch devolver a nota de cada parte em separado.
  const busca = f.q
    ? {
        should: [
          procurar('titulo', f.q, 3),
          procurar('texto', f.q, 1),
        ],
        minimum_should_match: 1,
      }
    : // Sem texto digitado: traz todos os documentos que passam nos filtros.
      { must: [{ match_all: {} }] };

  return { bool: { ...busca, ...(filter.length && { filter }) } };
}
