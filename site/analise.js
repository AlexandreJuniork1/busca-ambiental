// Tela da análise: a fila de laudos, o histórico de cada um e os botões da próxima etapa.
import { API } from './config.js';
import { SUGESTOES } from './sugestoes.js';
import { SITUACOES, ACOES, ORIENTACOES, EXEMPLOS, MudancaInvalida, conferirMudanca } from './fluxo.js';

const TEMAS = { fauna: 'Fauna', vegetacao: 'Vegetação', agua: 'Água', solo: 'Solo' };
const $ = (s) => document.querySelector(s);
const quando = (d) => new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

function criar(tag, props = {}, ...filhos) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...filhos);
  return e;
}

// Projeto completo: a API grava no banco SQL.
const comApi = {
  async pedir(caminho = '', opcoes) {
    const r = await fetch(`/api/laudos${caminho}`, opcoes);
    const corpo = await r.json();
    if (!r.ok) throw r.status < 500 ? new MudancaInvalida(corpo.erro) : new Error(corpo.erro);
    return corpo;
  },
  listar() { return this.pedir(); },
  enviar(pdf) { return this.pedir('', { method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: pdf }); },
  mudar(laudo, pedido) {
    return this.pedir(`/${laudo.id}/situacao`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...pedido, de: laudo.situacao }),
    });
  },
};

// Site público: não há servidor, então as mudanças ficam só nesta página aberta.
const semApi = {
  laudos: EXEMPLOS.map((l, i) => ({ ...l, id: i + 1, sugestao: SUGESTOES[i], situacao: l.historico.at(-1).para })),
  async listar() { return this.laudos; },
  async mudar(laudo, pedido) {
    const mudanca = conferirMudanca(laudo.situacao, pedido);
    this.laudos = this.laudos.map((l) => (l.id !== laudo.id ? l
      : { ...l, situacao: mudanca.para, historico: [...l.historico, { ...mudanca, em: new Date().toISOString() }] }));
    return this.laudos;
  },
};

// A IA só sugere: a pessoa lê, confere e decide. Quando ela falha, a tela diz de onde veio o palpite.
const PALPITES = {
  provavel: 'A IA e a contagem de palavras concordam.',
  duvida: 'O sistema ficou em dúvida entre dois assuntos.',
  palavras: 'A IA não respondeu. Este palpite veio só da contagem de palavras.',
  nenhum: 'O texto não fala de fauna, vegetação, água nem solo. Confira se é o arquivo certo.',
};
function sugestao({ certeza, temas, parecidos, ia }) {
  return criar('details', { className: 'sugestao' },
    criar('summary', {}, ia ? 'Sugestão da IA' : 'Sugestão sem a IA'),
    criar('p', {}, 'Assunto: ', criar('b', {}, temas.map((t) => TEMAS[t]).join(' ou ') || 'não identificado')),
    criar('p', {}, PALPITES[certeza]),
    ...(parecidos.length ? [criar('p', {}, 'Laudos parecidos:'),
      criar('ul', {}, ...parecidos.map((p) => criar('li', {}, criar('a', { href: `pdfs/${p.id}.pdf`, target: '_blank', rel: 'noopener' }, p.titulo))))] : []),
    criar('small', {}, 'O sistema pode errar. Quem decide é a pessoa.'));
}

export async function prepararAnalise() {
  const fila = $('#fila');
  const ficha = $('#ficha');
  const dados = API ? comApi : semApi;
  let laudos = [];
  let aberto;

  const selo = (s) => criar('span', { className: `selo ${s}` }, SITUACOES[s]);

  function mostrar(foco) {
    const laudo = laudos.find((l) => l.id === aberto) ?? laudos[0];
    aberto = laudo.id;
    fila.replaceChildren(...laudos.map((l) => {
      const b = criar('button', { type: 'button', onclick: () => abrir(l.id) }, criar('b', {}, l.titulo), selo(l.situacao));
      b.setAttribute('aria-current', l.id === aberto);
      return criar('li', {}, b);
    }));

    const titulo = criar('h3', { tabIndex: -1 }, laudo.titulo);
    const erro = criar('p', { className: 'erro' });
    erro.setAttribute('role', 'alert');
    // O motivo só aparece para quem clica em devolver.
    const comentario = criar('textarea', { id: 'comentario', rows: 2, maxLength: 500 });
    const botao = (a, nome, onclick) => criar('button', { type: 'button', className: a.para, onclick }, nome);
    const devolver = criar('div', { className: 'devolver', hidden: true },
      criar('label', { htmlFor: 'comentario' }, 'O que falta corrigir?'), comentario,
      criar('div', { className: 'decidir' }, botao({ para: 'devolvido' }, 'Confirmar devolução', () => mudar(laudo, 'devolvido', comentario, erro))));
    const decidir = criar('div', { className: 'decidir' });
    if (laudo.pdf) decidir.append(criar('a', { className: 'abrir', href: laudo.pdf, target: '_blank', rel: 'noopener' }, 'Abrir o PDF'));
    decidir.append(...ACOES[laudo.situacao].map((a) => botao(a, a.nome, a.para === 'devolvido'
      ? () => { devolver.hidden = false; comentario.focus(); }
      : () => mudar(laudo, a.para, comentario, erro))));
    const falta = laudo.situacao === 'devolvido' ? laudo.historico.at(-1).comentario : '';

    ficha.replaceChildren(
      titulo,
      criar('section', { className: 'agora' },
        criar('p', {}, ORIENTACOES[laudo.situacao]),
        ...(falta ? [criar('p', {}, criar('b', {}, 'O que falta: '), falta)] : []),
        ...(laudo.pdf ? [] : [criar('p', {}, 'O PDF deste laudo não foi guardado. Envie o arquivo de novo para poder ler.')]),
        decidir, devolver, erro),
      sugestao(laudo.sugestao),
      criar('details', {}, criar('summary', {}, 'Histórico'), criar('ol', { className: 'historico' }, ...laudo.historico.map((h) => criar('li', {},
        criar('b', {}, SITUACOES[h.para]), criar('time', { dateTime: h.em }, quando(h.em)), ...(h.comentario ? [criar('p', {}, h.comentario)] : []))))));
    if (foco === 'ficha') titulo.focus({ preventScroll: true });
    if (foco === 'fila') fila.querySelector('[aria-current=true]').focus({ preventScroll: true });
  }

  function abrir(id) {
    aberto = id;
    mostrar('fila');
    // Em tela estreita a ficha fica embaixo da fila: desce até ela para a pessoa ver o que abriu.
    if (matchMedia('(max-width:1180px)').matches) ficha.scrollIntoView({ block: 'start' });
  }

  async function mudar(laudo, para, comentario, erro) {
    const botoes = ficha.querySelectorAll('.decidir button');
    for (const b of botoes) b.disabled = true;
    try {
      laudos = await dados.mudar(laudo, { para, comentario: comentario.value });
      mostrar('ficha');
    } catch (e) {
      erro.textContent = e instanceof MudancaInvalida ? e.message : 'Não foi possível gravar. Confira a conexão e tente de novo.';
      for (const b of botoes) b.disabled = false;
      if (para === 'devolvido') comentario.focus();
    }
  }

  async function carregar() {
    try {
      laudos = await dados.listar();
      mostrar();
    } catch {
      fila.replaceChildren();
      ficha.replaceChildren(criar('p', {}, 'Não foi possível abrir a fila de laudos.'),
        criar('div', { className: 'decidir' }, criar('button', { type: 'button', onclick: carregar }, 'Tentar de novo')));
    }
  }

  $('#onde-grava').textContent = API
    ? 'Cada mudança fica gravada em um banco SQL.'
    : 'Nesta versão pública as mudanças somem ao recarregar a página. O projeto completo grava em um banco SQL.';
  // Só o projeto completo recebe PDF: ler o arquivo precisa do Python.
  const envio = $('#envio');
  envio.hidden = !API;
  const arquivo = envio.querySelector('input');
  const aviso = envio.querySelector('[role=status]');
  arquivo.addEventListener('change', async () => {
    const [pdf] = arquivo.files;
    if (!pdf) return;
    arquivo.disabled = true;
    aviso.textContent = 'Lendo o PDF. Pode levar até um minuto.';
    try {
      laudos = await dados.enviar(pdf);
      aberto = laudos.at(-1).id;
      mostrar('ficha');
      aviso.textContent = 'Laudo recebido e colocado na fila.';
    } catch (e) {
      aviso.textContent = e instanceof MudancaInvalida ? e.message : 'Não foi possível ler o PDF. Tente de novo.';
    }
    arquivo.disabled = false;
    arquivo.value = '';
  });
  await carregar();
}
