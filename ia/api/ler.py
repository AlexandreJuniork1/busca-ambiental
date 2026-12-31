"""Recebe um PDF pela internet e devolve o texto e a sugestão. Roda na Vercel; a raiz do projeto lá é a pasta ia/."""
import hmac
import json
import os
import re
import sys
from http.server import BaseHTTPRequestHandler
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))  # o triagem.py fica na pasta de cima
import triagem  # noqa: E402

MAX_BYTES = 4_000_000


class handler(BaseHTTPRequestHandler):  # a Vercel exige este nome
    def do_POST(self):
        try:
            status, corpo = self.ler()
        except Exception as erro:  # registra só o tipo, porque o texto do erro pode trazer dado do pedido
            print(f"Falha na leitura: {type(erro).__name__}", file=sys.stderr)
            status, corpo = 500, {"erro": "Não foi possível ler o PDF agora. Tente de novo."}
        self.responder(status, corpo)

    def ler(self):
        """Confere tudo antes de receber o arquivo. Sem o segredo certo, nem olha o resto."""
        # Aceita o segredo do site no ar e o de uma publicação em andamento, para o site no ar não parar enquanto a prévia é testada.
        segredos = [s for nome in ("LEITOR_SEGREDO", "LEITOR_SEGREDO_NOVO") if (s := os.environ.get(nome, "").strip())]
        recebido = self.headers.get("Authorization", "").encode("latin-1", "replace")
        # compare_digest leva sempre o mesmo tempo, então a demora não dá pista do segredo.
        if not any(hmac.compare_digest(recebido, f"Bearer {s}".encode()) for s in segredos):
            return 401, {"erro": "Acesso não autorizado."}
        if self.headers.get_content_type() != "application/pdf":
            return 415, {"erro": "Envie um arquivo PDF."}
        tamanho = self.headers.get("Content-Length", "")
        if not re.fullmatch(r"[0-9]+", tamanho):
            return 400, {"erro": "Falta o tamanho do arquivo. Envie o PDF de novo."}
        # Compara também a quantidade de algarismos, porque um número gigante nem vira int.
        if len(tamanho) > 10 or int(tamanho) > MAX_BYTES:
            return 413, {"erro": "O PDF pode ter até 4 MB. Envie um arquivo menor."}
        dados = self.rfile.read(int(tamanho))
        if len(dados) < int(tamanho):
            return 400, {"erro": "O PDF chegou incompleto. Envie de novo."}
        lido = triagem.responder(dados)
        return (400 if "erro" in lido else 200), lido

    def recusar(self):
        self.responder(405, {"erro": "Este endereço só aceita POST com um PDF."})

    do_GET = do_HEAD = do_PUT = do_PATCH = do_DELETE = do_OPTIONS = recusar

    def responder(self, status, corpo):
        dados = json.dumps(corpo, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(dados)))
        if status == 405:
            self.send_header("Allow", "POST")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(dados)
