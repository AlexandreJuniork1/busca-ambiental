// Tela da análise: a fila de laudos, o histórico de cada um e os botões da próxima etapa.
import { API_LAUDOS } from './config.js';
import { TIPOS } from './consulta.js';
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

// Com servidor: a API grava no banco SQL. Todo pedido devolve { laudos, envio }.
const comApi = {
  async pedir(caminho = '', opcoes, segundos = 8) {
    const r = await fetch(`${API_LAUDOS}${caminho}`, { ...opcoes, signal: AbortSignal.timeout(segundos * 1000) });
    const corpo = await r.json();
    // O erro da API já vem em uma frase que diz o que fazer.
    if (corpo.erro) throw new MudancaInvalida(corpo.erro);
    if (!r.ok || !corpo.laudos?.length) throw new Error(`A API respondeu ${r.status}`);
    return corpo;
  },
  listar() { return this.pedir(); },
  // Ler o PDF demora mais que os outros pedidos. No computador, a IA pode levar até 90 segundos, e a tela espera um pouco mais.
  enviar(pdf) { return this.pedir('', { method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: pdf }, 95); },
  // Aprovar também põe o laudo na busca, que pode demorar. Se a tela desistisse antes, mostraria erro com o laudo aprovado.
  mudar(laudo, pedido) {
    return this.pedir(`/${laudo.id}/situacao`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...pedido, de: laudo.situacao }),
    }, 35);
  },
};

// Sem servidor: as mudanças ficam só nesta página aberta, e o laudo aprovado não entra na busca.
const semApi = {
  laudos: EXEMPLOS.map((l, i) => ({ ...l, id: i + 1, sugestao: SUGESTOES[i], situacao: l.historico.at(-1).para })),
  async listar() { return { laudos: this.laudos, envio: false }; },
  async mudar(laudo, pedido) {
    const { tema = null, tipo = null, ...mudanca } = conferirMudanca(laudo.situacao, pedido);
    this.laudos = this.laudos.map((l) => (l.id !== laudo.id ? l
      : { ...l, tema, tipo, situacao: mudanca.para, historico: [...l.historico, { ...mudanca, em: new Date().toISOString() }] }));
    return this.listar();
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

// Recebe a função que leva um laudo até a busca. Devolve outra, que espera a fila ficar pronta.
export function prepararAnalise(verNaBusca) {
  const fila = $('#fila');
  const ficha = $('#ficha');
  let dados = comApi;
  let laudos = [];
  let aberto;
  let carregando;
  let gravando = false; // uma mudança está a caminho do servidor

  const selo = (s) => criar('span', { className: `selo ${s}` }, SITUACOES[s]);

  function mostrarFila() {
    const tinhaFoco = fila.contains(document.activeElement);
    fila.replaceChildren(...laudos.map((l) => {
      const b = criar('button', { type: 'button', disabled: gravando, onclick: () => abrir(l.id) }, criar('b', {}, l.titulo), selo(l.situacao));
      b.setAttribute('aria-current', l.id === aberto);
      return criar('li', {}, b);
    }));
    if (tinhaFoco) fila.querySelector('[aria-current=true]').focus({ preventScroll: true });
  }

  function mostrar(foco) {
    const laudo = laudos.find((l) => l.id === aberto) ?? laudos[0];
    aberto = laudo.id;
    mostrarFila();

    const titulo = criar('h3', { tabIndex: -1 }, laudo.titulo);
    const erro = criar('p', { className: 'erro' });
    erro.setAttribute('role', 'alert');
    const andamento = criar('p');
    andamento.setAttribute('role', 'status');
    // O motivo só aparece para quem clica em devolver.
    const comentario = criar('textarea', { id: 'comentario', rows: 2, maxLength: 500 });
    // O assunto já vem marcado quando a sugestão é um só. Sem sugestão, ou em dúvida entre dois, a pessoa precisa escolher.
    const { temas } = laudo.sugestao;
    const sugerido = temas.length === 1 ? temas[0] : undefined;
    const tema = criar('select', { required: true }, ...(sugerido ? [] : [new Option('Escolha o assunto', '')]),
      ...Object.entries(TEMAS).map(([valor, nome]) => new Option(nome, valor, valor === sugerido, valor === sugerido)));
    const tipo = criar('select', {}, ...TIPOS.map((t) => new Option(t)));
    const campos = { comentario, tema, tipo, andamento };
    const botao = (a, nome, onclick) => criar('button', { type: 'button', className: a.para, onclick }, nome);
    const devolver = criar('div', { className: 'devolver', hidden: true },
      criar('label', { htmlFor: 'comentario' }, 'O que falta corrigir?'), comentario,
      criar('div', { className: 'decidir' }, botao({ para: 'devolvido' }, 'Confirmar devolução', () => mudar(laudo, 'devolvido', campos, erro))));
    // O assunto e o tipo só aparecem para quem clica em aprovar.
    const confirmar = criar('div', { className: 'confirmar', hidden: true },
      criar('p', {}, temas.length > 1
        ? `O sistema ficou em dúvida entre ${temas.map((t) => TEMAS[t]).join(' e ')}. Escolha o assunto e confira o tipo.`
        : 'Confira o assunto e o tipo antes de aprovar.'),
      criar('div', { className: 'escolhas' }, criar('label', { className: 'escolha' }, 'Assunto', tema), criar('label', { className: 'escolha' }, 'Tipo de documento', tipo)),
      criar('div', { className: 'decidir' }, botao({ para: 'aprovado' }, 'Confirmar aprovação', () => tema.reportValidity() && mudar(laudo, 'aprovado', campos, erro))));
    // Abre uma das duas partes por vez e leva o foco até ela.
    const mostrarParte = (parte, campo) => {
      devolver.hidden = parte !== devolver;
      confirmar.hidden = parte !== confirmar;
      erro.textContent = '';
      campo.focus();
    };
    const decidir = criar('div', { className: 'decidir' });
    if (laudo.pdf) decidir.append(criar('a', { className: 'abrir', href: laudo.pdf, target: '_blank', rel: 'noopener' }, 'Abrir o PDF'));
    const abrirParte = { devolvido: () => mostrarParte(devolver, comentario), aprovado: () => mostrarParte(confirmar, tema) };
    decidir.append(...ACOES[laudo.situacao].map((a) => botao(a, a.nome, abrirParte[a.para] ?? (() => mudar(laudo, a.para, campos, erro)))));
    // Só o servidor coloca o laudo aprovado na busca.
    const naBusca = laudo.situacao === 'aprovado' && dados === comApi;
    if (naBusca) {
      const ver = botao({ para: 'ver' }, 'Ver na busca', async () => {
        ver.disabled = true;
        erro.textContent = '';
        erro.textContent = await verNaBusca(laudo) ?? '';
        ver.disabled = false;
      });
      decidir.append(ver);
    }
    const falta = laudo.situacao === 'devolvido' ? laudo.historico.at(-1).comentario : '';

    // O leitor de tela lê a orientação junto com o título, que recebe o foco depois de cada mudança.
    titulo.setAttribute('aria-describedby', 'orientacao');
    ficha.replaceChildren(
      titulo,
      criar('section', { className: 'agora' },
        criar('p', { id: 'orientacao' }, naBusca ? 'Este laudo já está na busca.' : ORIENTACOES[laudo.situacao]),
        ...(falta ? [criar('p', {}, criar('b', {}, 'O que falta: '), falta)] : []),
        ...(laudo.pdf ? [] : [criar('p', {}, 'O PDF deste laudo não foi guardado. Envie o arquivo de novo para poder ler.')]),
        decidir, devolver, confirmar, andamento, erro),
      sugestao(laudo.sugestao),
      criar('details', {}, criar('summary', {}, 'Histórico'), criar('ol', { className: 'historico' }, ...laudo.historico.map((h) => criar('li', {},
        criar('b', {}, SITUACOES[h.para]), criar('time', { dateTime: h.em }, quando(h.em)), ...(h.comentario ? [criar('p', {}, h.comentario)] : []))))));
    if (foco === 'ficha') titulo.focus({ preventScroll: true });
    if (foco === 'fila') fila.querySelector('[aria-current=true]').focus({ preventScroll: true });
  }

  function abrir(id) {
    aberto = id;
    mostrar('fila');
    descer();
  }

  // Em tela estreita a ficha fica embaixo da fila: desce até ela para a pessoa ver o que abriu.
  function descer() {
    if (matchMedia('(max-width:1180px)').matches) ficha.scrollIntoView({ block: 'start' });
  }

  async function mudar(laudo, para, { comentario, tema, tipo, andamento }, erro) {
    // Desliga também a fila: se a pessoa abrisse outro laudo agora, a resposta apareceria no lugar errado.
    const travar = (sim) => {
      gravando = sim;
      for (const b of document.querySelectorAll('#ficha .decidir button, #fila button')) b.disabled = sim;
      andamento.textContent = sim ? 'Gravando. Pode levar alguns segundos.' : '';
    };
    travar(true);
    erro.textContent = '';
    try {
      const pedido = para === 'aprovado' ? { para, tema: tema.value, tipo: tipo.value } : { para, comentario: comentario.value };
      ({ laudos } = await dados.mudar(laudo, pedido));
      gravando = false;
      mostrar('ficha');
    } catch (e) {
      // Sem resposta não dá para saber se o servidor gravou.
      erro.textContent = e instanceof MudancaInvalida ? e.message : 'O servidor não respondeu. Atualize a página para ver se a mudança foi gravada.';
      travar(false);
      if (para === 'devolvido') comentario.focus();
      if (para === 'aprovado') tema.focus();
    }
  }

  // Se a primeira leitura falhar, fica no navegador até recarregar. Depois de começar, nunca troca no meio.
  async function carregar() {
    let r;
    try {
      r = await comApi.listar();
    } catch {
      dados = semApi;
      r = await semApi.listar();
    }
    laudos = r.laudos;
    // Só aparece quando o servidor tem o leitor de PDF, que precisa do Python.
    envio.hidden = !r.envio;
    $('#onde-grava').textContent = dados === comApi
      ? 'Cada mudança fica gravada em um banco SQL. Só você vê a sua fila, e ela vale por 2 horas.'
      : 'O servidor da análise não respondeu, então esta tela está rodando no seu navegador. As mudanças somem ao recarregar a página, e o laudo aprovado não entra na busca.';
    mostrar();
  }
  const filaPronta = () => (carregando ??= carregar());

  const envio = $('#envio');
  const arquivo = envio.querySelector('input');
  const aviso = envio.querySelector('[role=status]');
  arquivo.addEventListener('change', async () => {
    const [pdf] = arquivo.files;
    if (!pdf) return;
    arquivo.disabled = true;
    aviso.textContent = 'Lendo o PDF. Costuma ser rápido, mas pode levar mais de um minuto.';
    const fichaDeAntes = ficha.firstChild; // muda quando a pessoa abre outro laudo ou grava uma mudança
    try {
      // Confere aqui também, para não gastar o envio de um arquivo que o servidor vai recusar.
      if (pdf.size > 4_000_000) throw new MudancaInvalida('Este arquivo passa de 4 MB. Escolha um PDF menor.');
      ({ laudos } = await dados.enviar(pdf));
      // Se a pessoa está mexendo em outro laudo, a ficha fica como está, para não apagar o que ela escreveu.
      if (gravando || ficha.firstChild !== fichaDeAntes || ficha.querySelector('.devolver:not([hidden]), .confirmar:not([hidden])')) {
        mostrarFila();
        aviso.textContent = 'Laudo recebido. Ele está no fim da fila.';
      } else {
        aberto = laudos.at(-1).id;
        mostrar('ficha');
        descer();
        aviso.textContent = 'Laudo recebido e colocado na fila.';
      }
    } catch (e) {
      aviso.textContent = e instanceof MudancaInvalida ? e.message : 'O servidor não respondeu. Atualize a página para ver se o laudo entrou na fila, antes de enviar de novo.';
    }
    arquivo.disabled = false;
    arquivo.value = '';
    // Campo desligado perde o foco: devolve, a não ser que a pessoa já esteja em outra parte.
    if (document.activeElement === document.body) arquivo.focus({ preventScroll: true });
  });

  // A fila só é pedida quando esta tela abre, para não criar um visitante a cada visita ao site.
  const seAberta = () => { if (location.hash === '#analisar') filaPronta(); };
  addEventListener('hashchange', seAberta);
  seAberta();
  return filaPronta;
}
