# -*- coding: utf-8 -*-
"""O que o Ludus prepara antes de abrir um jogo num emulador externo.

Cada emulador tem o seu primeiro arranque: o PCSX2 abre um assistente em vez
do jogo, o PPSSPP portátil guarda os saves ao lado do .exe (e perdiam-se ao
desinstalar) e o Dolphin pergunta se pode enviar estatísticas. Aqui trata-se
disso, sem tocar em nada que a pessoa já tenha configurado.

Também se reconhece a consola de uma imagem de disco (.iso, .bin) pelo que
está lá dentro, para quem acrescenta um jogo à mão.
"""
import os
import platform
import re
import shutil
import subprocess
import sys
import time

# ── Reconhecer uma imagem de disco ──────────────────────────────────────────

_SECTOR = 2048
# (bytes por sector, onde começam os dados): ISO normal, e as imagens em bruto
# (.bin) em modo 2 e em modo 1.
_FORMATOS = ((2048, 0), (2352, 24), (2352, 16))


def _ler_sectores(ficheiro, primeiro, quantos, passo, desvio):
    dados = b""
    for n in range(primeiro, primeiro + quantos):
        ficheiro.seek(n * passo + desvio)
        dados += ficheiro.read(_SECTOR)
    return dados


def _ficheiros_da_raiz(ficheiro, volume, passo, desvio):
    """Nome → (sector, tamanho) da pasta de raiz de um volume ISO 9660."""
    raiz = int.from_bytes(volume[158:162], "little")
    tamanho = int.from_bytes(volume[166:170], "little")
    dados = _ler_sectores(ficheiro, raiz, min(16, max(1, -(-tamanho // _SECTOR))), passo, desvio)
    achados, i = {}, 0
    while i < len(dados):
        comprimento = dados[i]
        if not comprimento:
            # Os registos não atravessam sectores: salta para o seguinte.
            i = (i // _SECTOR + 1) * _SECTOR
            continue
        registo = dados[i:i + comprimento]
        if len(registo) > 33:
            nome = registo[33:33 + registo[32]].split(b";")[0].upper()
            achados[nome] = (int.from_bytes(registo[2:6], "little"),
                             int.from_bytes(registo[10:14], "little"))
        i += comprimento
    return achados


def sistema_da_imagem(caminho):
    """PS1, PS2, PSP, GCN ou WII, pelo conteúdo da imagem; None se não se sabe."""
    try:
        with open(caminho, "rb") as ficheiro:
            cabecalho = ficheiro.read(32)
            if cabecalho[0x18:0x1C] == b"\x5d\x1c\x9e\xa3":
                return "WII"
            if cabecalho[0x1C:0x20] == b"\xc2\x33\x9f\x3d":
                return "GCN"
            for passo, desvio in _FORMATOS:
                volume = _ler_sectores(ficheiro, 16, 1, passo, desvio)
                if volume[1:6] != b"CD001":
                    continue
                if volume[8:40].strip().startswith(b"PSP"):
                    return "PSP"
                raiz = _ficheiros_da_raiz(ficheiro, volume, passo, desvio)
                if b"UMD_DATA.BIN" in raiz:
                    return "PSP"
                if b"SYSTEM.CNF" in raiz:
                    arranque = _ler_sectores(ficheiro, raiz[b"SYSTEM.CNF"][0], 1, passo, desvio).upper()
                    return "PS2" if b"BOOT2" in arranque else ("PS1" if b"BOOT" in arranque else None)
                return None
    except OSError:
        pass
    return None


# ── Onde cada emulador guarda os dados ──────────────────────────────────────

def documentos():
    """A pasta Documentos verdadeira (pode estar no OneDrive ou noutro disco)."""
    if platform.system() == "Windows":
        try:
            import ctypes
            from ctypes import wintypes
            caminho = ctypes.create_unicode_buffer(wintypes.MAX_PATH)
            # CSIDL_PERSONAL = 5: a pasta Documentos do utilizador.
            if ctypes.windll.shell32.SHGetFolderPathW(None, 5, None, 0, caminho) == 0 and caminho.value:
                return caminho.value
        except Exception:
            pass
    return os.path.join(os.path.expanduser("~"), "Documents")


def dados_do_pcsx2_em_linux(executavel):
    """~/.config/PCSX2, ou a pasta própria do Flatpak quando é esse que abre."""
    if os.path.basename(executavel) == "net.pcsx2.PCSX2":
        return os.path.join(os.path.expanduser("~"), ".var", "app", "net.pcsx2.PCSX2", "config", "PCSX2")
    base = os.environ.get("XDG_CONFIG_HOME") or ""
    if not os.path.isabs(base):
        base = os.path.join(os.path.expanduser("~"), ".config")
    return os.path.join(base, "PCSX2")


# ── PCSX2: saltar o assistente de configuração ──────────────────────────────
#
# Sem PCSX2.ini o PCSX2 abre um assistente de várias páginas em vez do jogo, e
# no fim o comando continua por configurar. Este ficheiro é o que o próprio
# PCSX2 2.8.2 escreve, com o assistente dado por feito e o comando 1 ligado ao
# teclado e ao primeiro comando. O que aqui falta fica com o valor de origem.

_TECLAS_DO_PCSX2 = (
    ("Up", "Up", "DPadUp"), ("Right", "Right", "DPadRight"),
    ("Down", "Down", "DPadDown"), ("Left", "Left", "DPadLeft"),
    ("Triangle", "I", "FaceNorth"), ("Circle", "L", "FaceEast"),
    ("Cross", "K", "FaceSouth"), ("Square", "J", "FaceWest"),
    ("Select", "Backspace", "Back"), ("Start", "Return", "Start"),
    ("L1", "Q", "LeftShoulder"), ("L2", "1", "+LeftTrigger"),
    ("R1", "E", "RightShoulder"), ("R2", "3", "+RightTrigger"),
    ("L3", "2", "LeftStick"), ("R3", "4", "RightStick"),
    ("LUp", "W", "-LeftY"), ("LRight", "D", "+LeftX"),
    ("LDown", "S", "+LeftY"), ("LLeft", "A", "-LeftX"),
    ("RUp", "T", "-RightY"), ("RRight", "H", "+RightX"),
    ("RDown", "G", "+RightY"), ("RLeft", "F", "-RightX"),
)

_INICIO_DO_PCSX2 = """[UI]
SettingsVersion = 1
InhibitScreensaver = true
ConfirmShutdown = true
DoubleClickTogglesFullscreen = true
SetupWizardIncomplete = false

[EmuCore]
EnablePatches = true
EnableFastBoot = true

[InputSources]
Keyboard = true
Mouse = true
SDL = true
DInput = false
XInput = false
SDLControllerEnhancedMode = true
SDLPS5PlayerLED = true

[Hotkeys]
ToggleFullscreen = Keyboard/Alt & Keyboard/Return
Screenshot = Keyboard/F8
LoadStateFromSlot = Keyboard/F3
SaveStateToSlot = Keyboard/F1
NextSaveStateSlot = Keyboard/F2
PreviousSaveStateSlot = Keyboard/Shift & Keyboard/F2
OpenPauseMenu = Keyboard/Escape
ToggleFrameLimit = Keyboard/F4
TogglePause = Keyboard/Space
HoldTurbo = Keyboard/Period

[Pad]
MultitapPort1 = false
MultitapPort2 = false

[Pad1]
Type = DualShock2
LargeMotor = SDL-0/LargeMotor
SmallMotor = SDL-0/SmallMotor
"""


def configuracao_do_pcsx2():
    linhas = [_INICIO_DO_PCSX2.rstrip("\n")]
    for botao, tecla, comando in _TECLAS_DO_PCSX2:
        linhas.append(botao + " = Keyboard/" + tecla)
        linhas.append(botao + " = SDL-0/" + comando)
    return "\n".join(linhas) + "\n"


def preparar_pcsx2(pasta_de_dados):
    """Deixa o PCSX2 pronto a abrir jogos. True se escreveu a configuração.

    Uma configuração acabada nunca se altera. A que ficou a meio do assistente
    guarda-se ao lado antes de ser substituída: com ela o PCSX2 voltava a
    abrir o assistente em todos os arranques.
    """
    ficheiro = os.path.join(pasta_de_dados, "inis", "PCSX2.ini")
    if os.path.isfile(ficheiro):
        with open(ficheiro, encoding="utf-8", errors="replace") as f:
            if not re.search(r"(?mi)^\s*SetupWizardIncomplete\s*=\s*true\s*$", f.read()):
                return False
        shutil.copyfile(ficheiro, ficheiro + ".antes-do-ludus")
    os.makedirs(os.path.dirname(ficheiro), exist_ok=True)
    provisorio = ficheiro + ".part"
    with open(provisorio, "w", encoding="utf-8", newline="\n") as f:
        f.write(configuracao_do_pcsx2())
    os.replace(provisorio, ficheiro)
    return True


# ── PPSSPP: os saves fora da pasta do programa ──────────────────────────────

def preparar_instalacao(chave, pasta):
    """Depois de extrair um emulador, antes de o dar por instalado.

    Com um `installed.txt` vazio ao lado do .exe, o PPSSPP guarda os saves em
    Documentos\\PPSSPP em vez de os pôr na pasta que o Ludus apaga ao
    desinstalar ou ao mudar de versão.
    """
    if chave == "ppsspp" and platform.system() == "Windows":
        with open(os.path.join(pasta, "installed.txt"), "w", encoding="utf-8"):
            pass


def guardar_saves(pasta_do_emulador, pasta_dos_emuladores):
    """Tira os saves da pasta de um emulador que vai ser apagada.

    As instalações da 2.0.0 têm o `memstick` do PPSSPP lá dentro. Vai para
    Documentos\\PPSSPP; se já houver lá uma, fica ao lado dos emuladores.
    Devolve para onde foi, ou "" se não havia nada.
    """
    for raiz, pastas, _ficheiros in os.walk(pasta_do_emulador):
        if "memstick" not in pastas:
            continue
        origem = os.path.join(raiz, "memstick")
        if not any(nomes for _r, _p, nomes in os.walk(origem)):
            return ""
        destino = os.path.join(documentos(), "PPSSPP")
        if os.path.exists(destino):
            destino = os.path.join(pasta_dos_emuladores,
                                   "ppsspp-saves-" + time.strftime("%Y%m%d-%H%M%S"))
        os.makedirs(os.path.dirname(destino), exist_ok=True)
        shutil.move(origem, destino)
        return destino
    return ""


# ── Dolphin: sem a pergunta das estatísticas ────────────────────────────────

# Só diz que a pergunta já foi feita. O envio continua como estiver na
# configuração da pessoa; por omissão, desligado.
ARGUMENTOS_DO_DOLPHIN = ("-C", "Dolphin.Analytics.PermissionAsked=True")


# ── O Visual C++ da Microsoft ───────────────────────────────────────────────

# Versão actual para Windows de 64 bits, no endereço permanente da Microsoft.
SITE_DO_VISUAL_CPP = "https://aka.ms/vc14/vc_redist.x64.exe"


def instalar_visual_cpp():
    """Instalador da Microsoft com assinatura válida, sem reiniciar o PC."""
    import tempfile
    import urllib.request
    from urllib.parse import urlparse
    if platform.system() != "Windows":
        raise ValueError("O Visual C++ só é necessário no Windows.")
    from arranque_jogos import ambiente_do_jogo
    ambiente = ambiente_do_jogo()
    with tempfile.TemporaryDirectory(prefix="ludus-vc-") as pasta:
        exe = os.path.join(pasta, "vc_redist.x64.exe")
        with urllib.request.urlopen(SITE_DO_VISUAL_CPP, timeout=60) as resposta:
            alvo = urlparse(resposta.geturl())
            host = alvo.hostname or ""
            if alvo.scheme != "https" or not (host.endswith(".microsoft.com") or host == "aka.ms"):
                raise ValueError("Origem do Visual C++ não reconhecida.")
            with open(exe, "xb") as f:
                while True:
                    bloco = resposta.read(256 * 1024)
                    if not bloco:
                        break
                    if f.tell() + len(bloco) > 80 * 1024**2:
                        raise ValueError("O instalador excede o tamanho esperado.")
                    f.write(bloco)
        powershell = os.path.join(os.environ.get("SystemRoot", r"C:\Windows"),
                                  "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
        verificar = ("$s=Get-AuthenticodeSignature -LiteralPath '.\\vc_redist.x64.exe'; "
                     "if ($s.Status -ne 'Valid' -or $s.SignerCertificate.Subject "
                     "-notmatch '(^|, )CN=Microsoft Corporation(,|$)') {exit 1}")
        with PastaDeDllsLimpa():
            resultado = subprocess.run([powershell, "-NoProfile", "-NonInteractive", "-Command", verificar],
                                       cwd=pasta, env=ambiente, timeout=60, capture_output=True,
                                       creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            if resultado.returncode:
                raise ValueError("Não foi possível confirmar a assinatura da Microsoft.")
            codigo = subprocess.run([exe, "/install", "/passive", "/norestart"],
                                    cwd=pasta, env=ambiente, timeout=900).returncode
        if codigo == 3010:
            raise ValueError("Visual C++ instalado. Reinicie o Windows antes de jogar.")
        if codigo not in (0, 1638):
            raise ValueError(f"O instalador do Visual C++ não terminou (código {codigo}).")
_BIBLIOTECAS = {
    "pcsx2": ("msvcp140.dll", "vcruntime140.dll", "vcruntime140_1.dll"),
    "dolphin": ("msvcp140.dll", "msvcp140_atomic_wait.dll",
                "vcruntime140.dll", "vcruntime140_1.dll"),
}


def falta_o_visual_cpp(chave, executavel):
    """True se o emulador não vai arrancar por faltarem as bibliotecas do C++."""
    if platform.system() != "Windows" or chave not in _BIBLIOTECAS:
        return False
    sistema = os.path.join(os.environ.get("SystemRoot") or r"C:\Windows", "System32")
    pastas = (os.path.dirname(os.path.abspath(executavel)), sistema)
    return any(not any(os.path.isfile(os.path.join(p, dll)) for p in pastas)
               for dll in _BIBLIOTECAS[chave])


# ── Linux: a janela de escolher ficheiros e o lixo ──────────────────────────

def janela_em_linux(titulo, tipos=(), varios=False, pasta=False):
    """A janela do próprio ambiente (zenity ou kdialog), ou None se não houver.

    O pacote de Linux não leva o tkinter: sem isto a janela nunca aparecia e o
    Ludus tomava-o por «cancelado».
    """
    if shutil.which("zenity"):
        comando = ["zenity", "--file-selection", "--title=" + titulo]
        comando += ["--file-filter=" + nome + " | " + padrao for nome, padrao in tipos]
        if varios:
            comando += ["--multiple", "--separator=\n"]
        if pasta:
            comando += ["--directory"]
    elif shutil.which("kdialog"):
        filtro = "\n".join(padrao + "|" + nome for nome, padrao in tipos)
        comando = ["kdialog", "--title", titulo]
        if varios:
            comando += ["--multiple", "--separate-output"]
        comando += (["--getexistingdirectory", os.path.expanduser("~")] if pasta
                    else ["--getopenfilename", os.path.expanduser("~"), filtro])
    else:
        return None
    try:
        saida = subprocess.run(comando, capture_output=True, text=True, timeout=300,
                               env=ambiente_do_emulador()).stdout
    except (OSError, subprocess.SubprocessError):
        return []
    return [os.path.normpath(linha) for linha in saida.splitlines() if linha.strip()]


def para_o_lixo(caminho):
    """Manda um ficheiro para o lixo do utilizador (norma do freedesktop.org)."""
    from urllib.parse import quote
    base = os.environ.get("XDG_DATA_HOME") or ""
    if not os.path.isabs(base):
        base = os.path.join(os.path.expanduser("~"), ".local", "share")
    ficheiros, notas = (os.path.join(base, "Trash", n) for n in ("files", "info"))
    os.makedirs(ficheiros, mode=0o700, exist_ok=True)
    os.makedirs(notas, mode=0o700, exist_ok=True)
    original = os.path.abspath(caminho)
    raiz, extensao = os.path.splitext(os.path.basename(original))
    for n in range(1000):
        nome = raiz + ("." + str(n) if n else "") + extensao
        nota = os.path.join(notas, nome + ".trashinfo")
        try:
            # "x": quem cria a nota fica com o nome; a norma pede-a primeiro.
            with open(nota, "x", encoding="utf-8") as f:
                f.write("[Trash Info]\nPath=" + quote(original) + "\nDeletionDate="
                        + time.strftime("%Y-%m-%dT%H:%M:%S") + "\n")
        except FileExistsError:
            continue
        try:
            shutil.move(original, os.path.join(ficheiros, nome))
        except OSError:
            os.remove(nota)
            raise
        return not os.path.exists(original)
    return False


# ── Abrir o programa ────────────────────────────────────────────────────────

def ambiente_do_emulador():
    """O ambiente sem o que o empacotamento do Ludus lhe acrescentou.

    No Linux o Ludus corre dentro de um AppImage e de um executável do
    PyInstaller; os dois mexem no LD_LIBRARY_PATH, e o emulador carregava as
    bibliotecas do Ludus em vez das suas.
    """
    ambiente = dict(os.environ)
    if platform.system() == "Windows":
        return ambiente
    raiz = ambiente.get("APPDIR") or ""
    original = ambiente.pop("LD_LIBRARY_PATH_ORIG", None)
    if original is not None:
        ambiente["LD_LIBRARY_PATH"] = original
    elif getattr(sys, "frozen", False):
        ambiente.pop("LD_LIBRARY_PATH", None)
    if raiz and ambiente.get("LD_LIBRARY_PATH"):
        ambiente["LD_LIBRARY_PATH"] = ":".join(
            p for p in ambiente["LD_LIBRARY_PATH"].split(":") if p and not p.startswith(raiz))
    if not ambiente.get("LD_LIBRARY_PATH"):
        ambiente.pop("LD_LIBRARY_PATH", None)
    for nome in ("APPDIR", "APPIMAGE", "ARGV0", "OWD", "GSETTINGS_SCHEMA_DIR"):
        ambiente.pop(nome, None)
    return ambiente


class PastaDeDllsLimpa:
    """Enquanto se abre um programa, tira a pasta do PyInstaller das DLL.

    O executável do PyInstaller chama `SetDllDirectory`, e isso passa para os
    programas que ele abre: o emulador ia buscar o `vcruntime140.dll` do Ludus.
    """

    def __enter__(self):
        self._definir(None)

    def __exit__(self, *_):
        self._definir(getattr(sys, "_MEIPASS", None))

    @staticmethod
    def _definir(pasta):
        if platform.system() == "Windows" and getattr(sys, "frozen", False):
            try:
                import ctypes
                ctypes.windll.kernel32.SetDllDirectoryW(pasta)
            except Exception:
                pass
