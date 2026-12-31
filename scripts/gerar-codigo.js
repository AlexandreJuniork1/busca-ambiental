// Monta a tela "Ver código": um resumo que qualquer pessoa entende e, escondido, o código real.
// O código real é copiado dos arquivos do projeto, para nunca ficar antigo.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const PARTES = [
  { nome: 'A tela', com: 'JavaScript', arquivo: 'site/app.js', funcoes: ['async function consultar', 'function trecho'],
    faz: 'Pega a palavra que você digitou e mostra o que foi encontrado.',
    como: 'É o balcão de uma biblioteca: você faz o pedido e recebe os livros.',
    resumo: `// Pega a palavra que a pessoa digitou
const palavra = campo.value;

// Pergunta: "quais documentos falam disso?"
const documentos = await perguntar(palavra);

// Mostra a resposta na tela
mostrar(documentos);` },
  { nome: 'O atendente', com: 'Node.js', arquivo: 'api/busca.js', funcoes: ['export async function responderBusca'],
    faz: 'Recebe o pedido da tela, confere se está certo e devolve a resposta. O nome técnico é API.',
    como: 'É o atendente do balcão: ouve o pedido, vai buscar e volta com a resposta.',
    resumo: `// Confere se o pedido está certo
const pedido = conferir(oQueChegou);

// Vai buscar os documentos
const documentos = await buscar(pedido);

// Entrega a resposta para a tela
responder(documentos);` },
  { nome: 'A pergunta', com: 'JavaScript e Elasticsearch ou OpenSearch', arquivo: 'site/consulta.js', funcoes: ['export function montarConsulta'],
    faz: 'Diz ao sistema onde procurar e o que vale mais.',
    como: 'É como procurar uma receita: se o nome está na capa do livro, é quase certeza que é ele.',
    resumo: `procurar({
  // No título, a palavra vale 3 pontos
  titulo: 3,

  // No meio do texto, vale 1 ponto
  texto: 1,

  // Errou uma letra? Encontra mesmo assim
  aceitaErro: true,
});` },
  { nome: 'A busca', com: 'Elasticsearch ou OpenSearch', arquivo: 'api/elastic.js', funcoes: ['export async function buscar'],
    faz: 'Encontra os documentos e coloca o melhor em primeiro lugar.',
    como: 'É como separar os livros em uma pilha: o mais útil fica em cima.',
    resumo: `// Encontra as páginas que falam do assunto
const paginas = await procurar(pergunta);

// Quem tem mais pontos fica em primeiro
paginas.ordenar(maiorNota);

// Pinta as palavras encontradas
paginas.marcar(palavra);` },
  { nome: 'O índice', com: 'Elasticsearch ou OpenSearch', arquivo: 'api/elastic.js', funcoes: ['export async function indexar'],
    faz: 'Lê todos os documentos antes, para a resposta sair rápido.',
    como: 'É o índice no fim de um livro: mostra em que página está cada palavra.',
    resumo: `// Para cada página de cada documento...
for (const pagina of documentos) {
  // "Onças" vira "onca": sem acento e sem plural
  const palavras = simplificar(pagina);

  // Anota em que página cada palavra está
  indice.guardar(palavras, pagina);
}` },
  { nome: 'A IA', com: 'Python e Gemini ou Ollama', arquivo: 'ia/triagem.py', funcoes: ['def ler_pdf', 'def vetores', 'def sugerir'],
    faz: 'Lê o PDF que chegou, sugere o assunto e mostra laudos parecidos. É feita em Python.',
    como: 'É um estagiário: separa a papelada e dá um palpite, mas quem assina é você.',
    resumo: `# Lê o texto do PDF
texto = ler_pdf(arquivo)

# A IA dá um palpite do assunto
assunto = ia.sugerir(texto)

# A pessoa confere e decide
mostrar(assunto, "Está certo?")` },
  { nome: 'O histórico', com: 'SQL (Postgres)', arquivo: 'api/banco.js', funcoes: ['export async function mudarSituacao', 'export async function listarLaudos'],
    faz: 'Guarda o que foi aprovado ou devolvido, com a data e o motivo. O nome técnico é banco SQL.',
    como: 'É o caderno de protocolo: cada mudança ganha uma linha nova, sem apagar a anterior.',
    resumo: `-- Muda a situação do laudo
UPDATE laudos SET situacao = 'aprovado'
WHERE id = 1;

-- Anota a mudança no caderno
INSERT INTO historico (laudo_id, para)
VALUES (1, 'aprovado');` },
  { nome: 'Os testes', com: 'Node.js e Python', arquivo: 'testes/busca.test.js', funcoes: ['function mesmasPerguntas'],
    faz: 'Conferem, sozinhos, se a busca continua certa depois de cada mudança.',
    como: 'É como provar a comida antes de servir.',
    resumo: `// Pergunta algo que já sabemos a resposta
const primeiro = await buscar('onça-pintada');

// Veio o documento certo? Se não, avisa
conferir(primeiro, 'Laudo de mamíferos');` },
];

export function gerarCodigo() {
  return PARTES.map(({ funcoes, ...parte }) => {
    const linhas = readFileSync(new URL(`../${parte.arquivo}`, import.meta.url), 'utf8').split(/\r?\n/);
    return { ...parte, blocos: funcoes.map((inicio) => {
      let de = linhas.findIndex((l) => l.startsWith(inicio));
      if (de < 0) throw new Error(`"${inicio}" não existe em ${parte.arquivo}`);
      // No JavaScript a função acaba na chave; no Python, antes da próxima linha sem recuo.
      let ate = linhas.indexOf('}', de);
      if (parte.arquivo.endsWith('.py')) {
        ate = linhas.findIndex((l, i) => i > de && /^\S/.test(l)) - 1;
        while (!linhas[ate]) ate--;
      }
      while (linhas[de - 1]?.startsWith('//')) de--; // leva junto o comentário de cima
      return { linha: de + 1, codigo: linhas.slice(de, ate + 1).join('\n') };
    }) };
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(new URL('../site/codigo.json', import.meta.url), JSON.stringify(gerarCodigo()));
  console.log('Código copiado para o site');
}
