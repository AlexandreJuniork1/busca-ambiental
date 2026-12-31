// Tutorial que usa o próprio site: em cada passo ele faz a ação, destaca a parte da tela e explica.
const $ = (s) => document.querySelector(s);
const calmo = matchMedia('(prefers-reduced-motion:reduce)');
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Cada passo monta a tela inteira de que precisa, para "Voltar" funcionar em qualquer ordem.
const BUSCA = [
  { alvo: '.campo', q: 'onca pintada', digita: true, titulo: 'Digite o que procura', texto: 'O site está buscando "onca pintada". Funciona com ou sem acento.' },
  { alvo: '.resultado', q: 'onca pintada', titulo: 'O mais parecido vem primeiro', texto: 'Cada resultado é um documento. As palavras encontradas ficam marcadas, para você ler só o que interessa.' },
  { alvo: '.resultado .motivo', q: 'onca pintada', titulo: 'Veja por que ele apareceu', texto: 'Esta frase diz quais palavras da sua busca estão no documento, e onde.' },
  { alvo: '.resultado .abrir', q: 'onca pintada', titulo: 'Abra na página certa', texto: 'Este botão abre o PDF direto na página em que o trecho está.' },
  { alvo: '.resultado .foto', q: 'onca pintada', balao: true, titulo: 'Conheça o animal', texto: 'Passe o mouse ou toque na foto. O balão mostra o nome, a espécie e o lugar.' },
  { alvo: '.filtros', q: 'nascente', tipo: 'Licença', titulo: 'Filtre a lista', texto: 'O site buscou "nascente" e deixou só as licenças. Não conhece uma sigla? Abra "Mais filtros": lá tem a explicação.' },
];
const ANALISE = [
  { alvo: '#fila', laudo: true, titulo: 'Escolha um laudo', texto: 'Clique em um laudo para abrir. A etiqueta mostra em que etapa ele está.' },
  { alvo: '.agora', laudo: true, titulo: 'Leia e decida', texto: 'Em um laudo "Em análise", abra o PDF e leia. Está tudo certo? Aprove e confirme o assunto e o tipo.' },
  { alvo: '.agora', laudo: true, comenta: 'Falta o mapa dos pontos de medição.', titulo: 'Falta algo? Devolva', texto: 'Clique em devolver e escreva o que falta. O tutorial não confirma: quem decide é você.' },
  { alvo: '.sugestao', laudo: true, abre: true, titulo: 'A IA dá só um palpite', texto: 'Ela sugere o assunto e mostra laudos parecidos. Pode errar e nunca aprova nada.' },
];

export function prepararTutorial(form, buscar, filaPronta) {
  const painel = $('#tutorial');
  const foco = $('#foco');
  const [voltar, avancar, fechar] = ['voltar', 'avancar', 'fechar'].map((n) => painel.querySelector(`[data-acao=${n}]`));
  let passos = BUSCA;
  let atual = -1;
  let vez = 0; // muda a cada passo, para uma ação antiga não continuar por cima da nova
  let antes = [];
  let botao; // o botão que abriu o tutorial

  function preencher({ q, tipo }) {
    for (const c of form.querySelectorAll('input[type=checkbox]')) c.checked = c.value === tipo;
    for (const s of form.querySelectorAll('select')) s.value = '';
    form.q.value = q;
  }

  function destacar() {
    const alvo = atual >= 0 && $(passos[atual].alvo);
    foco.hidden = !alvo;
    if (!alvo) return;
    const r = alvo.getBoundingClientRect();
    Object.assign(foco.style, { left: `${r.left - 8}px`, top: `${r.top - 8}px`, width: `${r.width + 16}px`, height: `${r.height + 16}px` });
  }

  // Deixa o alvo na parte livre da tela, acima do painel.
  function rolar(alvo) {
    const r = alvo.getBoundingClientRect();
    const livre = innerHeight - painel.offsetHeight - 40;
    const folga = Math.max(24, (livre - r.height) / 2);
    scrollTo({ top: scrollY + r.top - folga, behavior: calmo.matches ? 'auto' : 'smooth' });
  }

  async function ir(n) {
    const minha = ++vez;
    const passo = passos[n];
    atual = n;
    painel.hidden = false;
    painel.querySelector('h2').textContent = passo.titulo;
    painel.querySelector('p').textContent = passo.texto;
    painel.querySelector('small').textContent = `Passo ${n + 1} de ${passos.length}`;
    voltar.hidden = n === 0;
    avancar.textContent = n === passos.length - 1 ? 'Concluir' : 'Próximo';
    avancar.focus({ preventScroll: true });

    if (passo.q) preencher(passo);
    if (passo.digita) {
      rolar($(passo.alvo));
      destacar();
      if (!calmo.matches) {
        form.q.value = '';
        await espera(500);
        for (const letra of passo.q) {
          if (minha !== vez) return;
          form.q.value += letra;
          await espera(90);
        }
      }
    }
    if (minha !== vez) return;
    if (passo.q) await buscar();
    if (minha !== vez) return;
    if (passo.laudo) {
      await filaPronta(); // a fila pode ainda estar chegando do servidor
      if (minha !== vez) return;
      const emAnalise = $('#fila button:has(.selo.analise)');
      emAnalise?.click(); // abre a ficha de novo, sem mudar nada no laudo
      // Só um laudo em análise pode ser devolvido. A fila do servidor pode não ter nenhum.
      if (passo.comenta && emAnalise) {
        $('.devolver').hidden = false;
        $('#comentario').value = passo.comenta;
      }
      if (passo.abre && $('.sugestao')) $('.sugestao').open = true;
      avancar.focus({ preventScroll: true });
    }
    const alvo = $(passo.alvo);
    if (!alvo) return destacar(); // a busca falhou ou não há laudo em análise: segue só com o texto
    if (passo.balao) alvo.querySelector('.bicho')?.classList.add('aberto');
    rolar(alvo);
    destacar();
  }

  function sair() {
    vez++;
    if (passos[atual].laudo) $('#fila [aria-current=true]')?.click(); // fecha o que o tutorial abriu na ficha
    const inicio = botao;
    atual = -1;
    painel.hidden = true;
    destacar();
    // Devolve a busca e os filtros que a pessoa tinha antes. O tutorial da análise não mexe neles.
    if (passos === BUSCA) {
      for (const [campo, valor] of antes) campo[campo.type === 'checkbox' ? 'checked' : 'value'] = valor;
      buscar();
    }
    // Volta para o botão em que o tutorial começou.
    inicio.scrollIntoView({ block: 'center', behavior: calmo.matches ? 'auto' : 'smooth' });
    inicio.focus({ preventScroll: true });
  }

  function comecar(e, roteiro) {
    if (atual >= 0) return;
    botao = e.currentTarget;
    antes = [...form.querySelectorAll('input, select')].map((c) => [c, c.type === 'checkbox' ? c.checked : c.value]);
    passos = roteiro;
    ir(0);
  }
  $('#como').addEventListener('click', (e) => comecar(e, BUSCA));
  $('#como-analise').addEventListener('click', (e) => comecar(e, ANALISE));
  voltar.addEventListener('click', () => ir(atual - 1));
  avancar.addEventListener('click', () => (atual === passos.length - 1 ? sair() : ir(atual + 1)));
  fechar.addEventListener('click', sair);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && atual >= 0) sair(); });
  addEventListener('scroll', destacar, { passive: true });
  addEventListener('resize', destacar);
  addEventListener('hashchange', () => { if (atual >= 0) sair(); }); // trocou de tela no meio do tutorial
}
