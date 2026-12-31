# Como a Busca Ambiental foi feita

A história do projeto, do começo ao fim: o que foi decidido, o que deu errado e o que ficou. Não precisa saber programar para ler.

**Capítulos**

1. [O problema](#1-o-problema)
2. [O desenho antes do código](#2-o-desenho-antes-do-código)
3. [Os documentos inventados](#3-os-documentos-inventados)
4. [A busca](#4-a-busca)
5. [O caminho de uma busca](#5-o-caminho-de-uma-busca)
6. [A análise de laudos](#6-a-análise-de-laudos)
7. [A IA que só dá palpite](#7-a-ia-que-só-dá-palpite)
8. [Quando algo dá errado](#8-quando-algo-dá-errado)
9. [O site ficou complicado, e foi refeito](#9-o-site-ficou-complicado-e-foi-refeito)
10. [Os testes](#10-os-testes)
11. [A versão pública](#11-a-versão-pública)
12. [O que ainda falta](#12-o-que-ainda-falta)
13. [Dicionário](#13-dicionário)

## 1. O problema

Um estudo ambiental tem muitas páginas. Quem precisa saber "onde foi vista a onça?" acaba abrindo arquivo por arquivo.

A ideia foi fazer uma busca que responda três coisas:

1. Qual documento fala disso?
2. Em que página?
3. Por que ele apareceu?

A terceira pergunta guiou o projeto inteiro. Um resultado sem explicação obriga a pessoa a confiar no escuro.

## 2. O desenho antes do código

Primeiro veio uma imagem da tela, para aprovar antes de programar. A primeira foi recusada: escura, sem fotos e simples demais.

![Primeiro desenho, recusado](docs/imagens/layout-1.webp)

A segunda foi aprovada: branco e verde, com a névoa da mata se misturando ao fundo da página.

![Segundo desenho, aprovado](docs/imagens/layout-2.webp)

Duas condições vieram junto com a aprovação: só animais do Brasil, e um balão com nome, espécie e lugar em cada foto de animal.

**O que ficou de lição:** trocar uma imagem é barato. Trocar um site pronto é caro.

## 3. Os documentos inventados

São 16 documentos, com 3 páginas cada, entre laudos, licenças e pareceres. Empresas, municípios e números são inventados. Usar documento de verdade exporia dados de outras pessoas.

Cada documento é escrito uma vez, em [`scripts/documentos.js`](scripts/documentos.js). Dali saem o PDF e o texto que a busca lê. Por isso, a página mostrada no resultado é sempre a página certa do PDF.

## 4. A busca

A busca usa o **Elasticsearch**, um programa feito para achar texto. Ele funciona como o índice no fim de um livro: guarda em que página está cada palavra.

As escolhas mais importantes:

| Escolha | Por quê |
|---|---|
| Cada página é guardada separada | Dá para dizer em que página está o trecho |
| "aves" e "ave" contam como a mesma palavra | A pessoa não precisa adivinhar como o texto foi escrito |
| "onca" encontra "onça" | Muita gente digita sem acento |
| Palavra no título vale três vezes mais | O título resume o assunto do documento |
| Aceita erro de digitação | "pedriera" encontra "pedreira" |

O erro de digitação tem limites. Palavra com menos de 4 letras não aceita erro, e a primeira letra precisa estar certa. Sem isso, a busca traria palavras que não têm nada a ver.

Um detalhe que só apareceu na prática: comparar pela raiz da palavra fazia "pedriera" encontrar "pedra". A solução foi guardar cada texto de dois jeitos, pela raiz e como foi escrito. A regra está em [`site/consulta.js`](site/consulta.js).

## 5. O caminho de uma busca

```text
você digita
   └─► a tela envia o pedido            site/app.js
         └─► a API confere os filtros   api/busca.js
               └─► a pergunta é montada site/consulta.js
                     └─► o Elasticsearch responde
                           └─► a tela mostra o trecho e o motivo
```

A tela é feita com HTML, CSS e JavaScript puros. O servidor é em Node.js. As únicas bibliotecas extras são as do banco de dados.

## 6. A análise de laudos

Achar documento é metade do trabalho. A outra metade é alguém conferir o laudo que chega.

```text
enviado ──► em análise ──► aprovado
   ▲             │
   │             ▼
   └──────── devolvido
```

Quatro regras protegem esse caminho:

- **Não dá para pular etapa.**
- **Devolver exige escrever o motivo.** Quem vai corrigir precisa saber o que falta.
- **Aprovar exige confirmar o assunto e o tipo.** Se a sugestão for de um assunto só, ele já vem marcado. Se houver dúvida, a pessoa precisa escolher.
- **Se o laudo já mudou em outra janela, o sistema avisa** e não grava por cima.

Tudo fica em um banco SQL (Postgres). A mudança e o histórico são gravados juntos: se um falhar, nenhum dos dois acontece. O código está em [`api/banco.js`](api/banco.js).

**O laudo aprovado entra na busca.** Isso faz parte da aprovação: se a busca estiver fora do ar, o laudo continua em análise e a tela pede para tentar de novo.

**Cada visitante tem a própria fila, que vale por 2 horas.** Um não vê o laudo do outro, nem na busca. Não precisa de login: o navegador guarda um número sorteado.

**O primeiro banco foi o SQLite,** que é um arquivo no computador. As funções do Netlify não têm um disco fixo para guardar esse arquivo, então ele deu lugar ao Postgres. No computador, o Postgres roda dentro do próprio Node, com o PGlite, e não precisa instalar nada à parte.

## 7. A IA que só dá palpite

Quando um PDF chega, um programa em Python lê o texto e sugere o assunto: animais, vegetação, água ou solo. Também mostra laudos parecidos.

No projeto instalado no computador, a IA roda ali mesmo, pelo Ollama. Nenhum documento é enviado para fora.

A versão para a internet é diferente. O PDF vai para o leitor em Python, na Vercel, e o título com um trecho do texto vai para o Gemini, do Google. No plano grátis, o Google pode usar o que recebe para melhorar os produtos dele. Por isso a tela avisa: **não envie documento real.**

**O primeiro modelo não serviu.** O Llama acertou 8 de 12 textos e levou uns 6 segundos em cada um. Foi trocado pelo `nomic-embed-text`, que não escreve: ele só compara o quanto dois textos se parecem.

**Depois, a IA oscilava.** O mesmo texto recebia respostas diferentes. A causa era a placa de vídeo antiga do computador, que errava as contas. Rodando só no processador, a resposta passou a ser sempre igual.

**Por fim, ela ganhou uma segunda opinião.** Um contador de palavras também dá seu palpite. Se os dois discordam, a tela mostra a dúvida em vez de escolher um lado.

Em 15 textos novos, com o Ollama, foram 11 certos, 4 em dúvida com o assunto certo entre as opções, e nenhum errado. São poucos textos, e o contador de palavras foi corrigido depois de um erro encontrado neles. O número mostra que funciona, não que nunca erra. Com o Gemini, usado no site, os mesmos textos deram 14 certos, 1 em dúvida com o assunto certo entre as opções, e nenhum errado.

Por isso a regra final: **a IA sugere, e uma pessoa decide.**

## 8. Quando algo dá errado

| O que acontece | O que o sistema faz |
|---|---|
| IA desligada, lenta ou com resposta estragada | Tenta de novo e depois segue só com as palavras |
| PDF com senha, sem texto, com defeito ou grande demais | Recusa e explica o motivo |
| PDF pequeno que esconde texto demais | Para a leitura em 8 segundos e pede uma versão mais simples |
| Muitos envios seguidos | Para de ler PDF e avisa. Os laudos de exemplo continuam funcionando |
| Banco de dados cai ou não responde | Avisa em poucos segundos e desfaz o que ficou pela metade |
| Laudo de outro assunto | Avisa que não identificou o assunto |
| Filtro com valor errado | Diz quais valores são aceitos |
| Busca fora do ar | Procura no próprio navegador e avisa. Nenhum laudo é aprovado até ela voltar |
| Servidor da análise fora do ar ao abrir a tela | A análise roda no navegador, e a tela avisa que as mudanças somem ao recarregar |

## 9. O site ficou complicado, e foi refeito

A primeira versão completa funcionava, mas era confusa. Tinha tudo em uma página só: notas em número, mapa, consulta técnica, fila de laudos.

Quem testou disse que não entendia. O que mudou:

- A página única virou **quatro telas**: Buscar, Origem, Analisar e Como foi feito.
- Os resultados viraram uma **lista simples**, todos no mesmo formato.
- As **notas em número saíram**. No lugar entrou uma frase: "Apareceu porque tem *aves* no título".
- O **mapa saiu**. Os lugares são inventados, então ele enfeitava mais do que ajudava.
- A tela de análise ficou só com **o laudo, o que fazer e os botões**. O resto abre para quem quiser.
- Entrou um **tutorial em que o próprio site se demonstra**.

![Resultados em lista simples](docs/imagens/buscar.webp)

**O que ficou de lição:** se a pessoa não entende a tela, o problema é a tela.

## 10. Os testes

São 105 testes automáticos: 68 em JavaScript e 37 em Python. Eles conferem, por exemplo:

- se o documento certo vem primeiro;
- se a busca sem acento e com erro de digitação funciona;
- se a análise não deixa pular etapa;
- se o laudo aprovado aparece na busca do dono, e não na de outro visitante;
- se o envio respeita os limites de tamanho, páginas e quantidade;
- se o sistema aguenta a IA desligada, lenta ou com resposta estragada.

Eles rodam sozinhos no GitHub a cada envio. Lá não existe o Ollama, então o teste que precisa da IA ligada é pulado.

## 11. A versão pública

A versão com servidor está no ar desde 31/12/2026. No dia da publicação, o caminho inteiro foi testado no site: buscar, enviar um PDF, receber a sugestão da IA, aprovar e achar o laudo na busca. Ela funciona assim:

| | No seu computador | Na internet |
|---|---|---|
| Busca | Elasticsearch | OpenSearch, que nasceu do código do Elasticsearch e entende a mesma pergunta |
| Se a busca cair | Feita no navegador, com a mesma fórmula de nota (BM25) | Igual, e a tela avisa |
| Fila e histórico | Postgres dentro do Node (PGlite) | Postgres do Netlify |
| Leitura do PDF | Python no computador | Python na Vercel |
| Sugestão da IA | Ollama | Gemini |
| Texto do PDF | Não sai do computador | Vai para a Vercel, e um trecho vai para o Gemini |

A ordem dos resultados pode mudar um pouco entre os dois.

## 12. O que ainda falta

- Não há login, então o histórico não diz quem aprovou.
- PDF escaneado, que é só imagem, não é lido.

## 13. Dicionário

- **API:** o balcão de atendimento entre a tela e os dados.
- **BM25:** a fórmula que dá nota a cada documento. Palavra rara vale mais que palavra comum.
- **Elasticsearch:** programa que acha texto rápido, como o índice de um livro.
- **Laudo:** relatório técnico sobre um lugar.
- **Licença:** autorização do órgão ambiental. LP é a prévia, LI a de instalação e LO a de operação.
- **OpenSearch:** programa de busca que nasceu do código do Elasticsearch.
- **Parecer:** opinião técnica sobre um laudo ou pedido.
- **EIA, RCA e PCA:** tipos de estudo ambiental.
- **Postgres:** programa de banco de dados que usa SQL.
- **SQL:** linguagem para guardar e consultar dados em tabelas.
