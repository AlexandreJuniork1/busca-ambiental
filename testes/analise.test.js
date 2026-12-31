// Regras da análise, gravação no banco SQL e rotas dos laudos. Só os testes do fim precisam do motor de busca.
import { test, describe, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createServerTcp } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { abrirBanco } from '../api/banco-local.js';
import { abrirBanco as abrirBancoOnline } from '../api/banco-online.js';
import { LEITURAS_POR_DIA, criarVisitante, listarLaudos, mudarSituacao, receberLaudo } from '../api/banco.js';
import { indexar, pedir } from '../api/elastic.js';
import { leitorOnline } from '../api/leitor.js';
import { responder } from '../api/rotas.js';
import { criarServidor } from '../api/servidor.js';
import funcaoLaudos from '../netlify/functions/laudos.mjs';
import { documentos } from '../scripts/documentos.js';
import { ASSUNTOS, TIPOS } from '../site/fluxo.js';
import { FOTOS } from '../site/fotos.js';

const elasticLigado = await pedir('').then(() => true, () => false);
const pular = elasticLigado ? false : 'Motor de busca desligado: rode "docker compose up -d"';
const INDICE_TESTE = 'paginas-teste-fila';
const INEXISTENTE = '00000000-0000-4000-8000-000000000000';
const aprovar = { de: 'analise', para: 'aprovado', tema: 'solo', tipo: 'Laudo' };

// Um banco só para todos os testes, porque ele demora a abrir. Cada teste usa o próprio visitante.
const banco = await abrirBanco();
after(() => banco.fechar());
const vencer = (visitante) => banco.query("UPDATE visitantes SET vence = now() - interval '1 second' WHERE id = $1", [visitante]);
const existe = async (visitante) => (await banco.query('SELECT 1 FROM visitantes WHERE id = $1', [visitante])).rows.length === 1;

describe('regras e banco', () => {
  const nada = async () => {}; // no lugar da busca
  const novaFila = async () => {
    const visitante = await criarVisitante(banco);
    return { visitante, laudos: await listarLaudos(banco, visitante) };
  };

  test('segue o caminho enviado, em análise, aprovado, guarda o histórico e entrega o laudo para a busca', async () => {
    const { visitante, laudos: [{ id }] } = await novaFila();
    let naBusca;
    await mudarSituacao(banco, visitante, id, { de: 'enviado', para: 'analise' }, nada);
    await mudarSituacao(banco, visitante, id, { ...aprovar, tema: 'fauna', comentario: ' Tudo certo ' }, async (d) => { naBusca = d; });
    const [laudo] = await listarLaudos(banco, visitante);
    assert.deepEqual([laudo.situacao, laudo.tema, laudo.tipo], ['aprovado', 'fauna', 'Laudo']);
    assert.deepEqual(laudo.historico.map((h) => h.para), ['enviado', 'analise', 'aprovado']);
    assert.equal(laudo.historico.at(-1).comentario, 'Tudo certo');
    assert.match(laudo.historico[0].em, /^2026-12-21T12:10:00/);
    assert.deepEqual([naBusca.id, naBusca.municipio, naBusca.pdf, naBusca.dono], [`enviado-${id}`, 'Pedra Alta', 'pdfs/laudo-morcegos.pdf', visitante]);
    assert.equal(naBusca.paginas.length, 2);
    assert.ok(new Date(naBusca.vence) > new Date());
  });

  test('todo assunto e todo tipo podem ser aprovados, com uma foto que existe', async () => {
    for (const [i, tema] of ASSUNTOS.entries()) {
      const { visitante, laudos } = await novaFila();
      let naBusca;
      await mudarSituacao(banco, visitante, laudos[1].id, { ...aprovar, tema, tipo: TIPOS[i % TIPOS.length] }, async (d) => { naBusca = d; });
      assert.ok(FOTOS[naBusca.foto], tema);
    }
  });

  test('recusa pular etapa, devolver sem motivo, aprovar sem assunto e mexer no que já mudou, sem gravar nada', async () => {
    const { visitante, laudos } = await novaFila();
    const [a, b] = laudos;
    const mudar = (id, pedido) => mudarSituacao(banco, visitante, id, pedido, nada);
    await assert.rejects(mudar(a.id, { ...aprovar, de: 'enviado' }), /não pode ir/);
    await assert.rejects(mudar(b.id, { de: 'analise', para: 'devolvido', comentario: '  ' }), /Escreva o que precisa/);
    await assert.rejects(mudar(b.id, { de: 'analise', para: 'aprovado' }), /Escolha o assunto/);
    await assert.rejects(mudar(b.id, { ...aprovar, tema: 'ar' }), /Escolha o assunto/);
    await assert.rejects(mudar(b.id, { ...aprovar, tipo: 'Outro' }), /Escolha o tipo/);
    await assert.rejects(mudar(b.id, { de: 'enviado', para: 'analise' }), /outra janela/);
    await assert.rejects(mudar(a.id, null), /outra janela/);
    assert.equal(await mudar(INEXISTENTE, { de: 'enviado', para: 'analise' }), false);
    assert.deepEqual(await listarLaudos(banco, visitante), laudos);
  });

  test('se o histórico ou a busca falhar, a situação também não muda', async () => {
    const { visitante, laudos } = await novaFila();
    await assert.rejects(mudarSituacao(banco, visitante, laudos[0].id, { de: 'enviado', para: 'analise' }, nada, null), /not-null/);
    await assert.rejects(mudarSituacao(banco, visitante, laudos[1].id, aprovar, async () => { throw new Error('caiu'); }), /caiu/);
    assert.deepEqual(await listarLaudos(banco, visitante), laudos);
  });

  test('um visitante não vê nem muda o laudo do outro', async () => {
    const [ana, bia] = [await novaFila(), await novaFila()];
    assert.equal(ana.laudos.length, 3);
    assert.ok(!bia.laudos.some((l) => ana.laudos.some((a) => a.id === l.id)));
    assert.equal(await mudarSituacao(banco, bia.visitante, ana.laudos[0].id, { de: 'enviado', para: 'analise' }, nada), false);
  });

  test('fila vencida some e é apagada, com tudo dela, quando chega outro visitante', async () => {
    const { visitante } = await novaFila();
    await receberLaudo(banco, visitante, { titulo: 'Laudo', paginas: ['a'], sugestao: {} }, Buffer.from('%PDF-'));
    await vencer(visitante);
    assert.deepEqual(await listarLaudos(banco, visitante), []);
    assert.equal(await existe(visitante), true);
    await criarVisitante(banco);
    assert.equal(await existe(visitante), false);
    const { rows: [{ total }] } = await banco.query('SELECT count(*)::int AS total FROM arquivos a LEFT JOIN laudos l ON l.id = a.laudo_id WHERE l.id IS NULL');
    assert.equal(total, 0);
  });

  test('um banco antigo do computador ganha as tabelas novas sem perder a fila', async () => {
    const pasta = mkdtempSync(join(tmpdir(), 'fila-'));
    try {
      const antigo = new PGlite(pasta);
      await antigo.exec(readFileSync(new URL('../netlify/database/migrations/0001_fila.sql', import.meta.url), 'utf8'));
      await antigo.query('INSERT INTO visitantes (id) VALUES ($1)', [INEXISTENTE]);
      await antigo.close();
      for (let vez = 0; vez < 2; vez++) { // na segunda vez não há nada para acrescentar
        const novo = await abrirBanco(pasta);
        assert.deepEqual((await novo.query('SELECT leituras FROM visitantes')).rows, [{ leituras: 0 }]);
        assert.deepEqual((await novo.query('SELECT * FROM leituras_do_dia')).rows, []);
        await novo.fechar();
      }
    } finally {
      rmSync(pasta, { recursive: true, force: true });
    }
  });
});

// Um navegador de mentira: guarda o cookie que recebe e manda de volta.
function abrirNavegador(base) {
  const pedir = async (caminho = '', opcoes = {}) => {
    const r = await fetch(`${base}/api/laudos${caminho}`, { ...opcoes, headers: { ...opcoes.headers, ...(eu.cookie && { Cookie: eu.cookie }) } });
    eu.recebido = r.headers.get('set-cookie');
    if (eu.recebido) eu.cookie = eu.recebido.split(';')[0];
    return r;
  };
  const eu = {
    cookie: '',
    pedir,
    get visitante() { return eu.cookie.split('=')[1]; },
    fila: async () => (await (await pedir()).json()).laudos,
    enviar: (corpo, tipo = 'application/pdf') => pedir('', { method: 'POST', headers: { 'Content-Type': tipo }, body: corpo }),
    mudar: (id, corpo, tipo = 'application/json') =>
      pedir(`/${id}/situacao`, { method: 'POST', headers: { 'Content-Type': tipo }, body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo) }),
    buscar: async (q) => (await fetch(`${base}/api/busca?q=${encodeURIComponent(q)}`, { headers: eu.cookie ? { Cookie: eu.cookie } : {} })).json(),
  };
  return eu;
}

// No lugar do Python, uma leitura de mentira: aqui o teste é da API. O texto do "PDF" escolhe a resposta.
const lido = { titulo: 'Laudo novo', paginas: ['Texto da pedreira'], sugestao: { certeza: 'palavras', temas: ['solo'], parecidos: [], ia: false } };
let leituras = 0;
async function lerDeMentira(pdf) {
  leituras++;
  if (pdf.includes('ruim')) return { erro: 'Este PDF não tem texto.' };
  if (pdf.includes('longo')) return { ...lido, paginas: Array(31).fill('x') };
  if (pdf.includes('estragado')) return { titulo: 'x', paginas: 2, sugestao: {} };
  if (pdf.includes('caiu')) throw new Error('leitor desligado');
  if (pdf.includes('nulo')) return { ...lido, titulo: 'Laudo\0 nulo', paginas: ['a\0b'] };
  if (pdf.includes('demora')) await banco.query("UPDATE visitantes SET vence = now() - interval '1 second' WHERE id = $1", [String(pdf).split(' ').at(-1)]);
  return lido;
}

async function ligar(indice) {
  const servidor = criarServidor(indice, banco, lerDeMentira);
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  return { servidor, base: `http://127.0.0.1:${servidor.address().port}` };
}

describe('rotas dos laudos', () => {
  let servidor, base;
  before(async () => { ({ servidor, base } = await ligar('indice-que-nao-existe')); });
  beforeEach(async () => {
    leituras = 0;
    await banco.query('DELETE FROM leituras_do_dia'); // o limite do dia vale para todos os testes juntos
  });
  after(() => servidor.close());

  test('a primeira visita ganha uma fila e um cookie; a segunda usa os mesmos', async () => {
    const eu = abrirNavegador(base);
    const r = await eu.pedir();
    assert.equal(r.status, 200);
    assert.match(eu.recebido, /^visitante=[0-9a-f-]{36}; HttpOnly; SameSite=Lax; Path=\/api; Max-Age=7200$/);
    assert.equal(r.headers.get('cache-control'), 'private, no-store');
    const { laudos, envio } = await r.json();
    assert.equal(envio, true);
    assert.deepEqual(laudos.map((l) => l.situacao), ['enviado', 'analise', 'devolvido']);
    assert.deepEqual(Object.keys(laudos[0]).sort(), ['historico', 'id', 'municipio', 'pdf', 'situacao', 'sugestao', 'tema', 'tipo', 'titulo']);
    assert.deepEqual(await eu.fila(), laudos);
    assert.equal(eu.recebido, null);
  });

  test('em https o cookie é Secure, e sem leitor o envio fica desligado', async () => {
    const abrir = (opcoes) => responder(new Request('https://exemplo.test/api/laudos', opcoes), { abrirBanco: () => banco });
    const r = await abrir();
    assert.match(r.headers.get('set-cookie'), /; Secure$/);
    assert.equal((await r.json()).envio, false);
    assert.equal((await abrir({ method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: '%PDF-' })).status, 503);
  });

  test('cookie vencido, desconhecido ou estragado conta como visitante novo', async () => {
    const eu = abrirNavegador(base);
    await eu.fila();
    const antigo = eu.cookie;
    await vencer(eu.visitante);
    assert.equal((await eu.fila()).length, 3);
    assert.notEqual(eu.cookie, antigo);
    for (const cookie of [`visitante=${INEXISTENTE}`, "visitante=' OR 1=1"]) {
      eu.cookie = cookie;
      assert.equal((await eu.fila()).length, 3);
      assert.ok(eu.recebido);
    }
  });

  test('muda a situação e devolve a fila atualizada', async () => {
    const eu = abrirNavegador(base);
    const [{ id }] = await eu.fila();
    const r = await eu.mudar(id, { de: 'enviado', para: 'analise' });
    assert.equal(r.status, 200);
    const { laudos } = await r.json();
    assert.equal(laudos[0].situacao, 'analise');
    assert.equal(laudos[0].historico.length, 2);
  });

  test('mudança com prazo vencido ou sem cookie responde 409 e pede para atualizar', async () => {
    const eu = abrirNavegador(base);
    const [{ id }] = await eu.fila();
    await vencer(eu.visitante);
    for (const cookie of [eu.cookie, '']) {
      eu.cookie = cookie;
      const r = await eu.mudar(id, { de: 'enviado', para: 'analise' });
      assert.equal(r.status, 409);
      assert.match((await r.json()).erro, /Atualize a página/);
    }
  });

  test('recebe um PDF, põe no fim da fila e só o dono abre', async () => {
    const eu = abrirNavegador(base); // manda o PDF sem ter aberto a fila antes
    const r = await eu.enviar('%PDF-1.7 ok');
    assert.equal(r.status, 201);
    assert.ok(eu.recebido);
    const { laudos } = await r.json();
    const novo = laudos.at(-1);
    assert.equal(laudos.length, 4);
    assert.deepEqual([novo.titulo, novo.situacao, novo.sugestao], ['Laudo novo', 'enviado', lido.sugestao]);
    const caminho = novo.pdf.replace('/api/laudos', '');
    const pdf = await eu.pedir(caminho);
    assert.equal(pdf.headers.get('content-type'), 'application/pdf');
    assert.equal(await pdf.text(), '%PDF-1.7 ok'); // volta igual ao que foi enviado

    const outro = abrirNavegador(base);
    assert.equal((await outro.pedir(caminho)).status, 404); // sem cookie
    await outro.fila();
    assert.equal((await outro.pedir(caminho)).status, 404); // com o cookie de outra pessoa
    assert.equal((await eu.pedir(`/${laudos[0].id}/pdf`)).status, 404); // exemplo abre pela pasta do site
    await vencer(eu.visitante);
    assert.equal((await eu.pedir(caminho)).status, 404);
  });

  test('recusa o arquivo errado com o código certo, sem pôr nada na fila', async () => {
    const eu = abrirNavegador(base);
    await eu.fila();
    const espera = async (status, corpo, tipo) => {
      const r = await eu.enviar(corpo, tipo);
      assert.equal(r.status, status, String(corpo).slice(0, 20));
      assert.ok((await r.json()).erro);
    };
    await espera(400, 'texto');
    await espera(400, '%PDF-1.7 ruim');
    await espera(400, '%PDF-1.7 longo');
    await espera(415, '%PDF-1.7', 'text/plain');
    await espera(413, `%PDF-${'x'.repeat(4_000_001 - 5)}`);
    await espera(413, `%PDF-${'x'.repeat(12_000_000)}`);
    await espera(503, '%PDF-1.7 estragado');
    await espera(503, '%PDF-1.7 caiu');
    await espera(409, `%PDF-1.7 demora ${eu.visitante}`); // o prazo acaba durante a leitura
    assert.equal((await banco.query('SELECT 1 FROM laudos WHERE visitante_id = $1', [eu.visitante])).rows.length, 3);
  });

  test('aceita um PDF no limite de 4.000.000 de bytes e texto com caractere nulo', async () => {
    const eu = abrirNavegador(base);
    const grande = `%PDF-${'x'.repeat(4_000_000 - 5)}`;
    const { laudos } = await (await eu.enviar(grande)).json();
    assert.equal((await (await eu.pedir(laudos.at(-1).pdf.replace('/api/laudos', ''))).text()).length, 4_000_000);
    assert.equal((await eu.enviar('%PDF-1.7 nulo')).status, 201);
    assert.equal((await eu.fila()).at(-1).titulo, 'Laudo nulo');
  });

  test('recusa o quarto PDF, mesmo com dois envios ao mesmo tempo', async () => {
    const eu = abrirNavegador(base);
    await eu.enviar('%PDF-1');
    await eu.enviar('%PDF-2');
    const juntos = await Promise.all([eu.enviar('%PDF-3'), eu.enviar('%PDF-4')]);
    assert.deepEqual(juntos.map((r) => r.status).sort(), [201, 429]);
    assert.equal((await eu.enviar('%PDF-5')).status, 429);
    assert.equal((await eu.fila()).length, 6);
  });

  test('envios ao mesmo tempo ou de arquivo ruim param no limite de leituras do visitante', async () => {
    const quantos = (respostas, status) => respostas.filter((r) => r.status === status).length;
    const eu = abrirNavegador(base);
    await eu.fila();
    const juntos = await Promise.all(Array.from({ length: 10 }, () => eu.enviar('%PDF-1.7 ok')));
    assert.deepEqual([quantos(juntos, 201), quantos(juntos, 429)], [3, 7]);
    assert.ok(leituras <= 6, `${leituras} leituras`);

    leituras = 0;
    const outro = abrirNavegador(base);
    await outro.fila();
    const ruins = [];
    for (let i = 0; i < 10; i++) ruins.push(await outro.enviar('%PDF-1.7 ruim'));
    assert.deepEqual([quantos(ruins, 400), quantos(ruins, 429), leituras], [6, 4, 6]);
  });

  test('o site inteiro tem um limite de leituras por dia, mesmo para quem chega sem cookie', async () => {
    await banco.query('INSERT INTO leituras_do_dia (dia, total) VALUES (current_date, $1), (current_date - 1, 999)', [LEITURAS_POR_DIA - 2]);
    const respostas = await Promise.all(Array.from({ length: 5 }, () => abrirNavegador(base).enviar('%PDF-1.7 ok')));
    assert.deepEqual(respostas.map((r) => r.status).sort(), [201, 201, 429, 429, 429]);
    assert.equal(leituras, 2);
    assert.match((await respostas.find((r) => r.status === 429).json()).erro, /amanhã/);
    assert.equal((await abrirNavegador(base).fila()).length, 3); // os exemplos continuam
  });

  test('duas mudanças iguais ao mesmo tempo: só uma vale', async () => {
    const eu = abrirNavegador(base);
    const [{ id }] = await eu.fila();
    const pedido = { de: 'enviado', para: 'analise' };
    const juntos = await Promise.all([eu.mudar(id, pedido), eu.mudar(id, pedido)]);
    assert.deepEqual(juntos.map((r) => r.status).sort(), [200, 409]);
    assert.equal((await eu.fila())[0].historico.length, 2);
  });

  test('se a busca falhar, a aprovação é desfeita e a resposta é 503', async () => {
    const eu = abrirNavegador(base);
    const antes = await eu.fila();
    const r = await eu.mudar(antes[1].id, aprovar);
    assert.equal(r.status, 503);
    assert.match((await r.json()).erro, /não foi aprovado/);
    assert.deepEqual(await eu.fila(), antes);
    if (elasticLigado) await assert.rejects(pedir('indice-que-nao-existe'), /404/); // e não cria um índice errado
  });

  test('recusa pedido errado com o código certo', async () => {
    const eu = abrirNavegador(base);
    const [, { id }] = await eu.fila();
    assert.equal((await eu.mudar(id, { de: 'analise', para: 'enviado' })).status, 409);
    assert.equal((await eu.mudar(id, { de: 'analise', para: 'aprovado' })).status, 409);
    assert.equal((await eu.mudar(INEXISTENTE, { de: 'enviado', para: 'analise' })).status, 404);
    assert.equal((await eu.mudar(99, { de: 'enviado', para: 'analise' })).status, 404);
    assert.equal((await eu.mudar(id, '{quebrado')).status, 400);
    assert.equal((await eu.mudar(id, aprovar, 'text/plain')).status, 415);
    assert.equal((await eu.mudar(id, { comentario: 'x'.repeat(20_000) })).status, 413);
    assert.equal((await eu.pedir('', { method: 'DELETE' })).status, 405);
    assert.equal((await eu.pedir(`/${id}/situacao`)).status, 405);
  });
});

describe('entrada do Netlify', () => {
  test('sem o banco configurado, responde um erro simples em vez de quebrar', async () => {
    const r = await funcaoLaudos(new Request('https://exemplo.test/api/laudos'));
    assert.equal(r.status, 500);
    assert.match((await r.json()).erro, /Tente de novo/);
  });

  test('reaproveita o banco aberto e abre outro só quando o endereço muda', () => {
    const antes = process.env.NETLIFY_DB_URL;
    try {
      process.env.NETLIFY_DB_URL = 'postgresql://a:b@127.0.0.1:1/um'; // só monta a ligação, sem conectar
      const um = abrirBancoOnline();
      assert.equal(abrirBancoOnline(), um);
      process.env.NETLIFY_DB_URL = 'postgresql://a:b@127.0.0.1:1/dois';
      assert.notEqual(abrirBancoOnline(), um);
    } finally {
      if (antes === undefined) delete process.env.NETLIFY_DB_URL; else process.env.NETLIFY_DB_URL = antes;
    }
  });

  // Um Postgres de mentira: aceita a ligação, se for para responder, e entrega cada pedido ao teste.
  const comPostgresFalso = async (aoLigar, passos) => {
    const antes = process.env.NETLIFY_DB_URL;
    const ligacoes = new Set();
    const falso = createServerTcp((ligacao) => { ligacoes.add(ligacao.on('error', () => {})); aoLigar(ligacao); });
    await new Promise((ok) => falso.listen(0, '127.0.0.1', ok));
    process.env.NETLIFY_DB_URL = `postgresql://a:b@127.0.0.1:${falso.address().port}/falso`;
    try {
      await passos(abrirBancoOnline());
    } finally {
      for (const ligacao of ligacoes) ligacao.destroy();
      falso.close();
      if (antes === undefined) delete process.env.NETLIFY_DB_URL; else process.env.NETLIFY_DB_URL = antes;
    }
  };

  test('se a ligação com o banco cair no meio da transação, vira um erro comum em vez de derrubar a função', async () => {
    const pronto = Buffer.from('5a0000000549', 'hex'); // "pode mandar o próximo pedido"
    let ligadas = 0;
    await comPostgresFalso((ligacao) => {
      ligadas++;
      ligacao.once('data', () => {
        ligacao.write(Buffer.concat([Buffer.from('520000000800000000', 'hex'), pronto])); // senha aceita
        ligacao.once('data', () => { // o BEGIN
          ligacao.write(Buffer.concat([Buffer.from('430000000a', 'hex'), Buffer.from('BEGIN\0'), pronto]));
          setTimeout(() => ligacao.destroy(), 50);
        });
      });
    }, async (falso) => {
      for (let vez = 1; vez <= 2; vez++) { // a ligação estragada não volta para o uso
        await assert.rejects(falso.transacao(() => new Promise((ok) => setTimeout(ok, 200))), /[Cc]onnection|not queryable/);
        assert.equal(ligadas, vez);
      }
    });
  });

  test('banco que não responde vira um erro simples em poucos segundos', async () => {
    await comPostgresFalso(() => {}, async () => {
      const inicio = Date.now();
      const r = await funcaoLaudos(new Request('https://exemplo.test/api/laudos', { headers: { cookie: `visitante=${INEXISTENTE}` } }));
      assert.equal(r.status, 500);
      assert.ok(Date.now() - inicio < 9000);
    });
  });

  test('a função não leva para o pacote o que só roda no computador', () => {
    const vistos = new Set();
    const pacotes = new Set();
    const seguir = (arquivo) => {
      if (vistos.has(arquivo.href)) return;
      vistos.add(arquivo.href);
      for (const [, nome] of readFileSync(arquivo, 'utf8').matchAll(/(?:from|import)\s*\(?\s*'([^']+)'/g)) {
        if (nome.startsWith('.')) seguir(new URL(nome, arquivo)); else pacotes.add(nome);
      }
    };
    for (const nome of ['laudos', 'busca', 'manter-ligada']) seguir(new URL(`../netlify/functions/${nome}.mjs`, import.meta.url));
    assert.ok([...vistos].some((v) => v.endsWith('/api/banco-online.js')));
    assert.ok(![...vistos].some((v) => /(banco-local|triagem|servidor)\.js$/.test(v)));
    assert.deepEqual([...pacotes].sort(), ['@netlify/database', 'node:crypto']);
  });

  test('chama o leitor com o segredo e separa arquivo ruim de leitor fora do ar', async () => {
    assert.equal(leitorOnline({ LEITOR_URL: 'http://x' }), undefined);
    const recebidos = [];
    const respostas = [[200, lido], [400, { erro: 'Este PDF tem senha.' }], [401, { erro: 'x' }]];
    const falso = createServer(async (req, res) => {
      const partes = [];
      for await (const p of req) partes.push(p);
      recebidos.push([req.method, req.headers['content-type'], req.headers.authorization, Buffer.concat(partes).toString()]);
      const [status, corpo] = respostas.shift();
      res.writeHead(status).end(JSON.stringify(corpo));
    });
    await new Promise((ok) => falso.listen(0, '127.0.0.1', ok));
    const ler = leitorOnline({ LEITOR_URL: `http://127.0.0.1:${falso.address().port}/`, LEITOR_SEGREDO: 'segredo-de-teste' });
    assert.deepEqual(await ler(Buffer.from('%PDF-')), lido);
    assert.deepEqual(await ler(Buffer.from('%PDF-')), { erro: 'Este PDF tem senha.' });
    await assert.rejects(ler(Buffer.from('%PDF-')), /respondeu 401/);
    falso.close();
    assert.deepEqual(recebidos[0], ['POST', 'application/pdf', 'Bearer segredo-de-teste', '%PDF-']);
  });
});

test('os PDFs de exemplo citados na fila existem', async () => {
  const visitante = await criarVisitante(banco);
  for (const { pdf } of await listarLaudos(banco, visitante)) assert.ok(existsSync(new URL(`../site/${pdf}`, import.meta.url)), pdf);
});

describe('aprovado entra na busca', { skip: pular }, () => {
  let servidor, base;
  before(async () => {
    await indexar(documentos, INDICE_TESTE);
    ({ servidor, base } = await ligar(INDICE_TESTE));
  });
  after(async () => {
    servidor.close();
    await pedir(INDICE_TESTE, 'DELETE');
  });

  test('aparece na hora para o dono, e não para outro visitante nem para quem não tem cookie', async () => {
    const [eu, outro, semCookie] = [abrirNavegador(base), abrirNavegador(base), abrirNavegador(base)];
    const { laudos } = await (await eu.enviar('%PDF-1.7 ok')).json();
    await outro.fila();
    const { id } = laudos.at(-1);
    await eu.mudar(id, { de: 'enviado', para: 'analise' });
    assert.equal((await eu.mudar(id, aprovar)).status, 200);

    const achado = await eu.buscar('laudo novo pedreira');
    const meu = achado.resultados.find((r) => r.id === `enviado-${id}`);
    assert.deepEqual([meu.titulo, meu.municipio, meu.tema, meu.tipo, meu.pagina, meu.paginas], ['Laudo novo', 'Não informado', 'solo', 'Laudo', 1, 1]);
    assert.equal(meu.pdf, `/api/laudos/${id}/pdf`);
    assert.doesNotMatch(JSON.stringify(achado), new RegExp(`dono|vence|${eu.visitante}`));
    assert.equal((await eu.buscar('')).total, documentos.length + 1);
    for (const n of [outro, semCookie]) {
      const r = await n.buscar('');
      assert.equal(r.total, documentos.length);
      assert.ok(!r.resultados.some((x) => x.id.startsWith('enviado-')));
    }
  });

  test('se o banco falhar ao confirmar, o laudo sai da busca; se a aprovação foi gravada, ele fica', async () => {
    const paginas = async (id) => (await pedir(`${INDICE_TESTE}/_count`, 'POST', { query: { term: { id: `enviado-${id}` } } })).count;
    for (const gravou of [false, true]) {
      const visitante = await criarVisitante(banco);
      const [, { id }] = await listarLaudos(banco, visitante);
      let falta = 1; // só a primeira transação falha, no fim, com o laudo já na busca
      const quebrado = {
        ...banco,
        transacao: async (passos) => {
          if (!falta--) return banco.transacao(passos);
          const cair = () => { throw new Error('a ligação caiu no COMMIT'); };
          await banco.transacao(async (cliente) => {
            await passos(cliente);
            assert.equal(await paginas(id), 2);
            if (!gravou) cair();
          });
          cair();
        },
      };
      const r = await responder(new Request(`https://exemplo.test/api/laudos/${id}/situacao`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', cookie: `visitante=${visitante}` }, body: JSON.stringify(aprovar),
      }), { abrirBanco: () => quebrado, indice: INDICE_TESTE });
      assert.equal(r.status, 500);
      assert.equal(await paginas(id), gravou ? 2 : 0);
    }
  });

  test('o laudo de exemplo também entra e abre pela pasta do site', async () => {
    const eu = abrirNavegador(base);
    const [, { id }] = await eu.fila();
    assert.equal((await eu.mudar(id, aprovar)).status, 200);
    const { resultados: [r] } = await eu.buscar('ruído detonações');
    assert.deepEqual([r.id, r.pdf, r.municipio], [`enviado-${id}`, 'pdfs/laudo-ruido.pdf', 'Morro Largo']);
  });
});
