# -*- coding: utf-8 -*-
"""Jogar no Ludus os jogos de consola que já estão no disco.

O GameBase guardava o ficheiro e ficava por aí: para jogar era preciso sair da
app, instalar um emulador e ir à procura do ficheiro. Aqui o jogo abre-se a
partir da biblioteca.

## Dois caminhos, conforme a consola

  * **Dentro do Ludus** — NES, SNES, Game Boy, GBA, N64, DS, PS1 e as Sega
    correm num emulador de navegador (EmulatorJS, núcleos Libretro em
    WebAssembly). Não se instala nada.
  * **Emulador externo** — PS2, PSP, GameCube e Wii não correm num navegador
    com desempenho que se aguente. Para essas o Ludus abre o emulador que a
    pessoa já tem (PCSX2, PPSSPP, Dolphin) com o jogo carregado.

## O que o cliente pode e não pode dizer

O cliente nunca manda um caminho. Manda o **id** de um jogo, e o id só vale se
sair da lista que o servidor fez ao percorrer as pastas — é isso que impede um
`../../` de chegar a um `open()` ou a um `Popen`.

O executável do emulador externo também não vem do pedido: escolhe-se numa
janela do sistema aberta pelo servidor. Uma rota que aceitasse o caminho no
corpo era uma rota para correr qualquer programa desta máquina.

## Porque é que o emulador corre noutra origem

O código do emulador vem de um CDN. Na origem da app teria o `localStorage`
(onde está a sessão) e a API local à mão. Por isso a página de jogo
(`/gamebase/jogar`, em 127.0.0.1) só desenha a moldura; o emulador vive num
`<iframe>` servido pelo outro nome do mesmo servidor (`localhost`), que para o
navegador é outra origem: armazenamento separado — os saves ficam lá — e sem
token da API, que o Electron só entrega à moldura principal da origem da app.
O ficheiro do jogo é lido pela página de fora e passado por `postMessage`.
"""
import hashlib
import json
import os
import platform
import re
import subprocess
import threading
import time
import zipfile

import emulador_preparar as preparar
from caminhos import LUDUS_FOLDER

VERSAO_EMULATORJS = "4.2.3"
CDN_EMULATORJS = "https://cdn.emulatorjs.org"

# Acima disto o ficheiro não se carrega para dentro do navegador.
TAMANHO_MAXIMO_NO_LUDUS = 1536 * 1024 * 1024
# Um jogo de disco extraído para o emulador externo.
TAMANHO_MAXIMO_EXTRAIDO = 12 * 1024 * 1024 * 1024

ARQUIVOS = (".zip", ".7z", ".rar")
_RESTOS_DE_DOWNLOAD = (".aria2", ".tmp", ".part", ".crdownload")

# `nucleo` é o nome do núcleo no EmulatorJS; `externo` é a chave em EXTERNOS.
# As extensões são as que identificam a consola sem margem para dúvida: um
# ".iso" ou um ".bin" tanto é de PS1 como de PS2, PSP ou GameCube, e esses só
# se aceitam pela pasta onde estão.
SISTEMAS = {
    "NES":  {"nome": "Nintendo (NES)",        "nucleo": "nes",    "ext": (".nes", ".fds", ".unf", ".unif")},
    "SNES": {"nome": "Super Nintendo",        "nucleo": "snes",   "ext": (".sfc", ".smc", ".swc", ".fig")},
    "GB":   {"nome": "Game Boy",              "nucleo": "gb",     "ext": (".gb",)},
    "GBC":  {"nome": "Game Boy Color",        "nucleo": "gb",     "ext": (".gbc",)},
    "GBA":  {"nome": "Game Boy Advance",      "nucleo": "gba",    "ext": (".gba",)},
    "N64":  {"nome": "Nintendo 64",           "nucleo": "n64",    "ext": (".n64", ".z64", ".v64")},
    "NDS":  {"nome": "Nintendo DS",           "nucleo": "nds",    "ext": (".nds",)},
    "PS1":  {"nome": "PlayStation",           "nucleo": "psx",    "ext": (".chd", ".pbp")},
    "MD":   {"nome": "Mega Drive / Genesis",  "nucleo": "segaMD", "ext": (".md", ".gen", ".smd")},
    "SMS":  {"nome": "Master System",         "nucleo": "segaMS", "ext": (".sms",)},
    "GG":   {"nome": "Game Gear",             "nucleo": "segaGG", "ext": (".gg",)},
    "PSP":  {"nome": "PlayStation Portable",  "externo": "ppsspp",  "ext": (".cso",)},
    "PS2":  {"nome": "PlayStation 2",         "externo": "pcsx2",   "ext": ()},
    "GCN":  {"nome": "GameCube",              "externo": "dolphin", "ext": (".gcm", ".rvz", ".gcz")},
    "WII":  {"nome": "Wii",                   "externo": "dolphin", "ext": (".wbfs", ".wad")},
}

# Nomes de pasta que querem dizer a mesma consola.
_OUTROS_NOMES = {"GC": "GCN", "NGC": "GCN", "GAMECUBE": "GCN", "PSX": "PS1",
                 "PS": "PS1", "GENESIS": "MD", "MEGADRIVE": "MD"}

# O que cada consola aceita além das extensões que a identificam.
_EXT_DE_DISCO = (".iso", ".bin", ".img", ".chd", ".pbp", ".cso", ".gcm",
                 ".rvz", ".gcz", ".wbfs", ".ciso")
# Servem a várias consolas; fora das pastas do GameBase lê-se o que têm dentro.
_IMAGENS_AMBIGUAS = (".iso", ".bin", ".img")
_ACEITES_NA_PASTA = {
    "PS1": _EXT_DE_DISCO, "PS2": _EXT_DE_DISCO, "PSP": _EXT_DE_DISCO,
    "GCN": _EXT_DE_DISCO, "WII": _EXT_DE_DISCO,
}

EXTERNOS = {
    "pcsx2": {
        "nome": "PCSX2",
        "site": "https://pcsx2.net",
        "descarregar": "https://pcsx2.net/downloads/",
        "argumentos": lambda jogo: [jogo],
        "sitios": (r"PCSX2\pcsx2-qt.exe", r"PCSX2\pcsx2.exe"),
        "linux": ("pcsx2-qt", "pcsx2", "net.pcsx2.PCSX2"),
    },
    "ppsspp": {
        "nome": "PPSSPP",
        "site": "https://www.ppsspp.org",
        "descarregar": "https://www.ppsspp.org/download/",
        "argumentos": lambda jogo: [jogo],
        "sitios": (r"PPSSPP\PPSSPPWindows64.exe", r"PPSSPP\PPSSPPWindows.exe"),
        "linux": ("PPSSPPSDL", "PPSSPPQt", "ppsspp", "org.ppsspp.PPSSPP"),
    },
    "dolphin": {
        "nome": "Dolphin",
        "site": "https://dolphin-emu.org",
        "descarregar": "https://dolphin-emu.org/download/",
        "argumentos": lambda jogo: [*preparar.ARGUMENTOS_DO_DOLPHIN, "-e", jogo],
        "sitios": (r"Dolphin\Dolphin.exe", r"Dolphin-x64\Dolphin.exe"),
        # Só "dolphin-emu": no KDE, "dolphin" é o gestor de ficheiros.
        "linux": ("dolphin-emu", "org.DolphinEmu.dolphin-emu"),
    },
}

_FICHEIRO_DE_CONFIGURACAO = os.path.join(LUDUS_FOLDER, "emulador.json")
_cadeado = threading.Lock()


# ── Configuração ────────────────────────────────────────────────────────────

def _ler_configuracao():
    try:
        with open(_FICHEIRO_DE_CONFIGURACAO, encoding="utf-8") as ficheiro:
            dados = json.load(ficheiro)
        if isinstance(dados, dict):
            return dados
    except (OSError, ValueError):
        pass
    return {}


def _escrever_configuracao(dados):
    os.makedirs(os.path.dirname(_FICHEIRO_DE_CONFIGURACAO), exist_ok=True)
    provisorio = _FICHEIRO_DE_CONFIGURACAO + ".novo"
    with open(provisorio, "w", encoding="utf-8") as ficheiro:
        json.dump(dados, ficheiro, ensure_ascii=False, indent=2)
    os.replace(provisorio, _FICHEIRO_DE_CONFIGURACAO)


def _alterar_configuracao(mudar):
    with _cadeado:
        dados = _ler_configuracao()
        mudar(dados)
        _escrever_configuracao(dados)


# ── Reconhecer um ficheiro ──────────────────────────────────────────────────

def sistema_da_pasta(nome_da_pasta):
    """A consola a que uma pasta do GameBase corresponde, ou None."""
    nome = (nome_da_pasta or "").strip().upper().replace(" ", "").replace("-", "")
    nome = _OUTROS_NOMES.get(nome, nome)
    return nome if nome in SISTEMAS else None


def sistema_pela_extensao(nome_do_ficheiro):
    """A consola que a extensão identifica sozinha, ou None se for ambígua."""
    extensao = os.path.splitext(nome_do_ficheiro or "")[1].lower()
    for sistema, dados in SISTEMAS.items():
        if extensao in dados["ext"]:
            return sistema
    return None


def _sistema_dentro_do_zip(caminho):
    """A consola do primeiro ficheiro reconhecível dentro de um .zip."""
    try:
        with zipfile.ZipFile(caminho) as arquivo:
            for nome in arquivo.namelist()[:200]:
                sistema = sistema_pela_extensao(nome)
                if sistema:
                    return sistema
    except (OSError, zipfile.BadZipFile):
        pass
    return None


def reconhecer(caminho, sistema_da_sua_pasta=None):
    """A consola de um ficheiro, ou None se não for um jogo que se saiba abrir."""
    nome = os.path.basename(caminho)
    extensao = os.path.splitext(nome)[1].lower()
    if nome.lower().endswith(_RESTOS_DE_DOWNLOAD):
        return None
    if sistema_da_sua_pasta:
        aceites = (SISTEMAS[sistema_da_sua_pasta]["ext"] + ARQUIVOS
                   + _ACEITES_NA_PASTA.get(sistema_da_sua_pasta, ()))
        return sistema_da_sua_pasta if extensao in aceites else None
    pela_extensao = sistema_pela_extensao(nome)
    if pela_extensao:
        return pela_extensao
    if extensao == ".zip":
        return _sistema_dentro_do_zip(caminho)
    if extensao in _IMAGENS_AMBIGUAS:
        return preparar.sistema_da_imagem(caminho)
    return None


def id_do_jogo(caminho):
    """Um id estável para o ficheiro, que não revela nem aceita caminhos."""
    normal = os.path.normcase(os.path.abspath(caminho))
    return hashlib.sha256(normal.encode("utf-8", "surrogatepass")).hexdigest()[:20]


def titulo_legivel(nome_do_ficheiro):
    """"Super Mario World (USA) [!].sfc" → "Super Mario World"."""
    base = os.path.splitext(nome_do_ficheiro)[0]
    base = re.sub(r"\([^)]*\)|\[[^\]]*\]", " ", base).replace("_", " ")
    artigo = re.match(r"^(.*),\s*(The|A|An)\b(.*)$", base.strip())
    if artigo:
        base = artigo.group(2) + " " + artigo.group(1) + artigo.group(3)
    return re.sub(r"\s{2,}", " ", base).strip(" -–·") or nome_do_ficheiro


# ── A lista de jogos ────────────────────────────────────────────────────────

def _descrever(caminho, sistema, origem):
    dados = SISTEMAS[sistema]
    try:
        tamanho = os.path.getsize(caminho)
    except OSError:
        tamanho = 0
    no_ludus = bool(dados.get("nucleo")) and tamanho <= TAMANHO_MAXIMO_NO_LUDUS
    return {
        "id":       id_do_jogo(caminho),
        "name":     titulo_legivel(os.path.basename(caminho)),
        "file":     os.path.basename(caminho),
        "system":   sistema,
        "systemName": dados["nome"],
        "size":     tamanho,
        "mode":     "ludus" if no_ludus else ("externo" if dados.get("externo") else "nenhum"),
        "emulator": dados.get("externo", ""),
        "source":   origem,
        "_caminho": caminho,
    }


def listar_jogos(pasta_do_gamebase):
    """Os jogos de consola que há no disco: os do GameBase e os acrescentados.

    A pasta do GameBase é `<raiz>/<consola>/<ficheiro>`; não se desce mais do
    que isso. Os acrescentados à mão vêm da configuração, um a um.
    """
    jogos, vistos = [], set()

    def juntar(caminho, sistema, origem):
        jogo = _descrever(caminho, sistema, origem)
        if jogo["id"] not in vistos:
            vistos.add(jogo["id"])
            jogos.append(jogo)

    if pasta_do_gamebase and os.path.isdir(pasta_do_gamebase):
        try:
            pastas = sorted(os.scandir(pasta_do_gamebase), key=lambda e: e.name.lower())
        except OSError:
            pastas = []
        for pasta in pastas:
            if not pasta.is_dir(follow_symlinks=False):
                continue
            sistema = sistema_da_pasta(pasta.name)
            if not sistema:
                continue
            try:
                ficheiros = sorted(os.scandir(pasta.path), key=lambda e: e.name.lower())
            except OSError:
                continue
            for ficheiro in ficheiros:
                if os.path.exists(ficheiro.path + ".aria2"):
                    continue
                if ficheiro.is_file(follow_symlinks=False) and reconhecer(ficheiro.path, sistema):
                    juntar(ficheiro.path, sistema, "gamebase")

    for extra in _ler_configuracao().get("jogos") or []:
        if not isinstance(extra, dict):
            continue
        caminho, sistema = extra.get("caminho"), extra.get("sistema")
        if isinstance(caminho, str) and sistema in SISTEMAS and os.path.isfile(caminho):
            juntar(caminho, sistema, "meu")

    jogos.sort(key=lambda j: (j["systemName"], j["name"].lower()))
    return jogos


def _publico(jogo):
    return {chave: valor for chave, valor in jogo.items() if not chave.startswith("_")}


# ── Emuladores externos ─────────────────────────────────────────────────────

def _executavel_valido(caminho):
    if not isinstance(caminho, str) or not os.path.isfile(caminho):
        return False
    if platform.system() == "Windows":
        return caminho.lower().endswith(".exe")
    return os.access(caminho, os.X_OK)


def _procurar_instalado(chave):
    """O emulador nos sítios onde o instalador dele o costuma pôr."""
    if platform.system() != "Windows":
        import shutil
        exportados = ("/var/lib/flatpak/exports/bin",
                      os.path.join(os.path.expanduser("~"), ".local", "share", "flatpak", "exports", "bin"))
        for nome in EXTERNOS[chave]["linux"]:
            achado = shutil.which(nome) or next(
                (c for c in (os.path.join(p, nome) for p in exportados) if _executavel_valido(c)), "")
            if achado:
                return achado
        return ""
    raizes = [os.environ.get(v) for v in ("ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA")]
    for raiz in filter(None, raizes):
        for sitio in EXTERNOS[chave]["sitios"]:
            candidato = os.path.join(raiz, sitio)
            if _executavel_valido(candidato):
                return candidato
    return ""


def caminho_do_externo(chave):
    """O executável deste emulador: o escolhido, senão o que estiver instalado."""
    escolhido = (_ler_configuracao().get("emuladores") or {}).get(chave, "")
    if _executavel_valido(escolhido):
        return escolhido
    return _procurar_instalado(chave)


def estado_dos_externos():
    saida = {}
    for chave, dados in EXTERNOS.items():
        caminho = caminho_do_externo(chave)
        saida[chave] = {
            "name": dados["nome"],
            "site": dados["site"],
            "download": dados["descarregar"],
            "auto": instalacao_automatica_disponivel(chave),
            "autoSizeMB": round((_transferencia(chave) or {}).get("tamanho", 0) / 1048576),
            "installing": dict(_instalacoes_externas.get(chave) or {}),
            "path": caminho,
            "ready": bool(caminho),
            # Instalado pelo Ludus (pode apagar-se) ou escolhido pela pessoa
            # (pode esquecer-se). Nenhum dos dois: está no Windows, fora do Ludus.
            "managed": bool(caminho) and _dentro_de(PASTA_DOS_EXTERNOS, caminho),
            "chosen": bool((_ler_configuracao().get("emuladores") or {}).get(chave)),
            "systems": [s for s, d in SISTEMAS.items() if d.get("externo") == chave],
        }
        if chave == "pcsx2":
            saida[chave]["bios"] = bool(caminho) and bool(bios_do_pcsx2(caminho))
    return saida


# ── A BIOS da PS2 ───────────────────────────────────────────────────────────
#
# O PCSX2 não arranca sem a BIOS da PlayStation 2. É software da Sony: o Ludus
# não a descarrega nem a traz, só ajuda a pôr no sítio certo a que a pessoa
# copiou da sua consola. Sem ela o PCSX2 abre com um erro em inglês; o Ludus
# deteta a falta antes e explica o que fazer.

# O PCSX2 só aceita ficheiros de BIOS entre 4 e 8 MB (BiosTools.cpp).
_BIOS_MINIMO = 4 * 1024 * 1024
_BIOS_MAXIMO = 8 * 1024 * 1024
GUIA_DA_BIOS = "https://pcsx2.net/docs/setup/bios/"


def _documentos():
    return preparar.documentos()


def pasta_de_dados_do_pcsx2(executavel):
    """Onde o PCSX2 guarda os dados: ao lado do .exe em modo portátil
    (portable.ini ou portable.txt), senão em Documentos\\PCSX2 (no Linux, na
    pasta de configuração)."""
    pasta = os.path.dirname(os.path.abspath(executavel))
    if any(os.path.isfile(os.path.join(pasta, n)) for n in ("portable.ini", "portable.txt")):
        return pasta
    if platform.system() == "Linux":
        return preparar.dados_do_pcsx2_em_linux(executavel)
    return os.path.join(_documentos(), "PCSX2")


def pasta_da_bios_do_pcsx2(executavel):
    """A pasta da BIOS: a do PCSX2.ini ([Folders] Bios), relativa aos dados."""
    dados = pasta_de_dados_do_pcsx2(executavel)
    escolhida = "bios"
    try:
        import configparser
        ini = configparser.ConfigParser(strict=False, interpolation=None)
        ini.read(os.path.join(dados, "inis", "PCSX2.ini"), encoding="utf-8")
        escolhida = (ini.get("Folders", "Bios", fallback="bios") or "bios").strip() or "bios"
    except Exception:
        pass
    return os.path.normpath(os.path.join(dados, escolhida))


def e_bios_da_ps2(caminho):
    """True se o ficheiro tem o tamanho e a estrutura de uma BIOS da PS2: a
    tabela ROMDIR, com as entradas RESET e ROMVER."""
    try:
        tamanho = os.path.getsize(caminho)
        if not _BIOS_MINIMO <= tamanho <= _BIOS_MAXIMO:
            return False
        with open(caminho, "rb") as f:
            inicio = f.read(1024 * 1024)
    except OSError:
        return False
    return b"RESET\x00" in inicio and b"ROMDIR" in inicio and b"ROMVER" in inicio


def bios_do_pcsx2(executavel):
    """Os ficheiros de BIOS válidos que o PCSX2 vai encontrar."""
    pasta = pasta_da_bios_do_pcsx2(executavel)
    try:
        nomes = sorted(os.listdir(pasta))
    except OSError:
        return []
    return [n for n in nomes if os.path.isfile(os.path.join(pasta, n))
            and e_bios_da_ps2(os.path.join(pasta, n))]


def importar_bios_do_pcsx2(executavel, origem):
    """Copia a BIOS escolhida para a pasta do PCSX2. Devolve (ok, mensagem)."""
    import shutil
    if not e_bios_da_ps2(origem):
        return False, ("Esse ficheiro não é uma BIOS da PS2. A BIOS tem entre 4 e 8 MB "
                       "e copia-se da tua consola.")
    pasta = pasta_da_bios_do_pcsx2(executavel)
    nome = os.path.basename(origem)
    destino = os.path.join(pasta, nome)
    try:
        os.makedirs(pasta, exist_ok=True)
        if os.path.normcase(os.path.abspath(origem)) != os.path.normcase(os.path.abspath(destino)):
            provisorio = destino + ".part"
            shutil.copyfile(origem, provisorio)
            os.replace(provisorio, destino)
    except OSError as erro:
        return False, "Não foi possível copiar a BIOS: " + str(erro)
    return True, nome


# ── Instalar os emuladores externos sozinho ─────────────────────────────────
#
# Para quem não quer ir ao site e procurar o .exe, o Ludus descarrega a versão
# portátil oficial e guarda-a em `~/.subludus/emuladores/`. Só se instala o
# que tem endereço oficial com versão fixa e SHA-256 conhecido: um ficheiro que
# não bata certo é apagado sem ser extraído. O PPSSPP e o PCSX2 publicam o
# hash no GitHub. O Dolphin não publica nenhum: o daqui é o do ficheiro do site
# oficial, igual ao que o Scoop mantém à parte (bucket Games), confirmados a
# 18/12/2026.
#
# Para subir de versão: mudar o endereço e o hash aqui, a partir da página de
# releases do projecto. Nunca a partir do que o servidor responder.
TRANSFERENCIAS_OFICIAIS = {
    "ppsspp": {
        "versao": "1.20.4",
        "url": "https://github.com/hrydgard/ppsspp/releases/download/v1.20.4/PPSSPP-v1.20.4-Windows-x64.zip",
        "sha256": "fbc9cd2f5131b159a92424e5c458c35ce43ba603cdded64dfc98e4bd4f17ff93",
        "tamanho": 20390334,
        "exe": ("PPSSPPWindows64.exe",),
    },
    "pcsx2": {
        "versao": "2.8.2",
        "url": "https://github.com/PCSX2/pcsx2/releases/download/v2.8.2/pcsx2-v2.8.2-windows-x64-Qt.7z",
        "sha256": "7dfc829ca1994cc1045ac49f05e39b6cf968b72e6a374c40e05c2a2b4ac200b4",
        "tamanho": 25670075,
        "exe": ("pcsx2-qt.exe",),
    },
    "dolphin": {
        "versao": "2609b",
        "url": "https://dl.dolphin-emu.org/releases/2609b/dolphin-2609b-x64.7z",
        "sha256": "926eb7594d885b4fba8fd9807058d90618efab4b3d75d1ef297022ba14925133",
        "tamanho": 20028240,
        "exe": ("Dolphin.exe",),
    },
}
# No Linux são os AppImage oficiais, extraídos ao instalar: assim não precisam
# do FUSE, que muitas distribuições já não trazem. O Dolphin só publica Flatpak.
TRANSFERENCIAS_LINUX = {
    "ppsspp": {
        "versao": "1.20.4",
        "url": "https://github.com/hrydgard/ppsspp/releases/download/v1.20.4/PPSSPP-v1.20.4-anylinux-x86_64.AppImage",
        "sha256": "661c098e6b7f7610171a57b7c533ce8bba6f2312b71e76d61e850461973eba21",
        "tamanho": 50689748,
        "exe": ("AppRun",),
    },
    "pcsx2": {
        "versao": "2.8.2",
        "url": "https://github.com/PCSX2/pcsx2/releases/download/v2.8.2/pcsx2-v2.8.2-linux-appimage-x64-Qt.AppImage",
        "sha256": "0c46bb6a88aa2782b10853a7b07cf3387ba99cbef2b966372cd2315b8571abea",
        "tamanho": 60119544,
        "exe": ("AppRun",),
    },
}
PASTA_DOS_EXTERNOS = os.path.join(LUDUS_FOLDER, "emuladores")
# O GitHub entrega os ficheiros das releases a partir destes anfitriões.
_ANFITRIOES_DAS_RELEASES = ("github.com", "objects.githubusercontent.com",
                            "release-assets.githubusercontent.com",
                            # O servidor de downloads oficial do Dolphin.
                            "dl.dolphin-emu.org")
_instalacoes_externas = {}


def _transferencia(chave):
    """A versão oficial deste emulador para este sistema, ou None."""
    if platform.system() == "Linux":
        return TRANSFERENCIAS_LINUX.get(chave) if platform.machine() in ("x86_64", "AMD64") else None
    return TRANSFERENCIAS_OFICIAIS.get(chave) if platform.system() == "Windows" else None


def instalacao_automatica_disponivel(chave):
    return _transferencia(chave) is not None


def _anfitriao_permitido(url):
    from urllib.parse import urlsplit
    partes = urlsplit(url)
    return partes.scheme == "https" and (partes.hostname or "").lower() in _ANFITRIOES_DAS_RELEASES


def _descarregar_verificado(chave, destino, ao_avancar):
    """Descarrega a versão oficial e confirma o SHA-256. Devolve o caminho."""
    import hashlib
    import hmac
    import requests
    from urllib.parse import urljoin
    dados = _transferencia(chave)
    tecto = int(dados["tamanho"] * 1.02) + 1024
    url = dados["url"]
    with requests.Session() as sessao:
        for _ in range(5):
            if not _anfitriao_permitido(url):
                raise ValueError("endereço fora dos sites oficiais recusado")
            resposta = sessao.get(url, stream=True, timeout=(10, 60), allow_redirects=False,
                                  headers={"User-Agent": "Ludus"})
            if resposta.is_redirect:
                url = urljoin(url, resposta.headers.get("Location", ""))
                resposta.close()
                continue
            break
        else:
            raise ValueError("redireccionamentos a mais")
        with resposta:
            if resposta.status_code != 200:
                raise ValueError("o servidor respondeu " + str(resposta.status_code))
            resumo = hashlib.sha256()
            recebido = 0
            with open(destino, "wb") as saida:
                for bloco in resposta.iter_content(256 * 1024):
                    recebido += len(bloco)
                    if recebido > tecto:
                        raise ValueError("o ficheiro é maior do que o publicado")
                    resumo.update(bloco)
                    saida.write(bloco)
                    ao_avancar(recebido, dados["tamanho"])
    if not hmac.compare_digest(resumo.hexdigest(), dados["sha256"]):
        os.remove(destino)
        raise ValueError("o ficheiro descarregado não corresponde ao oficial; foi apagado")
    return destino


def _encontrar_exe(pasta, nomes):
    procurados = {n.lower() for n in nomes}
    for raiz, _subpastas, ficheiros in os.walk(pasta):
        for nome in ficheiros:
            if nome.lower() in procurados:
                return os.path.join(raiz, nome)
    return ""


def _descarregar_com_repeticao(chave, destino, ao_avancar):
    """Uma ligação que cai a meio tenta-se outra vez; um hash errado não."""
    import requests
    for tentativa in range(3):
        try:
            return _descarregar_verificado(chave, destino, ao_avancar)
        except requests.RequestException as erro:
            if tentativa == 2:
                raise ValueError("a ligação falhou a meio do download. Verifica a internet "
                                 "e tenta outra vez") from erro
            time.sleep(2 * (tentativa + 1))


def _extrair_appimage(arquivo, destino):
    """Abre um AppImage já verificado para uma pasta, sem precisar do FUSE."""
    os.chmod(arquivo, 0o755)
    resultado = subprocess.run([arquivo, "--appimage-extract"], cwd=destino,
                               env=preparar.ambiente_do_emulador(), timeout=600,
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if resultado.returncode != 0:
        raise ValueError("não foi possível extrair o AppImage")


def _mudar_de_sitio(origem, destino):
    """O `os.replace` com paciência: o antivírus pode estar a ler os ficheiros
    acabados de extrair, e nesse instante o Windows recusa mover a pasta."""
    for tentativa in range(10):
        try:
            return os.replace(origem, destino)
        except PermissionError:
            if tentativa == 9:
                raise
            time.sleep(0.5)


def _instalar_externo(chave):
    import shutil
    import tempfile
    dados = _transferencia(chave)
    estado = _instalacoes_externas[chave]

    def avancar(feitos, total):
        estado.update(feitos=feitos, total=total)

    final = os.path.join(PASTA_DOS_EXTERNOS, chave + "-" + dados["versao"])
    os.makedirs(PASTA_DOS_EXTERNOS, exist_ok=True)
    temporaria = tempfile.mkdtemp(prefix="ludus-" + chave + "-", dir=PASTA_DOS_EXTERNOS)
    try:
        nome = os.path.basename(dados["url"])
        arquivo = _descarregar_com_repeticao(chave, os.path.join(temporaria, nome), avancar)
        estado.update(fase="a extrair")
        extraido = os.path.join(temporaria, "extraido")
        os.makedirs(extraido)
        if arquivo.lower().endswith(".zip"):
            from safe_files import extract_zip
            with zipfile.ZipFile(arquivo) as z:
                extract_zip(z, extraido)
        elif arquivo.endswith(".AppImage"):
            _extrair_appimage(arquivo, extraido)
        else:
            import instalador
            resultado = instalador.extrair_arquivo(arquivo, extraido, instalador.garantir_7zip())
            if not resultado.get("ok"):
                raise ValueError(resultado.get("mensagem") or "não foi possível extrair")
        if not _encontrar_exe(extraido, dados["exe"]):
            raise ValueError("o arquivo oficial não trazia o " + dados["exe"][0])
        preparar.preparar_instalacao(chave, os.path.dirname(_encontrar_exe(extraido, dados["exe"])))
        if os.path.isdir(final):
            preparar.guardar_saves(final, PASTA_DOS_EXTERNOS)
            shutil.rmtree(final, ignore_errors=True)
        _mudar_de_sitio(extraido, final)
        executavel = _encontrar_exe(final, dados["exe"])
        _alterar_configuracao(
            lambda cfg: cfg.setdefault("emuladores", {}).__setitem__(chave, executavel))
        estado.update(fase="pronto", erro="")
    except Exception as erro:
        estado.update(fase="erro", erro=str(erro)[:200])
    finally:
        shutil.rmtree(temporaria, ignore_errors=True)


def instalar_externo(chave):
    """Põe a instalação automática a correr. Devolve o estado."""
    if not instalacao_automatica_disponivel(chave):
        return {"fase": "erro", "erro": "Este emulador não tem instalação automática."}
    with _cadeado:
        estado = _instalacoes_externas.get(chave)
        if not estado or estado.get("fase") in ("erro", "pronto"):
            estado = {"fase": "a descarregar", "feitos": 0,
                      "total": _transferencia(chave)["tamanho"], "erro": ""}
            _instalacoes_externas[chave] = estado
            threading.Thread(target=_instalar_externo, args=(chave,), daemon=True,
                             name="instalar-" + chave).start()
        return dict(estado)


_cadeado_da_extraccao = threading.Lock()
ESPERA_DO_ARRANQUE = 1.2


def _pasta_do_extraido(caminho):
    return os.path.splitext(caminho)[0] + "_extraido"


def _imagens_em(pasta, extensoes):
    """As imagens de jogo dentro de uma pasta, da maior para a mais pequena."""
    achadas = []
    for raiz, _subpastas, ficheiros in os.walk(pasta):
        for nome in ficheiros:
            caminho = os.path.join(raiz, nome)
            if (os.path.splitext(nome)[1].lower() in extensoes and not os.path.islink(caminho)
                    and os.path.getsize(caminho)):
                achadas.append(caminho)
    return sorted(achadas, key=os.path.getsize, reverse=True)


def _extrair_com_7zip(caminho, extensoes):
    """O mesmo para .7z e .rar, com o 7-Zip que o Ludus já usa nos downloads."""
    import shutil
    import tempfile
    import instalador
    destino = _pasta_do_extraido(caminho)
    prontas = _imagens_em(destino, extensoes) if os.path.isdir(destino) else []
    if prontas and os.path.getmtime(prontas[0]) >= os.path.getmtime(caminho):
        return prontas[0]
    ferramenta = instalador.garantir_7zip()
    if not ferramenta:
        raise ValueError("falta o 7-Zip para abrir o ficheiro. "
                         + ("Verifica a internet e tenta outra vez." if platform.system() == "Windows"
                            else "Instala o pacote 7zip ou p7zip-full."))
    provisoria = tempfile.mkdtemp(prefix=".ludus-", dir=os.path.dirname(caminho))
    try:
        resultado = instalador.extrair_arquivo(caminho, provisoria, ferramenta)
        if not resultado.get("ok"):
            raise ValueError(resultado.get("mensagem") or "não foi possível extrair")
        imagens = _imagens_em(provisoria, extensoes)
        if not imagens:
            raise ValueError("O arquivo não contém uma imagem de jogo compatível.")
        os.makedirs(destino, exist_ok=True)
        from safe_files import archive_target
        alvo = archive_target(destino, os.path.basename(imagens[0]))
        _mudar_de_sitio(imagens[0], alvo)
        # O 7-Zip repõe a data de dentro do arquivo; a de agora diz que está em dia.
        os.utime(alvo)
        return alvo
    finally:
        shutil.rmtree(provisoria, ignore_errors=True)


def _extrair_para_o_externo(caminho, sistema=None):
    """O ficheiro a dar ao emulador externo quando o jogo vem num arquivo.

    Só se extrai a maior imagem de jogo compatível, com o nome reduzido à última parte: um
    arquivo com `../../Startup/x.bat` lá dentro não escreve fora da pasta.
    """
    extensoes = _EXT_DE_DISCO + SISTEMAS.get(sistema, {}).get("ext", ())
    if not caminho.lower().endswith(".zip"):
        return _extrair_com_7zip(caminho, extensoes)
    destino = _pasta_do_extraido(caminho)
    with zipfile.ZipFile(caminho) as arquivo:
        membros = [m for m in arquivo.infolist() if not m.is_dir() and m.file_size
                   and os.path.splitext(m.filename)[1].lower() in extensoes]
        if not membros:
            raise ValueError("O ZIP não contém uma imagem de jogo compatível.")
        maior = max(membros, key=lambda m: m.file_size)
        if maior.file_size > TAMANHO_MAXIMO_EXTRAIDO:
            raise ValueError("O jogo é grande de mais para extrair automaticamente.")
        nome = os.path.basename(maior.filename.replace("\\", "/"))
        if not nome or nome in (".", ".."):
            raise ValueError("O arquivo tem um nome de ficheiro inválido.")
        from safe_files import archive_target
        alvo = archive_target(destino, nome)
        if (os.path.isfile(alvo) and os.path.getsize(alvo) == maior.file_size
                and os.path.getmtime(alvo) >= os.path.getmtime(caminho)):
            return alvo
        os.makedirs(destino, exist_ok=True)
        import tempfile
        saida = tempfile.NamedTemporaryFile(dir=destino, delete=False, suffix=".part")
        provisorio = saida.name
        try:
            with saida, arquivo.open(maior) as origem:
                copiado = 0
                while bloco := origem.read(1024 * 1024):
                    copiado += len(bloco)
                    if copiado > TAMANHO_MAXIMO_EXTRAIDO:
                        raise ValueError("O jogo é grande de mais para extrair automaticamente.")
                    saida.write(bloco)
            os.replace(provisorio, alvo)
        finally:
            if os.path.exists(provisorio):
                os.remove(provisorio)
        return alvo


def lancar_no_externo(jogo):
    """Abre o emulador externo com o jogo. Devolve (ok, mensagem)."""
    chave = jogo.get("emulator")
    if chave not in EXTERNOS:
        return False, "Esta consola não tem emulador externo associado."
    executavel = caminho_do_externo(chave)
    if not executavel:
        return False, ("Indica onde está o " + EXTERNOS[chave]["nome"]
                       + " para jogar esta consola.")
    if preparar.falta_o_visual_cpp(chave, executavel):
        return False, ("O " + EXTERNOS[chave]["nome"] + " precisa do Visual C++ da Microsoft, "
                       "que falta neste PC. Instala-o e tenta outra vez.")
    if chave == "pcsx2" and not bios_do_pcsx2(executavel):
        return False, ("O PCSX2 precisa da BIOS da PlayStation 2. Copia-a da tua consola "
                       "e indica ao Ludus onde está o ficheiro.")
    ficheiro = jogo["_caminho"]
    extensao = os.path.splitext(ficheiro)[1].lower()
    try:
        if extensao in ARQUIVOS:
            with _cadeado_da_extraccao:
                ficheiro = _extrair_para_o_externo(ficheiro, jogo.get("system"))
        if chave == "pcsx2":
            preparar.preparar_pcsx2(pasta_de_dados_do_pcsx2(executavel))
        # Lista de argumentos, sem shell: o nome do jogo vem de fora e num
        # comando em texto um `&` ou umas aspas passavam a ser instruções.
        with preparar.PastaDeDllsLimpa():
            processo = subprocess.Popen([executavel] + EXTERNOS[chave]["argumentos"](ficheiro),
                                        cwd=os.path.dirname(executavel), close_fds=True,
                                        env=preparar.ambiente_do_emulador())
        # Um emulador que fecha logo com erro não é um jogo aberto.
        time.sleep(ESPERA_DO_ARRANQUE)
        codigo = processo.poll()
        if isinstance(codigo, int) and codigo != 0:
            return False, ("O " + EXTERNOS[chave]["nome"] + " fechou logo ao abrir (código "
                           + format(codigo & 0xFFFFFFFF, "#x") + "). Reinstala-o na página do emulador.")
    except (OSError, ValueError, RuntimeError, zipfile.BadZipFile) as erro:
        return False, "Não foi possível abrir o jogo: " + str(erro)
    return True, ""


def _janela_de_ficheiros(titulo, tipos, varios=False):
    """Uma janela do sistema para escolher ficheiros. Devolve a lista escolhida."""
    if platform.system() == "Linux":
        escolha = preparar.janela_em_linux(titulo, tipos, varios)
        if escolha is not None:
            return escolha
    resultado = []

    def abrir():
        try:
            import tkinter
            from tkinter import filedialog
            raiz = tkinter.Tk()
            raiz.withdraw()
            raiz.attributes("-topmost", True)
            if varios:
                escolha = filedialog.askopenfilenames(title=titulo, filetypes=tipos)
            else:
                escolha = filedialog.askopenfilename(title=titulo, filetypes=tipos)
            raiz.destroy()
            if isinstance(escolha, str):
                escolha = [escolha] if escolha else []
            resultado.extend(os.path.normpath(c) for c in escolha)
        except Exception:
            pass

    fio = threading.Thread(target=abrir, daemon=True, name="emulador-janela")
    fio.start()
    fio.join(timeout=300)
    return resultado


# ── Instalar o emulador ─────────────────────────────────────────────────────
#
# O emulador era carregado do CDN de cada vez que se abria um jogo: sem
# internet não se jogava, e a página do jogo dependia de um servidor de fora a
# cada arranque. Agora descarrega-se uma vez (cerca de 11 MB, versão fixa)
# para `~/.subludus/emulador/<versão>/` e a moldura do jogo lê-o do próprio
# Ludus. Quem não o tiver é avisado e pode descarregá-lo ali mesmo.
#
# A lista saiu do que o `loader.js` e o `emulator.min.js` da 4.2.3 pedem de
# facto (confirmado no CDN a 11/11/2026), não de memória.

PASTA_DO_EMULADOR = os.path.join(LUDUS_FOLDER, "emulador", VERSAO_EMULATORJS)
_MARCA_DE_INSTALADO = "instalado.json"
_ORIGEM_DOS_DADOS = CDN_EMULATORJS + "/" + VERSAO_EMULATORJS + "/data/"
TAMANHO_MAXIMO_DE_UM_FICHEIRO = 48 * 1024 * 1024

# O núcleo Libretro que o EmulatorJS usa para cada um dos nossos núcleos.
NUCLEOS_LIBRETRO = {
    "nes": "fceumm", "snes": "snes9x", "gb": "gambatte", "gba": "mgba",
    "n64": "mupen64plus_next", "nds": "melonds", "psx": "pcsx_rearmed",
    "segaMD": "genesis_plus_gx", "segaMS": "smsplus", "segaGG": "genesis_plus_gx",
}

_FICHEIROS_DE_BASE = (
    "loader.js", "emulator.min.js", "emulator.min.css", "version.json",
    "compression/extract7z.js", "compression/extractzip.js",
    "compression/libunrar.js", "compression/libunrar.wasm",
    "localization/pt-BR.json",
)

_TIPOS = {
    ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8", ".wasm": "application/wasm",
    ".data": "application/octet-stream", ".zip": "application/zip",
    ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2",
}
_CAMINHO_DE_DADOS = re.compile(r"^[A-Za-z0-9_][A-Za-z0-9_.-]*(?:/[A-Za-z0-9_][A-Za-z0-9_.-]*){0,3}$")

_instalacao = {"estado": "parado", "feitos": 0, "total": 0, "erro": ""}
_cadeado_da_instalacao = threading.Lock()


def ficheiros_do_emulador():
    """Tudo o que a instalação descarrega: a base e um núcleo por consola."""
    ficheiros = list(_FICHEIROS_DE_BASE)
    for nucleo in sorted(set(NUCLEOS_LIBRETRO.values())):
        ficheiros.append("cores/" + nucleo + "-wasm.data")
        ficheiros.append("cores/reports/" + nucleo + ".json")
    return ficheiros


def caminho_dos_dados(relativo):
    """O ficheiro do emulador em disco para este caminho, ou None se não servir.

    O caminho vem do endereço pedido. Só passam nomes simples com uma extensão
    conhecida, e o resultado tem de ficar dentro da pasta do emulador.
    """
    if not isinstance(relativo, str) or ".." in relativo or not _CAMINHO_DE_DADOS.match(relativo):
        return None
    if os.path.splitext(relativo)[1].lower() not in _TIPOS:
        return None
    raiz = os.path.realpath(PASTA_DO_EMULADOR)
    alvo = os.path.realpath(os.path.join(raiz, *relativo.split("/")))
    try:
        if os.path.commonpath([raiz, alvo]) != raiz:
            return None
    except ValueError:
        return None
    return alvo


def emulador_instalado():
    return os.path.isfile(os.path.join(PASTA_DO_EMULADOR, _MARCA_DE_INSTALADO))


def _descarregar_dado(relativo):
    """Traz um ficheiro do CDN para a pasta do emulador. Devolve o caminho."""
    import requests
    alvo = caminho_dos_dados(relativo)
    if not alvo:
        raise ValueError("caminho recusado: " + str(relativo)[:80])
    os.makedirs(os.path.dirname(alvo), exist_ok=True)
    provisorio = alvo + ".part"
    # Sem seguir redireccionamentos: o endereço é fixo e do CDN, e um
    # redireccionamento levaria o descarregamento para onde ninguém escolheu.
    with requests.get(_ORIGEM_DOS_DADOS + relativo, stream=True, timeout=(10, 60),
                      allow_redirects=False,
                      headers={"User-Agent": "Ludus"}) as resposta:
        if resposta.status_code != 200:
            raise ValueError("o servidor respondeu " + str(resposta.status_code))
        recebido = 0
        with open(provisorio, "wb") as saida:
            for bloco in resposta.iter_content(256 * 1024):
                recebido += len(bloco)
                if recebido > TAMANHO_MAXIMO_DE_UM_FICHEIRO:
                    saida.close()
                    os.remove(provisorio)
                    raise ValueError("ficheiro maior do que o esperado")
                saida.write(bloco)
    if not recebido:
        os.remove(provisorio)
        raise ValueError("ficheiro vazio")
    os.replace(provisorio, alvo)
    return alvo


def estado_do_emulador():
    with _cadeado_da_instalacao:
        estado = dict(_instalacao)
    estado["installed"] = emulador_instalado()
    estado["version"] = VERSAO_EMULATORJS
    estado["sizeMB"] = 11
    return estado


def _instalar():
    ficheiros = ficheiros_do_emulador()
    try:
        for indice, relativo in enumerate(ficheiros):
            alvo = caminho_dos_dados(relativo)
            if not (alvo and os.path.isfile(alvo) and os.path.getsize(alvo) > 0):
                _descarregar_dado(relativo)
            with _cadeado_da_instalacao:
                _instalacao["feitos"] = indice + 1
        with open(os.path.join(PASTA_DO_EMULADOR, _MARCA_DE_INSTALADO), "w", encoding="utf-8") as marca:
            json.dump({"versao": VERSAO_EMULATORJS, "ficheiros": len(ficheiros),
                       "quando": int(time.time())}, marca)
        with _cadeado_da_instalacao:
            _instalacao.update(estado="parado", erro="")
    except Exception as erro:
        with _cadeado_da_instalacao:
            _instalacao.update(estado="erro", erro=str(erro)[:200])


def instalar_emulador():
    """Põe a instalação a correr em segundo plano. Devolve o estado."""
    with _cadeado_da_instalacao:
        if _instalacao["estado"] != "a_descarregar" and not emulador_instalado():
            _instalacao.update(estado="a_descarregar", feitos=0,
                               total=len(ficheiros_do_emulador()), erro="")
            threading.Thread(target=_instalar, daemon=True, name="emulador-instalar").start()
    return estado_do_emulador()


# ── Remover jogos e desinstalar emuladores ──────────────────────────────────
#
# Apagar um jogo manda o ficheiro para a Reciclagem, nunca o apaga de vez: é o
# ficheiro de outra pessoa e um clique errado tem de se poder desfazer. Os
# emuladores só se apagam quando foi o Ludus a pô-los no disco (a pasta dele
# em `~/.subludus/`); um emulador que a pessoa instalou à parte esquece-se,
# mas a pasta dele fica onde está.

def para_a_reciclagem(caminho):
    """Manda um ficheiro para a Reciclagem do Windows. Devolve True se saiu."""
    if not os.path.isfile(caminho):
        return False
    if platform.system() != "Windows":
        return preparar.para_o_lixo(caminho)
    import ctypes
    from ctypes import wintypes

    class _SHFILEOPSTRUCTW(ctypes.Structure):
        _fields_ = [("hwnd", wintypes.HWND), ("wFunc", wintypes.UINT),
                    ("pFrom", wintypes.LPCWSTR), ("pTo", wintypes.LPCWSTR),
                    ("fFlags", ctypes.c_ushort), ("fAnyOperationsAborted", wintypes.BOOL),
                    ("hNameMappings", ctypes.c_void_p), ("lpszProgressTitle", wintypes.LPCWSTR)]

    FO_DELETE = 3
    FOF_SILENT, FOF_NOCONFIRMATION, FOF_ALLOWUNDO, FOF_NOERRORUI = 0x4, 0x10, 0x40, 0x400
    operacao = _SHFILEOPSTRUCTW(
        hwnd=None, wFunc=FO_DELETE, pFrom=os.path.abspath(caminho) + "\0", pTo=None,
        fFlags=FOF_SILENT | FOF_NOCONFIRMATION | FOF_ALLOWUNDO | FOF_NOERRORUI)
    resultado = ctypes.windll.shell32.SHFileOperationW(ctypes.byref(operacao))
    return resultado == 0 and not operacao.fAnyOperationsAborted and not os.path.exists(caminho)


def _esquecer_jogo(caminho):
    alvo = os.path.normcase(caminho)
    _alterar_configuracao(lambda dados: dados.__setitem__(
        "jogos", [j for j in dados.get("jogos") or []
                  if isinstance(j, dict) and os.path.normcase(j.get("caminho") or "") != alvo]))


def remover_jogo(jogo, apagar):
    """Tira um jogo da lista. Com `apagar`, o ficheiro vai para a Reciclagem.

    Os do GameBase vivem na pasta do GameBase e só saem da lista se o ficheiro
    sair de lá. Devolve (ok, mensagem).
    """
    if jogo["source"] == "gamebase" and not apagar:
        return False, "Os jogos do GameBase saem da lista quando se apaga o ficheiro."
    if apagar:
        try:
            if not para_a_reciclagem(jogo["_caminho"]):
                return False, "O Windows não deixou mandar o ficheiro para a Reciclagem."
        except OSError as erro:
            return False, "Não foi possível apagar o ficheiro: " + str(erro)[:120]
        _apagar_o_extraido(jogo["_caminho"])
    if jogo["source"] == "meu":
        _esquecer_jogo(jogo["_caminho"])
    return True, ""


def _apagar_o_extraido(caminho):
    """A cópia que o Ludus extraiu para o emulador externo sai com o jogo."""
    pasta = _pasta_do_extraido(caminho)
    if os.path.splitext(caminho)[1].lower() not in ARQUIVOS or not os.path.isdir(pasta):
        return
    try:
        for entrada in list(os.scandir(pasta)):
            extensao = os.path.splitext(entrada.name)[1].lower()
            if entrada.is_file(follow_symlinks=False) and (
                    extensao in _EXT_DE_DISCO or sistema_pela_extensao(entrada.name)):
                os.remove(entrada.path)
        os.rmdir(pasta)
    except OSError:
        pass  # Ficou lá algum ficheiro que não é do Ludus, ou está em uso.


def _dentro_de(raiz, caminho):
    try:
        raiz = os.path.realpath(raiz)
        return os.path.commonpath([raiz, os.path.realpath(caminho)]) == raiz
    except ValueError:
        return False


def desinstalar_emulador_do_ludus():
    """Apaga o emulador que o Ludus descarregou. Devolve (ok, mensagem)."""
    import shutil
    with _cadeado_da_instalacao:
        if _instalacao["estado"] == "a_descarregar":
            return False, "O emulador ainda está a descarregar."
        shutil.rmtree(PASTA_DO_EMULADOR, ignore_errors=True)
        _instalacao.update(estado="parado", feitos=0, total=0, erro="")
    if os.path.isdir(PASTA_DO_EMULADOR):
        return False, "Não foi possível apagar a pasta do emulador. Fecha os jogos abertos e tenta outra vez."
    return True, ""


def desinstalar_externo(chave):
    """Desinstala um emulador externo. Devolve (ok, mensagem, como).

    `como` é "apagado" (era do Ludus e a pasta foi-se), "esquecido" (a pessoa
    tinha-o escolhido; o Ludus deixa de o usar) ou "" quando não há nada que
    o Ludus possa fazer (instalado no Windows, a desinstalar por lá).
    """
    import shutil
    estado = _instalacoes_externas.get(chave) or {}
    if estado.get("fase") in ("a descarregar", "a extrair"):
        return False, "O emulador ainda está a instalar.", ""
    escolhido = (_ler_configuracao().get("emuladores") or {}).get(chave, "")
    como = ""
    if escolhido and _dentro_de(PASTA_DOS_EXTERNOS, escolhido):
        relativo = os.path.relpath(os.path.realpath(escolhido), os.path.realpath(PASTA_DOS_EXTERNOS))
        pasta = os.path.join(PASTA_DOS_EXTERNOS, relativo.split(os.sep)[0])
        try:
            preparar.guardar_saves(pasta, PASTA_DOS_EXTERNOS)
        except OSError:
            return False, "Não foi possível guardar os teus saves. Fecha o emulador e tenta outra vez.", ""
        shutil.rmtree(pasta, ignore_errors=True)
        if os.path.isdir(pasta):
            return False, "Não foi possível apagar a pasta. Fecha o emulador e tenta outra vez.", ""
        como = "apagado"
    elif escolhido:
        como = "esquecido"
    if escolhido:
        _alterar_configuracao(lambda dados: (dados.get("emuladores") or {}).pop(chave, None))
        _instalacoes_externas.pop(chave, None)
    if _procurar_instalado(chave):
        if como:
            return True, ("O Ludus deixou de usar o que escolheste, mas há outro " + EXTERNOS[chave]["nome"]
                          + " instalado no Windows. Para o tirar, usa Definições › Aplicações."), como
        return False, (EXTERNOS[chave]["nome"] + " foi instalado no Windows, fora do Ludus. "
                       "Desinstala-o em Definições › Aplicações."), ""
    return True, "", como


# ── Páginas ─────────────────────────────────────────────────────────────────

PAGINA_DO_EMULADOR_HTML = r"""<!DOCTYPE html>
<html lang="pt">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>Ludus · Emulador</title>
<link rel="stylesheet" href="/css/theme.css">
<link rel="stylesheet" href="/css/emulador_page.css">
</head>
<body>
<!-- Os textos estão em português e o js/idioma.js traduz as frases inteiras.
     Só os nomes dos jogos levam translate="no". -->
<div id="em-root">
  <header id="em-top">
    <button id="em-marca" type="button">Ludus</button>
    <span id="em-rotulo">Emulador</span>
    <span id="em-estado" role="status" aria-live="polite">
      <span class="em-ponto" id="em-ponto"></span>
      <span id="em-estado-txt">A verificar o emulador…</span>
      <button class="em-botao pequeno instalar" type="button" id="em-instalar" hidden>Instalar tudo</button>
    </span>
  </header>
  <div id="em-progresso" hidden><div id="em-progresso-fill"></div></div>

  <main id="em-corpo">
    <!-- O destaque: o jogo escolhido, com as cores da capa por trás. -->
    <section id="em-heroi" aria-label="Jogo escolhido">
      <div id="em-fundo" aria-hidden="true"><span></span><span></span></div>
      <div id="em-sombra" aria-hidden="true"></div>
      <div id="em-destaque">
        <div id="em-info">
          <div id="em-etiquetas"></div>
          <h1 id="em-titulo">Os teus jogos de consola</h1>
          <div id="em-consola"></div>
          <div id="em-accoes">
            <button class="em-botao principal" type="button" id="em-jogar">
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6,4 20,12 6,20"/></svg>
              <span id="em-jogar-txt">Jogar</span>
            </button>
            <span id="em-accoes-extra"></span>
          </div>
          <div id="em-nota"></div>
        </div>
        <div id="em-capa-grande" aria-hidden="true"></div>
      </div>
      <div id="em-vazio" hidden>
        <span class="em-chip">Emulador</span>
        <p class="em-vazio-titulo">Ainda não há jogos de consola neste PC</p>
        <p class="em-vazio-texto">NES, SNES, Game Boy, GBA, Nintendo 64, DS, PlayStation e Mega Drive abrem aqui no Ludus. PS2, PSP, GameCube e Wii abrem no emulador oficial de cada uma.</p>
        <div class="em-vazio-accoes">
          <button class="em-botao principal" type="button" id="em-vazio-adicionar">Acrescentar jogos deste PC</button>
          <button class="em-botao" type="button" id="em-vazio-gamebase">Abrir o GameBase</button>
        </div>
      </div>
    </section>

    <!-- Todos os jogos, numa prateleira. -->
    <section id="em-biblioteca" class="em-seccao" aria-label="Os teus jogos">
      <div class="em-sec-topo">
        <h2 class="em-sec-titulo">Os teus jogos <span id="em-contagem"></span></h2>
        <div id="em-filtros" role="tablist" aria-label="Consola"></div>
        <div id="em-barra-direita">
          <input id="em-procurar" type="search" placeholder="Procurar jogo" aria-label="Procurar jogo" autocomplete="off">
          <button class="em-botao pequeno" type="button" id="em-adicionar">Acrescentar jogos</button>
          <button class="em-botao pequeno" type="button" id="em-gamebase">GameBase</button>
        </div>
      </div>
      <div id="em-carrossel" role="listbox" aria-label="Jogos" tabindex="0"></div>
      <p id="em-sem-resultados" hidden>Nenhum jogo com esse nome.</p>
    </section>

    <!-- O que está instalado para cada consola. -->
    <section id="em-sec-consolas" class="em-seccao" aria-label="Emuladores">
      <div class="em-sec-topo"><h2 class="em-sec-titulo">Emuladores</h2></div>
      <div id="em-consolas"></div>
    </section>
  </main>
</div>

<div id="em-dialogo" hidden>
  <div id="em-cartao" role="dialog" aria-modal="true" aria-labelledby="em-dialogo-titulo">
    <div id="em-dialogo-topo">
      <h2 id="em-dialogo-titulo"></h2>
      <button type="button" id="em-fechar" aria-label="Fechar">×</button>
    </div>
    <div id="em-dialogo-corpo"></div>
  </div>
</div>

<div id="fo"></div>
<script src="/js/emulador_instalar.js" defer></script>
<script src="/js/emulador_page.js" defer></script>
</body>
</html>"""

PAGINA_DE_JOGO_HTML = r"""<!DOCTYPE html>
<html lang="pt">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>Ludus · Jogar</title>
<link rel="stylesheet" href="/css/theme.css">
<link rel="stylesheet" href="/css/emulador_jogar.css">
</head>
<body>
<div id="ej-root">
  <header id="ej-top">
    <button id="ej-voltar" type="button" aria-label="Voltar à biblioteca">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>
      <span>Emulator</span>
    </button>
    <div id="ej-titulo-wrap">
      <div id="ej-sistema"></div>
      <div id="ej-titulo" translate="no">A abrir…</div>
    </div>
    <div id="ej-ajuda">Os saves ficam guardados no Ludus</div>
  </header>
  <main id="ej-palco">
    <div id="ej-estado" role="status" aria-live="polite">
      <div class="ej-spin" aria-hidden="true"></div>
      <div id="ej-estado-txt">A preparar o jogo…</div>
      <div id="ej-barra"><div id="ej-barra-fill"></div></div>
      <div id="ej-instalar" hidden>
        <button type="button" id="ej-instalar-sim">Download now</button>
        <button type="button" id="ej-instalar-nao">Not now</button>
      </div>
    </div>
  </main>
</div>
<script src="/js/emulador_instalar.js" defer></script>
<script src="/js/emulador_jogar.js" defer></script>
</body>
</html>"""

# Esta página corre na outra origem (ver o cabeçalho do módulo) e leva o código
# do emulador, que veio de fora. Fica sem o `</body>` de propósito: é por ele que o servidor
# reconhece uma página da app para lhe injectar o assinador de pedidos, o tema
# e o menu — e nada disso tem de estar ao alcance do emulador.
QUADRO_HTML = r"""<!DOCTYPE html>
<!-- data-sl-sem-ui: é uma moldura dentro da página de jogo; não leva a barra
     da janela nem a interface da app, como o HUD. -->
<html lang="pt" data-sl-sem-ui>
<head>
<meta charset="UTF-8">
<title>Emulador</title>
<style>
  html,body{margin:0;height:100%;background:#000;overflow:hidden}
  #palco{position:fixed;inset:0}
  #game{width:100%;height:100%}
</style>
</head>
<body>
<div id="palco"><div id="game"></div></div>
<script>
(function(){
  var PAIS = ['http://127.0.0.1:5000', 'http://localhost:5000'];
  var NUCLEOS = __NUCLEOS__;
  var DADOS = '__DADOS__';
  var arrancou = false;

  window.addEventListener('message', function(e){
    if(arrancou || PAIS.indexOf(e.origin) === -1 || e.source !== window.parent) return;
    var d = e.data;
    if(!d || d.tipo !== 'jogo' || !(d.ficheiro instanceof Blob)) return;
    if(NUCLEOS.indexOf(d.nucleo) === -1) return;
    arrancou = true;

    window.EJS_player = '#game';
    window.EJS_core = d.nucleo;
    window.EJS_gameName = String(d.nome || 'jogo').slice(0, 120);
    window.EJS_gameUrl = URL.createObjectURL(d.ficheiro);
    window.EJS_pathtodata = DADOS;
    window.EJS_startOnLoaded = true;
    window.EJS_language = d.idioma === 'en' ? 'en-US' : 'pt-BR';
    if(/^#[0-9a-f]{6}$/i.test(d.cor || '')) window.EJS_color = d.cor;
    window.EJS_ready = function(){ e.source.postMessage({tipo:'a-correr'}, e.origin); };

    var guiao = document.createElement('script');
    guiao.src = DADOS + 'loader.js';
    guiao.onerror = function(){ e.source.postMessage({tipo:'erro', motivo:'rede'}, e.origin); };
    document.body.appendChild(guiao);
  });

  if(window.parent !== window) window.parent.postMessage({tipo:'pronto'}, '*');
})();
</script>
""".replace("__NUCLEOS__", json.dumps(sorted({d["nucleo"] for d in SISTEMAS.values() if d.get("nucleo")}))) \
    .replace("__DADOS__", "/emulador/dados/")

_ORIGENS_DA_APP = "http://127.0.0.1:5000 http://localhost:5000"

POLITICA_DO_QUADRO = "; ".join([
    "default-src 'none'",
    # Os núcleos são Emscripten: compilam WebAssembly e alguns montam funções
    # em tempo de execução. Aceita-se aqui, e só aqui, porque esta página não
    # tem nada da app ao alcance.
    #
    # `'self'` aqui é a origem desta moldura (o outro nome do servidor), de
    # onde saem os ficheiros do emulador já instalado. Nenhum endereço de
    # fora: depois de instalado, o jogo não fala com a internet.
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob:",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "media-src data: blob:",
    "connect-src 'self' data: blob:",
    "worker-src blob:",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors " + _ORIGENS_DA_APP,
])


def registar_rotas(app, pasta_do_gamebase, politica_das_paginas):
    """Liga as rotas do emulador.

    `pasta_do_gamebase()` devolve a pasta onde o GameBase guarda os jogos;
    `politica_das_paginas()` devolve a CSP normal da app, à qual a página de
    jogo acrescenta a moldura do emulador.
    """
    from flask import Response, jsonify, redirect, request, send_file

    cache = {"quando": 0.0, "jogos": []}

    def jogos(forcar=False):
        with _cadeado:
            if forcar or time.monotonic() - cache["quando"] > 5:
                cache["jogos"] = listar_jogos(pasta_do_gamebase())
                cache["quando"] = time.monotonic()
            return list(cache["jogos"])

    def jogo_por_id(identificador):
        for jogo in jogos():
            if jogo["id"] == identificador:
                return jogo
        return None

    @app.route("/emulador")
    def pagina_do_emulador():
        return Response(PAGINA_DO_EMULADOR_HTML, content_type="text/html; charset=utf-8")

    @app.route("/emulador/dados/<path:relativo>")
    def dados_do_emulador(relativo):
        """Os ficheiros do emulador instalado, para a moldura do jogo."""
        alvo = caminho_dos_dados(relativo)
        if not alvo or not emulador_instalado():
            return Response("", status=404)
        if not os.path.isfile(alvo):
            # Um ficheiro que a lista não previu (a variante de um núcleo para
            # placas sem WebGL2, por exemplo) vai-se buscar uma vez e fica.
            try:
                _descarregar_dado(relativo)
            except Exception:
                return Response("", status=404)
        resposta = send_file(alvo, mimetype=_TIPOS[os.path.splitext(alvo)[1].lower()],
                             conditional=True, max_age=86400)
        resposta.headers["Cross-Origin-Resource-Policy"] = "same-origin"
        return resposta

    @app.route("/api/emulador/estado")
    def api_emulador_estado():
        return jsonify(dict(estado_do_emulador(), ok=True))

    @app.route("/api/emulador/instalar", methods=["POST"])
    def api_emulador_instalar():
        return jsonify(dict(instalar_emulador(), ok=True))

    @app.route("/consolas")
    def pagina_das_consolas():
        # A página dos jogos de consola é a biblioteca aberta nessa metade.
        return redirect("/biblioteca?ver=consolas")

    @app.route("/gamebase/jogar")
    def pagina_de_jogo():
        resposta = Response(PAGINA_DE_JOGO_HTML, content_type="text/html; charset=utf-8")
        # O Chromium só aplica a primeira diretiva frame-src. A política
        # comum já tem uma para os trailers, que aqui bloquearia o emulador.
        diretivas = [d.strip() for d in politica_das_paginas().split(";")
                     if d.strip() and d.split()[0].lower() != "frame-src"]
        diretivas.append("frame-src " + _ORIGENS_DA_APP)
        resposta.headers["Content-Security-Policy"] = "; ".join(diretivas)
        return resposta

    @app.route("/emulador/quadro")
    def quadro_do_emulador():
        resposta = Response(QUADRO_HTML, content_type="text/html; charset=utf-8")
        resposta.headers["Content-Security-Policy"] = POLITICA_DO_QUADRO
        return resposta

    @app.route("/api/emulador/jogos")
    def api_emulador_jogos():
        lista = jogos(forcar=request.args.get("actualizar") == "1")
        return jsonify({
            "ok": True,
            "games": [_publico(j) for j in lista],
            "folder": pasta_do_gamebase(),
            "emulators": estado_dos_externos(),
            "systems": {s: d["nome"] for s, d in SISTEMAS.items()},
        })

    @app.route("/api/emulador/jogos/<identificador>")
    def api_emulador_jogo(identificador):
        jogo = jogo_por_id(identificador)
        if not jogo:
            return jsonify({"ok": False, "error": "Jogo não encontrado."}), 404
        dados = _publico(jogo)
        dados["core"] = SISTEMAS[jogo["system"]].get("nucleo", "")
        return jsonify({"ok": True, "game": dados})

    @app.route("/api/emulador/rom/<identificador>")
    def api_emulador_rom(identificador):
        jogo = jogo_por_id(identificador)
        if not jogo or jogo["mode"] != "ludus":
            return jsonify({"ok": False, "error": "Jogo não encontrado."}), 404
        return send_file(jogo["_caminho"], mimetype="application/octet-stream",
                         conditional=True, max_age=0)

    @app.route("/api/emulador/lancar/<identificador>", methods=["POST"])
    def api_emulador_lancar(identificador):
        jogo = jogo_por_id(identificador)
        if not jogo:
            return jsonify({"ok": False, "error": "Jogo não encontrado."}), 404
        if jogo["mode"] != "externo":
            return jsonify({"ok": False, "error": "Este jogo abre dentro do Ludus."}), 400
        ok, mensagem = lancar_no_externo(jogo)
        executavel = caminho_do_externo(jogo["emulator"])
        falta_bios = (not ok and jogo["emulator"] == "pcsx2" and bool(executavel)
                      and not bios_do_pcsx2(executavel))
        falta_runtime = (not ok and bool(executavel)
                         and preparar.falta_o_visual_cpp(jogo["emulator"], executavel))
        return jsonify({"ok": ok, "error": mensagem,
                        "needsEmulator": (not ok and not executavel) and jogo["emulator"] or "",
                        "suggested": estado_dos_externos().get(jogo["emulator"]) if not executavel else None,
                        "needsRuntime": preparar.SITE_DO_VISUAL_CPP if falta_runtime else "",
                        "needsBios": "pcsx2" if falta_bios and not falta_runtime else "",
                        "biosGuide": GUIA_DA_BIOS if falta_bios else ""}), (200 if ok else 409)

    runtime_lock = threading.Lock()

    @app.route("/api/emulador/externos/<chave>/runtime", methods=["POST"])
    def api_runtime(chave):
        body = request.get_json(silent=True) or {}
        if chave not in ("pcsx2", "dolphin") or body.get("confirm") is not True:
            return jsonify(ok=False, error="Confirme a instalação do Visual C++."), 400
        if not runtime_lock.acquire(blocking=False):
            return jsonify(ok=False, error="O Visual C++ já está sendo instalado."), 409
        try:
            exe = caminho_do_externo(chave)
            if not exe:
                return jsonify(ok=False, error="Instale o emulador primeiro."), 409
            if preparar.falta_o_visual_cpp(chave, exe):
                preparar.instalar_visual_cpp()
                if preparar.falta_o_visual_cpp(chave, exe):
                    return jsonify(ok=False, error="O Visual C++ ainda está indisponível. Tente reparar a instalação."), 409
            return jsonify(ok=True)
        except (ValueError, OSError, subprocess.SubprocessError) as erro:
            return jsonify(ok=False, error=str(erro)), 502
        finally:
            runtime_lock.release()

    @app.route("/api/emulador/externos/pcsx2/bios", methods=["POST"])
    def api_emulador_bios_do_pcsx2():
        executavel = caminho_do_externo("pcsx2")
        if not executavel:
            return jsonify({"ok": False, "error": "Instala primeiro o PCSX2."}), 409
        escolha = _janela_de_ficheiros(
            "Escolhe a BIOS que copiaste da tua PS2",
            [("BIOS da PS2", "*.bin *.rom *.rom0 *.BIN"), ("Todos os ficheiros", "*")])
        if not escolha:
            return jsonify({"ok": True, "cancelled": True})
        ok, resultado = importar_bios_do_pcsx2(executavel, escolha[0])
        if not ok:
            return jsonify({"ok": False, "error": resultado}), 400
        return jsonify({"ok": True, "file": resultado})

    @app.route("/api/emulador/externos/pcsx2/pasta-da-bios", methods=["POST"])
    def api_emulador_pasta_da_bios():
        executavel = caminho_do_externo("pcsx2")
        if not executavel:
            return jsonify({"ok": False, "error": "Instala primeiro o PCSX2."}), 409
        pasta = pasta_da_bios_do_pcsx2(executavel)
        try:
            os.makedirs(pasta, exist_ok=True)
            if platform.system() == "Windows":
                os.startfile(pasta)
            else:
                subprocess.Popen(["xdg-open" if platform.system() == "Linux" else "open", pasta])
        except OSError as erro:
            return jsonify({"ok": False, "error": "Não foi possível abrir a pasta: " + str(erro)}), 500
        return jsonify({"ok": True, "folder": pasta})

    @app.route("/api/emulador/externos/<chave>/instalar", methods=["POST"])
    def api_emulador_instalar_externo(chave):
        if chave not in EXTERNOS:
            return jsonify({"ok": False, "error": "Emulador desconhecido."}), 404
        estado = instalar_externo(chave)
        return jsonify({"ok": estado.get("fase") != "erro", "state": estado,
                        "error": estado.get("erro", "")})

    @app.route("/api/emulador/externos/<chave>/estado")
    def api_emulador_estado_externo(chave):
        if chave not in EXTERNOS:
            return jsonify({"ok": False, "error": "Emulador desconhecido."}), 404
        estado = dict(_instalacoes_externas.get(chave) or {})
        return jsonify({"ok": True, "state": estado,
                        "emulators": estado_dos_externos() if estado.get("fase") == "pronto" else None})

    @app.route("/api/emulador/externos/<chave>/escolher", methods=["POST"])
    def api_emulador_escolher_externo(chave):
        if chave not in EXTERNOS:
            return jsonify({"ok": False, "error": "Emulador desconhecido."}), 404
        tipos = ([("Programa", "*.exe")] if platform.system() == "Windows"
                 else [("Todos os ficheiros", "*")])
        escolha = _janela_de_ficheiros("Onde está o " + EXTERNOS[chave]["nome"] + "?", tipos)
        if not escolha:
            return jsonify({"ok": True, "cancelled": True})
        if not _executavel_valido(escolha[0]):
            return jsonify({"ok": False, "error": "Esse ficheiro não é um programa."}), 400
        _alterar_configuracao(
            lambda dados: dados.setdefault("emuladores", {}).__setitem__(chave, escolha[0]))
        return jsonify({"ok": True, "emulators": estado_dos_externos()})

    @app.route("/api/emulador/adicionar", methods=["POST"])
    def api_emulador_adicionar():
        extensoes = sorted({e for d in SISTEMAS.values() for e in d["ext"]} | {".zip", *_IMAGENS_AMBIGUAS})
        escolha = _janela_de_ficheiros(
            "Escolhe os jogos de consola a acrescentar",
            [("Jogos de consola", " ".join("*" + e for e in extensoes)),
             ("Todos os ficheiros", "*")], varios=True)
        if not escolha:
            return jsonify({"ok": True, "cancelled": True, "added": 0})
        novos, recusados = [], []
        for caminho in escolha[:200]:
            sistema = reconhecer(caminho) if os.path.isfile(caminho) else None
            if sistema:
                novos.append({"caminho": caminho, "sistema": sistema})
            else:
                recusados.append(os.path.basename(caminho))

        def juntar(dados):
            lista = [j for j in dados.get("jogos") or [] if isinstance(j, dict)]
            ja = {os.path.normcase(j.get("caminho") or "") for j in lista}
            for novo in novos:
                if os.path.normcase(novo["caminho"]) not in ja:
                    lista.append(novo)
            dados["jogos"] = lista

        if novos:
            _alterar_configuracao(juntar)
            jogos(forcar=True)
        return jsonify({"ok": True, "added": len(novos), "rejected": recusados[:20]})

    @app.route("/api/emulador/remover/<identificador>", methods=["POST"])
    def api_emulador_remover(identificador):
        """Tira um jogo da lista; com {"apagar": true} manda-o para a Reciclagem."""
        jogo = jogo_por_id(identificador)
        if not jogo:
            return jsonify({"ok": False, "error": "Jogo não encontrado."}), 404
        apagar = (request.get_json(silent=True) or {}).get("apagar") is True
        ok, mensagem = remover_jogo(jogo, apagar)
        if not ok:
            return jsonify({"ok": False, "error": mensagem}), 409
        jogos(forcar=True)
        return jsonify({"ok": True, "deleted": apagar})

    @app.route("/api/emulador/desinstalar", methods=["POST"])
    def api_emulador_desinstalar():
        ok, mensagem = desinstalar_emulador_do_ludus()
        return jsonify(dict(estado_do_emulador(), ok=ok, error=mensagem)), (200 if ok else 409)

    @app.route("/api/emulador/externos/<chave>/desinstalar", methods=["POST"])
    def api_emulador_desinstalar_externo(chave):
        if chave not in EXTERNOS:
            return jsonify({"ok": False, "error": "Emulador desconhecido."}), 404
        ok, mensagem, como = desinstalar_externo(chave)
        return jsonify({"ok": ok, "error": "" if ok else mensagem, "note": mensagem if ok else "",
                        "how": como, "emulators": estado_dos_externos()}), (200 if ok else 409)
