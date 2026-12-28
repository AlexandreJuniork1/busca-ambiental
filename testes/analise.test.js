// Regras da análise e gravação no banco SQL. Não precisa do Elasticsearch.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco, listarLaudos, mudarSituacao } from '../api/banco.js';
import { criarServidor } from '../api/servidor.js';

test('segue o caminho enviado, em análise, aprovado e guarda o histórico', () => {
  const banco = abrirBanco();
  mudarSituacao(banco, 1, { de: 'enviado', para: 'analise' });
  mudarSituacao(banco, 1, { de: 'analise', para: 'aprovado', comentario: ' Tudo certo ' });
  const [laudo] = listarLaudos(banco);
  assert.equal(laudo.situacao, 'aprovado');
  assert.deepEqual(laudo.historico.map((h) => h.para), ['enviado', 'analise', 'aprovado']);
  assert.equal(laudo.historico.at(-1).comentario, 'Tudo certo');
});

test('recusa pular etapa, devolver sem motivo e mexer no que já mudou, sem gravar nada', () => {
  const banco = abrirBanco();
  const antes = listarLaudos(banco);
  assert.throws(() => mudarSituacao(banco, 1, { de: 'enviado', para: 'aprovado' }), /não pode ir/);
  assert.throws(() => mudarSituacao(banco, 2, { de: 'analise', para: 'devolvido', comentario: '  ' }), /Escreva o que precisa/);
  assert.throws(() => mudarSituacao(banco, 2, { de: 'enviado', para: 'analise' }), /Outra pessoa/);
  assert.throws(() => mudarSituacao(banco, 1, null), /Outra pessoa/);
  assert.equal(mudarSituacao(banco, 99, { de: 'enviado', para: 'analise' }), false);
  assert.deepEqual(listarLaudos(banco), antes);
});

test('se o histórico falhar, a situação também não muda', () => {
  const banco = abrirBanco();
  assert.throws(() => mudarSituacao(banco, 1, { de: 'enviado', para: 'analise' }, null), /NOT NULL/);
  assert.equal(listarLaudos(banco)[0].situacao, 'enviado');
});

let servidor, base;
before(async () => {
  // No lugar do Python, uma leitura de mentira: aqui o teste é da API.
  servidor = criarServidor('sem-indice', undefined, async (pdf) => (pdf.includes('ruim') ? { erro: 'Sem texto.' } : { titulo: 'Laudo novo', sugestao: { temas: [] } }));
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${servidor.address().port}/api/laudos`;
});
after(() => servidor.close());
const postar = (caminho, corpo, tipo = 'application/json') =>
  fetch(base + caminho, { method: 'POST', headers: { 'Content-Type': tipo }, body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo) });

test('a API muda a situação e devolve a fila atualizada', async () => {
  const r = await postar('/1/situacao', { de: 'enviado', para: 'analise' });
  assert.equal(r.status, 200);
  assert.equal((await r.json())[0].situacao, 'analise');
  assert.equal((await (await fetch(base)).json())[0].historico.length, 2);
});

test('a API recebe um PDF e recusa o que não é', async () => {
  const r = await postar('', '%PDF-1.7 ok', 'application/pdf');
  assert.equal(r.status, 201);
  const novo = (await r.json()).at(-1);
  assert.deepEqual([novo.titulo, novo.situacao, novo.sugestao], ['Laudo novo', 'enviado', { temas: [] }]);
  const pdf = await fetch(new URL(novo.pdf, base));
  assert.equal(pdf.headers.get('content-type'), 'application/pdf');
  assert.equal(await pdf.text(), '%PDF-1.7 ok'); // volta igual ao que foi enviado
  assert.equal((await fetch(`${base}/1/pdf`)).status, 404);
  assert.equal((await postar('', 'texto', 'application/pdf')).status, 400);
  assert.equal((await postar('', '%PDF-1.7 ruim', 'application/pdf')).status, 400);
  assert.equal((await postar('', '%PDF-1.7', 'text/plain')).status, 415);
  assert.equal((await postar('', `%PDF-${'x'.repeat(5_000_001)}`, 'application/pdf')).status, 413);
});

test('a API recusa pedido errado com o código certo', async () => {
  assert.equal((await postar('/2/situacao', { de: 'analise', para: 'enviado' })).status, 409);
  assert.equal((await postar('/99/situacao', { de: 'enviado', para: 'analise' })).status, 404);
  assert.equal((await postar('/2/situacao', '{quebrado')).status, 400);
  assert.equal((await postar('/2/situacao', { de: 'analise', para: 'aprovado' }, 'text/plain')).status, 415);
  assert.equal((await postar('/2/situacao', { comentario: 'x'.repeat(20_000) })).status, 413);
  assert.equal((await fetch(base, { method: 'DELETE' })).status, 405);
});
