// Abre o Postgres do site publicado (Netlify Database). O endereço e a senha vêm do próprio Netlify.
import { getConnectionString, getDatabase } from '@netlify/database';

let banco;
let endereco;

// Abre na primeira vez e reaproveita nos próximos pedidos: cada getDatabase() criaria um conjunto novo de ligações.
// Se o Netlify trocar o endereço com a função ligada, abre de novo.
export function abrirBanco() {
  const atual = getConnectionString();
  if (banco && atual === endereco) return banco;
  const { pool } = getDatabase();
  // Sem estes prazos, um banco que não responde prende o pedido até o Netlify cortar, e a pessoa fica sem a mensagem de erro.
  pool.options.connectionTimeoutMillis = 5000;
  pool.options.query_timeout = 10_000;
  // Uma ligação parada pode cair. Sem este aviso, o erro derrubaria a função inteira.
  pool.on('error', (erro) => console.error('Ligação com o banco:', erro.message));
  banco = {
    query: (sql, valores) => pool.query(sql, valores),
    // Faz tudo ou nada: se um passo falhar, o banco volta a ser como era.
    async transacao(passos) {
      const cliente = await pool.connect();
      let estragada;
      // A ligação pode cair enquanto está em uso. Sem este aviso, a função inteira pararia, sem responder.
      const aoCair = (erro) => { estragada = erro; };
      cliente.on('error', aoCair);
      try {
        await cliente.query('BEGIN');
        const resultado = await passos(cliente);
        await cliente.query('COMMIT');
        return resultado;
      } catch (erro) {
        await cliente.query('ROLLBACK').catch((e) => { estragada = e; });
        throw erro;
      } finally {
        cliente.removeListener('error', aoCair);
        cliente.release(estragada); // ligação com defeito é jogada fora, não volta para o uso
      }
    },
  };
  endereco = atual;
  return banco;
}
