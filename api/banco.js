// Guarda os laudos em análise em um banco SQL (SQLite, que já vem com o Node).
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SUGESTOES } from '../site/sugestoes.js';
import { EXEMPLOS, MudancaInvalida, conferirMudanca } from '../site/fluxo.js';

// Três tabelas: o laudo, com a situação de agora; o histórico, com tudo que já aconteceu com ele; e o PDF recebido.
const TABELAS = `
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS laudos (
    id        INTEGER PRIMARY KEY,
    titulo    TEXT NOT NULL,
    municipio TEXT NOT NULL,
    sugestao  TEXT NOT NULL, -- o assunto provável e os laudos parecidos, em JSON
    situacao  TEXT NOT NULL CHECK (situacao IN ('enviado', 'analise', 'devolvido', 'aprovado'))
  ) STRICT;
  CREATE TABLE IF NOT EXISTS historico (
    id         INTEGER PRIMARY KEY,
    laudo_id   INTEGER NOT NULL REFERENCES laudos (id),
    de         TEXT,
    para       TEXT NOT NULL,
    comentario TEXT NOT NULL DEFAULT '',
    em         TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS arquivos (
    laudo_id INTEGER PRIMARY KEY REFERENCES laudos (id),
    pdf      BLOB NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS historico_do_laudo ON historico (laudo_id, id);
`;

// Faz tudo ou nada: se um passo falhar, o banco volta a ser como era.
function juntos(banco, passos) {
  banco.exec('BEGIN IMMEDIATE');
  try {
    const resultado = passos();
    banco.exec('COMMIT');
    return resultado;
  } catch (erro) {
    banco.exec('ROLLBACK');
    throw erro;
  }
}

function anotar(banco, laudo, { de, para, comentario, em }) {
  banco.prepare('INSERT INTO historico (laudo_id, de, para, comentario, em) VALUES (?, ?, ?, ?, ?)').run(laudo, de, para, comentario, em);
}

function incluir(banco, { titulo, municipio, sugestao, historico }) {
  const { lastInsertRowid } = banco.prepare('INSERT INTO laudos (titulo, municipio, sugestao, situacao) VALUES (?, ?, ?, ?)')
    .run(titulo, municipio, JSON.stringify(sugestao), historico.at(-1).para);
  for (const h of historico) anotar(banco, lastInsertRowid, h);
  return lastInsertRowid;
}

// Põe na fila um laudo que chegou em PDF.
export function receberLaudo(banco, { titulo, sugestao }, pdf, em = new Date().toISOString()) {
  juntos(banco, () => {
    const id = incluir(banco, { titulo, municipio: '', sugestao, historico: [{ de: null, para: 'enviado', comentario: '', em }] });
    banco.prepare('INSERT INTO arquivos (laudo_id, pdf) VALUES (?, ?)').run(id, pdf);
  });
}

export const abrirPdf = (banco, id) => banco.prepare('SELECT pdf FROM arquivos WHERE laudo_id = ?').get(id)?.pdf;

export function abrirBanco(caminho = ':memory:') {
  if (caminho !== ':memory:') mkdirSync(dirname(caminho), { recursive: true });
  const banco = new DatabaseSync(caminho);
  banco.exec(TABELAS);
  juntos(banco, () => {
    if (banco.prepare('SELECT 1 FROM laudos LIMIT 1').get()) return;
    EXEMPLOS.forEach((laudo, i) => incluir(banco, { ...laudo, sugestao: SUGESTOES[i] }));
  });
  return banco;
}

// Uma consulta só: junta cada laudo com o histórico dele.
export function listarLaudos(banco) {
  const linhas = banco.prepare(`
    SELECT l.id, l.titulo, l.municipio, l.sugestao, l.situacao, a.laudo_id AS arquivo,
           h.de, h.para, h.comentario, h.em
    FROM laudos l
    JOIN historico h ON h.laudo_id = l.id
    LEFT JOIN arquivos a ON a.laudo_id = l.id
    ORDER BY l.id, h.id`).all();
  const laudos = new Map();
  for (const { id, titulo, municipio, sugestao, situacao, arquivo, ...h } of linhas) {
    // Laudo recebido abre pelo banco; laudo de exemplo abre pela pasta do site.
    const pdf = arquivo ? `/api/laudos/${id}/pdf` : EXEMPLOS.find((e) => e.titulo === titulo)?.pdf ?? null;
    if (!laudos.has(id)) laudos.set(id, { id, titulo, pdf, municipio, sugestao: JSON.parse(sugestao), situacao, historico: [] });
    laudos.get(id).historico.push(h);
  }
  return [...laudos.values()];
}

// Muda a situação e anota no histórico, os dois juntos ou nenhum. Devolve false se o laudo não existe.
export function mudarSituacao(banco, id, pedido, em = new Date().toISOString()) {
  return juntos(banco, () => {
    const laudo = banco.prepare('SELECT situacao FROM laudos WHERE id = ?').get(id);
    if (!laudo) return false;
    // A tela manda a situação que ela estava mostrando. Se outra pessoa já mexeu, avisa em vez de gravar por cima.
    if (pedido?.de !== laudo.situacao) throw new MudancaInvalida('Outra pessoa já mexeu neste laudo. Atualize a página.');
    const mudanca = conferirMudanca(laudo.situacao, pedido);
    banco.prepare('UPDATE laudos SET situacao = ? WHERE id = ?').run(mudanca.para, id);
    anotar(banco, id, { ...mudanca, em });
    return true;
  });
}
