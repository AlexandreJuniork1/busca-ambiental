// Gera os PDFs dos laudos de exemplo e guarda a sugestão da IA para o site público, que não tem servidor.
import { copyFileSync, createWriteStream, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { finished } from 'node:stream/promises';
import PDFDocument from 'pdfkit';
import { lerLaudo } from '../api/triagem.js';
import { EXEMPLOS } from '../site/fluxo.js';

mkdirSync('exemplos', { recursive: true });
const sugestoes = [];
for (const { titulo, pdf: caminho, paginas } of EXEMPLOS) {
  const nome = basename(caminho, '.pdf');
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
