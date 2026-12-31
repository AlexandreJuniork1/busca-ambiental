// Guarda os laudos em análise em um banco SQL (Postgres). Cada visitante só enxerga a própria fila.
// Todas as funções recebem banco = { query(sql, valores) → { rows }, transacao(passos(cliente)) }.
// Dentro de uma transação só vale usar o cliente dela, porque os passos precisam da mesma ligação.
import { randomUUID } from 'node:crypto';
import { SUGESTOES } from '../site/sugestoes.js';
import { EXEMPLOS, MudancaInvalida, conferirMudanca } from '../site/fluxo.js';

export const LIMITE_DE_PDFS = 3;
// Quantas vezes o leitor de PDF pode ser chamado. Do visitante é o dobro dos PDFs, para sobrar tentativa a quem errou o arquivo.
const LEITURAS_POR_VISITANTE = 6;
// Do site inteiro: a Vercel dá 4 horas de processador por mês, e cada leitura gasta no máximo uns 10 segundos. 40 por dia cabem.
// Também limita o espaço: 40 PDFs de 4 MB são 160 MB, e eles saem do banco depois de 2 horas.
export const LEITURAS_POR_DIA = 40;

// Passou de um dos limites. A mensagem vai para a tela.
export class LimiteAtingido extends Error {}

// Foto de campo de cada assunto, para o laudo aprovado aparecer na busca. Os nomes vêm de site/fotos.js.
const FOTO_DO_TEMA = { fauna: 'campoFauna', vegetacao: 'campoFlora', agua: 'campoAgua', solo: 'campoSolo' };

// O Postgres não aceita o caractere nulo, que aparece no texto de alguns PDFs.
const semNulo = (texto) => texto.replaceAll('\0', '');

function anotar(cliente, laudo, { de, para, comentario, em }) {
  return cliente.query('INSERT INTO historico (laudo_id, de, para, comentario, em) VALUES ($1, $2, $3, $4, $5)',
    [laudo, de, para, semNulo(comentario), em]);
}

async function incluir(cliente, visitante, { titulo, municipio, paginas, sugestao, historico }) {
  const id = randomUUID();
  await cliente.query(
    'INSERT INTO laudos (id, visitante_id, titulo, municipio, paginas, sugestao, situacao) VALUES ($1, $2, $3, $4, $5, $6, $7)',
    [id, visitante, semNulo(titulo), municipio, JSON.stringify(paginas.map(semNulo)), JSON.stringify(sugestao), historico.at(-1).para]);
  for (const h of historico) await anotar(cliente, id, h);
  return id;
}

// Cria um visitante com uma cópia dos laudos de exemplo e devolve o número dele.
export async function criarVisitante(banco) {
  // Aproveita para apagar as filas vencidas. Pula as que estão em uso, e um erro aqui não atrapalha quem chegou.
  await banco.query('DELETE FROM visitantes WHERE id IN (SELECT id FROM visitantes WHERE vence <= now() FOR UPDATE SKIP LOCKED)')
    .catch((erro) => console.error('Limpeza das filas vencidas:', erro));
  const visitante = randomUUID();
  await banco.transacao(async (cliente) => {
    await cliente.query('INSERT INTO visitantes (id) VALUES ($1)', [visitante]);
    for (const [i, laudo] of EXEMPLOS.entries()) await incluir(cliente, visitante, { ...laudo, sugestao: SUGESTOES[i] });
  });
  return visitante;
}

// Quantos PDFs o visitante já enviou. Devolve undefined se ele não existe ou se o prazo acabou.
export async function contarPdfs(banco, visitante) {
  const { rows: [linha] } = await banco.query(`
    SELECT count(a.laudo_id)::int AS total
    FROM visitantes v
    LEFT JOIN laudos l ON l.visitante_id = v.id
    LEFT JOIN arquivos a ON a.laudo_id = l.id
    WHERE v.id = $1 AND v.vence > now()
    GROUP BY v.id`, [visitante]);
  return linha?.total;
}

// Prende a linha do visitante até o fim da transação: dois pedidos dele ao mesmo tempo passam um de cada vez.
async function prenderVisitante(cliente, visitante) {
  const { rows: [linha] } = await cliente.query('SELECT vence FROM visitantes WHERE id = $1 AND vence > now() FOR UPDATE', [visitante]);
  if (!linha) throw new MudancaInvalida('Sua fila valia por 2 horas e o prazo acabou. Atualize a página para começar de novo.');
  return linha.vence;
}

// Conta uma leitura antes de ela começar, para pedidos ao mesmo tempo não passarem do limite. A leitura que falha também conta.
export function reservarLeitura(banco, visitante) {
  return banco.transacao(async (cliente) => {
    await prenderVisitante(cliente, visitante);
    const { rows: [dele] } = await cliente.query(
      'UPDATE visitantes SET leituras = leituras + 1 WHERE id = $1 AND leituras < $2 RETURNING leituras', [visitante, LEITURAS_POR_VISITANTE]);
    if (!dele) throw new LimiteAtingido(`Você já tentou enviar ${LEITURAS_POR_VISITANTE} arquivos. Use os laudos que estão na fila.`);
    const { rows: [doDia] } = await cliente.query(`
      INSERT INTO leituras_do_dia AS d (dia, total) VALUES (current_date, 1)
      ON CONFLICT (dia) DO UPDATE SET total = d.total + 1 WHERE d.total < $1
      RETURNING total`, [LEITURAS_POR_DIA]);
    if (!doDia) throw new LimiteAtingido('O site já recebeu o máximo de PDFs de hoje. Use os laudos de exemplo ou volte amanhã.');
  });
}

// Põe na fila um laudo que chegou em PDF. Devolve false se o visitante já enviou o máximo.
export function receberLaudo(banco, visitante, { titulo, paginas, sugestao }, pdf, em = new Date().toISOString()) {
  return banco.transacao(async (cliente) => {
    await prenderVisitante(cliente, visitante);
    if (await contarPdfs(cliente, visitante) >= LIMITE_DE_PDFS) return false;
    const id = await incluir(cliente, visitante, { titulo, municipio: '', paginas, sugestao, historico: [{ de: null, para: 'enviado', comentario: '', em }] });
    await cliente.query('INSERT INTO arquivos (laudo_id, pdf) VALUES ($1, $2)', [id, pdf]);
    return true;
  });
}

// Só o dono abre o PDF, e só dentro do prazo.
export async function abrirPdf(banco, visitante, id) {
  const { rows: [linha] } = await banco.query(`
    SELECT a.pdf
    FROM arquivos a
    JOIN laudos l ON l.id = a.laudo_id
    JOIN visitantes v ON v.id = l.visitante_id
    WHERE a.laudo_id = $1 AND v.id = $2 AND v.vence > now()`, [id, visitante]);
  return linha?.pdf;
}

// Laudo recebido abre pelo banco; laudo de exemplo abre pela pasta do site.
const caminhoDoPdf = (id, titulo, recebido) =>
  recebido ? `/api/laudos/${id}/pdf` : EXEMPLOS.find((e) => e.titulo === titulo)?.pdf ?? null;

// Uma consulta só: junta cada laudo do visitante com o histórico dele. Visitante vencido ou desconhecido recebe a lista vazia.
export async function listarLaudos(banco, visitante) {
  const { rows } = await banco.query(`
    SELECT l.id, l.titulo, l.municipio, l.sugestao, l.situacao, l.tema, l.tipo, a.laudo_id AS arquivo,
           h.de, h.para, h.comentario, h.em
    FROM visitantes v
    JOIN laudos l ON l.visitante_id = v.id
    JOIN historico h ON h.laudo_id = l.id
    LEFT JOIN arquivos a ON a.laudo_id = l.id
    WHERE v.id = $1 AND v.vence > now()
    ORDER BY l.ordem, h.id`, [visitante]);
  const laudos = new Map();
  for (const { id, titulo, municipio, sugestao, situacao, tema, tipo, arquivo, ...h } of rows) {
    if (!laudos.has(id)) laudos.set(id, { id, titulo, municipio, pdf: caminhoDoPdf(id, titulo, arquivo), sugestao, situacao, tema, tipo, historico: [] });
    laudos.get(id).historico.push({ ...h, em: h.em.toISOString() });
  }
  return [...laudos.values()];
}

// Desfaz algo se o laudo não ficou aprovado. Prende o laudo enquanto isso, para outra tentativa de aprovar esperar a vez.
export function seNaoFoiAprovado(banco, id, desfazer) {
  return banco.transacao(async (cliente) => {
    const { rows: [laudo] } = await cliente.query('SELECT situacao FROM laudos WHERE id = $1 FOR UPDATE', [id]);
    if (laudo?.situacao !== 'aprovado') await desfazer();
  });
}

// Muda a situação e anota no histórico, os dois juntos ou nenhum. Devolve false se o laudo não existe na fila do visitante.
// Ao aprovar, chama porNaBusca antes de confirmar: se a busca falhar, a aprovação é desfeita.
export async function mudarSituacao(banco, visitante, id, pedido, porNaBusca, em = new Date().toISOString()) {
  return banco.transacao(async (cliente) => {
    const vence = await prenderVisitante(cliente, visitante);
    const { rows: [laudo] } = await cliente.query(`
      SELECT l.titulo, l.municipio, l.paginas, l.situacao, a.laudo_id AS arquivo
      FROM laudos l
      LEFT JOIN arquivos a ON a.laudo_id = l.id
      WHERE l.id = $1 AND l.visitante_id = $2
      FOR UPDATE OF l`, [id, visitante]);
    if (!laudo) return false;
    // A tela manda a situação que ela estava mostrando. Se o laudo já mudou em outra janela, avisa em vez de gravar por cima.
    if (pedido?.de !== laudo.situacao) throw new MudancaInvalida('Este laudo já mudou em outra janela. Atualize a página.');
    const mudanca = conferirMudanca(laudo.situacao, pedido);
    const { para, tema = null, tipo = null } = mudanca;
    await cliente.query('UPDATE laudos SET situacao = $1, tema = $2, tipo = $3 WHERE id = $4', [para, tema, tipo, id]);
    await anotar(cliente, id, { ...mudanca, em });
    if (para === 'aprovado') {
      await porNaBusca({
        id: `enviado-${id}`, titulo: laudo.titulo, paginas: laudo.paginas, tipo, tema,
        municipio: laudo.municipio || 'Não informado',
        // O dia de hoje no Brasil. O formato sueco escreve a data como ano-mês-dia.
        data: new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }),
        estudo: null, etapa: null, validade: null, foto: FOTO_DO_TEMA[tema],
        pdf: caminhoDoPdf(id, laudo.titulo, laudo.arquivo),
        dono: visitante, vence: vence.toISOString(),
      });
    }
    return true;
  });
}
