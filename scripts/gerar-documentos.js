// Gera um PDF por documento, com uma página por texto, e o JSON que a API e o site usam.
import { createWriteStream, mkdirSync, writeFileSync } from 'node:fs';
import { finished } from 'node:stream/promises';
import PDFDocument from 'pdfkit';
import { documentos } from './documentos.js';

mkdirSync('site/pdfs', { recursive: true });
for (const d of documentos) {
  const pdf = new PDFDocument({ size: 'A4', margin: 64, autoFirstPage: false, info: { Title: d.titulo } });
  const arquivo = createWriteStream(`site/pdfs/${d.id}.pdf`);
  pdf.pipe(arquivo);
  d.paginas.forEach((texto, i) => {
    pdf.addPage();
    pdf.fillColor('#1B7A48').font('Helvetica-Bold').fontSize(11).text('Documento fictício, criado para demonstração');
    pdf.moveDown(2).fillColor('#0C3626').fontSize(24).text(d.titulo);
    pdf.moveDown(0.5).fillColor('#4A6156').font('Helvetica').fontSize(11)
      .text(`${d.empreendimento}, ${d.municipio}. Estudo: ${d.estudo}. Etapa: ${d.etapa}.`);
    pdf.moveDown(2).fillColor('#12281E').fontSize(14).text(texto, { lineGap: 6 });
    pdf.fillColor('#4A6156').fontSize(11).text(`Página ${i + 1} de ${d.paginas.length}`, 64, 760, { lineBreak: false });
  });
  pdf.end();
  await finished(arquivo);
}
writeFileSync('site/documentos.json', JSON.stringify(documentos));
console.log(`${documentos.length} documentos gerados`);
