// Serve a API de busca e os arquivos do site.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lerFiltros, FiltroInvalido } from '../site/consulta.js';
import { MudancaInvalida } from '../site/fluxo.js';
import { abrirBanco, abrirPdf, listarLaudos, mudarSituacao, receberLaudo } from './banco.js';
import { buscar } from './elastic.js';
import { lerLaudo } from './triagem.js';

const SITE = fileURLToPath(new URL('../site', import.meta.url));
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.pdf': 'application/pdf', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
};

const json = (res, status, corpo) =>
  res.writeHead(status, { 'Content-Type': TIPOS['.json'], 'X-Content-Type-Options': 'nosniff' }).end(JSON.stringify(corpo));

class PedidoRuim extends Error {
  constructor(status, mensagem) { super(mensagem); this.status = status; }
}

// Lê o JSON do pedido. Exigir application/json impede que outro site aberto no navegador mande mudanças escondido.
async function lerJson(req) {
  if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) throw new PedidoRuim(415, 'Envie o pedido em JSON.');
  let texto = '';
  for await (const parte of req.setEncoding('utf8')) {
    texto += parte;
    if (texto.length > 10_000) throw new PedidoRuim(413, 'O pedido é grande demais.');
  }
  try { return JSON.parse(texto); } catch { throw new PedidoRuim(400, 'O pedido não é um JSON válido.'); }
}

// Recebe o PDF, com limite de tamanho, e confere se é mesmo um PDF.
async function lerPdf(req) {
  if (req.headers['content-type'] !== 'application/pdf') throw new PedidoRuim(415, 'Escolha um arquivo PDF.');
  const partes = [];
  let tamanho = 0;
  for await (const parte of req) {
    tamanho += parte.length;
    if (tamanho > 5_000_000) throw new PedidoRuim(413, 'O PDF pode ter até 5 MB.');
    partes.push(parte);
  }
  const pdf = Buffer.concat(partes);
  if (!pdf.subarray(0, 1024).includes('%PDF-')) throw new PedidoRuim(400, 'Este arquivo não é um PDF.');
  return pdf;
}

// Cria o servidor. Tudo que começa com /api/ é dado; o resto são os arquivos do site.
export function criarServidor(indice, banco = abrirBanco(), ler = lerLaudo) {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://local');
      // Só dois endereços gravam: enviar um laudo e mudar a situação dele. O resto só lê.
      if (url.pathname === '/api/laudos' && req.method === 'POST') {
        const pdf = await lerPdf(req);
        const lido = await ler(pdf);
        if (lido.erro) return json(res, 400, { erro: lido.erro });
        receberLaudo(banco, lido, pdf);
        return json(res, 201, listarLaudos(banco));
      }
      const laudo = url.pathname.match(/^\/api\/laudos\/(\d{1,9})\/situacao$/);
      if (laudo && req.method === 'POST') {
        const achou = mudarSituacao(banco, Number(laudo[1]), await lerJson(req));
        return achou ? json(res, 200, listarLaudos(banco)) : json(res, 404, { erro: 'Laudo não encontrado.' });
      }
      if (req.method !== 'GET') return json(res, 405, { erro: 'Este endereço só aceita GET.' });
      const arquivoDoLaudo = url.pathname.match(/^\/api\/laudos\/(\d{1,9})\/pdf$/);
      if (arquivoDoLaudo) {
        const pdf = abrirPdf(banco, Number(arquivoDoLaudo[1]));
        if (!pdf) return json(res, 404, { erro: 'Este laudo não tem PDF guardado.' });
        return res.writeHead(200, { 'Content-Type': TIPOS['.pdf'], 'X-Content-Type-Options': 'nosniff' }).end(pdf);
      }
      if (url.pathname === '/api/laudos') return json(res, 200, listarLaudos(banco));
      // Lê e confere os filtros antes de chamar o Elasticsearch.
      if (url.pathname === '/api/busca') return json(res, 200, await buscar(lerFiltros(url.searchParams), indice));
      if (url.pathname.startsWith('/api/')) return json(res, 404, { erro: 'Endereço não encontrado. Use /api/busca ou /api/laudos.' });
      // Aqui o site sabe que existe API; na versão publicada este arquivo é o de site/config.js.
      if (url.pathname === '/config.js') {
        return res.writeHead(200, { 'Content-Type': TIPOS['.js'] }).end("export const API = '/api/busca';\n");
      }
      const caminho = normalize(join(SITE, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)));
      // Segurança: não deixa pedir arquivos de fora da pasta do site.
      if (!caminho.startsWith(SITE + sep)) return json(res, 404, { erro: 'Arquivo não encontrado.' });
      const arquivo = await readFile(caminho);
      res.writeHead(200, { 'Content-Type': TIPOS[extname(caminho)] || 'application/octet-stream' }).end(arquivo);
    } catch (erro) {
      // Filtro errado é problema do pedido (400), com uma mensagem que ensina a corrigir.
      if (erro instanceof FiltroInvalido) return json(res, 400, { erro: erro.message });
      if (erro instanceof MudancaInvalida) return json(res, 409, { erro: erro.message });
      if (erro instanceof PedidoRuim) return json(res, erro.status, { erro: erro.message });
      if (erro instanceof URIError || ['ENOENT', 'EISDIR', 'ERR_INVALID_ARG_VALUE', 'ERR_INVALID_URL'].includes(erro.code)) {
        return json(res, 404, { erro: 'Arquivo não encontrado.' });
      }
      // O detalhe técnico fica no registro do servidor; a pessoa recebe uma mensagem simples.
      console.error(erro);
      if (req.url.startsWith('/api/laudos')) return json(res, 500, { erro: 'Não foi possível abrir os laudos. Tente de novo.' });
      json(res, 503, { erro: 'A busca está fora do ar. Confira se o Elasticsearch está ligado e tente de novo.' });
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const porta = Number(process.env.PORT) || 3000;
  const banco = abrirBanco(fileURLToPath(new URL('../dados/laudos.db', import.meta.url)));
  criarServidor(undefined, banco).listen(porta, '127.0.0.1', () => console.log(`Busca Ambiental em http://localhost:${porta}`));
}
