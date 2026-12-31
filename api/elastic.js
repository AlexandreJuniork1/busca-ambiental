// Conversa com o Elasticsearch pela própria API REST dele. O OpenSearch, da mesma família, entende os mesmos pedidos.
import { montarConsulta, ABRE, FECHA } from '../site/consulta.js';

// Na nuvem o endereço vem com usuário e senha: https://usuario:senha@endereco:porta
const url = new URL(process.env.ELASTIC_URL || 'http://127.0.0.1:9200');
// O fetch recusa senha dentro do endereço, então ela vai no cabeçalho.
const senha = url.username && `Basic ${Buffer.from(`${decodeURIComponent(url.username)}:${decodeURIComponent(url.password)}`).toString('base64')}`;
export const ENDERECO = url.origin;
export const INDICE = process.env.ELASTIC_INDICE || 'paginas';

export async function pedir(caminho, metodo = 'GET', corpo) {
  const resposta = await fetch(`${ENDERECO}/${caminho}`, {
    method: metodo,
    headers: {
      'Content-Type': caminho.includes('_bulk') ? 'application/x-ndjson' : 'application/json',
      ...(senha && { Authorization: senha }),
    },
    body: corpo && (typeof corpo === 'string' ? corpo : JSON.stringify(corpo)),
    signal: AbortSignal.timeout(10_000),
  });
  const dados = await resposta.json();
  if (!resposta.ok) throw new Error(`A busca respondeu ${resposta.status}: ${JSON.stringify(dados.error)}`);
  // Só o Elasticsearch manda este cabeçalho. Assim a tela diz quem respondeu de verdade.
  return { ...dados, motor: resposta.headers.has('x-elastic-product') ? 'elasticsearch' : 'opensearch' };
}

// Campos dos laudos enviados: o caminho do PDF, de quem é e até quando vale.
const CAMPOS_DO_ENVIADO = { pdf: { type: 'keyword', index: false }, dono: { type: 'keyword' }, vence: { type: 'date' } };

// Recria o índice. Cada página é um registro, para a busca saber em que página está o trecho.
export async function indexar(documentos, indice = INDICE) {
  await pedir(`${indice}?ignore_unavailable=true`, 'DELETE');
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
        ...CAMPOS_DO_ENVIADO,
      },
    },
  });
  return gravar(documentos, indice);
}

// Atualiza os documentos publicados sem tirar a busca do ar nem os laudos enviados. Só cria o índice se ele ainda não existe.
// Se a forma de tratar o texto mudar (settings, em indexar), é preciso recriar com indexar().
export async function atualizar(documentos, indice = INDICE) {
  if (!(indice in await pedir(`${indice}?ignore_unavailable=true`))) return indexar(documentos, indice);
  await pedir(`${indice}/_mapping`, 'PUT', { properties: CAMPOS_DO_ENVIADO });
  const total = await gravar(documentos, indice);
  // Tira os publicados que saíram da lista. Laudo enviado tem dono e fica.
  const atuais = documentos.flatMap((d) => d.paginas.map((_, i) => `${d.id}-${i + 1}`));
  await pedir(`${indice}/_delete_by_query?conflicts=proceed&refresh=true`, 'POST',
    { query: { bool: { must_not: [{ exists: { field: 'dono' } }, { ids: { values: atuais } }] } } });
  return total;
}

async function gravar(documentos, indice) {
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

// Põe na busca um laudo aprovado, sem mexer nos outros. Se falhar no meio, tira as páginas que já tinham entrado.
export async function incluirNaBusca(documento, indice = INDICE) {
  // Confere o índice antes: gravar em um índice que não existe criaria um errado, sem avisar.
  // Também acrescenta os campos novos a um índice criado antes deles.
  await pedir(`${indice}/_mapping`, 'PUT', { properties: CAMPOS_DO_ENVIADO });
  try {
    return await gravar([documento], indice);
  } catch (erro) {
    await tirarDaBusca(documento, indice).catch((e) => console.error(e));
    throw erro;
  }
}

// Tira da busca todas as páginas de um laudo.
export async function tirarDaBusca(documento, indice = INDICE) {
  const linhas = documento.paginas.map((_, i) => JSON.stringify({ delete: { _id: `${documento.id}-${i + 1}` } }));
  await pedir(`${indice}/_bulk?refresh=true`, 'POST', linhas.join('\n') + '\n');
}

// Apaga da busca os laudos enviados que passaram do prazo.
export async function apagarVencidos(indice = INDICE) {
  const r = await pedir(`${indice}/_delete_by_query?conflicts=proceed&refresh=true`, 'POST', { query: { range: { vence: { lte: 'now' } } } });
  return r.deleted;
}

// Quem pode ver o quê: os documentos publicados são de todos; o laudo enviado é só do dono, dentro do prazo.
function visiveisPara(visitante) {
  const publicado = { bool: { must_not: [{ exists: { field: 'dono' } }] } };
  const meu = { bool: { filter: [{ term: { dono: visitante } }, { range: { vence: { gt: 'now' } } }] } };
  return { bool: { should: visitante ? [publicado, meu] : [publicado], minimum_should_match: 1 } };
}

// Envia a consulta ao Elasticsearch e devolve só o que a tela precisa.
export async function buscar(filtros, indice = INDICE, visitante) {
  const query = montarConsulta(filtros);
  const r = await pedir(`${indice}/_search?include_named_queries_score=true`, 'POST', {
    // O filtro de dono entra só aqui. A consulta mostrada na tela continua sendo a da pessoa.
    query: { bool: { must: [query], filter: [visiveisPara(visitante)] } },
    _source: { excludes: ['dono', 'vence'] }, // nunca saem na resposta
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
    motor: r.motor,
    tempo: r.took, // milissegundos dentro do motor de busca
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
