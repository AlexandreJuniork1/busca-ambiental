// As rotas da API. O servidor local e as funções do Netlify usam este mesmo arquivo.
// Recebe o pedido (Request) e devolve a resposta (Response), no formato padrão da web.
import { MudancaInvalida } from '../site/fluxo.js';
import { LIMITE_DE_PDFS, LimiteAtingido, abrirPdf, contarPdfs, criarVisitante, listarLaudos, mudarSituacao, receberLaudo, reservarLeitura, seNaoFoiAprovado } from './banco.js';
import { responderBusca } from './busca.js';
import { incluirNaBusca, tirarDaBusca } from './elastic.js';

export const TAMANHO_MAXIMO = 4_000_000; // bytes do PDF
const PAGINAS_MAXIMAS = 30;
const UUID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const COOKIE = new RegExp(`(?:^|;\\s*)visitante=(${UUID})(?:;|$)`);
const ROTA_DO_LAUDO = new RegExp(`^/api/laudos/(${UUID})/(situacao|pdf)$`);

class PedidoRuim extends Error {
  constructor(status, mensagem) { super(mensagem); this.status = status; }
}

// Lê o corpo do pedido e para assim que passa do limite.
async function lerCorpo(pedido, limite, aviso) {
  const partes = [];
  let tamanho = 0;
  for await (const parte of pedido.body ?? []) {
    tamanho += parte.length;
    if (tamanho > limite) throw new PedidoRuim(413, aviso);
    partes.push(parte);
  }
  return Buffer.concat(partes);
}

// Lê o JSON do pedido. Exigir application/json impede que outro site aberto no navegador mande mudanças escondido.
async function lerJson(pedido) {
  if (!/^application\/json\b/i.test(pedido.headers.get('content-type') || '')) throw new PedidoRuim(415, 'Envie o pedido em JSON.');
  const corpo = await lerCorpo(pedido, 10_000, 'O pedido é grande demais.');
  try { return JSON.parse(corpo.toString('utf8')); } catch { throw new PedidoRuim(400, 'O pedido não é um JSON válido.'); }
}

// Recebe o PDF, com limite de tamanho, e confere se é mesmo um PDF.
async function lerPdf(pedido) {
  if (pedido.headers.get('content-type') !== 'application/pdf') throw new PedidoRuim(415, 'Escolha um arquivo PDF.');
  const pdf = await lerCorpo(pedido, TAMANHO_MAXIMO, 'O PDF pode ter até 4 MB. Escolha um arquivo menor.');
  if (!pdf.subarray(0, 1024).includes('%PDF-')) throw new PedidoRuim(400, 'Este arquivo não é um PDF.');
  return pdf;
}

// Pede a leitura ao Python e confere a resposta antes de guardar.
async function lerTexto(ler, pdf) {
  let lido;
  try {
    lido = await ler(pdf);
    const { titulo, paginas, sugestao, erro } = lido;
    const certo = typeof titulo === 'string' && Array.isArray(paginas) && paginas.length && paginas.every((p) => typeof p === 'string')
      && Array.isArray(sugestao?.temas) && Array.isArray(sugestao.parecidos);
    if (!certo && !(erro && typeof erro === 'string')) throw new Error('O leitor de PDF devolveu uma resposta estragada');
  } catch (erro) {
    console.error(erro);
    throw new PedidoRuim(503, 'A leitura do PDF está fora do ar. Tente de novo em alguns minutos.');
  }
  if (lido.erro) throw new PedidoRuim(400, lido.erro);
  if (lido.paginas.length > PAGINAS_MAXIMAS) throw new PedidoRuim(400, `O PDF pode ter até ${PAGINAS_MAXIMAS} páginas. Envie uma parte menor.`);
  return lido;
}

// ler: quem lê o PDF. Sem ele, a tela não oferece o envio. indice: qual índice da busca usar.
export async function responder(pedido, { abrirBanco, ler, indice } = {}) {
  const url = new URL(pedido.url);
  // A resposta muda de um visitante para outro, então ninguém no caminho pode guardar cópia.
  const cabecalhos = { 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' };
  const json = (status, corpo) => Response.json(corpo, { status, headers: cabecalhos });
  let visitante = pedido.headers.get('cookie')?.match(COOKIE)?.[1] ?? null;

  // Cria a fila da pessoa e manda o cookie. As 2 horas são as mesmas da tabela visitantes.
  const receberVisitante = async (banco) => {
    visitante = await criarVisitante(banco);
    cabecalhos['Set-Cookie'] = `visitante=${visitante}; HttpOnly; SameSite=Lax; Path=/api; Max-Age=7200${url.protocol === 'https:' ? '; Secure' : ''}`;
  };

  try {
    if (url.pathname === '/api/busca') {
      if (pedido.method !== 'GET') throw new PedidoRuim(405, 'Este endereço só aceita GET.');
      const { status, corpo } = await responderBusca(url.searchParams, indice, visitante);
      return json(status, corpo);
    }

    const [, id, acao] = url.pathname.match(ROTA_DO_LAUDO) ?? [];
    if (url.pathname !== '/api/laudos' && !id) throw new PedidoRuim(404, 'Endereço não encontrado. Use /api/busca ou /api/laudos.');
    const aceitos = acao === 'situacao' ? ['POST'] : acao === 'pdf' ? ['GET'] : ['GET', 'POST'];
    if (!aceitos.includes(pedido.method)) throw new PedidoRuim(405, `Este endereço só aceita ${aceitos.join(' ou ')}.`);
    // O banco só abre aqui dentro, para uma falha dele virar resposta.
    const banco = await abrirBanco();
    const fila = async (status) => json(status, { laudos: await listarLaudos(banco, visitante), envio: Boolean(ler) });

    if (acao === 'pdf') {
      const pdf = await abrirPdf(banco, visitante, id);
      if (!pdf) throw new PedidoRuim(404, 'Este PDF não está mais disponível. A fila vale por 2 horas. Atualize a página da análise.');
      return new Response(pdf, { headers: { ...cabecalhos, 'Content-Type': 'application/pdf' } });
    }

    if (acao === 'situacao') {
      let naBusca; // o laudo que já entrou na busca, para tirar se a aprovação não valer
      const porNaBusca = async (documento) => {
        try {
          await incluirNaBusca(documento, indice);
          naBusca = documento;
        } catch (erro) {
          console.error(erro);
          throw new PedidoRuim(503, 'A busca está fora do ar, e o laudo não foi aprovado. Tente de novo em alguns minutos.');
        }
      };
      const mudanca = await lerJson(pedido);
      const achou = await mudarSituacao(banco, visitante, id, mudanca, porNaBusca).catch(async (erro) => {
        // O banco falhou na hora de confirmar. Só tira da busca depois de ver que a aprovação não foi gravada mesmo.
        // Se nem isso der para saber, o laudo fica: só o dono o vê, e ele some com a fila.
        if (naBusca) {
          await seNaoFoiAprovado(banco, id, () => tirarDaBusca(naBusca, indice)).catch((e) => console.error('Limpeza da busca:', e));
        }
        throw erro;
      });
      if (!achou) throw new PedidoRuim(404, 'Laudo não encontrado. Atualize a página.');
      return await fila(200);
    }

    const enviados = await contarPdfs(banco, visitante); // undefined: visitante novo ou vencido
    if (pedido.method === 'GET') {
      if (enviados === undefined) await receberVisitante(banco);
      return await fila(200);
    }

    // Envio de PDF. Confere o limite antes da leitura, que é demorada, e de novo na hora de gravar.
    if (!ler) throw new PedidoRuim(503, 'O envio de PDF está desligado. Use os laudos de exemplo.');
    const cheio = new PedidoRuim(429, `Você já enviou ${LIMITE_DE_PDFS} PDFs. Use os laudos que estão na fila.`);
    if (enviados >= LIMITE_DE_PDFS) throw cheio;
    const pdf = await lerPdf(pedido);
    if (enviados === undefined) await receberVisitante(banco);
    await reservarLeitura(banco, visitante);
    const lido = await lerTexto(ler, pdf);
    if (!await receberLaudo(banco, visitante, lido, pdf)) throw cheio;
    return await fila(201);
  } catch (erro) {
    if (erro instanceof MudancaInvalida) return json(409, { erro: erro.message });
    if (erro instanceof LimiteAtingido) return json(429, { erro: erro.message });
    if (erro instanceof PedidoRuim) return json(erro.status, { erro: erro.message });
    // O detalhe técnico fica no registro do servidor; a pessoa recebe uma mensagem simples.
    console.error(erro);
    return json(500, { erro: 'Não foi possível abrir os laudos. Tente de novo.' });
  }
}
