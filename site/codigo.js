// Tela "Ver código": a página vira e mostra, no verso, o código real do projeto com explicação.
const $ = (s) => document.querySelector(s);
const CORES = /(\/\/.*|^-- .*|^ *# .*)|('(?:[^'\\]|\\.)*'|`[^`]*`)|\b(import|export|async|await|function|return|const|let|for|of|if|else|new|try|catch|throw|UPDATE|SET|WHERE|INSERT|INTO|VALUES|SELECT|FROM|JOIN|ON|ORDER|BY|def|with|as|in|raise)\b/g;

function criar(tag, className, texto = '') {
  const e = document.createElement(tag);
  e.className = className;
  e.textContent = texto;
  return e;
}

function bloco({ codigo, linha }) {
  const pre = criar('pre', 'fonte');
  pre.tabIndex = 0;
  pre.style.counterReset = `linha ${linha - 1}`;
  for (const texto of codigo.split('\n')) {
    const l = criar('span', 'linha');
    let fim = 0;
    for (const m of texto.matchAll(CORES)) {
      l.append(texto.slice(fim, m.index), criar('span', m[1] ? 'comentario' : m[2] ? 'texto-fixo' : 'palavra', m[0]));
      fim = m.index + m[0].length;
    }
    l.append(texto.slice(fim), '\n');
    pre.append(l);
  }
  return pre;
}

export function prepararCodigo(ultimaResposta) {
  const tela = $('#codigo');
  const menu = tela.querySelector('nav');
  const parteAberta = tela.querySelector('.parte');
  let partes;

  function mostrar(n) {
    const p = partes[n];
    [...menu.children].forEach((b, i) => b.setAttribute('aria-current', i === n));
    const explica = criar('div', 'explica');
    for (const [titulo, texto] of [['O que faz', p.faz], ['É como se fosse', p.como]]) {
      const item = criar('div', '');
      item.append(criar('h3', '', titulo), criar('p', '', texto));
      explica.append(item);
    }
    // O resumo fica à vista. O código completo só abre para quem quiser ver.
    const completo = criar('details', '');
    completo.append(criar('summary', '', 'Ver o código completo desta parte'), criar('p', 'arquivo', p.arquivo), ...p.blocos.map(bloco));
    parteAberta.replaceChildren(criar('h2', '', p.nome), criar('p', 'com', `Feito com ${p.com}`), explica, criar('p', 'legenda', 'Código resumido'),
      bloco({ codigo: p.resumo, linha: 1 }), completo);
    const r = ultimaResposta();
    if (p.nome === 'A pergunta' && r) {
      const consulta = criar('details', '');
      consulta.append(criar('summary', '', 'Ver a consulta que a sua última busca gerou'), bloco({ codigo: JSON.stringify(r.consulta, null, 2), linha: 1 }));
      completo.before(consulta);
    }
    tela.scrollTop = 0;
  }

  // O navegador fotografa a tela antes e depois; o estilo.css gira uma foto e depois a outra.
  function virar(mudar, volta) {
    if (!document.startViewTransition || matchMedia('(prefers-reduced-motion:reduce)').matches) return mudar();
    document.documentElement.classList.toggle('volta', volta);
    document.startViewTransition(mudar);
  }

  async function abrir(nome) {
    try {
      if (!partes) {
        const r = await fetch('codigo.json');
        if (!r.ok) throw new Error(r.status);
        partes = await r.json();
        menu.append(...partes.map((p, i) => {
          const b = criar('button', '', p.nome);
          b.type = 'button';
          b.addEventListener('click', () => mostrar(i));
          return b;
        }));
      }
      virar(() => { tela.showModal(); mostrar(Math.max(0, partes.findIndex((p) => p.nome === nome))); }, false);
    } catch {
      partes = undefined;
      $('#ver-codigo').textContent = 'Não abriu. Tentar de novo';
    }
  }
  const fechar = () => virar(() => tela.close(), true);

  $('#ver-codigo').addEventListener('click', () => abrir());
  // Cada tecnologia citada no site abre direto a parte dela.
  for (const b of document.querySelectorAll('[data-parte]')) b.addEventListener('click', () => abrir(b.dataset.parte));
  tela.querySelector('.voltar').addEventListener('click', fechar);
  tela.addEventListener('cancel', (e) => { e.preventDefault(); fechar(); }); // tecla Esc
}
