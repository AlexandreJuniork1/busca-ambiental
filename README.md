<h1 align="center">Busca Ambiental</h1>

<p align="center"><b>Encontre o laudo certo, na página certa, e veja por que ele apareceu.</b></p>

<p align="center">
  <img alt="Testes" src="https://github.com/AlexandreJuniork1/busca-ambiental/actions/workflows/testes.yml/badge.svg">
  <img alt="Node 24" src="https://img.shields.io/badge/Node-24-1B7A48">
  <img alt="Elasticsearch 9" src="https://img.shields.io/badge/Elasticsearch-9-0C3626">
  <img alt="Python 3.12" src="https://img.shields.io/badge/Python-3.12-3776AB">
</p>

<p align="center">
  <a href="https://busca-ambiental.netlify.app"><b>Abrir o site</b></a> |
  <a href="LIVRO.md"><b>Ler o livro: como foi feito</b></a>
</p>

![Tela de busca](docs/imagens/abertura.webp)

> Todos os documentos, municípios e empresas são inventados. Os animais das fotos são reais e vivem no Brasil.

## O que ele resolve

Estudo ambiental tem muitas páginas, e achar uma informação dá trabalho. Aqui você digita o que procura e recebe o documento, o trecho e o motivo.

## O que ele faz

**Busca em português, mesmo com erro.** "onca pimtada" encontra "onça-pintada". O PDF abre na página do trecho.

![Resultados da busca](docs/imagens/buscar.webp)

**Acompanha a análise de um laudo.** Uma pessoa lê, aprova ou devolve com o motivo. A IA só sugere o assunto. O laudo aprovado entra na busca, e só aparece para quem aprovou.

![Tela de análise](docs/imagens/analisar.webp)

**Mostra de onde vêm os documentos.** Clique em uma foto de campo e veja os documentos daquele assunto.

![Tela Origem](docs/imagens/origem.webp)

## Como acessar

Abra **[busca-ambiental.netlify.app](https://busca-ambiental.netlify.app)** e clique em **Ver como funciona**. O próprio site se demonstra.

O site no ar funciona por inteiro: busca, envio de PDF, sugestão da IA e análise. Não envie documento real. Se o servidor da busca cair, ela passa a rodar no navegador, e a tela avisa. Para que o texto do PDF não saia do seu computador, instale o projeto nele.

## Como instalar

Você precisa de quatro programas gratuitos: [Node 24](https://nodejs.org), [Docker](https://www.docker.com/products/docker-desktop/), [Python 3.12](https://www.python.org/downloads/) e [Ollama](https://ollama.com/download).

1. [Baixe o projeto](https://github.com/AlexandreJuniork1/busca-ambiental/archive/refs/heads/main.zip), extraia a pasta e abra o terminal dentro dela.
2. Instale o que o projeto usa. O banco de dados já vem junto:

   ```bash
   npm install
   ```

3. Ligue o Elasticsearch. Na primeira vez pode levar vários minutos:

   ```bash
   docker compose up -d
   ```

4. Coloque os documentos na busca. Se der erro, espere mais um pouco e repita:

   ```bash
   npm run indexar
   ```

5. Prepare a leitura de PDF e a IA:

   ```bash
   pip install -r ia/requirements.txt
   ollama pull nomic-embed-text
   ```

6. Ligue o site e abra o endereço que aparece no terminal:

   ```bash
   npm start
   ```

Sem o Ollama, a sugestão continua funcionando, só com a contagem de palavras.

Para testar o envio, use um PDF da pasta [`exemplos`](exemplos).

## Para onde vai o texto do PDF

- **No seu computador:** para lugar nenhum. O Python e o Ollama rodam nele. Isso só muda se você cadastrar uma `GEMINI_API_KEY`.
- **No site:** o PDF vai para o leitor em Python, na Vercel, e o título com um trecho do texto vai para o Gemini, do Google. Por isso a tela pede para não enviar documento real.

## Com o que foi feito

| Parte | Tecnologia | Pasta |
|---|---|---|
| Tela | HTML, CSS e JavaScript | [`site`](site) |
| API REST | Node.js e Netlify Functions | [`api`](api) e [`netlify`](netlify) |
| Busca | Elasticsearch ou OpenSearch, com Query DSL | [`api/elastic.js`](api/elastic.js) |
| Fila e histórico da análise | SQL (Postgres). No computador, PGlite, que é o Postgres dentro do Node | [`api/banco.js`](api/banco.js) |
| Leitura do PDF e sugestão | Python, com Ollama no computador e Gemini na internet | [`ia`](ia) |
| Testes | Node, unittest e GitHub Actions | [`testes`](testes) |

O porquê de cada escolha está no [livro do projeto](LIVRO.md).

## Para desenvolvedores

```bash
npm install
npm test
```

Com o Docker ou o Ollama desligado, os testes que dependem deles são pulados. O banco dos testes roda na memória. Mudou uma função que aparece em "Ver código"? Rode `npm run codigo`.

## Limites conhecidos

- A fila de cada visitante vale por 2 horas. Depois disso, os laudos dela somem, também da busca.
- Cada visitante envia até 3 PDFs, de até 4 MB e 30 páginas cada um. Arquivo recusado conta como tentativa, e são até 6 tentativas.
- O site inteiro lê até 40 PDFs por dia, para caber no plano grátis. Os exemplos não entram nessa conta.
- Rodar `npm run indexar` de novo tira da busca os laudos aprovados.
- Não há login, então o histórico não diz quem aprovou.
- PDF escaneado, que é só imagem, não é lido.
- A IA pode errar o assunto. Quem decide é sempre uma pessoa.

## Fotos

Paisagens do Unsplash. Animais e trabalho de campo do Wikimedia Commons, com autor e licença em [`site/fotos.js`](site/fotos.js) e no rodapé do site.
