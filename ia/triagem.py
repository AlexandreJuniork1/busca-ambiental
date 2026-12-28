"""Lê um laudo em PDF e sugere o assunto e os laudos parecidos.

A IA roda neste computador, pelo Ollama. Nenhum documento sai daqui.
Uso: python ia/triagem.py < laudo.pdf      (responde em JSON)
     python ia/triagem.py --medir          (mede os acertos nos documentos de exemplo)
"""
import hashlib
import http.client
import json
import os
import re
import sys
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
    """O Ollama está desligado, lento ou respondendo errado."""


def ler_pdf(dados):
    """Devolve o título (o texto com a letra maior da primeira página) e o texto de cada página."""
    try:
        with pymupdf.open(stream=dados, filetype="pdf") as pdf:
            if pdf.needs_pass:
                raise PdfRuim("Este PDF tem senha. Envie uma cópia sem senha.")
            if len(pdf) > 300:
                raise PdfRuim("Este PDF tem mais de 300 páginas. Envie uma parte menor.")
            paginas = [" ".join(p.get_text().split()) for p in pdf]
            trechos = [s for b in pdf[0].get_text("dict")["blocks"] for l in b.get("lines", []) for s in l["spans"] if s["text"].strip()]
    except (RuntimeError, ValueError, IndexError):
        raise PdfRuim("Não foi possível ler este PDF. O arquivo parece estar com defeito.") from None
    if not any(paginas):
        raise PdfRuim("Este PDF não tem texto. Pode ser uma imagem escaneada.")
    maior = max((s["size"] for s in trechos), default=0)
    titulo = " ".join(s["text"].strip() for s in trechos if s["size"] == maior)
    return titulo[:200] or "Laudo sem título", paginas


def vetores(textos):
    """Transforma cada texto em uma lista de números. Textos com sentido parecido ficam com números parecidos."""
    corpo = json.dumps({"model": MODELO, "input": [f"classification: {t}" for t in textos], "keep_alive": "10m", "options": OPCOES}).encode()
    pedido = urllib.request.Request(f"{OLLAMA}/api/embed", corpo, {"Content-Type": "application/json"})
    for tentativa, limite in enumerate(ESPERAS):  # a primeira espera é maior porque o modelo pode estar carregando
        try:
            with urllib.request.urlopen(pedido, timeout=limite) as resposta:
                v = np.array(json.load(resposta)["embeddings"], dtype=float)
            # Não confia na resposta: confere quantidade, formato e números inválidos.
            if v.ndim != 2 or len(v) != len(textos) or not np.isfinite(v).all() or not v.any(axis=1).all():
                raise ValueError("A IA devolveu uma resposta estragada")
            return v / np.linalg.norm(v, axis=1, keepdims=True)
        except (OSError, http.client.HTTPException, ValueError, KeyError, TypeError) as erro:
            print(f"IA, tentativa {tentativa + 1}: {erro}", file=sys.stderr)
    raise IaForaDoAr


def acervo():
    """Vetores dos temas e dos documentos que já existem. Calcula uma vez e guarda em dados/."""
    docs = json.loads((RAIZ / "site/documentos.json").read_text(encoding="utf-8"))
    textos = [*TEMAS.values(), *(f"{d['titulo']}. {' '.join(d['paginas'])}" for d in docs)]
    versao = hashlib.sha256((MODELO + json.dumps(OPCOES) + "\n".join(textos)).encode()).hexdigest()[:16]
    guardado = DADOS / f"vetores-{versao}.npy"
    try:
        v = np.load(guardado)
    except (OSError, ValueError, EOFError):  # ainda não existe ou está estragado
        v = vetores(textos)
        DADOS.mkdir(exist_ok=True)
        np.save(guardado, v)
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


def sugerir(titulo, paginas):
    """Sugere o assunto e os laudos parecidos. Se a IA falhar, segue só com a contagem de palavras."""
    texto = " ".join(p[:600] for p in paginas)[:5000]  # o modelo só lê um trecho; pega um pouco de cada página
    notas, parecidos = None, []
    try:
        docs, dos_temas, dos_docs = acervo()
        vetor = vetores([f"{titulo}. {texto}"])[0]
        notas = dict(zip(TEMAS, dos_temas @ vetor))
        parecidos = [{"id": docs[i]["id"], "titulo": docs[i]["titulo"]} for i in np.argsort(-(dos_docs @ vetor))[:3]]
    except (IaForaDoAr, ValueError):  # ValueError: o modelo mudou e os tamanhos não batem
        pass
    certeza, temas = decidir(contar_palavras(titulo, " ".join(paginas)), notas)
    if certeza == "nenhum":
        parecidos = []
    return {"certeza": certeza, "temas": temas, "parecidos": parecidos, "ia": notas is not None}


def medir():
    casos = json.loads((RAIZ / "testes/laudos-novos.json").read_text(encoding="utf-8"))
    total = {"certo": 0, "dúvida com o certo entre os dois": 0, "errado": 0}
    for c in casos:
        s = sugerir(c["titulo"], [c["texto"]])
        certo = (c["tema"] in s["temas"]) if c["tema"] else not s["temas"]
        total["errado" if not certo else "certo" if len(s["temas"]) < 2 else "dúvida com o certo entre os dois"] += 1
        print(f"{'ok  ' if certo else 'ERRO'} {c['titulo']}: esperado {c['tema']}, veio {s['certeza']} {s['temas']}")
    print(total)


def responder(dados):
    try:
        titulo, paginas = ler_pdf(dados)
    except PdfRuim as erro:
        return {"erro": str(erro)}
    return {"titulo": titulo, "paginas": len(paginas), "sugestao": sugerir(titulo, paginas)}


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    if "--medir" in sys.argv:
        medir()
    else:
        print(json.dumps(responder(sys.stdin.buffer.read())))
