// Abre o Postgres deste computador e dos testes (PGlite: o Postgres dentro do próprio Node, sem instalar nada).
// Só o servidor local importa este arquivo. A função do Netlify não pode: o pacote dela ficaria pesado demais.
import { mkdirSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const PASTA_DAS_TABELAS = new URL('../netlify/database/migrations/', import.meta.url);
// Cada arquivo e uma tabela que só existe depois dele. Quem já tinha o banco recebe só o que falta.
const ARQUIVOS = [['0001_fila.sql', 'visitantes'], ['0002_limite_de_leituras.sql', 'leituras_do_dia']];

// Sem pasta, o banco fica só na memória e some no fim.
export async function abrirBanco(pasta) {
  if (pasta) mkdirSync(pasta, { recursive: true });
  const pglite = new PGlite(pasta);
  for (const [arquivo, tabela] of ARQUIVOS) {
    const { rows: [{ pronto }] } = await pglite.query('SELECT to_regclass($1) IS NOT NULL AS pronto', [tabela]);
    // Roda o arquivo de uma vez só: se parar no meio, na próxima vez começa ele do zero.
    if (!pronto) await pglite.transaction((cliente) => cliente.exec(readFileSync(new URL(arquivo, PASTA_DAS_TABELAS), 'utf8')));
  }
  return {
    query: (sql, valores) => pglite.query(sql, valores),
    transacao: (passos) => pglite.transaction(passos),
    fechar: () => pglite.close(),
  };
}
