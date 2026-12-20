"""Abrir um jogo, e saber dizer porque é que não abriu.

Havia três sítios a abrir jogos, cada um à sua maneira, e todos com as mesmas
falhas silenciosas:

- **Sem a pasta do jogo como pasta de trabalho.** Muitos jogos procuram os
  ficheiros a partir dela: abriam e fechavam logo, sem mensagem nenhuma.
- **Com as DLL do Ludus à frente das do sistema.** O executável do PyInstaller
  chama `SetDllDirectory` e isso passa para os programas que abre; um jogo que
  precise do `vcruntime140.dll` apanhava o do Ludus, de outra versão.
- **Sem tratar a recusa do Windows.** Um jogo que exige administrador dá o erro
  740, e quem carregava em Jogar não via nada.
"""

import hashlib
import os
from pathlib import Path
import shutil
import platform
import subprocess
import sys
import time

from emulador_preparar import PastaDeDllsLimpa, ambiente_do_emulador

EXTENSOES = (".exe", ".bat", ".cmd", ".lnk")
_PRECISA_DE_ADMIN = 740
_RECUSADO = 1223            # carregou em «Não» na janela do administrador
_BLOQUEADO = (225, 226)     # o antivírus travou o ficheiro
_FORMATO_ERRADO = (193, 216)

# O que o Windows devolve quando o programa nem chega a arrancar.
_FALHAS_AO_ARRANCAR = {
    0xC0000135: "missing_runtime",   # falta uma DLL
    0xC0000139: "missing_runtime",   # a DLL é de outra versão
    0xC000007B: "missing_runtime",   # a DLL é de 32 bits num jogo de 64
    0xC0000142: "missing_runtime",   # uma DLL não conseguiu iniciar
}

MENSAGENS = {
    "linux_runner": "Para abrir um .exe no Linux, instale o umu-run (Proton) ou o Wine. "
                    "Se o jogo é da Steam, instale e abra pela Steam.",
    "linux_exit": "O jogo fechou durante a inicialização. Confira a compatibilidade com Proton ou Wine e o executável escolhido.",
    "linux_format": "Escolha o .exe do jogo ou um executável nativo do Linux.",
    "not_installed": "This game is not installed yet, or Ludus does not know where it is. "
                     "Choose its folder to play.",
    "no_exe": "Ludus could not tell which file starts this game. Choose it once and it is remembered.",
    "exe_gone": "The file that starts this game is no longer there. Your antivirus may have removed it.",
    "installer": "This download is still an installer. Install the game first, then come back to play.",
    "admin_refused": "Windows asked for permission to open this game and it was refused.",
    "blocked": "Your antivirus blocked this game from opening.",
    "wrong_format": "Windows cannot open this file. Choose the file that starts the game.",
    "missing_runtime": "The game could not start because Windows is missing a component. Install "
                       "Microsoft Visual C++ and DirectX (they usually come in the game's "
                       "\"_CommonRedist\" folder) and try again.",
    "failed": "The game could not be opened.",
}


class NaoAbriu(Exception):
    """O jogo não abriu. `codigo` diz porquê, para a página oferecer a saída."""

    def __init__(self, codigo, detalhe=""):
        super().__init__(MENSAGENS[codigo])
        self.codigo = codigo
        self.detalhe = detalhe


def ambiente_do_jogo():
    """O ambiente do Ludus, sem o que é só dele.

    Os `LUDUS_*` levam a chave que protege a API local; um jogo não tem nada
    que a saber.
    """
    ambiente = ambiente_do_emulador()
    for nome in list(ambiente):
        alto = nome.upper()
        if alto.startswith(("LUDUS_", "_PYI_", "_MEIPASS", "ELECTRON_", "PYTHON", "SUPABASE_")):
            del ambiente[nome]
    nossa = getattr(sys, "_MEIPASS", None)
    if nossa:
        for nome in list(ambiente):
            if nome.upper() == "PATH":
                ambiente[nome] = os.pathsep.join(
                    p for p in ambiente[nome].split(os.pathsep)
                    if os.path.normcase(p).rstrip("\\/") != os.path.normcase(nossa))
    return ambiente


def motor_linux():
    # O diretório do jogo não pode fornecer o próprio programa de compatibilidade.
    busca = os.pathsep.join(p for p in os.get_exec_path() if os.path.isabs(p))
    for nome in ("umu-run", "wine", "wine64"):
        caminho = shutil.which(nome, path=busca)
        if caminho:
            return caminho
    raise NaoAbriu("linux_runner")


def comando_linux(exe, destino=None):
    """Reutiliza o ambiente da instalação mesmo para binários em subpastas."""
    ambiente = ambiente_do_jogo()
    if not exe.lower().endswith(".exe"):
        if destino or exe.lower().endswith((".lnk", ".cmd", ".bat")) or not os.access(exe, os.X_OK):
            raise NaoAbriu("linux_format")
        return [exe], ambiente
    motor = motor_linux()
    base = Path.home() / ".subludus" / "prefixes"
    pasta = Path(destino or os.path.dirname(exe)).resolve()

    def prefixo(p):
        return base / hashlib.sha256(os.fsencode(str(p))).hexdigest()[:24]

    local = prefixo(pasta)
    if not destino and not local.exists():
        local = next((prefixo(p) for p in pasta.parents if prefixo(p).is_dir()), local)
    local.mkdir(mode=0o700, parents=True, exist_ok=True)
    for chave in ("WINEARCH", "STEAM_COMPAT_DATA_PATH", "GAMEID", "STORE"):
        ambiente.pop(chave, None)
    ambiente["WINEPREFIX"] = str(local)
    return [motor, exe], ambiente


def _pelo_windows(caminho, verbo=None):
    """Abre como o Explorador abriria. Serve os atalhos e o pedido de administrador."""
    import ctypes
    shell = ctypes.WinDLL("shell32", use_last_error=True)
    shell.ShellExecuteW.restype = ctypes.c_void_p
    devolveu = shell.ShellExecuteW(None, ctypes.c_wchar_p(verbo), ctypes.c_wchar_p(caminho), None,
                                   ctypes.c_wchar_p(os.path.dirname(caminho)), 1) or 0
    if devolveu <= 32:
        erro = ctypes.get_last_error()
        raise NaoAbriu("admin_refused" if erro == _RECUSADO or verbo == "runas" else
                       "blocked" if erro in _BLOQUEADO else "failed", f"ShellExecute {devolveu}/{erro}")


def abrir(caminho, espera=1.5):
    """Abre o jogo na pasta dele. Levanta `NaoAbriu` se não der.

    Espera um instante para apanhar o jogo que morre logo por lhe faltar uma
    DLL: aí o Windows abre o processo na mesma, e só o código de saída o conta.
    """
    caminho = os.path.abspath(caminho)
    if not os.path.isfile(caminho):
        raise NaoAbriu("exe_gone", caminho)
    windows = platform.system() == "Windows"
    with PastaDeDllsLimpa():
        if windows and not caminho.lower().endswith(".exe"):
            _pelo_windows(caminho)
            return None
        opcoes = {}
        if windows:
            # Grupo próprio: fechar o Ludus não leva o jogo atrás.
            opcoes["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP
        else:
            opcoes["start_new_session"] = True
        try:
            linux = platform.system() == "Linux"
            comando, ambiente = comando_linux(caminho) if linux else ([caminho], ambiente_do_jogo())
            processo = subprocess.Popen(
                comando, cwd=os.path.dirname(caminho), env=ambiente,
                stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL, **opcoes)
        except OSError as erro:
            numero = getattr(erro, "winerror", None)
            if numero == _PRECISA_DE_ADMIN:
                _pelo_windows(caminho, "runas")
                return None
            codigo = ("blocked" if numero in _BLOQUEADO else
                      "wrong_format" if numero in _FORMATO_ERRADO else "failed")
            raise NaoAbriu(codigo, str(erro)) from erro
    limite = time.monotonic() + espera
    while time.monotonic() < limite:
        saida = processo.poll()
        if saida is not None:
            codigo = _FALHAS_AO_ARRANCAR.get(saida & 0xFFFFFFFF)
            if codigo:
                raise NaoAbriu(codigo, hex(saida & 0xFFFFFFFF))
            if linux and saida != 0:
                raise NaoAbriu("linux_exit", str(saida))
            break
        time.sleep(0.1)
    return processo.pid


def e_instalador(caminho):
    """Se o ficheiro é o instalador do jogo, e não o jogo."""
    nome = os.path.basename(caminho or "").lower()
    return nome.startswith(("setup", "install"))


def ficheiro_aceitavel(caminho):
    """Se o ficheiro escolhido pela pessoa pode ser o do jogo. (ok, motivo)"""
    caminho = str(caminho or "").strip()
    if not caminho or not os.path.isabs(caminho) or not os.path.isfile(caminho):
        return False, "That file no longer exists."
    if platform.system() == "Windows":
        if not caminho.lower().endswith(EXTENSOES):
            return False, "Choose a file that starts the game (.exe, .bat or a shortcut)."
        windows = os.path.normcase(os.path.realpath(os.environ.get("SystemRoot") or r"C:\Windows"))
        if os.path.normcase(os.path.realpath(caminho)).startswith(windows + os.sep):
            return False, "That is a Windows file, not a game."
    if e_instalador(caminho):
        return False, "That is the installer. Run it first, then choose the installed game."
    return True, ""
