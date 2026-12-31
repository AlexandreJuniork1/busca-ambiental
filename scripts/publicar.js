// Publica o projeto inteiro: npm run publicar
// Pede as chaves, prepara a busca e o leitor de PDF, testa em uma prévia e só então troca o site.
// As chaves vão da área de transferência direto para o Netlify e a Vercel. Nada fica gravado aqui.
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const IA = join(RAIZ, 'ia');
const SITE = 'busca-ambiental';
const LEITOR = 'busca-ambiental-leitor';
const NETLIFY = 'netlify-cli@27.33.0';
const VERCEL = 'vercel@69.12.0';
const PYTHON = process.env.PYTHON || 'python';
const VETORES = join(IA, 'vetores-gemini.json');

// A busca e o leitor são os mesmos para a prévia e para o site no ar.
const AVISO = ' A busca ou o leitor de PDF, que ele usa, já podem ter sido atualizados.';

// Abre o teclado só na hora da pergunta. Aberto o tempo todo, ele tomaria o Enter do login do Netlify e da Vercel.
async function perguntar(texto) {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try { return await terminal.question(`\n${texto}\n> `); } finally { terminal.close(); }
}
const etapa = (texto) => console.log(`\n== ${texto}`);

// Chama o npx pelo próprio Node. Sem passar pelo terminal, nenhum caractere da chave é interpretado.
const NPX = join(dirname(process.env.npm_execpath ?? ''), 'npx-cli.js');
if (!existsSync(NPX)) throw new Error('Rode com: npm run publicar');

// Esconde as chaves de um texto antes de mostrar na tela.
const chaves = [];
const esconder = (texto) => chaves.reduce((t, chave) => t.replaceAll(chave, '(chave escondida)'), texto);

function rodar(programa, args, { entrada, pasta = RAIZ, env, mostrar = false, podeFalhar = false } = {}) {
  const r = spawnSync(programa, args, {
    cwd: pasta, encoding: 'utf8', input: entrada, env: { ...process.env, ...env }, maxBuffer: 50_000_000,
    stdio: mostrar ? 'inherit' : ['pipe', 'pipe', 'pipe'],
  });
  if (r.error) throw r.error;
  if (r.status !== 0 && !podeFalhar) {
    // Mostra só o fim da resposta, que é onde fica o motivo, e sem as chaves.
    const motivo = esconder(`${r.stdout ?? ''}\n${r.stderr ?? ''}`).trim().slice(-1500);
    throw new Error(`Parou em: ${args.find((a) => !a.startsWith('-') && !a.endsWith('.js') && !a.includes('@')) ?? programa}\n${motivo}`);
  }
  return { certo: r.status === 0, saida: r.stdout ?? '' };
}
const npx = (pacote, args, opcoes) => rodar(process.execPath, [NPX, '--yes', pacote, ...args], opcoes);

// Lê a chave que a pessoa copiou e limpa a área de transferência.
async function chaveCopiada(instrucao, formato) {
  for (;;) {
    if ((await perguntar(`${instrucao}\nDepois só aperte Enter aqui. NÃO cole a chave: ela apareceria na tela. Para pular, digite p.`)).trim().toLowerCase() === 'p') return null;
    const valor = execFileSync('powershell', ['-NoProfile', '-Command', 'Get-Clipboard -Raw'], { encoding: 'utf8' }).trim();
    if (formato.test(valor)) {
      // Guarda também a senha que vem dentro do endereço, como está escrita e já decodificada.
      const senha = URL.canParse(valor) ? new URL(valor).password : '';
      chaves.push(...[valor, senha, decodeURIComponent(senha)].filter(Boolean));
      execFileSync('powershell', ['-NoProfile', '-Command', "Set-Clipboard -Value ' '"]);
      return valor;
    }
    console.log('O que está copiado não parece ser essa chave. Copie de novo.');
  }
}

// Faz no endereço dado o mesmo caminho de uma pessoa e para no primeiro erro.
async function conferir(base, comLeitor) {
  const pedir = async (caminho, cookie, opcoes = {}) => {
    const r = await fetch(base + caminho, { ...opcoes, headers: { ...opcoes.headers, ...(cookie && { Cookie: cookie }) }, signal: AbortSignal.timeout(60_000) });
    const corpo = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${caminho.split('?')[0]} respondeu ${r.status}: ${corpo.erro ?? 'sem mensagem'}`);
    return { corpo, cookie: r.headers.get('set-cookie')?.split(';')[0] };
  };
  const mudar = (id, cookie, pedido) => pedir(`/api/laudos/${id}/situacao`, cookie, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pedido),
  });

  const busca = await pedir('/api/busca?q=ravinas');
  if (busca.corpo.resultados[0]?.id !== 'laudo-erosao-morro') throw new Error('A busca não trouxe o laudo esperado.');
  console.log(`ok: busca respondida por ${busca.corpo.motor} em ${busca.corpo.tempo} ms`);

  const { corpo: fila, cookie } = await pedir('/api/laudos');
  let laudo = fila.laudos.find((l) => l.situacao === 'enviado');
  if (comLeitor) {
    const pdf = readFileSync(join(RAIZ, 'site/pdfs/laudo-morcegos.pdf'));
    const { corpo } = await pedir('/api/laudos', cookie, { method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: pdf });
    laudo = corpo.laudos.at(-1);
    if (!laudo.sugestao.ia) throw new Error('O PDF foi lido, mas a IA do Google não respondeu.');
    console.log(`ok: PDF lido. Sugestão da IA: ${laudo.sugestao.temas.join(' ou ')}`);
  }
  await mudar(laudo.id, cookie, { de: 'enviado', para: 'analise' });
  await mudar(laudo.id, cookie, { de: 'analise', para: 'aprovado', tema: 'fauna', tipo: 'Laudo' });
  const caminho = `/api/busca?q=${encodeURIComponent('morcegos')}`;
  const achou = async (c) => (await pedir(caminho, c)).corpo.resultados.some((r) => r.id === `enviado-${laudo.id}`);
  if (!await achou(cookie)) throw new Error('O laudo aprovado não apareceu na busca.');
  if (await achou((await pedir('/api/laudos')).cookie)) throw new Error('Outro visitante conseguiu ver o laudo.');
  console.log('ok: o laudo aprovado apareceu na busca só para quem enviou');
}

function publicarSite(definitivo) {
  // Sem o contexto, o Netlify trata até o --prod como teste e abre um banco separado.
  // Sem o nome fixo (alias), a prévia vira rascunho e não recebe o endereço do banco: a fila de laudos dá erro 500.
  const { saida } = npx(NETLIFY, ['deploy', '--json', '--context', ...(definitivo ? ['production', '--prod'] : ['deploy-preview', '--alias', 'previa'])]);
  if (definitivo) return `https://${SITE}.netlify.app`;
  const previa = saida.match(/"deploy_url":\s*"([^"]+)"/)?.[1];
  if (!previa) throw new Error(`O Netlify não informou o endereço da prévia.\n${esconder(saida).slice(-1500)}`);
  return previa;
}

let publicado = false;
let preparado = false; // a busca ou o leitor já receberam alguma mudança
try {
  etapa('1 de 6: entrar nas contas');
  console.log('Na primeira vez, baixar as ferramentas pode levar alguns minutos.');
  // Sem login o comando não dá erro, só avisa; por isso a resposta é lida.
  if (!/Email|Teams/.test(npx(NETLIFY, ['status'], { podeFalhar: true }).saida)) npx(NETLIFY, ['login'], { mostrar: true });
  npx(NETLIFY, ['link', '--name', SITE]);
  if (!npx(VERCEL, ['whoami'], { podeFalhar: true }).certo) npx(VERCEL, ['login'], { mostrar: true });

  etapa('2 de 6: preparar a busca');
  const elastic = await chaveCopiada('Na página da Aiven, clique no ícone de copiar da linha "Service URI".', /^https:\/\/[^:\s]+:[^@\s]+@[^\s/]+\/?$/);
  const contextos = ['--context', 'production', 'deploy-preview', 'branch-deploy', '--secret', '--force'];
  const guardar = (nome, valor) => npx(NETLIFY, ['env:set', nome, valor, ...contextos]);
  if (elastic) {
    preparado = true;
    rodar(process.execPath, ['api/indexar.js', '--manter'], { env: { ELASTIC_URL: elastic }, mostrar: true });
    guardar('ELASTIC_URL', elastic);
  }

  etapa('3 de 6: preparar a IA e o leitor de PDF');
  const guardarNaVercel = (nome, valor) =>
    npx(VERCEL, ['env', 'add', nome, '--environment', 'production', '--force', '--confirm-name', nome, '--yes'], { pasta: IA, entrada: valor });
  let segredo;
  const gemini = await chaveCopiada('No Google AI Studio, crie uma chave nova para este projeto e copie.', /^[\w.-]{30,}$/);
  if (gemini) {
    preparado = true;
    rodar(PYTHON, ['ia/triagem.py', '--vetores'], { env: { GEMINI_API_KEY: gemini }, mostrar: true });
    rodar(PYTHON, ['ia/triagem.py', '--medir'], { env: { GEMINI_API_KEY: gemini }, mostrar: true });
    npx(VERCEL, ['project', 'add', LEITOR], { podeFalhar: true }); // falha quando o projeto já existe
    npx(VERCEL, ['link', '--yes', '--project', LEITOR], { pasta: IA });
    segredo = randomBytes(32).toString('hex');
    chaves.push(segredo);
    // O segredo entra como NOVO. O site no ar segue com o antigo, em LEITOR_SEGREDO, até a publicação dar certo.
    guardarNaVercel('GEMINI_API_KEY', gemini);
    guardarNaVercel('LEITOR_SEGREDO_NOVO', segredo);
    npx(VERCEL, ['deploy', '--prod', '--yes'], { pasta: IA });
    // Confere se o endereço é mesmo o nosso leitor. Se o nome já fosse de outra pessoa, ela receberia o segredo e os PDFs.
    const leitor = `https://${LEITOR}.vercel.app/api/ler`;
    const resposta = await fetch(leitor, { signal: AbortSignal.timeout(60_000) });
    const texto = await resposta.text();
    if (resposta.status !== 405 || !texto.includes('Este endereço só aceita POST com um PDF.')) {
      throw new Error(`${leitor} não é o nosso leitor de PDF, ou está fechado para o público. Ele respondeu ${resposta.status}.`);
    }
    guardar('LEITOR_URL', leitor);
    guardar('LEITOR_SEGREDO', segredo);
  }
  const comLeitor = existsSync(VETORES);

  etapa('4 de 6: testar em uma prévia, sem gastar créditos');
  const previa = publicarSite(false);
  console.log(`Prévia: ${previa}`);
  // Prévia privada pede o login do Netlify, que só o navegador tem. Aí quem confere é a pessoa.
  const privada = (await fetch(previa, { signal: AbortSignal.timeout(60_000) })).status === 401;
  if (privada) console.log('A prévia é privada. Abra o endereço acima no navegador, envie um PDF e aprove o laudo antes de responder.');
  else await conferir(previa, comLeitor);

  etapa('5 de 6: publicar');
  const resposta = await perguntar(`${privada ? 'Se a prévia funcionou no navegador, pode publicar.' : 'Tudo certo na prévia.'} Publicar em https://${SITE}.netlify.app gasta 15 créditos. Digite sim para publicar.`);
  if (resposta.trim().toLowerCase() === 'sim') {
    const endereco = publicarSite(true);
    publicado = true;
    // Agora o site no ar usa o segredo novo. Guarda como o oficial, para a próxima publicação não derrubar este.
    // shortcut: quem para antes do "sim" e depois publica pulando a chave do Gemini fica sem este passo, e o envio de PDF para durante a publicação seguinte. Para evitar, cole a chave de novo.
    if (segredo) guardarNaVercel('LEITOR_SEGREDO', segredo);
    etapa('6 de 6: conferir o site publicado');
    await conferir(endereco, comLeitor);
    // O selo da hospedagem não aparece no site. Quem tira é o painel do Netlify, não este comando.
    if (/powered by netlify/i.test(await (await fetch(endereco)).text())) {
      console.log('Falta tirar o selo do Netlify: Manage, General, Powered by Netlify badge, Configure.');
    }
    console.log(`\nPronto: ${endereco}`);
  } else console.log(`O site publicado não mudou.${preparado ? AVISO : ''} A prévia continua no endereço acima.`);
} catch (erro) {
  console.error(`\n${erro.message}\n${publicado ? 'O site novo já está no ar, mas a conferência falhou.' : `O site publicado não mudou.${preparado ? AVISO : ''}`} Pode rodar o comando de novo.`);
  process.exitCode = 1;
}
