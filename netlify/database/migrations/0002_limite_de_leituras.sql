-- Conta quantas vezes o leitor de PDF foi chamado, para ninguém gastar a cota grátis dele. Conta também o arquivo recusado.

-- De cada visitante. Some junto com a fila dele.
ALTER TABLE visitantes ADD COLUMN leituras int NOT NULL DEFAULT 0;

-- Do site inteiro, uma linha por dia. Não depende do visitante, porque um visitante novo sai de graça a cada pedido sem cookie.
CREATE TABLE leituras_do_dia (
  dia   date PRIMARY KEY,
  total int NOT NULL
);
