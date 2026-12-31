// Pede a leitura do PDF ao Python que roda na internet. No computador, quem lê é o api/triagem.js.

// Devolve o leitor, ou undefined quando o endereço ou o segredo não foram cadastrados no Netlify.
export function leitorOnline({ LEITOR_URL, LEITOR_SEGREDO } = process.env) {
  if (!LEITOR_URL || !LEITOR_SEGREDO) return undefined;
  // Entrega o PDF e recebe { titulo, paginas, sugestao } ou { erro }, igual ao api/triagem.js.
  return async (pdf) => {
    const resposta = await fetch(LEITOR_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/pdf', Authorization: `Bearer ${LEITOR_SEGREDO}` },
      body: pdf,
      signal: AbortSignal.timeout(25_000),
    });
    // 400 é problema do arquivo, e a mensagem vai para a tela. Qualquer outro erro é do leitor.
    if (!resposta.ok && resposta.status !== 400) throw new Error(`O leitor de PDF respondeu ${resposta.status}`);
    return resposta.json();
  };
}
