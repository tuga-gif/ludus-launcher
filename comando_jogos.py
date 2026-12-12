# -*- coding: utf-8 -*-
"""Pôr um jogo instalado a funcionar com o comando.

## O problema

Quase todos os jogos de Windows só conhecem o comando da Xbox. Um DualSense
ligado ao PC não é um: ou o jogo o conhece pelo nome, ou não reage. E há jogos
que não conhecem comando nenhum.

## A solução

O Steam resolve as duas coisas com o Steam Input: apresenta qualquer comando
como um da Xbox, ou transforma-o em teclado e rato. Serve também para jogos que
não são da Steam, desde que estejam na lista de atalhos dele. É isso que este
módulo faz: junta o jogo aos atalhos, escolhe-lhe o esquema de botões, e dá o
endereço `steam://` que o abre com o comando já tratado.

Um jogo instalado pela própria Steam não passa por aqui: já tem o Steam Input.

## O que se escreve, e com que cuidado

Dois ficheiros do Steam, e nenhum do jogo:

  userdata/<conta>/config/shortcuts.vdf              os atalhos (binário)
  steamapps/common/Steam Controller Configs/...      o esquema por jogo (texto)

  * Só com o Steam **fechado**. Aberto, ele tem a lista em memória e só a lê ao
    arrancar.
  * Um ficheiro que não se saiba ler por inteiro não se toca.
  * Antes da primeira escrita fica uma cópia `.antes-do-ludus` ao lado.
  * Os atalhos e esquemas que já lá estavam saem iguais.
"""

import json
import os
import platform
import re
import struct
import subprocess
import threading
import time
import zlib

import requests

FICHEIRO = os.path.join(os.path.expanduser("~"), ".subludus", "comandos.json")
_cadeado = threading.RLock()

MODOS = ("auto", "gamepad", "teclado", "direto")
FAMILIAS = ("playstation", "xbox", "nintendo")

# Os nomes dos esquemas que o Steam traz em `controller_base/templates`.
_TIPOS_DE_COMANDO = ("controller_ps5", "controller_ps4", "controller_xboxone",
                     "controller_xbox360", "controller_switch_pro")
_ESQUEMAS = {"gamepad": "_gamepad_joystick.vdf", "teclado": "_wasd.vdf"}

# As categorias da loja da Steam que falam de comandos da PlayStation.
_CATEGORIAS_PLAYSTATION = {55, 56, 57, 58}
_VALIDADE_DO_SUPORTE = 30 * 86400


# ── O que se guarda ─────────────────────────────────────────────────────────

def _ler():
    try:
        with open(FICHEIRO, encoding="utf-8") as f:
            dados = json.load(f)
    except (OSError, ValueError):
        dados = {}
    if not isinstance(dados, dict):
        dados = {}
    for parte in ("modos", "ligados", "suporte"):
        if not isinstance(dados.get(parte), dict):
            dados[parte] = {}
    return dados


def _gravar(dados):
    os.makedirs(os.path.dirname(FICHEIRO), exist_ok=True)
    provisorio = FICHEIRO + ".tmp"
    with open(provisorio, "w", encoding="utf-8") as f:
        json.dump(dados, f, ensure_ascii=False, indent=1)
    os.replace(provisorio, FICHEIRO)


def modo(jogo_id):
    with _cadeado:
        guardado = _ler()["modos"].get(str(jogo_id))
    return guardado if guardado in MODOS else "auto"


def definir_modo(jogo_id, novo):
    if novo not in MODOS:
        return False
    with _cadeado:
        dados = _ler()
        dados["modos"][str(jogo_id)] = novo
        _gravar(dados)
    return True


# ── O que o jogo aceita ─────────────────────────────────────────────────────

DESCONHECIDO = {"nivel": "unknown", "playstation": False}


def suporte(appid, obter=None):
    """O que a loja da Steam diz do jogo: `full`, `partial`, `none`, ou
    `unknown` se não se conseguiu saber."""
    appid = str(appid or "")
    if not appid.isdigit():
        return dict(DESCONHECIDO)
    with _cadeado:
        guardado = _ler()["suporte"].get(appid)
    if guardado and time.time() - guardado.get("em", 0) < _VALIDADE_DO_SUPORTE:
        return {"nivel": guardado["nivel"], "playstation": guardado["playstation"]}
    try:
        resposta = (obter or requests.get)(
            "https://store.steampowered.com/api/appdetails",
            params={"appids": appid, "filters": "basic,categories", "l": "english"}, timeout=5)
        ficha = (resposta.json() or {}).get(appid) or {}
    except (requests.RequestException, ValueError):
        return dict(DESCONHECIDO)
    if not ficha.get("success"):
        return dict(DESCONHECIDO)
    dados = ficha.get("data") or {}
    nivel = dados.get("controller_support")
    categorias = {c.get("id") for c in dados.get("categories") or []}
    achado = {
        "nivel": nivel if nivel in ("full", "partial") else "none",
        "playstation": bool(categorias & _CATEGORIAS_PLAYSTATION),
    }
    with _cadeado:
        todos = _ler()
        todos["suporte"][appid] = dict(achado, em=time.time())
        _gravar(todos)
    return achado


def esquema(escolhido, familia, sup):
    """O que se faz ao comando: `direto`, `gamepad` ou `teclado`."""
    if escolhido != "auto":
        return escolhido
    if sup["nivel"] == "none" and not sup["playstation"]:
        return "teclado"
    if familia == "xbox" or (familia == "playstation" and sup["playstation"]):
        return "direto"
    return "gamepad"


# ── VDF binário (os atalhos) ────────────────────────────────────────────────

def _ler_texto(b, p):
    fim = b.index(b"\0", p)
    return b[p:fim].decode("utf-8", "surrogateescape"), fim + 1


def ler_binario(b, p=0):
    """Lê um mapa. Devolve `(lista de (tipo, nome, valor), posição)`. Um tipo
    que não se conheça é um erro: escrever por cima podia perder dados."""
    saem = []
    while True:
        tipo = b[p]
        p += 1
        if tipo == 8:
            return saem, p
        nome, p = _ler_texto(b, p)
        if tipo == 0:
            valor, p = ler_binario(b, p)
        elif tipo == 1:
            valor, p = _ler_texto(b, p)
        elif tipo == 2:
            valor, p = struct.unpack_from("<i", b, p)[0], p + 4
        elif tipo == 7:
            valor, p = struct.unpack_from("<Q", b, p)[0], p + 8
        else:
            raise ValueError("tipo de VDF desconhecido: %d" % tipo)
        saem.append((tipo, nome, valor))


def escrever_binario(mapa):
    partes = []
    for tipo, nome, valor in mapa:
        partes.append(bytes([tipo]) + nome.encode("utf-8", "surrogateescape") + b"\0")
        if tipo == 0:
            partes.append(escrever_binario(valor))
        elif tipo == 1:
            partes.append(valor.encode("utf-8", "surrogateescape") + b"\0")
        else:
            partes.append(struct.pack("<i" if tipo == 2 else "<Q", valor))
    return b"".join(partes) + b"\x08"


def ler_atalhos(caminho):
    if not os.path.isfile(caminho) or not os.path.getsize(caminho):
        return []
    with open(caminho, "rb") as f:
        conteudo = f.read()
    try:
        raiz, _fim = ler_binario(conteudo)
        if len(raiz) != 1 or raiz[0][0] != 0 or raiz[0][1].lower() != "shortcuts":
            raise ValueError("isto não é uma lista de atalhos")
        if escrever_binario(raiz) != conteudo:
            raise ValueError("não sai igual ao que entrou")
    except (IndexError, struct.error) as erro:
        raise ValueError("ficheiro de atalhos partido") from erro
    return raiz[0][2]


def _campo(atalho, nome):
    for _tipo, n, valor in atalho[2]:
        if n.lower() == nome.lower():
            return valor
    return None


def id_do_atalho(nome, exe):
    return zlib.crc32(('"%s"%s' % (exe, nome)).encode("utf-8")) | 0x80000000


def endereco(appid_do_atalho):
    return "steam://rungameid/%d" % ((appid_do_atalho << 32) | 0x02000000)


def juntar_atalho(atalhos, nome, exe):
    """Junta o jogo, ou reaproveita o atalho que já exista para o mesmo
    executável. Devolve `(nova lista, id do atalho)`."""
    for a in atalhos:
        do_atalho = str(_campo(a, "Exe") or "").strip('"')
        if os.path.normcase(do_atalho) == os.path.normcase(exe) and _campo(a, "appid"):
            return atalhos, _campo(a, "appid") & 0xFFFFFFFF
    novo = id_do_atalho(nome, exe)
    numeros = [int(a[1]) for a in atalhos if a[1].isdigit()]
    com_sinal = novo - 0x100000000
    return atalhos + [(0, str(max(numeros, default=-1) + 1), [
        (2, "appid", com_sinal), (1, "AppName", nome), (1, "Exe", '"%s"' % exe),
        (1, "StartDir", '"%s"' % os.path.dirname(exe)), (1, "icon", exe),
        (1, "ShortcutPath", ""), (1, "LaunchOptions", ""), (2, "IsHidden", 0),
        (2, "AllowDesktopConfig", 1), (2, "AllowOverlay", 1), (2, "OpenVR", 0),
        (2, "Devkit", 0), (1, "DevkitGameID", ""), (2, "DevkitOverrideAppID", 0),
        (2, "LastPlayTime", 0), (1, "FlatpakAppID", ""),
        (0, "tags", [(1, "0", "Ludus")]),
    ])], novo


# ── VDF de texto (os esquemas) ──────────────────────────────────────────────

_PECA = re.compile(r'"((?:[^"\\]|\\.)*)"|([{}])|(\s+)|(//[^\n]*)')


def ler_texto(conteudo):
    """Um VDF de texto como lista de `[nome, valor]`, com listas lá dentro."""
    pilha, nome, p = [[]], None, 0
    while p < len(conteudo):
        m = _PECA.match(conteudo, p)
        if not m:
            raise ValueError("VDF que não se sabe ler")
        p = m.end()
        if m.group(3) or m.group(4):
            continue
        if m.group(2) == "{":
            if nome is None:
                raise ValueError("chaveta sem nome")
            dentro = []
            pilha[-1].append([nome, dentro])
            pilha.append(dentro)
            nome = None
        elif m.group(2) == "}":
            if len(pilha) == 1 or nome is not None:
                raise ValueError("chaveta a mais")
            pilha.pop()
        elif nome is None:
            nome = m.group(1)
        else:
            pilha[-1].append([nome, m.group(1)])
            nome = None
    if len(pilha) != 1 or nome is not None:
        raise ValueError("VDF incompleto")
    return pilha[0]


def escrever_texto(mapa, nivel=0):
    margem, linhas = "\t" * nivel, []
    for nome, valor in mapa:
        if isinstance(valor, list):
            linhas.append('%s"%s"\n%s{\n%s%s}\n' % (margem, nome, margem, escrever_texto(valor, nivel + 1), margem))
        else:
            linhas.append('%s"%s"\t\t"%s"\n' % (margem, nome, valor))
    return "".join(linhas)


def por_esquema(conteudo, nome, modelo):
    """O ficheiro de esquemas com este jogo a usar `modelo`."""
    raiz = ler_texto(conteudo) if conteudo.strip() else []
    if not raiz:
        raiz = [["controller_config", []]]
    if len(raiz) != 1 or raiz[0][0] != "controller_config" or not isinstance(raiz[0][1], list):
        raise ValueError("isto não é um ficheiro de esquemas")
    chave = re.sub(r'["\\]', "", nome.lower())
    jogos = [j for j in raiz[0][1] if j[0].lower() != chave]
    raiz[0][1] = jogos + [[chave, [["template", modelo]]]]
    return escrever_texto(raiz)


# ── O Steam ─────────────────────────────────────────────────────────────────

def conta_do_steam(steam):
    """A conta usada mais recentemente neste PC."""
    raiz = os.path.join(steam, "userdata")
    try:
        contas = [c for c in os.listdir(raiz) if c.isdigit() and c != "0"]
    except OSError:
        return None

    def usada(c):
        try:
            return os.path.getmtime(os.path.join(raiz, c, "config", "localconfig.vdf"))
        except OSError:
            return 0
    return max(contas, key=usada, default=None)


def processo_do_steam():
    try:
        import psutil
    except ImportError:
        return None
    for p in psutil.process_iter(["name", "create_time"]):
        if (p.info["name"] or "").lower() == "steam.exe":
            return p
    return None


def jogo_do_steam_a_correr():
    if platform.system() != "Windows":
        return False
    import winreg
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam") as chave:
            return bool(winreg.QueryValueEx(chave, "RunningAppID")[0])
    except OSError:
        return False


def _escrever_com_copia(caminho, conteudo):
    os.makedirs(os.path.dirname(caminho), exist_ok=True)
    if os.path.isfile(caminho):
        copia = caminho + ".antes-do-ludus"
        if not os.path.exists(copia):
            with open(caminho, "rb") as origem, open(copia, "wb") as destino:
                destino.write(origem.read())
    provisorio = caminho + ".ludus-tmp"
    with open(provisorio, "wb") as f:
        f.write(conteudo)
    os.replace(provisorio, caminho)


def escrever(steam, jogo_id, nome, exe, qual):
    """Põe o jogo no Steam com o esquema `qual`. Só com o Steam fechado."""
    conta = conta_do_steam(steam)
    if not conta:
        raise ValueError("nenhuma conta do Steam neste PC")
    nome = re.sub(r"[\x00-\x1f]", "", nome).strip() or "Game"

    caminho = os.path.join(steam, "userdata", conta, "config", "shortcuts.vdf")
    atalhos, appid = juntar_atalho(ler_atalhos(caminho), nome, exe)

    # Prepara tudo antes de escrever o que quer que seja: um esquema que não se
    # saiba ler não pode deixar o atalho a meio.
    modelos = os.path.join(steam, "controller_base", "templates")
    pasta = os.path.join(steam, "steamapps", "common", "Steam Controller Configs", conta, "config")
    esquemas = []
    for tipo in _TIPOS_DE_COMANDO:
        modelo = tipo + _ESQUEMAS[qual]
        if not os.path.isfile(os.path.join(modelos, modelo)):
            continue
        ficheiro = os.path.join(pasta, "configset_%s.vdf" % tipo)
        actual = ""
        if os.path.isfile(ficheiro):
            with open(ficheiro, encoding="utf-8") as f:
                actual = f.read()
        esquemas.append((ficheiro, por_esquema(actual, nome, modelo).encode("utf-8")))

    _escrever_com_copia(caminho, escrever_binario([(0, "shortcuts", atalhos)]))
    for ficheiro, conteudo in esquemas:
        _escrever_com_copia(ficheiro, conteudo)

    with _cadeado:
        dados = _ler()
        dados["ligados"][str(jogo_id)] = {"exe": exe, "appid": appid, "esquema": qual,
                                          "conta": conta, "em": time.time()}
        _gravar(dados)
    return appid


def _ligacao(jogo_id, exe, qual):
    with _cadeado:
        ligado = _ler()["ligados"].get(str(jogo_id))
    if ligado and ligado.get("exe") == exe and ligado.get("esquema") == qual:
        return ligado
    return None


def plano(steam, jogo_id, nome, appid, exe, familia, da_steam):
    """Como abrir este jogo com este comando. `via` é um de:

      steam      pelo endereço `uri`, com o Steam Input a tratar do comando
      direto     como sempre; o jogo entende o comando
      reiniciar  falta ligar o jogo ao Steam, e o Steam está aberto
      sem-steam  o jogo precisava de ajuda e não há Steam neste PC
    """
    sup = suporte(appid)
    escolhido = modo(jogo_id)
    if da_steam:
        return {"via": "direto", "esquema": "steam", "modo": escolhido, "suporte": sup}
    qual = esquema(escolhido, familia, sup)
    saem = {"via": "direto", "esquema": qual, "modo": escolhido, "suporte": sup}
    if qual == "direto":
        return saem
    if not steam or not exe:
        return dict(saem, via="sem-steam")
    ligado = _ligacao(jogo_id, exe, qual)
    processo = processo_do_steam()
    if ligado and (not processo or processo.info["create_time"] > ligado["em"]):
        return dict(saem, via="steam", uri=endereco(ligado["appid"]))
    return dict(saem, via="reiniciar" if processo else "ligar")


def _fechar_steam(steam, espera=30):
    subprocess.Popen([os.path.join(steam, "steam.exe"), "-shutdown"], close_fds=True)
    limite = time.time() + espera
    while time.time() < limite:
        if not processo_do_steam():
            return True
        time.sleep(0.5)
    return False


def ligar(steam, jogo_id, nome, exe, qual):
    """Liga o jogo ao Steam, fechando-o e reabrindo-o se estiver aberto.
    Devolve `(ok, erro)`. Nunca o fecha à força nem com um jogo a correr."""
    aberto = bool(processo_do_steam())
    if aberto:
        if jogo_do_steam_a_correr():
            return False, "A Steam game is running. Close it first."
        if not _fechar_steam(steam):
            return False, "Steam did not close. Close it yourself and try again."
    try:
        escrever(steam, jogo_id, nome, exe, qual)
        return True, ""
    except (OSError, ValueError, KeyError, UnicodeDecodeError):
        return False, "Could not set up the controller in Steam."
    finally:
        if aberto:
            subprocess.Popen([os.path.join(steam, "steam.exe")], close_fds=True)
