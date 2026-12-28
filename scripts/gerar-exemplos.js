// Gera os PDFs dos laudos de exemplo e guarda a sugestão da IA para o site público, que não tem servidor.
import { copyFileSync, createWriteStream, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { finished } from 'node:stream/promises';
import PDFDocument from 'pdfkit';
import { lerLaudo } from '../api/triagem.js';

const LAUDOS = {
  'laudo-morcegos': ['Laudo de morcegos da Gruta do Vento', 'A equipe visitou a gruta em oito noites e registrou 11 espécies de morcegos.', 'A entrada da gruta deve ficar livre entre outubro e janeiro, quando os filhotes nascem.'],
  'laudo-ruido': ['Laudo de ruído da Pedreira do Morro Largo', 'O ruído foi medido em seis pontos perto da pedreira, durante as detonações de rocha.', 'Dois pontos passaram do limite. O laudo recomenda uma barreira de terra ao lado da estrada.'],
  'laudo-orquideas': ['Laudo de orquídeas da Mata das Lontras', 'Foram encontradas 23 espécies de orquídeas nas árvores da mata, quatro delas ameaçadas.', 'As plantas devem ser levadas para árvores próximas antes do corte da vegetação.'],
};

mkdirSync('exemplos', { recursive: true });
const sugestoes = [];
for (const [nome, [titulo, ...paginas]] of Object.entries(LAUDOS)) {
  const pdf = new PDFDocument({ size: 'A4', margin: 64, autoFirstPage: false, info: { Title: titulo } });
  const arquivo = createWriteStream(`exemplos/${nome}.pdf`);
  pdf.pipe(arquivo);
  for (const texto of paginas) {
    pdf.addPage().fontSize(11).text('Documento fictício, criado para demonstração');
    pdf.moveDown(2).fontSize(24).text(titulo).moveDown().fontSize(14).text(texto, { lineGap: 6 });
  }
  pdf.end();
  await finished(arquivo);
  copyFileSync(`exemplos/${nome}.pdf`, `site/pdfs/${nome}.pdf`); // para abrir pela tela
  const { sugestao } = await lerLaudo(readFileSync(`exemplos/${nome}.pdf`));
  if (!sugestao?.ia) throw new Error('A IA não respondeu. Ligue o Ollama e tente de novo.');
  sugestoes.push(sugestao);
}
writeFileSync('site/sugestoes.js', `// Gerado por "npm run exemplos": o que a IA sugeriu para cada laudo de exemplo.\nexport const SUGESTOES = ${JSON.stringify(sugestoes, null, 2)};\n`);
console.log('Exemplos prontos');
