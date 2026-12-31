// Serve a API de busca e os arquivos do site.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirBanco } from './banco-local.js';
import { TAMANHO_MAXIMO, responder } from './rotas.js';
import { lerLaudo } from './triagem.js';

const SITE = fileURLToPath(new URL('../site', import.meta.url));
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.pdf': 'application/pdf', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
};

const json = (res, status, corpo) =>
  res.writeHead(status, { 'Content-Type': TIPOS['.json'], 'X-Content-Type-Options': 'nosniff' }).end(JSON.stringify(corpo));

// Passa o pedido do Node para o formato padrão da web, que as rotas usam, e entrega a resposta delas.
async function atenderApi(req, res, url, opcoes) {
  const temCorpo = req.method !== 'GET' && req.method !== 'HEAD';
  const partes = [];
  let tamanho = 0;
  // Lê até o fim mesmo se passar do limite, sem guardar o excesso: parar no meio cortaria a ligação antes da resposta.
  for await (const parte of req) {
    if (tamanho <= TAMANHO_MAXIMO) partes.push(parte);
    tamanho += parte.length;
  }
  const pedido = new Request(url, { method: req.method, headers: req.headers, body: temCorpo ? Buffer.concat(partes) : undefined });
  const resposta = await responder(pedido, opcoes);
  res.writeHead(resposta.status, Object.fromEntries(resposta.headers)).end(Buffer.from(await resposta.arrayBuffer()));
}

// Cria o servidor. Tudo que começa com /api/ é dado; o resto são os arquivos do site.
// Sem banco informado, abre um na memória quando a análise for usada pela primeira vez.
export function criarServidor(indice, banco, ler = lerLaudo) {
  const opcoes = { abrirBanco: () => (banco ??= abrirBanco()), ler, indice };
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://local');
      if (url.pathname.startsWith('/api/')) return await atenderApi(req, res, url, opcoes);
      if (req.method !== 'GET') return json(res, 405, { erro: 'Este endereço só aceita GET.' });
      const caminho = normalize(join(SITE, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)));
      // Segurança: não deixa pedir arquivos de fora da pasta do site.
      if (!caminho.startsWith(SITE + sep)) return json(res, 404, { erro: 'Arquivo não encontrado.' });
      const arquivo = await readFile(caminho);
      res.writeHead(200, { 'Content-Type': TIPOS[extname(caminho)] || 'application/octet-stream' }).end(arquivo);
    } catch (erro) {
      if (erro instanceof URIError || ['ENOENT', 'EISDIR', 'ERR_INVALID_ARG_VALUE', 'ERR_INVALID_URL'].includes(erro.code)) {
        return json(res, 404, { erro: 'Arquivo não encontrado.' });
      }
      // O detalhe técnico fica no registro do servidor; a pessoa recebe uma mensagem simples.
      console.error(erro);
      json(res, 500, { erro: 'O servidor falhou. Tente de novo.' });
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const porta = Number(process.env.PORT) || 3000;
  const banco = await abrirBanco(fileURLToPath(new URL('../dados/fila', import.meta.url)));
  criarServidor(undefined, banco).listen(porta, '127.0.0.1', () => console.log(`Busca Ambiental em http://localhost:${porta}`));
}
