// Regras da análise de um laudo. A API e o site público usam este mesmo arquivo, para os dois agirem igual.
import { TEMAS as ASSUNTOS, TIPOS } from './consulta.js';

// O que a pessoa pode escolher ao aprovar. São as mesmas listas dos filtros da busca.
export { ASSUNTOS, TIPOS };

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

// Confere o pedido e devolve a mudança pronta para gravar. Na aprovação, leva junto o assunto e o tipo.
export function conferirMudanca(atual, pedido) {
  const para = pedido?.para;
  const comentario = typeof pedido?.comentario === 'string' ? pedido.comentario.trim() : '';
  if (!ACOES[atual].some((a) => a.para === para)) {
    throw new MudancaInvalida(`Este laudo está como "${SITUACOES[atual]}" e não pode ir para essa etapa. Atualize a página.`);
  }
  if (para === 'devolvido' && !comentario) throw new MudancaInvalida('Escreva o que precisa ser corrigido antes de devolver.');
  if (comentario.length > 500) throw new MudancaInvalida('O comentário aceita até 500 letras.');
  if (para !== 'aprovado') return { de: atual, para, comentario };
  const { tema, tipo } = pedido;
  if (!ASSUNTOS.includes(tema)) throw new MudancaInvalida('Escolha o assunto do laudo antes de aprovar.');
  if (!TIPOS.includes(tipo)) throw new MudancaInvalida('Escolha o tipo do documento antes de aprovar.');
  return { de: atual, para, comentario, tema, tipo };
}

// Laudos inventados que já começam na fila. O texto das páginas também gera os PDFs, em scripts/gerar-exemplos.js.
export const EXEMPLOS = [
  { titulo: 'Laudo de morcegos da Gruta do Vento', municipio: 'Pedra Alta', pdf: 'pdfs/laudo-morcegos.pdf', paginas: [
    'A equipe visitou a gruta em oito noites e registrou 11 espécies de morcegos.',
    'A entrada da gruta deve ficar livre entre outubro e janeiro, quando os filhotes nascem.'], historico: [
    { de: null, para: 'enviado', comentario: '', em: '2026-12-21T12:10:00.000Z' }] },
  { titulo: 'Laudo de ruído da Pedreira do Morro Largo', municipio: 'Morro Largo', pdf: 'pdfs/laudo-ruido.pdf', paginas: [
    'O ruído foi medido em seis pontos perto da pedreira, durante as detonações de rocha.',
    'Dois pontos passaram do limite. O laudo recomenda uma barreira de terra ao lado da estrada.'], historico: [
    { de: null, para: 'enviado', comentario: '', em: '2026-12-15T13:00:00.000Z' },
    { de: 'enviado', para: 'analise', comentario: '', em: '2026-12-16T11:30:00.000Z' }] },
  { titulo: 'Laudo de orquídeas da Mata das Lontras', municipio: 'Lagoa Funda', pdf: 'pdfs/laudo-orquideas.pdf', paginas: [
    'Foram encontradas 23 espécies de orquídeas nas árvores da mata, quatro delas ameaçadas.',
    'As plantas devem ser levadas para árvores próximas antes do corte da vegetação.'], historico: [
    { de: null, para: 'enviado', comentario: '', em: '2026-12-08T14:20:00.000Z' },
    { de: 'enviado', para: 'analise', comentario: '', em: '2026-12-09T12:00:00.000Z' },
    { de: 'analise', para: 'devolvido', comentario: 'Falta o mapa com os pontos de coleta.', em: '2026-12-11T17:45:00.000Z' }] },
];
