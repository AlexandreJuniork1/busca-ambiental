// Conversa com o Elasticsearch pela própria API REST dele.
import { montarConsulta, ABRE, FECHA } from '../site/consulta.js';

export const ENDERECO = process.env.ELASTIC_URL || 'http://127.0.0.1:9200';
export const INDICE = process.env.ELASTIC_INDICE || 'paginas';

export async function pedir(caminho, metodo = 'GET', corpo) {
  const resposta = await fetch(`${ENDERECO}/${caminho}`, {
    method: metodo,
    headers: { 'Content-Type': caminho.includes('_bulk') ? 'application/x-ndjson' : 'application/json' },
    body: corpo && (typeof corpo === 'string' ? corpo : JSON.stringify(corpo)),
    signal: AbortSignal.timeout(10_000),
  });
  const dados = await resposta.json();
  if (!resposta.ok) throw new Error(`Elasticsearch respondeu ${resposta.status}: ${JSON.stringify(dados.error)}`);
  return dados;
}

// Recria o índice. Cada página é um registro, para a busca saber em que página está o trecho.
export async function indexar(documentos, indice = INDICE) {
  await fetch(`${ENDERECO}/${indice}?ignore_unavailable=true`, { method: 'DELETE' });
  // Cada texto é guardado de dois jeitos: pela raiz e como foi escrito, para achar erro de digitação.
  const texto = { type: 'text', analyzer: 'portugues', fields: { escrita: { type: 'text', analyzer: 'escrita' } } };
  const exato = { type: 'keyword' };
  // settings: como o texto é tratado. mappings: o tipo de cada campo.
  await pedir(indice, 'PUT', {
    settings: {
      number_of_shards: 1,
      number_of_replicas: 0,
      analysis: {
        filter: {
          // Ignora palavras comuns, como "de" e "para".
          vazias: { type: 'stop', stopwords: '_brazilian_' },
          // Reduz a palavra à raiz: "aves" e "ave" viram a mesma coisa.
          raiz: { type: 'stemmer', language: 'brazilian' },
        },
        // asciifolding faz "area" encontrar "área".
        analyzer: {
          portugues: { tokenizer: 'standard', filter: ['lowercase', 'vazias', 'asciifolding', 'raiz'] },
          escrita: { tokenizer: 'standard', filter: ['lowercase', 'vazias', 'asciifolding'] },
        },
      },
    },
    mappings: {
      properties: {
        id: exato, titulo: texto, texto, pagina: { type: 'integer' }, paginas: { type: 'integer' },
        tipo: exato, estudo: exato, etapa: exato, tema: exato, empreendimento: exato, municipio: exato,
        data: { type: 'date' }, validade: { type: 'date' },
        mapa: { type: 'integer', index: false }, foto: { type: 'keyword', index: false },
      },
    },
  });
  // Grava tudo de uma vez (_bulk): uma linha com o endereço e outra com os dados.
  const linhas = documentos.flatMap(({ paginas, ...d }) =>
    paginas.flatMap((t, i) => [
      { index: { _id: `${d.id}-${i + 1}` } },
      { ...d, texto: t, pagina: i + 1, paginas: paginas.length },
    ]));
  const r = await pedir(`${indice}/_bulk?refresh=true`, 'POST', linhas.map((l) => JSON.stringify(l)).join('\n') + '\n');
  if (r.errors) throw new Error('Alguma página não foi indexada.');
  return r.items.length;
}

// Envia a consulta ao Elasticsearch e devolve só o que a tela precisa.
export async function buscar(filtros, indice = INDICE) {
  const query = montarConsulta(filtros);
  const r = await pedir(`${indice}/_search?include_named_queries_score=true`, 'POST', {
    query,
    size: 50, // limite de documentos por busca
    collapse: { field: 'id' }, // só a melhor página de cada documento
    // Conta documentos, e não páginas, para o total ficar certo.
    aggs: { documentos: { cardinality: { field: 'id' } } },
    // Com texto: maior nota primeiro. Sem texto: mais novo primeiro.
    sort: filtros.q ? ['_score', { data: 'desc' }] : [{ data: 'desc' }],
    track_scores: true,
    // Marca as palavras encontradas no título e no texto da página.
    highlight: { number_of_fragments: 0, pre_tags: [ABRE], post_tags: [FECHA], fields: { titulo: { matched_fields: ['titulo.escrita'] }, texto: { matched_fields: ['texto.escrita'] } } },
  });
  return {
    motor: 'elasticsearch',
    total: r.aggregations.documentos.value,
    consulta: query,
    // A nota vem separada em título e texto, para a tela explicar a ordem.
    resultados: r.hits.hits.map(({ _source: { texto, ...d }, _score, matched_queries: partes = {}, highlight }) => ({
      ...d,
      tituloMarcado: highlight?.titulo?.[0] ?? d.titulo,
      trecho: highlight?.texto?.[0] ?? texto,
      nota: filtros.q ? { titulo: partes.titulo ?? 0, texto: partes.texto ?? 0, total: _score } : null,
    })),
  };
}
