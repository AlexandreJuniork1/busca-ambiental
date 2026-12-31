-- Cria as tabelas da fila de análise. O Netlify roda este arquivo ao publicar; o computador e os testes usam o mesmo.

-- Cada pessoa que abre a análise ganha uma fila só dela, que vale por 2 horas.
CREATE TABLE visitantes (
  id    uuid PRIMARY KEY,
  vence timestamptz NOT NULL DEFAULT now() + interval '2 hours'
);
CREATE INDEX visitantes_por_prazo ON visitantes (vence);

-- O laudo, com a situação de agora.
CREATE TABLE laudos (
  id           uuid PRIMARY KEY,
  ordem        bigint GENERATED ALWAYS AS IDENTITY, -- a ordem de chegada na fila
  visitante_id uuid NOT NULL REFERENCES visitantes (id) ON DELETE CASCADE,
  titulo       text NOT NULL,
  municipio    text NOT NULL,
  paginas      jsonb NOT NULL, -- o texto de cada página, para o laudo entrar na busca
  sugestao     jsonb NOT NULL, -- o assunto provável e os laudos parecidos
  situacao     text NOT NULL CHECK (situacao IN ('enviado', 'analise', 'devolvido', 'aprovado')),
  tema         text CHECK (tema IN ('fauna', 'vegetacao', 'agua', 'solo')),
  tipo         text CHECK (tipo IN ('Laudo', 'Licença', 'Parecer')),
  -- Ninguém aprova sem confirmar o assunto e o tipo.
  CHECK (situacao <> 'aprovado' OR (tema IS NOT NULL AND tipo IS NOT NULL))
);
CREATE INDEX laudos_do_visitante ON laudos (visitante_id, ordem);

-- O histórico, com tudo que já aconteceu com o laudo.
CREATE TABLE historico (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  laudo_id   uuid NOT NULL REFERENCES laudos (id) ON DELETE CASCADE,
  de         text,
  para       text NOT NULL,
  comentario text NOT NULL DEFAULT '',
  em         timestamptz NOT NULL
);
CREATE INDEX historico_do_laudo ON historico (laudo_id, id);

-- O PDF recebido.
CREATE TABLE arquivos (
  laudo_id uuid PRIMARY KEY REFERENCES laudos (id) ON DELETE CASCADE,
  pdf      bytea NOT NULL
);
