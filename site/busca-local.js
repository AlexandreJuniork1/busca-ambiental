// Busca de demonstração, usada quando não há API. Mesma fórmula de nota do Elasticsearch (BM25) e mesmo
// formato de resposta. shortcut: a raiz das palavras é simplificada, então a nota difere um pouco da API.
import { montarConsulta, ABRE, FECHA } from './consulta.js';

const VAZIAS = new Set('a as o os e em de do da dos das no na nos nas um uma ao aos com por para que se sob sobre'.split(' '));
const semAcento = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const raiz = (palavra) => {
  const p = semAcento(palavra);
  if (p.length > 4 && /[oa]es$/.test(p)) return p.replace(/[oa]es$/, 'ao');
  if (p.length > 4 && /[rz]es$/.test(p)) return p.slice(0, -2);
  return p.length > 3 ? p.replace(/s$/, '') : p;
};
const PALAVRA = /[\p{L}\p{N}]+/gu;
export const termos = (t) => (t.match(PALAVRA) || []).filter((p) => !VAZIAS.has(semAcento(p))).map(raiz);

// Quantas letras é preciso trocar, tirar, pôr ou inverter para uma palavra virar a outra.
export function distancia(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

export function criarBusca(documentos, hoje = new Date().toISOString().slice(0, 10)) {
  const paginas = documentos.flatMap(({ paginas: textos, ...d }) =>
    textos.map((texto, i) => ({ d: { ...d, pagina: i + 1, paginas: textos.length }, texto, t: { titulo: termos(d.titulo), texto: termos(texto) } })));

  // Junta as palavras parecidas com as digitadas. Quanto mais diferente, menor o peso na nota.
  const vocabulario = new Set(paginas.flatMap((p) => [...p.t.titulo, ...p.t.texto]));
  function parecidas(digitadas) {
    const pesos = new Map();
    for (const t of digitadas) {
      const limite = t.length < 4 ? 0 : t.length < 8 ? 1 : 2;
      for (const v of vocabulario) {
        if (v !== t && (!limite || v[0] !== t[0] || Math.abs(v.length - t.length) > limite)) continue;
        const erros = distancia(t, v);
        if (erros <= limite) pesos.set(v, Math.max(pesos.get(v) || 0, 1 - erros / Math.min(t.length, v.length)));
      }
    }
    return pesos;
  }

  const indice = (campo) => {
    const media = paginas.reduce((s, p) => s + p.t[campo].length, 0) / paginas.length;
    const vezes = new Map();
    for (const p of paginas) for (const t of new Set(p.t[campo])) vezes.set(t, (vezes.get(t) || 0) + 1);
    return (p, procurados) => [...procurados].reduce((nota, [t, peso]) => {
      const f = p.t[campo].filter((x) => x === t).length;
      if (!f) return nota;
      const n = vezes.get(t);
      const idf = Math.log(1 + (paginas.length - n + 0.5) / (n + 0.5));
      return nota + (peso * idf * f * 2.2) / (f + 1.2 * (0.25 + (0.75 * p.t[campo].length) / media));
    }, 0);
  };
  const notaTitulo = indice('titulo');
  const notaTexto = indice('texto');

  return (f) => {
    const procurados = parecidas(termos(f.q));
    const passa = ({ d }) =>
      ['tema', 'tipo', 'estudo', 'etapa'].every((c) => !f[c].length || f[c].includes(d[c])) &&
      (!f.municipio || d.municipio === f.municipio) &&
      (!f.de || d.data >= `${f.de}-01-01`) && (!f.ate || d.data <= `${f.ate}-12-31`) &&
      (!f.vigente || (d.validade && d.validade >= hoje));

    const melhores = new Map(); // só a melhor página de cada documento
    for (const p of paginas.filter(passa)) {
      const titulo = 3 * notaTitulo(p, procurados);
      const texto = notaTexto(p, procurados);
      const total = titulo + texto;
      if (f.q && !total) continue;
      if (melhores.has(p.d.id) && melhores.get(p.d.id).nota.total >= total) continue;
      const marcar = (t) => t.replace(PALAVRA, (x) =>
        !VAZIAS.has(semAcento(x)) && procurados.has(raiz(x)) ? ABRE + x + FECHA : x);
      melhores.set(p.d.id, { ...p.d, tituloMarcado: marcar(p.d.titulo), trecho: marcar(p.texto), nota: { titulo, texto, total } });
    }
    const resultados = [...melhores.values()].sort((a, b) =>
      (f.q ? b.nota.total - a.nota.total : 0) || b.data.localeCompare(a.data));
    if (!f.q) for (const r of resultados) r.nota = null;
    return { motor: 'navegador', total: resultados.length, consulta: montarConsulta(f), resultados };
  };
}
