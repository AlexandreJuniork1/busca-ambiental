// Chama o Python, que lê o PDF e pede a sugestão para a IA.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PROGRAMA = fileURLToPath(new URL('../ia/triagem.py', import.meta.url));

// Entrega o PDF ao Python e devolve { titulo, paginas, sugestao } ou { erro }.
export function lerLaudo(pdf) {
  return new Promise((ok, falhou) => {
    const python = spawn(process.env.PYTHON || 'python', [PROGRAMA], { timeout: 90_000, windowsHide: true });
    let saida = '';
    let erros = '';
    python.stdout.setEncoding('utf8').on('data', (t) => { saida += t; });
    python.stderr.setEncoding('utf8').on('data', (t) => { erros += t; });
    python.on('error', falhou);
    python.on('close', (codigo) => {
      if (erros) console.error(erros.trim());
      if (codigo !== 0) return falhou(new Error(`A leitura do PDF parou com o código ${codigo}`));
      try { ok(JSON.parse(saida)); } catch (erro) { falhou(erro); }
    });
    python.stdin.on('error', () => {}); // se o Python fechar antes da hora, o "close" acima avisa
    python.stdin.end(pdf);
  });
}
