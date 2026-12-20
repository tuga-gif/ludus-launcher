# -*- coding: utf-8 -*-
"""O lado do backend do `motor_torrent.exe` (ver `engines/motor_torrent.py`).

Lança o motor uma vez, quando o primeiro torrent precisa dele, e fala com ele
por stdin/stdout. Um fio lê as linhas que ele manda e guarda o último estado de
cada torrent; o backend pergunta aqui em vez de perguntar ao processo.

Se o motor morrer a meio, o próximo pedido volta a lançá-lo. Os torrents que
lá estavam perdem-se com ele, e o `estado` passa a devolver `None` — que o
backend já trata como "sem notícias" e acaba por cair para o aria2.
"""

import json
import os
import subprocess
import sys
import threading
import time

NOME_DO_EXE = "motor_torrent.exe" if os.name == "nt" else "motor_torrent"

# Sem resposta neste tempo, o motor é dado como avariado.
#
# Era 20 s, e não chega: o motor é um .exe do PyInstaller que, a cada arranque,
# desempacota ~30 MB para a pasta temporária -- e é aí que o antivírus o
# analisa. Num PC com o Defender a olhar para tudo, isso passa dos 20 s, e o
# download caía calado para o aria2, que num magnet pode ficar parado nos
# metadados para sempre (medido: 90 s a 0 % com 1 par, no mesmo magnet que no
# Swarm arranca em 5 s a encher a linha). Esperar mais é muito mais barato.
_ESPERA_POR_ARRANQUE = 60
_ESPERA_POR_ADICIONAR = 30


def _pastas_candidatas():
    aqui = os.path.dirname(os.path.abspath(__file__))
    raiz = os.path.dirname(aqui)
    # Na app instalada, o backend.exe e o motor_torrent.exe ficam lado a lado
    # na pasta resources do Electron — é a primeira pasta da lista.
    pastas = [os.path.dirname(os.path.abspath(sys.executable)), raiz,
              os.path.join(raiz, "resources"), aqui]
    # Em desenvolvimento não há motor compilado na pasta: serve o do Ludus
    # instalado, que é o mesmo programa.
    local = os.environ.get("LOCALAPPDATA")
    if local:
        pastas.append(os.path.join(local, "Programs", "LudusLauncher", "resources"))
    return pastas


def comando():
    """O comando que lança o motor, ou `None` se não houver motor nesta máquina.

    Primeiro o executável compilado. Em desenvolvimento, serve também um Python
    com o libtorrent apontado por `LUDUS_TORRENT_PYTHON` (o `RUN_DEV.bat` não o
    precisa: só quem quiser testar o motor sem compilar).
    """
    for pasta in _pastas_candidatas():
        candidato = os.path.join(pasta, NOME_DO_EXE)
        if os.path.isfile(candidato):
            return [candidato]
    python = os.environ.get("LUDUS_TORRENT_PYTHON", "")
    if python and os.path.isfile(python):
        return [python, "-I", os.path.join(os.path.dirname(os.path.abspath(__file__)),
                                           "motor_torrent.py")]
    return None


def disponivel():
    return comando() is not None


class Motor:
    def __init__(self, comando_fn=comando, popen=subprocess.Popen):
        self._comando_fn = comando_fn
        self._popen = popen
        self._proc = None
        self._estados = {}
        self._respostas = {}
        self._pronto = threading.Event()
        self._trinco = threading.Lock()
        self._escrita = threading.Lock()
        self.versao = ""
        # Quando chegou o último "estados". O motor manda-os de segundo a
        # segundo; um motor vivo calado há muito tempo está encravado.
        self._ultimo_estado = time.monotonic()

    # ── processo ─────────────────────────────────────────────────────────
    def _vivo(self):
        return self._proc is not None and self._proc.poll() is None

    def arrancar(self):
        """Garante que o motor está a correr. Devolve True se ficou pronto."""
        with self._trinco:
            if self._vivo():
                # Já está a correr — pronto, ou a arrancar porque outro
                # download o lançou agora mesmo. Relançá-lo aqui matava o
                # arranque do outro: basta esperar pelo mesmo «pronto».
                if self._pronto.is_set():
                    return True
                return self._pronto.wait(_ESPERA_POR_ARRANQUE)
            cmd = self._comando_fn()
            if not cmd:
                return False
            self._parar_sem_trinco()
            self._pronto.clear()
            self._estados = {}
            self._respostas = {}
            self._ultimo_estado = time.monotonic()
            bandeiras = 0x08000000 if os.name == "nt" else 0   # CREATE_NO_WINDOW
            try:
                self._proc = self._popen(
                    cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                    stderr=subprocess.DEVNULL, creationflags=bandeiras,
                    encoding="utf-8", errors="replace", bufsize=1)
            except OSError:
                self._proc = None
                return False
            threading.Thread(target=self._ler, args=(self._proc,), daemon=True).start()
        return self._pronto.wait(_ESPERA_POR_ARRANQUE)

    def _ler(self, proc):
        for linha in proc.stdout:
            try:
                mensagem = json.loads(linha)
            except ValueError:
                continue
            if proc is not self._proc:
                # Linhas atrasadas de um motor que já foi substituído: os
                # estados dele são de torrents que já não existem.
                continue
            evento = mensagem.get("ev")
            if evento == "pronto":
                self.versao = mensagem.get("versao") or ""
                self._pronto.set()
            elif evento == "estados":
                self._estados = mensagem.get("torrents") or {}
                self._ultimo_estado = time.monotonic()
            elif evento == "adicionado":
                resposta = self._respostas.get(mensagem.get("id"))
                if resposta is not None:
                    resposta["dados"] = mensagem
                    resposta["evento"].set()
        # O stdout fechou: o motor saiu. O próximo pedido lança outro. Só se
        # mexe no `_pronto` se este ainda for o processo actual — o fio de um
        # motor antigo não pode apagar o arranque de um novo.
        if proc is self._proc:
            self._pronto.clear()

    def _enviar(self, mensagem):
        proc = self._proc
        if proc is None or proc.poll() is not None:
            return False
        try:
            with self._escrita:
                proc.stdin.write(json.dumps(mensagem, ensure_ascii=False) + "\n")
                proc.stdin.flush()
            return True
        except (OSError, ValueError):
            return False

    def _parar_sem_trinco(self):
        proc, self._proc = self._proc, None
        if proc is None:
            return
        try:
            proc.stdin.close()   # o motor fecha sozinho quando o stdin fecha
            proc.wait(timeout=5)
        except Exception:
            try:
                proc.kill()
            except Exception:
                pass

    def parar(self):
        with self._trinco:
            self._parar_sem_trinco()

    def reiniciar(self):
        """Mata o motor e lança outro. Devolve True se o novo ficou pronto.

        Para quando o motor deixou de responder a meio: os torrents que lá
        estavam têm de ser adicionados outra vez por quem os pediu (o libtorrent
        verifica o que já está no disco e continua de onde ia).
        """
        with self._trinco:
            self._parar_sem_trinco()
            self._pronto.clear()
        return self.arrancar()

    def aquecer(self):
        """Lança o motor em fundo, para estar pronto antes do primeiro magnet.

        O primeiro arranque é o lento (o antivírus a analisar o que o .exe
        desempacota). Fazê-lo quando a app abre tira essa espera do clique em
        «Instalar» -- e o motor parado não gasta nada: sem torrents, não liga
        a ninguém.
        """
        if not self.disponivel_aqui():
            return False
        threading.Thread(target=self.arrancar, daemon=True, name="motor-torrent").start()
        return True

    def disponivel_aqui(self):
        return bool(self._comando_fn())

    def vivo(self):
        return self._vivo()

    def encravado(self, segundos=15):
        """Vivo, mas sem mandar estados há `segundos` -- não vale a pena esperar."""
        return self._vivo() and self._pronto.is_set() and \
            time.monotonic() - self._ultimo_estado > segundos

    # ── torrents ─────────────────────────────────────────────────────────
    def adicionar(self, ident, magnet, pasta, nome="", trackers=(), limite_bps=0):
        """`(ok, erro)`. Espera pela resposta do motor."""
        if not self.arrancar():
            return False, "o motor de torrents não arrancou"
        resposta = {"evento": threading.Event(), "dados": None}
        self._respostas[ident] = resposta
        self._enviar({"cmd": "limite", "bps": int(limite_bps or 0)})
        enviado = self._enviar({"cmd": "adicionar", "id": ident, "magnet": magnet,
                                "pasta": pasta, "nome": nome,
                                "trackers": list(trackers or [])})
        if not enviado or not resposta["evento"].wait(_ESPERA_POR_ADICIONAR):
            self._respostas.pop(ident, None)
            return False, "o motor de torrents não respondeu"
        self._respostas.pop(ident, None)
        dados = resposta["dados"] or {}
        return bool(dados.get("ok")), dados.get("erro") or ""

    def estado(self, ident):
        if not self._vivo():
            return None
        return self._estados.get(ident)

    def pausar(self, ident):
        self._enviar({"cmd": "pausar", "id": ident})

    def retomar(self, ident):
        self._enviar({"cmd": "retomar", "id": ident})

    def procurar_pares(self, ident):
        self._enviar({"cmd": "procurar_pares", "id": ident})

    def remover(self, ident):
        self._enviar({"cmd": "remover", "id": ident})
        self._estados.pop(ident, None)

    def limite(self, bps):
        self._enviar({"cmd": "limite", "bps": int(bps or 0)})


# Um motor só para a app toda: uma sessão de BitTorrent partilhada por todos
# os torrents, como num cliente normal.
motor = Motor()
