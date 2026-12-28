// As mesmas perguntas valem para os dois motores: o Elasticsearch e a demonstração do navegador.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gerarCodigo } from '../scripts/gerar-codigo.js';
import { documentos } from '../scripts/documentos.js';
import { lerFiltros, montarConsulta, FiltroInvalido, ABRE } from '../site/consulta.js';
import { criarBusca } from '../site/busca-local.js';
import { ENDERECO, indexar, buscar } from '../api/elastic.js';
import { criarServidor } from '../api/servidor.js';

const f = (texto) => lerFiltros(new URLSearchParams(texto));
const INDICE_TESTE = 'paginas-teste';
const elasticLigado = await fetch(ENDERECO, { signal: AbortSignal.timeout(3000) }).then((r) => r.ok, () => false);
const pular = elasticLigado ? false : 'Elasticsearch desligado: rode "docker compose up -d"';

// Recebe um motor de busca e confere se ele responde certo.
function mesmasPerguntas(motor) {
  const primeiro = async (q) => (await motor(f(q))).resultados[0]?.id;

  test('o documento certo vem primeiro', async () => {
    assert.equal(await primeiro('q=aves em área de nascente'), 'laudo-aves-sereno');
    assert.equal(await primeiro('q=onça-pintada'), 'laudo-mamiferos-lontras');
    assert.equal(await primeiro('q=ravinas'), 'laudo-erosao-morro');
    assert.equal(await primeiro('q=licença da pedreira'), 'licenca-pedreira');
  });
  test('aceita busca sem acento e no singular', async () => {
    assert.equal(await primeiro('q=ave em area de nascente'), 'laudo-aves-sereno');
    assert.equal(await primeiro('q=onca pintada'), 'laudo-mamiferos-lontras');
  });
  test('aceita erro de digitação', async () => {
    assert.equal(await primeiro('q=aves na nacente'), 'laudo-aves-sereno'); // faltou uma letra
    assert.equal(await primeiro('q=onça pimtada'), 'laudo-mamiferos-lontras'); // letra trocada
    assert.equal(await primeiro('q=pedriera'), await primeiro('q=pedreira')); // letras invertidas
    assert.equal((await motor(f('q=ravimas'))).resultados[0].pagina, 2);
  });
  test('palavra certa não traz palavra parecida na frente', async () => {
    const { resultados } = await motor(f('q=peixes'));
    assert.equal(resultados[0].id, 'laudo-peixes-corrego');
  });
  test('aponta a página do trecho e marca o termo', async () => {
    const { resultados: [r] } = await motor(f('q=ravinas'));
    assert.equal(r.pagina, 2);
    assert.ok(r.trecho.includes(`${ABRE}ravinas`));
  });

  test('marca no título as palavras que fizeram o documento aparecer', async () => {
    const { resultados: [r] } = await motor(f('q=aves na nacente')); // com erro de digitação
    assert.equal(r.tituloMarcado, r.titulo.replace('aves', `${ABRE}aves⟧`).replace('Nascente', `${ABRE}Nascente⟧`));
    const { resultados: [todos] } = await motor(f(''));
    assert.equal(todos.tituloMarcado, todos.titulo);
  });
  test('a nota total é a soma do título e do texto, em ordem decrescente', async () => {
    const { resultados } = await motor(f('q=aves em área de nascente'));
    for (const { nota } of resultados) assert.ok(Math.abs(nota.titulo + nota.texto - nota.total) < 0.01);
    const notas = resultados.map((r) => r.nota.total);
    assert.deepEqual(notas, notas.toSorted((a, b) => b - a));
  });
  test('cada documento aparece uma vez e o total confere', async () => {
    const r = await motor(f(''));
    assert.equal(r.total, documentos.length);
    assert.equal(new Set(r.resultados.map((x) => x.id)).size, documentos.length);
  });
  test('filtros combinados devolvem só o que bate', async () => {
    const ids = async (q) => (await motor(f(q))).resultados.map((r) => r.id).sort();
    const espera = (regra) => documentos.filter(regra).map((d) => d.id).sort();
    assert.deepEqual(await ids('tipo=Licença&de=2025&ate=2026'), espera((d) => d.tipo === 'Licença' && d.data >= '2025'));
    assert.deepEqual(await ids('tema=agua&etapa=LO'), espera((d) => d.tema === 'agua' && d.etapa === 'LO'));
    assert.deepEqual(await ids('estudo=EIA&municipio=Vale do Sereno'), espera((d) => d.estudo === 'EIA' && d.municipio === 'Vale do Sereno'));
  });
  test('licenças vigentes deixam de fora as vencidas e os laudos', async () => {
    const hoje = new Date().toISOString().slice(0, 10);
    const { resultados } = await motor(f('vigente=1'));
    assert.ok(resultados.length > 0);
    assert.ok(resultados.every((r) => r.validade >= hoje));
    assert.ok(!resultados.some((r) => r.id === 'licenca-captacao-vereda'));
  });
  test('busca sem resultado devolve lista vazia', async () => {
    const r = await motor(f('q=submarino'));
    assert.equal(r.total, 0);
    assert.deepEqual(r.resultados, []);
  });
}

describe('regras da busca', () => {
  test('a tela "Ver código" mostra o código atual', () => {
    const publicado = JSON.parse(readFileSync(new URL('../site/codigo.json', import.meta.url), 'utf8'));
    assert.deepEqual(publicado, gerarCodigo(), 'rode "npm run codigo"');
  });
  test('recusa filtro inválido', () => {
    for (const q of ['tipo=Outro', 'tema=ar', 'de=20', 'de=2026&ate=2024', `q=${'a'.repeat(201)}`]) {
      assert.throws(() => f(q), FiltroInvalido, q);
    }
  });
  test('o título vale três vezes mais', () => {
    assert.equal(montarConsulta(f('q=aves')).bool.should[0].dis_max.boost, 3);
  });
});

describe('demonstração no navegador', () => {
  const busca = criarBusca(documentos);
  mesmasPerguntas(async (filtros) => busca(filtros));
});

describe('Elasticsearch', { skip: pular }, () => {
  before(() => indexar(documentos, INDICE_TESTE));
  after(() => fetch(`${ENDERECO}/${INDICE_TESTE}`, { method: 'DELETE' }));
  mesmasPerguntas((filtros) => buscar(filtros, INDICE_TESTE));
});

describe('API', { skip: pular }, () => {
  let servidor, base;
  before(async () => {
    await indexar(documentos, 'paginas-teste-api');
    servidor = criarServidor('paginas-teste-api');
    await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
    base = `http://127.0.0.1:${servidor.address().port}`;
  });
  after(async () => {
    servidor.close();
    await fetch(`${ENDERECO}/paginas-teste-api`, { method: 'DELETE' });
  });
  test('responde a busca em JSON', async () => {
    const r = await fetch(`${base}/api/busca?q=aves`);
    assert.equal(r.status, 200);
    assert.equal((await r.json()).motor, 'elasticsearch');
  });
  test('explica o filtro errado com código 400', async () => {
    const r = await fetch(`${base}/api/busca?tipo=Outro`);
    assert.equal(r.status, 400);
    assert.match((await r.json()).erro, /Use: Laudo/);
  });
  test('não entrega arquivo de fora do site', async () => {
    assert.equal((await fetch(`${base}/..%2fpackage.json`)).status, 404);
    assert.equal((await fetch(`${base}/api/outra`)).status, 404);
  });
  test('avisa com código 503 quando o índice não existe', async () => {
    const quebrado = criarServidor('nao-existe');
    await new Promise((ok) => quebrado.listen(0, '127.0.0.1', ok));
    const r = await fetch(`http://127.0.0.1:${quebrado.address().port}/api/busca?q=aves`);
    quebrado.close();
    assert.equal(r.status, 503);
  });
});
