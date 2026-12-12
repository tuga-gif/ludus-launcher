# -*- coding: utf-8 -*-
"""Os FPS da janela da frente, medidos de fora dela.

## Porque é o PresentMon, e não outra coisa

Contar frames de outro programa tem dois caminhos. Um é enganchar o `Present`
do DirectX por dentro do jogo, com uma DLL injectada -- é o que a overlay da
Steam e o RivaTuner fazem, e é exactamente o que os anti-cheat (EAC,
BattlEye, Vanguard) procuram. O outro é ler de fora os eventos que o próprio
Windows emite a cada `Present`, pelo ETW. É o que a Xbox Game Bar faz, e o
PresentMon (Intel, licença MIT) é a ferramenta que os lê. Nada entra no jogo.

## A permissão

O Windows só abre esses eventos a administradores ou a quem está no grupo
«Performance Log Users». O grupo procura-se pelo SID e não pelo nome, porque
o nome muda com a língua do Windows.

## O que aqui é puro

Tudo o que decide -- ler o CSV, contar, escolher o estado da permissão,
validar o SID -- vive em funções sem Windows por baixo. É o que o
`tests/test_fps_jogo.py` corre em qualquer máquina.
"""

import base64
import csv
import hashlib
import io
import json
import math
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import urllib.request
from collections import deque

VERSAO = "2.5.1"
NOME_EXE = "PresentMon-%s-x64.exe" % VERSAO
URL = ("https://github.com/GameTechDev/PresentMon/releases/download/v%s/%s"
       % (VERSAO, NOME_EXE))
SHA256 = "9bec3083069f58f911e6a512f4806db51a27bd096103087bc1d05ef54c80a191"

# «Performance Log Users», em qualquer língua.
SID_GRUPO = "S-1-5-32-559"
SESSAO = "LudusFPS"

JANELA_SEGUNDOS = 1.0
# Quanto tempo o último valor fica no ecrã quando deixam de chegar frames.
SEGURAR_SEGUNDOS = 1.5

_SID_DA_CONTA = re.compile(r"^S-1-5-21-[0-9-]+$")
_CLASSES_DO_AMBIENTE = ("progman", "workerw", "shell_traywnd")


def _campos(linha):
    try:
        return next(csv.reader([str(linha or "").strip()]))
    except StopIteration:
        return []


def indices_do_cabecalho(linha):
    """Onde estão o `ProcessID` e o `MsBetweenPresents`, ou None.

    Procura-se pelo nome e não pela posição: as colunas mudaram entre a 1.x e
    a 2.x do PresentMon, e voltam a mudar quando alguém actualizar a versão.
    """
    nomes = _campos(linha)
    try:
        return nomes.index("ProcessID"), nomes.index("MsBetweenPresents")
    except ValueError:
        return None


def frame_da_linha(linha, indices):
    """`(pid, ms)` de uma linha do CSV, ou None se a linha não servir."""
    if not indices:
        return None
    campos = _campos(linha)
    try:
        pid = int(campos[indices[0]])
        ms = float(campos[indices[1]])
    except (IndexError, ValueError):
        return None
    # O PresentMon escreve «NA» quando não sabe, e o float() já o recusou.
    # Zero, negativo ou NaN não é um intervalo entre frames.
    if pid <= 0 or not math.isfinite(ms) or not ms > 0:
        return None
    return pid, ms


def fps_recentes(amostras, agora, janela=JANELA_SEGUNDOS):
    """FPS dos frames que chegaram no último segundo, ou None.

    Sem frames recentes não há número. Um valor parado por cima de uma janela
    que deixou de desenhar é pior do que nenhum -- quem o lê acredita nele.
    """
    recentes = [ms for (quando, ms) in amostras
                if 0 <= agora - quando <= janela and math.isfinite(ms) and ms > 0]
    if not recentes:
        return None
    fps = int(round(1000.0 / (sum(recentes) / len(recentes))))
    return fps if fps >= 1 else None


def sids_do_csv(texto):
    """Os SIDs que o `whoami /groups /fo csv` (ou `/user`) escreveu."""
    sids = set()
    for campos in csv.reader(io.StringIO(texto or "")):
        for campo in campos:
            campo = campo.strip()
            if campo.startswith("S-1-"):
                sids.add(campo)
    return sids


def sid_da_conta_valido(sid):
    return bool(_SID_DA_CONTA.match(str(sid or "")))


def estado_da_permissao(e_admin, sids, configurado):
    """`pronto`, `falta_sessao` ou `falta_configurar`.

    `falta_sessao` existe porque juntar a conta ao grupo não muda o token de
    quem já tem sessão aberta: só vale depois de sair e voltar a entrar. Sem
    este estado, a pessoa aceitava o UAC, via «falta configurar» outra vez, e
    aceitava-o de novo sem nada mudar.
    """
    if e_admin or SID_GRUPO in (sids or ()):
        return "pronto"
    if configurado:
        return "falta_sessao"
    return "falta_configurar"


def comando_de_configuracao(sid):
    """O PowerShell que junta a conta ao grupo. Corre elevado.

    O único valor variável é o SID da conta, e só entra depois de validado:
    este texto corre como administrador, e nada vindo de fora pode lá chegar.
    Já estar no grupo conta como sucesso.
    """
    if not sid_da_conta_valido(sid):
        raise ValueError("SID de conta invalido")
    return (
        "$ErrorActionPreference = 'Stop'\n"
        "try { Add-LocalGroupMember -SID '%s' -Member '%s' }\n"
        "catch { if ($_.FullyQualifiedErrorId -like 'MemberExists*') { exit 0 }; exit 1 }\n"
        "exit 0\n" % (SID_GRUPO, sid)
    )


def classe_do_ambiente(nome):
    """Se a janela é o ambiente de trabalho ou a barra de tarefas."""
    return str(nome or "").lower() in _CLASSES_DO_AMBIENTE


def pids_do_ludus(cadeia):
    """Os processos pais que são o próprio Ludus.

    `cadeia` vai do pai mais perto para o mais longe. O backend é filho do
    Electron (às vezes com o `py.exe` pelo meio), e as janelas do Ludus
    pertencem ao Electron. Pára-se nele: o pai do Electron é o Explorador, e
    esse não é nosso. Sem Electron na cadeia (o backend corrido à mão), não se
    exclui ninguém -- excluir o terminal ou o editor era esconder o contador
    de janelas que não são do Ludus.
    """
    pids = set()
    for pid, nome in cadeia:
        pids.add(pid)
        baixo = str(nome or "").lower()
        if baixo.startswith("electron") or "ludus" in baixo:
            return pids
    return set()


def ficheiro_confere(caminho, sha256=SHA256):
    """Se o ficheiro existe e tem exactamente este SHA-256."""
    soma = hashlib.sha256()
    try:
        with open(caminho, "rb") as ficheiro:
            for bloco in iter(lambda: ficheiro.read(1 << 16), b""):
                soma.update(bloco)
    except OSError:
        return False
    return soma.hexdigest() == sha256


ESPERA_APOS_FALHA = 10.0


def _em_thread(funcao):
    threading.Thread(target=funcao, daemon=True, name="fps-leitura").start()


class Medidor:
    """Um PresentMon de cada vez, sempre para a janela da frente.

    `volta()` é chamada uma vez por segundo. Decide se é para medir, para quem,
    e troca de processo quando a janela da frente muda. A leitura do `stdout`
    corre à parte; `fps()` só olha para o que ela já juntou.
    """

    def __init__(self, arrancar, janela_da_frente, pode_medir,
                 relogio=time.monotonic, iniciar_leitura=None,
                 espera_apos_falha=ESPERA_APOS_FALHA, resolver_alvos=None,
                 encerrar_captura=None):
        self._arrancar = arrancar
        self._janela_da_frente = janela_da_frente
        self._pode_medir = pode_medir
        self._relogio = relogio
        self._iniciar_leitura = iniciar_leitura or _em_thread
        self._espera = espera_apos_falha
        self._trinco = threading.Lock()
        self._amostras = deque(maxlen=4096)
        self._processo = None
        self._pid = None
        self._falhou_pid = None
        self._falhou_em = None
        self._resolver_alvos = resolver_alvos
        self._alvos = []
        self._por_pid = {}
        self._encerrar_captura = encerrar_captura
        self._ultimo_fps_valido = None
        self._ultimo_fps_quando = None
        self._ultima_origem = None

    def fps(self):
        return self.leitura()[0]

    def leitura(self):
        with self._trinco:
            if self._processo is None:
                return None, None
            if self._resolver_alvos:
                agora = self._relogio()
                # Preferir frames da aplicação; só depois usar o compositor.
                for pids, origem in self._alvos:
                    candidatos = [self._por_pid.get(pid, ()) for pid in pids]
                    candidatos = [[(t, ms) for t, ms in grupo
                                   if 0 <= agora - t <= JANELA_SEGUNDOS]
                                  for grupo in candidatos]
                    grupo = max(candidatos, key=len, default=[])
                    valor = fps_recentes(grupo, agora)
                    if valor is not None:
                        self._ultimo_fps_valido = valor
                        self._ultimo_fps_quando = agora
                        self._ultima_origem = origem
                        return valor, origem
                # Sem frames recentes, segura-se o último valor um instante, para
                # o contador não piscar entre frames espaçados -- e com a origem
                # verdadeira. Mais do que isso seria mostrar FPS de um jogo que
                # já parou.
                if (self._ultimo_fps_valido is not None and
                        self._ultimo_fps_quando is not None and
                        agora - self._ultimo_fps_quando <= SEGURAR_SEGUNDOS):
                    return self._ultimo_fps_valido, self._ultima_origem
                return None, None
            amostras = list(self._amostras)
        valor = fps_recentes(amostras, self._relogio())
        if valor is not None:
            with self._trinco:
                self._ultimo_fps_valido = valor
                self._ultimo_fps_quando = self._relogio()
        elif (self._ultimo_fps_valido is not None and 
              self._ultimo_fps_quando is not None and 
              self._relogio() - self._ultimo_fps_quando <= SEGURAR_SEGUNDOS):
            with self._trinco:
                valor = self._ultimo_fps_valido
        return valor, "app"

    def volta(self):
        if not self._pode_medir():
            self.parar()
            return
        alvo = self._janela_da_frente()
        if self._resolver_alvos:
            alvos = self._resolver_alvos(alvo)
            with self._trinco:
                self._alvos = alvos
                permitidos = {pid for pids, _ in alvos for pid in pids}
                self._por_pid = {pid: frames for pid, frames in self._por_pid.items()
                                 if pid in permitidos}
            # Uma sessão contínua também vê processos filhos e o desktop.
            alvo = 0
        if alvo is None:
            self.parar()
            return
        agora = self._relogio()

        processo = self._processo
        if processo is not None and processo.poll() is not None:
            # Saiu sozinho: o jogo fechou, ou o Windows recusou a sessão.
            self._falhou_pid, self._falhou_em = self._pid, agora
            self.parar()

        if self._processo is not None and self._pid == alvo:
            return
        # Só a mesma janela espera. Outra janela é outra tentativa.
        if (self._falhou_pid == alvo and self._falhou_em is not None
                and agora - self._falhou_em < self._espera):
            return

        self.parar()
        try:
            processo = self._arrancar(None if self._resolver_alvos else alvo)
        except Exception:
            self._falhou_pid, self._falhou_em = alvo, agora
            return
        with self._trinco:
            self._amostras.clear()
            self._processo = processo
            self._pid = alvo
        self._iniciar_leitura(lambda: self._ler(processo, alvo))

    def _ler(self, processo, alvo):
        indices = None
        for linha in processo.stdout:
            if isinstance(linha, bytes):
                linha = linha.decode("utf-8", "replace")
            # Até aparecer o cabeçalho, o que vier antes não é CSV.
            if indices is None:
                indices = indices_do_cabecalho(linha)
                continue
            frame = frame_da_linha(linha, indices)
            if frame is None:
                continue
            with self._trinco:
                if self._processo is not processo:
                    return
                if self._resolver_alvos:
                    if any(frame[0] in pids for pids, _ in self._alvos):
                        self._por_pid.setdefault(frame[0], deque(maxlen=4096)).append(
                            (self._relogio(), frame[1]))
                elif frame[0] == alvo:
                    self._amostras.append((self._relogio(), frame[1]))

    def parar(self):
        with self._trinco:
            processo = self._processo
            self._processo = None
            self._pid = None
            self._amostras.clear()
            self._por_pid.clear()
            self._ultimo_fps_valido = None
            self._ultimo_fps_quando = None
        if processo is None:
            return
        if self._encerrar_captura:
            self._encerrar_captura(processo)
            return
        try:
            processo.terminate()
            processo.wait(timeout=3)
        except Exception:
            try:
                processo.kill()
            except Exception:
                pass


PASTA = os.path.join(os.path.expanduser("~"), ".subludus")
FICHEIRO_ESTADO = os.path.join(PASTA, "fps_jogo.json")

# Sem isto cada `whoami` e cada PresentMon abria uma consola preta por cima
# do que a pessoa estivesse a fazer.
_SEM_JANELA = 0x08000000


def e_windows():
    return sys.platform == "win32"


def caminho_da_ferramenta():
    return os.path.join(PASTA, "bin", NOME_EXE)


def _apagar(caminho):
    try:
        os.remove(caminho)
    except OSError:
        pass


def _correr(argumentos):
    resultado = subprocess.run(argumentos, capture_output=True, timeout=15,
                               creationflags=_SEM_JANELA)
    # O `whoami` escreve na página de código da consola. Os SIDs são ASCII.
    return resultado.stdout.decode("utf-8", "replace")


def garantir_ferramenta(abrir=None):
    """O caminho do PresentMon, descarregado e conferido. Levanta RuntimeError."""
    abrir = abrir or urllib.request.urlopen
    destino = caminho_da_ferramenta()
    if ficheiro_confere(destino):
        return destino
    os.makedirs(os.path.dirname(destino), exist_ok=True)
    parcial = destino + ".part"
    try:
        pedido = urllib.request.Request(URL, headers={"User-Agent": "Ludus"})
        with abrir(pedido, timeout=60) as resposta, open(parcial, "wb") as ficheiro:
            shutil.copyfileobj(resposta, ficheiro)
    except Exception as erro:
        _apagar(parcial)
        raise RuntimeError("Could not download PresentMon: " + str(erro))
    if not ficheiro_confere(parcial):
        _apagar(parcial)
        raise RuntimeError("Could not download PresentMon: the file did not "
                           "match the expected checksum.")
    os.replace(parcial, destino)
    return destino


def arrancar_presentmon(pid):
    """Arranca o PresentMon para um processo. Confere o hash antes, sempre."""
    caminho = caminho_da_ferramenta()
    if not ficheiro_confere(caminho):
        _apagar(caminho)
        raise RuntimeError("PresentMon does not match its checksum.")
    return subprocess.Popen(
        [caminho] + (["--process_id", str(int(pid))] if pid is not None else []) + [
         "--output_stdout", "--no_console_stats",
         # A sessão ETW sobrevive a um PresentMon morto à força; esta opção
         # fecha a que tiver ficado para trás.
         "--stop_existing_session", "--session_name", SESSAO] +
         # Se o backend morrer sem parar isto, sai sozinho com a janela.
        (["--terminate_on_proc_exit"] if pid is not None else []),
        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
        stdin=subprocess.DEVNULL, creationflags=_SEM_JANELA,
        text=True, encoding="utf-8", errors="replace", bufsize=1)


def encerrar_presentmon(processo):
    """Fechar a sessão ETW antes do processo; terminate() deixa-a viva."""
    try:
        subprocess.run(
            [caminho_da_ferramenta(), '--session_name', SESSAO,
             '--terminate_existing_session'],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            stdin=subprocess.DEVNULL, creationflags=_SEM_JANELA, timeout=5)
        processo.wait(timeout=3)
    except (OSError, subprocess.TimeoutExpired):
        try:
            processo.kill()
            processo.wait(timeout=3)
        except (OSError, subprocess.TimeoutExpired):
            pass


def _ler_marca():
    try:
        with open(FICHEIRO_ESTADO, encoding="utf-8") as ficheiro:
            return bool(json.load(ficheiro).get("configurado"))
    except (OSError, ValueError, AttributeError):
        return False


def _guardar_marca():
    os.makedirs(PASTA, exist_ok=True)
    with open(FICHEIRO_ESTADO, "w", encoding="utf-8") as ficheiro:
        json.dump({"configurado": True}, ficheiro)


def _e_admin():
    try:
        import ctypes
        return bool(ctypes.windll.shell32.IsUserAnAdmin())
    except Exception:
        return False


# O token de um processo não ganha grupos enquanto ele corre: o estado só
# muda ao configurar (que limpa isto) ou numa sessão nova (que é outro
# processo). Sem a cache, era um `whoami` por segundo.
_permissao_em_cache = None


def permissao():
    global _permissao_em_cache
    if not e_windows():
        return "nao_suportado"
    if _permissao_em_cache is None:
        try:
            sids = sids_do_csv(_correr(["whoami", "/groups", "/fo", "csv", "/nh"]))
        except Exception:
            sids = set()
        _permissao_em_cache = estado_da_permissao(_e_admin(), sids, _ler_marca())
    return _permissao_em_cache


def configurar_permissao():
    """Um UAC que junta esta conta ao grupo. Levanta RuntimeError."""
    import instalador
    texto = _correr(["whoami", "/user", "/fo", "csv", "/nh"])
    sid = next((s for s in sids_do_csv(texto) if sid_da_conta_valido(s)), "")
    if not sid:
        raise RuntimeError("Could not read this Windows account.")
    codificado = base64.b64encode(
        comando_de_configuracao(sid).encode("utf-16-le")).decode("ascii")
    try:
        processo = instalador._arrancar_elevado(
            "powershell.exe",
            "-NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand " + codificado,
            None)
    except OSError:
        raise RuntimeError("The administrator permission was not given.")
    try:
        limite = time.monotonic() + 180
        while processo.vivo():
            if time.monotonic() > limite:
                raise RuntimeError("Windows took too long to answer.")
            time.sleep(0.25)
        if processo.codigo_saida() != 0:
            raise RuntimeError("Windows did not add your account to the "
                               "Performance Log Users group.")
    finally:
        processo.fechar()
    _guardar_marca()


_monitor_actual = None


def monitor_actual():
    monitor = _monitor_actual
    return dict(monitor) if monitor else None


def janela_da_frente():
    """O pid da janela em primeiro plano, se for para medir. Senão None."""
    import ctypes
    from ctypes import wintypes
    global _monitor_actual
    _monitor_actual = None

    class MONITORINFO(ctypes.Structure):
        _fields_ = [("cbSize", wintypes.DWORD), ("rcMonitor", wintypes.RECT),
                    ("rcWork", wintypes.RECT), ("dwFlags", wintypes.DWORD)]

    user32 = ctypes.windll.user32
    # Os handles são de 64 bits; o restype por omissão (int) cortava-os.
    user32.GetForegroundWindow.restype = wintypes.HWND
    user32.GetForegroundWindow.argtypes = []
    user32.IsWindowVisible.argtypes = [wintypes.HWND]
    user32.IsWindowVisible.restype = wintypes.BOOL
    user32.IsIconic.argtypes = [wintypes.HWND]
    user32.IsIconic.restype = wintypes.BOOL
    user32.GetClassNameW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
    user32.GetClassNameW.restype = ctypes.c_int
    user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
    user32.GetWindowThreadProcessId.restype = wintypes.DWORD
    user32.MonitorFromWindow.restype = wintypes.HMONITOR
    user32.MonitorFromWindow.argtypes = [wintypes.HWND, wintypes.DWORD]
    user32.GetMonitorInfoW.argtypes = [wintypes.HMONITOR, ctypes.POINTER(MONITORINFO)]
    user32.GetMonitorInfoW.restype = wintypes.BOOL

    janela = user32.GetForegroundWindow()
    if not janela or not user32.IsWindowVisible(janela) or user32.IsIconic(janela):
        return None
    classe = ctypes.create_unicode_buffer(64)
    user32.GetClassNameW(janela, classe, 64)
    if classe_do_ambiente(classe.value):
        return None
    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(janela, ctypes.byref(pid))
    if not pid.value or pid.value in _pids_do_ludus():
        return None
    monitor = user32.MonitorFromWindow(janela, 2)          # MONITOR_DEFAULTTONEAREST
    info = MONITORINFO()
    info.cbSize = ctypes.sizeof(info)
    if not monitor or not user32.GetMonitorInfoW(monitor, ctypes.byref(info)):
        return None
    rect = info.rcMonitor
    _monitor_actual = {"x": rect.left, "y": rect.top,
                       "width": rect.right - rect.left,
                       "height": rect.bottom - rect.top}
    return pid.value


def ludus_a_frente():
    """Se a janela em primeiro plano é a do próprio Ludus.

    Aí não há jogo para medir. O que sobrava era o ambiente de trabalho, que num
    ecrã parado quase não desenha: lia-se «2 FPS» por cima do Ludus.
    """
    try:
        import ctypes
        from ctypes import wintypes
        user32 = ctypes.windll.user32
        user32.GetForegroundWindow.restype = wintypes.HWND
        user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
        pid = wintypes.DWORD()
        user32.GetWindowThreadProcessId(user32.GetForegroundWindow(), ctypes.byref(pid))
    except (AttributeError, OSError, ImportError):
        return False
    return bool(pid.value) and pid.value in _pids_do_ludus()


_ludus_em_cache = None


def _pids_do_ludus():
    global _ludus_em_cache
    if _ludus_em_cache is None:
        try:
            import psutil
            cadeia = [(p.pid, p.name()) for p in psutil.Process().parents()]
        except Exception:
            cadeia = []
        _ludus_em_cache = pids_do_ludus(cadeia) | {os.getpid()}
    return _ludus_em_cache


_medidor = None
_desktop_cache = (0.0, set())


def pids_do_desktop():
    """O DWM da nossa sessão, mesmo sem poder abrir o processo protegido."""
    global _desktop_cache
    agora = time.monotonic()
    if agora - _desktop_cache[0] < 10:
        return _desktop_cache[1]
    import ctypes
    from ctypes import wintypes
    sessao = wintypes.DWORD()
    pids = set()
    if ctypes.windll.kernel32.ProcessIdToSessionId(os.getpid(), ctypes.byref(sessao)):
        # ProcessIdToSessionId sobre dwm.exe pode dar acesso negado. O
        # tasklist fornece o número da sessão sem abrir o processo protegido.
        try:
            texto = _correr(['tasklist', '/fi', 'IMAGENAME eq dwm.exe', '/fo', 'csv', '/nh'])
            for campos in csv.reader(io.StringIO(texto)):
                if (len(campos) >= 4 and campos[0].lower() == 'dwm.exe'
                        and campos[3] == str(sessao.value)):
                    pids.add(int(campos[1]))
        except (OSError, ValueError, subprocess.TimeoutExpired):
            pass
    _desktop_cache = agora, pids
    return pids


def alvos_da_janela(pid):
    """Processos da aplicação e, como alternativa identificada, o desktop."""
    import psutil
    aplicacao = {pid} if pid else set()
    if pid:
        try:
            aplicacao.update(p.pid for p in psutil.Process(pid).children(recursive=True))
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            pass
    return [(aplicacao, 'app'), (pids_do_desktop(), 'desktop')]


def arrancar_vigia(ext_ligada):
    """Arranca o vigia uma vez. `ext_ligada()` diz se a extensão está ligada."""
    global _medidor
    if not e_windows() or _medidor is not None:
        return False

    def pode_medir():
        return (ext_ligada() and permissao() == "pronto"
                and os.path.isfile(caminho_da_ferramenta()))

    medidor = Medidor(arrancar_presentmon, janela_da_frente, pode_medir,
                      resolver_alvos=alvos_da_janela,
                      encerrar_captura=encerrar_presentmon)
    _medidor = medidor

    def ciclo():
        while True:
            try:
                medidor.volta()
            except Exception:
                pass
            time.sleep(1.0)

    threading.Thread(target=ciclo, daemon=True, name="fps-vigia").start()
    return True


def fps_actual():
    return _medidor.fps() if _medidor is not None else None


def estado():
    return {"suportado": e_windows(), "permissao": permissao(),
            "ferramenta": os.path.isfile(caminho_da_ferramenta()),
            "origem": _medidor.leitura()[1] if _medidor else None}


def configurar():
    """Descarrega o PresentMon e, se faltar, pede a permissão. RuntimeError."""
    global _permissao_em_cache
    if not e_windows():
        raise RuntimeError("In-game FPS only works on Windows.")
    garantir_ferramenta()
    if permissao() == "falta_configurar":
        configurar_permissao()
        _permissao_em_cache = None
