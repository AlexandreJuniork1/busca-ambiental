// Faz uma busca por hora, porque o plano grátis da Aiven desliga serviço sem uso. Diminui a chance, não garante.
// Aproveita para tirar da busca os laudos enviados que passaram do prazo.
import { responderBusca } from '../../api/busca.js';
import { apagarVencidos } from '../../api/elastic.js';

export default async () => {
  const { status } = await responderBusca(new URLSearchParams('q=nascente'));
  console.log(`Busca automática: ${status}`);
  try {
    console.log(`Páginas vencidas apagadas: ${await apagarVencidos()}`);
  } catch (erro) {
    console.error(erro); // tenta de novo na próxima hora
  }
};

export const config = { schedule: '@hourly' };
