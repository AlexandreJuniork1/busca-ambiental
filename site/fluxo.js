// Regras da análise de um laudo. A API e o site público usam este mesmo arquivo, para os dois agirem igual.
export const SITUACOES = { enviado: 'Enviado', analise: 'Em análise', devolvido: 'Devolvido', aprovado: 'Aprovado' };

// O que a pessoa precisa fazer em cada situação. Aparece na ficha do laudo.
export const ORIENTACOES = {
  enviado: 'Este laudo é novo. Clique em "Começar a análise" para cuidar dele.',
  analise: 'Leia o PDF. Está tudo certo? Aprove. Falta algo? Devolva.',
  devolvido: 'Quem fez o laudo precisa corrigir e enviar de novo.',
  aprovado: 'Nada a fazer. Este laudo já foi aprovado.',
};

// De cada situação só dá para ir para as listadas aqui. Ninguém aprova sem analisar.
export const ACOES = {
  enviado: [{ para: 'analise', nome: 'Começar a análise' }],
  analise: [{ para: 'aprovado', nome: 'Aprovar' }, { para: 'devolvido', nome: 'Devolver para correção' }],
  devolvido: [{ para: 'enviado', nome: 'Enviar corrigido' }],
  aprovado: [],
};

export class MudancaInvalida extends Error {}

// Confere o pedido e devolve a mudança pronta para gravar.
export function conferirMudanca(atual, pedido) {
  const para = pedido?.para;
  const comentario = typeof pedido?.comentario === 'string' ? pedido.comentario.trim() : '';
  if (!ACOES[atual].some((a) => a.para === para)) {
    throw new MudancaInvalida(`Este laudo está como "${SITUACOES[atual]}" e não pode ir para essa etapa. Atualize a página.`);
  }
  if (para === 'devolvido' && !comentario) throw new MudancaInvalida('Escreva o que precisa ser corrigido antes de devolver.');
  if (comentario.length > 500) throw new MudancaInvalida('O comentário aceita até 500 letras.');
  return { de: atual, para, comentario };
}

// Laudos inventados que já começam na fila.
export const EXEMPLOS = [
  { titulo: 'Laudo de morcegos da Gruta do Vento', municipio: 'Pedra Alta', pdf: 'pdfs/laudo-morcegos.pdf', historico: [
    { de: null, para: 'enviado', comentario: '', em: '2026-12-21T12:10:00.000Z' }] },
  { titulo: 'Laudo de ruído da Pedreira do Morro Largo', municipio: 'Morro Largo', pdf: 'pdfs/laudo-ruido.pdf', historico: [
    { de: null, para: 'enviado', comentario: '', em: '2026-12-15T13:00:00.000Z' },
    { de: 'enviado', para: 'analise', comentario: '', em: '2026-12-16T11:30:00.000Z' }] },
  { titulo: 'Laudo de orquídeas da Mata das Lontras', municipio: 'Lagoa Funda', pdf: 'pdfs/laudo-orquideas.pdf', historico: [
    { de: null, para: 'enviado', comentario: '', em: '2026-12-08T14:20:00.000Z' },
    { de: 'enviado', para: 'analise', comentario: '', em: '2026-12-09T12:00:00.000Z' },
    { de: 'analise', para: 'devolvido', comentario: 'Falta o mapa com os pontos de coleta.', em: '2026-12-11T17:45:00.000Z' }] },
];
