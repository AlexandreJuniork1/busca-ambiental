import { API } from './config.js';
import { FOTOS } from './fotos.js';
import { prepararAnalise } from './analise.js';
import { soltarAves } from './aves.js';
import { prepararCodigo } from './codigo.js';
import { prepararTelas } from './telas.js';
import { prepararTutorial } from './tutorial.js';
import { lerFiltros, FiltroInvalido, ABRE, FECHA } from './consulta.js';

const $ = (id) => document.getElementById(id);
const form = $('busca');
let resposta = null;
let pedido = 0;
const PRIMEIROS = 5;
let todos = false; // mostra a lista inteira, e não só os primeiros

// Cria elemento sem interpretar texto como HTML.
function el(tag, props = {}, ...filhos) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...filhos.filter((x) => x != null));
  return e;
}
const data = (d) => new Date(`${d}T12:00`).toLocaleDateString('pt-BR', { dateStyle: 'long' });

function foto(nome, prioridade) {
  const f = FOTOS[nome];
  const img = el('img', { src: f.arquivo, alt: f.alt, loading: prioridade ? 'eager' : 'lazy' });
  if (f.foco) img.style.objectPosition = f.foco;
  if (!f.animal) return img;
  // tabIndex deixa o balão abrir também com teclado e com toque no celular.
  return el('figure', { className: 'bicho', tabIndex: 0 }, img, balao(f, 'figcaption'));
}

function balao(f, tag) {
  return el(tag, { className: 'balao' }, el('strong', {}, f.animal), el('em', {}, f.especie), f.lugar);
}

// Mostra o trecho com as palavras encontradas marcadas, sem interpretar o texto como HTML.
function trecho(texto, tag = 'p') {
  const p = el(tag);
  // A busca devolve ⟦palavra⟧. Aqui cada marca vira um <mark>.
  for (const parte of texto.split(ABRE)) {
    const [marcado, resto] = parte.includes(FECHA) ? parte.split(FECHA) : [null, parte];
    if (marcado) p.append(el('mark', {}, marcado));
    p.append(resto);
  }
  return p;
}

// Diz em uma frase por que o documento apareceu, com as palavras marcadas pela busca.
function motivo(r) {
  const achadas = (texto) => [...new Set(texto.split(ABRE).slice(1).map((parte) => parte.split(FECHA)[0].toLowerCase()))];
  const lista = new Intl.ListFormat('pt-BR');
  const citar = (palavras) => lista.format(palavras.map((p) => `"${p}"`));
  const titulo = achadas(r.tituloMarcado);
  const texto = achadas(r.trecho).filter((p) => !titulo.includes(p));
  const partes = [titulo.length && `${citar(titulo)} no título`, texto.length && `${citar(texto)} no texto`].filter(Boolean);
  return partes.length ? el('p', { className: 'motivo' }, el('b', {}, 'Apareceu porque'), ` tem ${lista.format(partes)}.`) : null;
}

function resultado(r, i) {
  return el('li', { className: 'resultado' },
    el('div', { className: 'foto' }, foto(r.foto, i < 2)),
    el('div', {},
      // Sem palavra digitada não há "mais parecido": a lista vem por data.
      i === 0 && r.nota ? el('span', { className: 'primeiro' }, 'Mais parecido com a sua busca') : null,
      trecho(r.tituloMarcado, 'h3'),
      el('p', { className: 'dados' }, `${r.tipo}, ${r.municipio}, ${data(r.data)}${r.validade ? `. Vale até ${data(r.validade)}` : ''}`),
      trecho(r.trecho),
      motivo(r),
      el('a', { className: 'abrir', href: `pdfs/${r.id}.pdf#page=${r.pagina}`, target: '_blank', rel: 'noopener' }, `Abrir o PDF na página ${r.pagina}`)));
}

function aviso(texto, botao, acao) {
  $('lista').replaceChildren(el('li', { className: 'aviso' }, el('p', {}, texto), el('button', { type: 'button', onclick: acao }, botao)));
  $('ver-todos').hidden = true;
}

function mostrar() {
  const { total, resultados } = resposta;
  const ordem = total > 1 && !resultados[0].nota ? ', do mais novo para o mais antigo' : '';
  $('conta').textContent = (total === 1 ? '1 documento encontrado' : `${total} documentos encontrados`) + ordem;
  $('motor').textContent = resposta.motor === 'elasticsearch'
    ? 'Esta busca usa a API do projeto com Elasticsearch.'
    : 'Nesta versão pública a busca roda no navegador. O projeto completo usa uma API com Elasticsearch.';
  if (!total) return aviso('Nenhum documento tem essas palavras com esses filtros. Tente um termo mais curto, como "nascente", ou veja todos os documentos.', 'Ver todos os documentos', limpar);
  // Mostra os primeiros e guarda o resto atrás de um botão, para a página ficar curta.
  $('lista').replaceChildren(...resultados.slice(0, todos ? undefined : PRIMEIROS).map(resultado));
  const resto = resultados.length - PRIMEIROS;
  $('ver-todos').hidden = todos || resto <= 0;
  $('ver-todos').textContent = resto === 1 ? 'Ver mais 1 documento' : `Ver mais ${resto} documentos`;
}

// A busca de demonstração só é baixada quando não há API.
let local;
async function consultar(params) {
  if (API) {
    // Projeto completo: pergunta para a API, que consulta o Elasticsearch.
    const r = await fetch(`${API}?${params}`);
    const corpo = await r.json();
    if (!r.ok) throw r.status === 400 ? new FiltroInvalido(corpo.erro) : new Error(corpo.erro);
    return corpo;
  }
  // Site público: não há servidor, então a busca roda no navegador, com a mesma resposta.
  local ??= Promise.all([import('./busca-local.js'), fetch('documentos.json').then((r) => r.json())]).then(([m, docs]) => m.criarBusca(docs));
  return (await local)(lerFiltros(params));
}

async function buscar() {
  const params = new URLSearchParams();
  for (const [nome, valor] of new FormData(form)) {
    if (valor) params.set(nome, params.has(nome) ? `${params.get(nome)},${valor}` : valor);
  }
  // Filtro ligado dentro da parte recolhida aparece no título dela, para ninguém esquecer.
  const ligados = [...form.querySelectorAll('.escolhas select')].filter((s) => s.value).length;
  form.querySelector('.mais > summary').textContent = ligados ? `Mais filtros (${ligados} em uso)` : 'Mais filtros';
  const este = ++pedido;
  try {
    const nova = await consultar(params);
    if (este !== pedido) return; // chegou uma busca mais nova
    resposta = nova;
    todos = false;
    mostrar();
  } catch (erro) {
    if (este !== pedido) return;
    local = undefined;
    $('conta').textContent = 'A busca não funcionou';
    if (erro instanceof FiltroInvalido) aviso(erro.message, 'Limpar filtros', limpar);
    else aviso('Não foi possível buscar os documentos. Confira a conexão e tente de novo.', 'Tentar de novo', buscar);
  }
}

function limpar() {
  for (const c of form.querySelectorAll('input[type=checkbox]')) c.checked = false;
  for (const s of form.querySelectorAll('select')) s.value = '';
  if (resposta?.total === 0) $('q').value = '';
  buscar();
}

function creditos() {
  const itens = Object.values(FOTOS).filter((f) => f.autor).flatMap((f) => [
    `${f.animal ?? f.assunto}: `, el('a', { href: f.link, target: '_blank', rel: 'noopener' }, f.autor), ` (${f.licenca}). `]);
  $('creditos').append('Fotos recortadas para caber na página. ', ...itens, 'Paisagens: Unsplash.');
}

for (const lugar of document.querySelectorAll('[data-foto]')) lugar.prepend(foto(lugar.dataset.foto, !lugar.closest('[hidden]')));
document.querySelector('.tema:has([value=fauna])').append(balao(FOTOS.onca, 'span'));
soltarAves(document.querySelector('.ceu'), (ave) => balao(FOTOS[ave], 'span'));
creditos();
form.addEventListener('submit', (e) => { e.preventDefault(); buscar(); });
form.addEventListener('change', (e) => { if (e.target.id !== 'q') buscar(); });
$('limpar').addEventListener('click', limpar);
$('ver-todos').addEventListener('click', () => {
  todos = true;
  mostrar();
  $('lista').children[PRIMEIROS].querySelector('a').focus();
});
// Da tela Origem direto para os laudos que ela gera.
for (const b of document.querySelectorAll('[data-ver-tema]')) b.addEventListener('click', () => {
  limpar();
  form.q.value = '';
  form.querySelector(`[name=tema][value=${b.dataset.verTema}]`).checked = true;
  buscar();
  // A troca de tela volta ao topo; só depois dela a página desce até os resultados.
  addEventListener('hashchange', () => $('conta').scrollIntoView({ block: 'start' }), { once: true });
  location.hash = 'buscar';
});
prepararTelas();
prepararTutorial(form, buscar);
prepararCodigo(() => resposta);
prepararAnalise();
buscar();
