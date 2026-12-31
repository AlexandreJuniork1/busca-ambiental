"""Lê um laudo em PDF e sugere o assunto e os laudos parecidos.

Sem GEMINI_API_KEY, a IA roda neste computador, pelo Ollama, e nenhum documento sai daqui.
Com a chave, um trecho do texto vai para o Gemini, do Google. É assim no site publicado.
Uso: python ia/triagem.py < laudo.pdf      (responde em JSON)
     python ia/triagem.py --ler < laudo.pdf  (só o título e o texto; é o que a resposta completa chama por dentro)
     python ia/triagem.py --medir          (mede os acertos nos documentos de exemplo, com a IA que estiver em uso)
     python ia/triagem.py --vetores        (prepara ia/vetores-gemini.json; precisa da chave)
"""
import hashlib
import http.client
import json
import os
import re
import subprocess
import sys
import threading
import time
import unicodedata
import urllib.request
from pathlib import Path

import numpy as np
import pymupdf

# A biblioteca de PDF escreve avisos na saída, e isso estragaria o JSON da resposta.
pymupdf.TOOLS.mupdf_display_errors(False)
pymupdf.TOOLS.mupdf_display_warnings(False)

RAIZ = Path(__file__).resolve().parent.parent
OLLAMA = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434")
# Só o processador: placa de vídeo antiga erra a conta e dá uma resposta diferente a cada vez para o mesmo texto.
OPCOES = {"num_gpu": 0}
DADOS = Path(os.environ.get("DADOS", RAIZ / "dados"))
MODELO = "nomic-embed-text"
ESPERAS = [float(x) for x in os.environ.get("IA_ESPERAS", "45,20").split(",")]  # segundos de cada tentativa
# O strip tira a quebra de linha que costuma vir junto quando se cola a chave.
CHAVE = os.environ.get("GEMINI_API_KEY", "").strip()
GEMINI = "https://generativelanguage.googleapis.com/v1beta"
MODELO_GEMINI = "gemini-embedding-2"
PREFIXO_GEMINI = "task: classification | query: "  # este modelo recebe a tarefa dentro do próprio texto
ESPERAS_GEMINI = [8, 5]
PRAZO_GEMINI = 16  # segundos para ler o PDF e ouvir o Gemini; a resposta inteira tem 20, contando ligar o Python
VETORES_GEMINI = Path(__file__).resolve().parent / "vetores-gemini.json"
PRAZO_LEITURA = 8  # segundos para abrir o PDF. O leitor na internet tem poucas horas de processador por mês
MAX_PAGINAS = 30
MAX_LETRAS = 10_000  # por página, para a resposta não ficar enorme
TEMAS = {
    "fauna": "Fauna: animais, aves, mamíferos, peixes, ninhos, resgate de animais",
    "vegetacao": "Vegetação: árvores, mata, floresta, mudas, replantio, inventário florestal, parque",
    "agua": "Água: rio, nascente, vazão, captação de água, barragem, qualidade da água",
    "solo": "Solo: terreno, erosão, encosta, rocha, pedreira, sondagem, estrada",
}

# Palavras de cada assunto, sem acento. "morceg" vale para morcego e morcegos; "aves?$" só vale para ave e aves, e não avenida.
PALAVRAS = {tema: re.compile(palavras) for tema, palavras in {
    "fauna": r"fauna$|anima(l|is)$|aves?$|passar(o|os|inho|inhos)$|ninh|mamifer|peixe|morceg|repte?i(l|s)|cobras?$|serpente|anfibi|sapos?$|insetos?$|abelh|borbolet|oncas?$|capivar|tamandu|jacare|bichos?$|filhot|atropelament",
    "vegetacao": r"vegeta(l|is|cao)|floras?$|florest|arvore|matas?$|mudas?$|plant|replant|reflorest|orquid|bromeli|capim$|madeir|podas?$|podad|sementes?$|folha|raiz",
    "agua": r"aguas?$|rios?$|corrego|nascentes?$|vazao$|captac|barragem|barragens|hidric|lagoas?$|chuva|pocos?$|esgoto|efluente|turbidez|cachoeir|aquifer",
    "solo": r"solos?$|terras?$|terreno|eros(ao|oes)|encosta|rocha|pedreira|sondag|ravina|talude|deslizament|argil|areia|arenos|aterro|minera|escava",
}.items()}


class PdfRuim(Exception):
    """O arquivo não serve. A mensagem vai para a tela."""


class IaForaDoAr(Exception):
    """A IA está desligada, lenta, respondendo errado ou sem os vetores prontos."""


def limpar(texto):
    """Junta os espaços e tira o que o banco e o JSON não aceitam: o caractere zero e letras pela metade."""
    return " ".join(texto.replace("\0", " ").encode("utf-8", "ignore").decode().split())


def ler_pdf(dados):
    """Devolve o título (o texto com a letra maior da primeira página) e o texto de cada página."""
    try:
        with pymupdf.open(stream=dados, filetype="pdf") as pdf:
            if pdf.needs_pass:
                raise PdfRuim("Este PDF tem senha. Envie uma cópia sem senha.")
            if len(pdf) > MAX_PAGINAS:
                raise PdfRuim(f"Este PDF tem mais de {MAX_PAGINAS} páginas. Envie uma parte menor.")
            paginas = [limpar(p.get_text())[:MAX_LETRAS] for p in pdf]
            trechos = [s for b in pdf[0].get_text("dict")["blocks"] for l in b.get("lines", []) for s in l["spans"] if s["text"].strip()]
    except (RuntimeError, ValueError, IndexError):
        raise PdfRuim("Não foi possível ler este PDF. O arquivo parece estar com defeito.") from None
    if not any(paginas):
        raise PdfRuim("Este PDF não tem texto. Pode ser uma imagem escaneada.")
    maior = max((s["size"] for s in trechos), default=0)
    titulo = limpar(" ".join(s["text"] for s in trechos if s["size"] == maior))
    return titulo[:200] or "Laudo sem título", paginas


def ler_com_prazo(dados):
    """Lê o PDF em outro processo e o encerra se passar do prazo. Um PDF pequeno pode esconder tanto texto que a leitura
    levaria minutos, e só encerrando o processo ela para de gastar o processador."""
    # O processo novo procura as bibliotecas nos mesmos lugares que este, porque na internet elas podem ficar em outra pasta.
    ambiente = {**os.environ, "PYTHONPATH": os.pathsep.join(filter(None, sys.path))}
    try:
        r = subprocess.run([sys.executable, __file__, "--ler"], input=dados, stdout=subprocess.PIPE, timeout=PRAZO_LEITURA, env=ambiente)
    except subprocess.TimeoutExpired:
        raise PdfRuim("Este PDF é pesado demais. Envie uma versão mais simples.") from None
    if r.returncode:
        raise RuntimeError(f"A leitura do PDF parou com o código {r.returncode}")
    lido = json.loads(r.stdout)
    if "erro" in lido:
        raise PdfRuim(lido["erro"])
    return lido["titulo"], lido["paginas"]


def montar_pedido(textos):
    """Escreve o pedido no formato da IA em uso: Gemini quando há chave, Ollama quando não há."""
    if not CHAVE:
        corpo = {"model": MODELO, "input": [f"classification: {t}" for t in textos], "keep_alive": "10m", "options": OPCOES}
        return urllib.request.Request(f"{OLLAMA}/api/embed", json.dumps(corpo).encode(), {"Content-Type": "application/json"})
    corpo = {"requests": [{"model": f"models/{MODELO_GEMINI}", "content": {"parts": [{"text": PREFIXO_GEMINI + t}]}} for t in textos]}
    pedido = urllib.request.Request(f"{GEMINI}/models/{MODELO_GEMINI}:batchEmbedContents", json.dumps(corpo).encode(), {"Content-Type": "application/json"})
    pedido.add_unredirected_header("x-goog-api-key", CHAVE)  # se a resposta mandar para outro endereço, a chave não vai junto
    return pedido


def pedir(pedido, limite):
    """Envia o pedido e espera no máximo `limite` segundos ao todo. O timeout do urlopen, sozinho, recomeça a cada pedaço recebido."""
    chegou = {}

    def enviar():
        try:
            with urllib.request.urlopen(pedido, timeout=limite) as resposta:
                chegou["resposta"] = json.load(resposta)
        except Exception as erro:  # guarda para quem está esperando do lado de fora
            chegou["erro"] = erro

    linha = threading.Thread(target=enviar, daemon=True)
    linha.start()
    linha.join(limite)
    if "resposta" in chegou:
        return chegou["resposta"]
    raise chegou.get("erro") or TimeoutError("a IA demorou demais")


def conferir_vetores(numeros, quantos):
    """Não confia no que recebeu: confere quantidade, formato e números inválidos. Devolve todos com o mesmo tamanho."""
    v = np.array(numeros, dtype=float)
    if v.ndim != 2 or len(v) != quantos or not np.isfinite(v).all() or not v.any(axis=1).all():
        raise ValueError("A IA devolveu uma resposta estragada")
    return v / np.linalg.norm(v, axis=1, keepdims=True)


def vetores(textos, prazo=None):
    """Transforma cada texto em uma lista de números. Textos com sentido parecido ficam com números parecidos."""
    for tentativa, limite in enumerate(ESPERAS_GEMINI if CHAVE else ESPERAS):  # a primeira espera é maior porque o modelo pode estar carregando
        if CHAVE and prazo:  # um PDF demorado de ler deixa menos tempo para o Gemini
            limite = min(limite, prazo - time.monotonic())
            if limite <= 0:
                break
        try:
            numeros = pedir(montar_pedido(textos), limite)["embeddings"]
            return conferir_vetores([n["values"] for n in numeros] if CHAVE else numeros, len(textos))
        except (OSError, http.client.HTTPException, ValueError, KeyError, TypeError) as erro:
            # Com o Gemini, só o tipo e o código: o texto do erro pode trazer a chave junto.
            motivo = f"{type(erro).__name__} {getattr(erro, 'code', '')}" if CHAVE else erro
            print(f"IA, tentativa {tentativa + 1}: {motivo}", file=sys.stderr)
    raise IaForaDoAr


def ler_acervo():
    """Documentos publicados e os textos que viram vetores: primeiro os temas, depois um texto por documento."""
    docs = json.loads((RAIZ / "site/documentos.json").read_text(encoding="utf-8"))
    return docs, [*TEMAS.values(), *(f"{d['titulo']}. {' '.join(d['paginas'])}" for d in docs)]


def versao_gemini():
    """Muda quando o modelo ou os temas mudam. Os documentos ficam de fora porque o site publicado não os tem aqui."""
    return hashlib.sha256((MODELO_GEMINI + PREFIXO_GEMINI + json.dumps(TEMAS)).encode()).hexdigest()[:16]


def acervo_gemini():
    """Lê os vetores prontos. Se o arquivo faltar, for de outra versão ou estiver estragado, a IA fica de fora."""
    try:
        pronto = json.loads(VETORES_GEMINI.read_text(encoding="utf-8"))
        if pronto["versao"] != versao_gemini():
            raise ValueError("versão velha")
        docs = [{"id": d["id"], "titulo": d["titulo"]} for d in pronto["documentos"]]
        return docs, conferir_vetores(pronto["vetores"], len(TEMAS) + len(docs))
    except (OSError, ValueError, KeyError, TypeError) as erro:
        print(f"Vetores do Gemini fora de uso ({type(erro).__name__}). Rode: python ia/triagem.py --vetores", file=sys.stderr)
        raise IaForaDoAr from None


def acervo():
    """Vetores dos temas e dos documentos que já existem. No Ollama, calcula uma vez e guarda em dados/."""
    if CHAVE:
        docs, v = acervo_gemini()
        return docs, v[: len(TEMAS)], v[len(TEMAS):]
    docs, textos = ler_acervo()
    versao = hashlib.sha256((MODELO + json.dumps(OPCOES) + "\n".join(textos)).encode()).hexdigest()[:16]
    guardado = DADOS / f"vetores-{versao}.npy"
    try:
        v = np.load(guardado)
    except (OSError, ValueError, EOFError):  # ainda não existe ou está estragado
        v = vetores(textos)
        try:
            DADOS.mkdir(exist_ok=True)
            np.save(guardado, v)
        except OSError as erro:  # sem permissão ou sem espaço: usa agora e calcula de novo na próxima
            print(f"Não deu para guardar os vetores: {erro}", file=sys.stderr)
    return docs, v[: len(TEMAS)], v[len(TEMAS):]


def contar_palavras(titulo, texto):
    """Quantas palavras de cada assunto aparecem. No título vale três. Não usa IA, então nunca oscila."""
    def simples(t):
        return re.findall(r"[a-z]+", unicodedata.normalize("NFD", t.lower()).encode("ascii", "ignore").decode())
    palavras = simples(titulo) * 3 + simples(texto)
    return {tema: sum(bool(PALAVRAS[tema].match(p)) for p in palavras) for tema in TEMAS}


def decidir(contagem, notas_ia):
    """Junta as duas opiniões. Só dá um assunto como provável quando a IA e as palavras concordam."""
    por_palavras = sorted((t for t in TEMAS if contagem[t]), key=lambda t: -contagem[t])
    if not por_palavras:
        return "nenhum", []  # não fala de nenhum assunto do sistema
    primeiro = por_palavras[0]
    empate = len(por_palavras) > 1 and contagem[por_palavras[1]] == contagem[primeiro]
    if notas_ia is None:
        return ("duvida", por_palavras[:2]) if empate else ("palavras", [primeiro])
    da_ia = max(TEMAS, key=lambda t: notas_ia[t])
    if da_ia == primeiro and not empate:
        return "provavel", [primeiro]
    segundo = por_palavras[1] if empate and da_ia == primeiro else da_ia
    return "duvida", [primeiro, segundo]


def sugerir(titulo, paginas, prazo=None):
    """Sugere o assunto e os laudos parecidos. Se a IA falhar, segue só com a contagem de palavras."""
    texto = " ".join(p[:600] for p in paginas)[:5000]  # o modelo só lê um trecho; pega um pouco de cada página
    notas, parecidos = None, []
    try:
        docs, dos_temas, dos_docs = acervo()
        vetor = vetores([f"{titulo}. {texto}"], prazo)[0]
        notas = dict(zip(TEMAS, dos_temas @ vetor))
        parecidos = [{"id": docs[i]["id"], "titulo": docs[i]["titulo"]} for i in np.argsort(-(dos_docs @ vetor))[:3]]
    except (IaForaDoAr, ValueError, OSError):  # ValueError: o modelo mudou e os tamanhos não batem. OSError: sem a lista de documentos
        pass
    certeza, temas = decidir(contar_palavras(titulo, " ".join(paginas)), notas)
    if certeza == "nenhum":
        parecidos = []
    return {"certeza": certeza, "temas": temas, "parecidos": parecidos, "ia": notas is not None}


def gerar_vetores():
    """Prepara ia/vetores-gemini.json, para o site publicado não calcular tudo a cada PDF. Rodar de novo se os documentos mudarem."""
    if not CHAVE:
        sys.exit("Falta a chave. Coloque a GEMINI_API_KEY no ambiente e rode de novo.")
    docs, textos = ler_acervo()
    try:
        v = vetores(textos)
    except IaForaDoAr:
        sys.exit("O Gemini não respondeu. Nada foi gravado. Confira a chave e tente de novo.")
    pronto = {"versao": versao_gemini(), "documentos": [{"id": d["id"], "titulo": d["titulo"]} for d in docs], "vetores": np.round(v, 5).tolist()}
    VETORES_GEMINI.write_text(json.dumps(pronto, ensure_ascii=False), encoding="utf-8")
    print(f"{VETORES_GEMINI.name} pronto: {len(TEMAS)} temas e {len(docs)} documentos.")


def medir():
    print(f"IA em uso: {MODELO_GEMINI if CHAVE else MODELO}")
    casos = json.loads((RAIZ / "testes/laudos-novos.json").read_text(encoding="utf-8"))
    total = {"certo": 0, "dúvida com o certo entre os dois": 0, "errado": 0}
    com_ia = 0
    for c in casos:
        s = sugerir(c["titulo"], [c["texto"]])
        com_ia += s["ia"]
        certo = (c["tema"] in s["temas"]) if c["tema"] else not s["temas"]
        total["errado" if not certo else "certo" if len(s["temas"]) < 2 else "dúvida com o certo entre os dois"] += 1
        print(f"{'ok  ' if certo else 'ERRO'} {c['titulo']}: esperado {c['tema']}, veio {s['certeza']} {s['temas']}")
    print(total)
    print(f"A IA respondeu em {com_ia} de {len(casos)}. Nos outros, valeu só a contagem de palavras.")


def responder(dados):
    """Lê o PDF e devolve o título, o texto de cada página e a sugestão, ou { erro }."""
    prazo = time.monotonic() + PRAZO_GEMINI
    try:
        titulo, paginas = ler_com_prazo(dados)
    except PdfRuim as erro:
        return {"erro": str(erro)}
    return {"titulo": titulo, "paginas": paginas, "sugestao": sugerir(titulo, paginas, prazo)}


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    if "--medir" in sys.argv:
        medir()
    elif "--vetores" in sys.argv:
        gerar_vetores()
    elif "--ler" in sys.argv:
        try:
            titulo, paginas = ler_pdf(sys.stdin.buffer.read())
            print(json.dumps({"titulo": titulo, "paginas": paginas}))
        except PdfRuim as erro:
            print(json.dumps({"erro": str(erro)}))
    else:
        print(json.dumps(responder(sys.stdin.buffer.read())))
