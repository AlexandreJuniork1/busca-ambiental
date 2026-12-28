// As telas do site. O endereço guarda qual está aberta: #buscar, #origem, #analisar ou #feito.
const telas = [...document.querySelectorAll('[data-tela]')];
const links = [...document.querySelectorAll('.menu a')];

export function abrirTela(nome) {
  const existe = telas.some((t) => t.dataset.tela === nome);
  const atual = existe ? nome : 'buscar';
  for (const t of telas) t.hidden = t.dataset.tela !== atual;
  for (const a of links) {
    if (a.hash === `#${atual}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}

export function prepararTelas() {
  const ler = () => abrirTela(location.hash.slice(1));
  addEventListener('hashchange', () => { ler(); scrollTo(0, 0); });
  ler();
}
