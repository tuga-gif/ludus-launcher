# -*- coding: utf-8 -*-
"""
Gestor de Servidores Dedicados e Correções Online-Fix.

Combina o catálogo oficial de servidores dedicados (SteamCMD) com o
sistema avançado de correções do site Online-Fix injetadas diretamente
na pasta dos jogos instalados.
"""

import os
import re
import sys
import json
import glob
import time
import shutil
import zipfile
import platform
import logging
import threading
import subprocess
import urllib.request
import urllib.error
from datetime import datetime

logger = logging.getLogger(__name__)

URL_STEAMCMD = "https://steamcdn-a.akamaihd.net/client/installer/steamcmd.zip"
URL_ONLINEFIX_BASE = "https://online-fix.me"
CAMPOS = ["nome", "senha", "porta", "mundo", "publico", "jogadores", "nickname", "arquivo_fix", "idioma"]

PASTA_LUDUS = os.path.join(os.path.expanduser("~"), ".subludus")
FICHEIRO_INSTALADOS = os.path.join(PASTA_LUDUS, "installed.json")
FICHEIRO_BIBLIOTECA = os.path.join(PASTA_LUDUS, "biblioteca.json")
FICHEIRO_CONFIG_FIXES = os.path.join(PASTA_LUDUS, "servidores", "onlinefix_config.json")
FICHEIRO_EXCLUIDOS_FIXES = os.path.join(PASTA_LUDUS, "servidores", "excluidos.json")
PASTA_FIXES = os.path.join(PASTA_LUDUS, "servidores", "fixes")

FICHEIROS_ONLINEFIX = (
    "OnlineFix.ini",
    "OnlineFix64.dll",
    "OnlineFix.dll",
    "SteamOverlay64.dll",
    "SteamOverlay.dll",
    "winmm.dll",
    "version.dll",
    "steam_api64.dll.bak"
)


def _arquivo_fix_do_jogo(ficheiro, jid, nome):
    base, ext = os.path.splitext(ficheiro)
    if ext.lower() != '.zip':
        return False
    palavras = re.findall(r'[a-z0-9]+', base.lower())
    if not any(p in ('fix', 'onlinefix') for p in palavras):
        return False
    titulo = re.findall(r'[a-z0-9]+', str(nome).lower())
    por_nome = bool(titulo) and any(
        palavras[i:i + len(titulo)] == titulo for i in range(len(palavras)))
    por_id = bool(str(jid)) and str(jid) in palavras
    return por_nome or por_id


def _jogos_instalados_steam():
    """Lê manifests locais, incluindo bibliotecas em outros discos."""
    from bettersteamtools import pasta_steam

    steam = pasta_steam()
    if not steam:
        return {}
    raizes = {os.path.join(steam, "steamapps")}
    try:
        with open(os.path.join(steam, "steamapps", "libraryfolders.vdf"), encoding="utf-8") as f:
            for caminho in re.findall(r'"path"\s*"([^"]+)"', f.read()):
                raizes.add(os.path.join(caminho.replace("\\\\", "\\"), "steamapps"))
    except OSError:
        pass
    jogos = {}
    for raiz in sorted(raizes):
        for manifesto in glob.glob(os.path.join(raiz, "appmanifest_*.acf")):
            try:
                with open(manifesto, encoding="utf-8", errors="replace") as f:
                    campos = dict(re.findall(r'"([^"\r\n]+)"\s*"([^"\r\n]*)"', f.read()))
                jid = campos.get("appid", "")
                subpasta = campos.get("installdir", "")
                comum = os.path.abspath(os.path.join(raiz, "common"))
                pasta = os.path.abspath(os.path.join(comum, subpasta))
                if (not jid.isdigit() or not subpasta or pasta == comum
                        or os.path.commonpath([comum, pasta]) != comum
                        or not os.path.isdir(pasta)):
                    continue
                # O bit FullyInstalled evita tratar downloads incompletos como instalados.
                if not int(campos.get("StateFlags", "0")) & 4:
                    continue
                jogos[jid] = {"id": jid, "nome": campos.get("name") or subpasta,
                              "pasta": pasta, "downloadDir": ""}
            except (OSError, ValueError):
                continue
    return jogos


def _sem_portas(c):
    return []


# Catálogo oficial de servidores dedicados
JOGOS = {
    "valheim": {
        "nome": "Valheim Dedicated Server",
        "servidor": 896660,
        "jogo": 892970,
        "exe": "valheim_server.exe",
        "tamanho_gb": 1.5,
        "campos": ["nome", "senha", "porta", "mundo", "publico"],
        "omissao": {"nome": "My Valheim Server", "senha": "", "porta": 2456, "mundo": "Dedicated", "publico": False, "jogadores": 10},
        "max_jogadores": 10,
        "senha_minima": 5,
        "portas": lambda c: [(int(c.get("porta") or 2456), "UDP"), (int(c.get("porta") or 2456) + 1, "UDP")],
        "argumentos": lambda c, pasta: ["-nographics", "-batchmode", "-name", c.get("nome", "My Valheim Server"), "-port", str(c.get("porta", 2456)), "-world", c.get("mundo", "Dedicated"), "-password", c.get("senha", ""), "-public", "1" if c.get("publico") else "0", "-savedir", os.path.join(pasta, "worlds")],
        "entrar": "Direct IP",
    },
    "palworld": {
        "nome": "Palworld Dedicated Server",
        "servidor": 2394010,
        "jogo": 1623730,
        "exe": "PalServer.exe",
        "tamanho_gb": 4.0,
        "campos": ["nome", "senha", "porta", "jogadores", "publico"],
        "omissao": {"nome": "Default Palworld Server", "senha": "", "porta": 8211, "jogadores": 32, "publico": True},
        "max_jogadores": 32,
        "senha_minima": 0,
        "portas": lambda c: [(int(c.get("porta") or 8211), "UDP")],
        "argumentos": lambda c, pasta: ["-port=" + str(c.get("porta", 8211)), "-players=" + str(c.get("jogadores", 32))],
        "entrar": "Palworld",
    },
    "vrising": {
        "nome": "V Rising Dedicated Server",
        "servidor": 1829350,
        "jogo": 1604030,
        "exe": "VRisingServer.exe",
        "tamanho_gb": 4.0,
        "campos": ["nome", "senha", "porta", "mundo", "jogadores"],
        "omissao": {"nome": "V Rising Server", "senha": "", "porta": 9876, "mundo": "world1", "jogadores": 40},
        "max_jogadores": 40,
        "senha_minima": 0,
        "portas": lambda c: [(int(c.get("porta") or 9876), "UDP"), (int(c.get("porta") or 9876) + 1, "UDP")],
        "argumentos": lambda c, pasta: ["-serverName", c.get("nome", "V Rising Server"), "-saveName", c.get("mundo", "world1")],
        "entrar": "V Rising",
    },
    "corekeeper": {
        "nome": "Core Keeper Dedicated Server",
        "servidor": 1963720,
        "jogo": 1621690,
        "exe": "CoreKeeperServer.exe",
        "tamanho_gb": 0.5,
        "campos": ["mundo", "jogadores"],
        "omissao": {"mundo": "world", "jogadores": 8},
        "max_jogadores": 8,
        "senha_minima": 0,
        "portas": lambda c: [],
        "argumentos": lambda c, pasta: ["-world", c.get("mundo", "world")],
        "entrar": "Game ID",
    },
    "satisfactory": {
        "nome": "Satisfactory Dedicated Server",
        "servidor": 1690800,
        "jogo": 526870,
        "exe": "FactoryServer.exe",
        "tamanho_gb": 6.0,
        "campos": ["porta"],
        "omissao": {"porta": 7777},
        "max_jogadores": 4,
        "senha_minima": 0,
        "portas": lambda c: [(int(c.get("porta") or 7777), "UDP"), (int(c.get("porta") or 7777), "TCP")],
        "argumentos": lambda c, pasta: ["-Port=" + str(c.get("porta", 7777))],
        "entrar": "Satisfactory",
    },
    "7dtd": {
        "nome": "7 Days to Die Dedicated Server",
        "servidor": 294420,
        "jogo": 251570,
        "exe": "7DaysToDieServer.exe",
        "tamanho_gb": 12.0,
        "campos": ["nome", "senha", "porta", "mundo", "jogadores", "publico"],
        "omissao": {"nome": "My Game Host", "senha": "", "porta": 26900, "mundo": "Navezgane", "jogadores": 8, "publico": True},
        "max_jogadores": 16,
        "senha_minima": 0,
        "portas": lambda c: [(int(c.get("porta") or 26900), "TCP"), (int(c.get("porta") or 26900), "UDP")],
        "argumentos": lambda c, pasta: ["-configfile=" + os.path.join(pasta, "serverconfig.xml")],
        "entrar": "7 Days to Die",
    },
    "enshrouded": {
        "nome": "Enshrouded Dedicated Server",
        "servidor": 2278520,
        "jogo": 1203620,
        "exe": "enshrouded_server.exe",
        "tamanho_gb": 5.0,
        "campos": ["nome", "senha", "porta", "jogadores"],
        "omissao": {"nome": "Enshrouded Server", "senha": "", "porta": 15636, "jogadores": 16},
        "max_jogadores": 16,
        "senha_minima": 0,
        "portas": lambda c: [(int(c.get("porta") or 15636), "UDP")],
        "argumentos": lambda c, pasta: [],
        "entrar": "Enshrouded",
    }
}


def validar(jid, config):
    """Valida e normaliza a configuração de um servidor dedicado."""
    if not isinstance(config, dict):
        config = {}
    jogo = JOGOS.get(jid, {})
    erros = {}
    limpo = dict(jogo.get("omissao", {}))
    limpo.update(config)

    # Validar nome
    if "nome" in config:
        nome = str(config["nome"])
        bad_nome = ('"', "'", "\n", "\r", "<", ">", "\\")
        if any(c in nome for c in bad_nome):
            erros["nome"] = "Caracteres invalidos no nome"
        limpo["nome"] = nome

    # Validar senha
    if "senha" in config or jogo.get("senha_minima", 0) > 0:
        senha = str(config.get("senha", "") if "senha" in config else limpo.get("senha", ""))
        bad_senha = ('"', "'", " ", "\n", "\r")
        if any(c in senha for c in bad_senha):
            erros["senha"] = "A senha nao pode ter espacos nem aspas"
        min_senha = jogo.get("senha_minima", 0)
        if min_senha > 0 and len(senha) < min_senha:
            erros["senha"] = f"A senha exige pelo menos {min_senha} caracteres"
        nome = str(limpo.get("nome", ""))
        if senha and nome and senha.lower() in nome.lower():
            erros["senha"] = "A senha nao pode estar dentro do nome"
        limpo["senha"] = senha

    # Validar porta
    if "porta" in config:
        try:
            p = int(config["porta"])
            if not (1024 <= p <= 65535):
                erros["porta"] = "Porta fora do intervalo (1024-65535)"
            else:
                limpo["porta"] = p
        except Exception:
            erros["porta"] = "Porta invalida"

    # Validar mundo
    if "mundo" in config:
        mundo = str(config["mundo"])
        if not re.match(r"^[a-zA-Z0-9_\-]+$", mundo):
            erros["mundo"] = "Nome de mundo invalido"
        limpo["mundo"] = mundo

    # Validar jogadores
    if "jogadores" in config:
        try:
            jog = int(config["jogadores"])
            max_j = jogo.get("max_jogadores", 32)
            limpo["jogadores"] = max(1, min(max_j, jog))
        except Exception:
            limpo["jogadores"] = jogo.get("omissao", {}).get("jogadores", 4)

    # Validar publico
    if "publico" in config:
        limpo["publico"] = bool(config["publico"])

    return limpo, erros


def argumentos(jid, config, pasta):
    """Gera a lista de argumentos de arranque do servidor."""
    jogo = JOGOS.get(jid)
    if not jogo:
        return []
    fn = jogo.get("argumentos")
    if callable(fn):
        return fn(config, pasta)
    return []


def portas(jid, config):
    """Devolve a lista de portas (porta, protocolo) do servidor."""
    jogo = JOGOS.get(jid)
    if not jogo:
        return []
    fn = jogo.get("portas")
    if callable(fn):
        return fn(config)
    return []


def configuracao_de_omissao(jid):
    """Devolve uma cópia da configuração por omissão de um jogo."""
    jogo = JOGOS.get(jid)
    if not jogo:
        return {}
    return dict(jogo.get("omissao", {}))


def comando_steamcmd(steamcmd_exe, pasta, servidor_id):
    """Monta a linha de comandos do SteamCMD para instalar o servidor."""
    return [steamcmd_exe, "+force_install_dir", pasta, "+login", "anonymous",
            "+app_update", str(servidor_id), "validate", "+quit"]


def ler_progresso(linha):
    """Lê a percentagem e fase de download ou update a partir do texto do SteamCMD."""
    if not linha:
        return None
    m = re.search(r"progress:\s*([0-9.]+)", linha, re.I)
    if m:
        try:
            return (float(m.group(1)), "downloading")
        except Exception:
            pass
    m2 = re.search(r"\[\s*([0-9.]+)%\]\s*Downloading update", linha, re.I)
    if m2:
        try:
            return (float(m2.group(1)), "updating steamcmd")
        except Exception:
            pass
    return None


def instalacao_concluida(saida, app_id):
    """Verifica se o SteamCMD confirmou a instalação com sucesso."""
    alvo = f"Success! App '{app_id}' fully installed."
    return alvo in str(saida)


def classificar_endereco(ip, adaptador=None):
    """Classifica um endereço IP na rede correspondente."""
    if adaptador and "ZeroTier" in str(adaptador):
        return "ZeroTier"
    if not ip or not isinstance(ip, str):
        return None
    ip = ip.strip()
    if ip in ("127.0.0.1", "localhost") or ip.startswith("169.254."):
        return None
    if not re.match(r"^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$", ip):
        return None
    if ip.startswith("26."):
        return "Radmin VPN"
    if ip.startswith("25."):
        return "Hamachi"
    if ip.startswith("100."):
        return "Tailscale"
    if ip.startswith("192.168.") or ip.startswith("10."):
        return "Local network"
    return "Local network"


def ordenar_enderecos(lista):
    """Ordena endereços colocando as redes virtuais em destaque no topo."""
    redes_v = {"Radmin VPN", "Hamachi", "Tailscale", "ZeroTier"}
    virtuais = [e for e in lista if e.get("rede") in redes_v]
    outros = [e for e in lista if e.get("rede") not in redes_v]
    return virtuais + outros


def enderecos_desta_maquina():
    """Devolve a lista de endereços IP locais e de redes virtuais desta máquina."""
    import socket
    resultado = []
    try:
        nome_host = socket.gethostname()
        for ip in socket.gethostbyname_ex(nome_host)[2]:
            rede = classificar_endereco(ip)
            if rede:
                resultado.append({"ip": ip, "rede": rede})
    except Exception:
        pass
    if not resultado:
        resultado.append({"rede": "Local network", "ip": "127.0.0.1"})
    return ordenar_enderecos(resultado)


def escrever_config_palworld(pasta, c):
    """Escreve a configuração do servidor Palworld (PalWorldSettings.ini)."""
    destino = os.path.join(pasta, "PalWorldSettings.ini")
    os.makedirs(pasta, exist_ok=True)
    origem = os.path.join(pasta, "DefaultPalWorldSettings.ini")
    template = ""
    if os.path.isfile(origem):
        with open(origem, "r", encoding="utf-8", errors="ignore") as f:
            template = f.read()

    nome = c.get("nome", "Default Palworld Server")
    senha = c.get("senha", "")
    porta = c.get("porta", 8211)
    jogadores = c.get("jogadores", 32)

    if template:
        template = re.sub(r'ServerName="[^"]*"', f'ServerName="{nome}"', template)
        template = re.sub(r'ServerPassword="[^"]*"', f'ServerPassword="{senha}"', template)
        template = re.sub(r'PublicPort=\d+', f'PublicPort={porta}', template)
        template = re.sub(r'ServerPlayerMaxNum=\d+', f'ServerPlayerMaxNum={jogadores}', template)
        conteudo = template
    else:
        conteudo = (
            "[/Script/Pal.PalGameWorldSettings]\n"
            f'OptionSettings=(ServerName="{nome}",ServerPassword="{senha}",PublicPort={porta},ServerPlayerMaxNum={jogadores})\n'
        )

    with open(destino, "w", encoding="utf-8") as f:
        f.write(conteudo)
    return destino


def escrever_config_7dtd(pasta, c):
    """Escreve a configuração XML do 7 Days to Die (serverconfig.xml)."""
    import xml.sax.saxutils as saxutils
    destino = os.path.join(pasta, "serverconfig.xml")
    os.makedirs(pasta, exist_ok=True)
    nome = saxutils.escape(c.get("nome", "My Game Host"))
    senha = saxutils.escape(c.get("senha", ""))
    porta = c.get("porta", 26900)
    jogadores = c.get("jogadores", 8)
    visibilidade = 0 if c.get("publico") else 2

    xml = (
        '<ServerSettings>\n'
        f'  <property name="ServerName" value="{nome}"/>\n'
        f'  <property name="ServerPassword" value="{senha}"/>\n'
        f'  <property name="ServerPort" value="{porta}"/>\n'
        f'  <property name="ServerMaxPlayerCount" value="{jogadores}"/>\n'
        f'  <property name="ServerVisibility" value="{visibilidade}"/>\n'
        '  <property name="GameWorld" value="Navezgane"/>\n'
        '</ServerSettings>\n'
    )
    with open(destino, "w", encoding="utf-8") as f:
        f.write(xml)
    return destino


def escrever_config_enshrouded(pasta, c):
    """Escreve a configuração JSON do Enshrouded."""
    destino = os.path.join(pasta, "enshrouded_server.json")
    os.makedirs(pasta, exist_ok=True)
    dados = {}
    if os.path.isfile(destino):
        try:
            with open(destino, "r", encoding="utf-8") as f:
                dados = json.load(f)
        except Exception:
            pass

    nome = c.get("nome", "Enshrouded Server")
    senha = c.get("senha", "")
    porta = int(c.get("porta", 15636))
    jogadores = int(c.get("jogadores", 16))

    dados["name"] = nome
    dados["gamePort"] = porta
    dados["queryPort"] = porta + 1
    dados["slotCount"] = jogadores

    if "userGroups" in dados:
        for g in dados["userGroups"]:
            g["password"] = senha
    else:
        dados["password"] = senha

    with open(destino, "w", encoding="utf-8") as f:
        json.dump(dados, f, indent=2)
    return destino


def escrever_config_vrising(pasta, c):
    """Escreve a configuração JSON do V Rising."""
    destino = os.path.join(pasta, "ServerHostSettings.json")
    os.makedirs(pasta, exist_ok=True)
    dados = {
        "Name": c.get("nome", "V Rising Server"),
        "Password": c.get("senha", ""),
        "SaveName": c.get("mundo", "world1"),
        "Port": int(c.get("porta", 9876)),
        "MaxConnectedUsers": int(c.get("jogadores", 40))
    }
    with open(destino, "w", encoding="utf-8") as f:
        json.dump(dados, f, indent=2)
    return destino



def executavel_do_pid(pid):
    """Devolve o caminho completo do executavel do PID indicado."""
    if not pid or platform.system() != "Windows":
        return ""
    try:
        import ctypes
        from ctypes import wintypes
        k32 = ctypes.windll.kernel32
        PROCESS_QUERY_INFORMATION = 0x0400
        PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
        h = k32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid)
        if not h:
            h = k32.OpenProcess(PROCESS_QUERY_INFORMATION, False, pid)
        if not h:
            return ""
        buf = ctypes.create_unicode_buffer(1024)
        size = wintypes.DWORD(1024)
        success = k32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(size))
        k32.CloseHandle(h)
        return buf.value if success else ""
    except Exception:
        return ""

def processo_vivo(pid):
    """Verifica se um processo com o PID indicado está ativo."""
    if not pid or pid <= 0:
        return False
    if platform.system() == "Windows":
        import ctypes
        k32 = ctypes.windll.kernel32
        PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
        from ctypes import wintypes
        STILL_ACTIVE = 259
        k32.OpenProcess.restype = wintypes.HANDLE
        handle = k32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, int(pid))
        if not handle:
            return False
        try:
            # Um processo que já saiu continua a abrir enquanto alguém (o
            # nosso próprio Popen) lhe segurar o handle: só o código de saída
            # diz se ainda está a correr.
            codigo = ctypes.c_ulong(0)
            if not k32.GetExitCodeProcess(handle, ctypes.byref(codigo)):
                return True
            return codigo.value == STILL_ACTIVE
        finally:
            k32.CloseHandle(handle)
    else:
        try:
            os.kill(pid, 0)
            return True
        except OSError:
            return False


def matar_arvore(pid):
    """Mata uma árvore de processos."""
    if not pid:
        return
    if platform.system() == "Windows":
        subprocess.run(["taskkill", "/F", "/T", "/PID", str(pid)],
                       capture_output=True, check=False)
    else:
        try:
            os.kill(pid, 9)
        except OSError:
            pass


def _carregar_json(caminho):
    if os.path.isfile(caminho):
        try:
            with open(caminho, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return {}


def _guardar_json(caminho, dados):
    try:
        os.makedirs(os.path.dirname(caminho), exist_ok=True)
        with open(caminho, "w", encoding="utf-8") as f:
            json.dump(dados, f, ensure_ascii=False, indent=2)
    except Exception as e:
        logger.error(f"Erro ao guardar {caminho}: {e}")


class GestorOnlineFix:
    """Gestor unificado de servidores dedicados e correções Online-Fix."""

    def __init__(self, base=None, jogos=None, verificar_assinatura=None, descarregar=None, **kwargs):
        self.base = base or os.path.join(PASTA_LUDUS, "servidores")
        self.jogos = jogos if jogos is not None else JOGOS
        self.verificar_assinatura = verificar_assinatura
        self.descarregar_fn = descarregar
        self.lock = threading.RLock()
        self._estado_fixes = {}
        self._a_verificar = False
        self.registos = {}
        self.estados = {}
        self._processos = {}
        self._ficheiro_estado = os.path.join(self.base, "estado.json")
        self._estado = _carregar_json(self._ficheiro_estado) if os.path.isfile(self._ficheiro_estado) else {}
        self.configs = _carregar_json(FICHEIRO_CONFIG_FIXES)
        if not isinstance(self.configs, dict):
            self.configs = {}
        self.excluidos = _carregar_json(FICHEIRO_EXCLUIDOS_FIXES)
        if not isinstance(self.excluidos, list):
            self.excluidos = []

    def pasta(self, jogo_id):
        return os.path.join(self.base, str(jogo_id))

    def steamcmd(self):
        return os.path.join(self.base, "steamcmd", "steamcmd.exe")

    def garantir_steamcmd(self):
        destino = self.steamcmd()
        if os.path.isfile(destino):
            if self.verificar_assinatura and not self.verificar_assinatura(destino):
                try:
                    os.remove(destino)
                except Exception:
                    pass
                raise RuntimeError("Assinatura do SteamCMD recusada.")
            return destino
        
        os.makedirs(os.path.dirname(destino), exist_ok=True)
        zip_tmp = destino + ".zip"
        if self.descarregar_fn:
            self.descarregar_fn(URL_STEAMCMD, zip_tmp)
        else:
            import urllib.request
            urllib.request.urlretrieve(URL_STEAMCMD, zip_tmp)

        with zipfile.ZipFile(zip_tmp) as z:
            from safe_files import extract_zip
            extract_zip(z, os.path.dirname(destino))
        try:
            os.remove(zip_tmp)
        except Exception:
            pass

        if self.verificar_assinatura and not self.verificar_assinatura(destino):
            try:
                os.remove(destino)
            except Exception:
                pass
            raise RuntimeError("Assinatura do SteamCMD recusada.")
        return destino

    def _guardar_estado(self):
        try:
            os.makedirs(os.path.dirname(self._ficheiro_estado), exist_ok=True)
            with open(self._ficheiro_estado, "w", encoding="utf-8") as f:
                json.dump(self._estado, f, indent=2)
        except Exception:
            pass

    def a_correr(self, jogo_id):
        jogo_id = str(jogo_id)
        with self.lock:
            info = self._estado.get(jogo_id)
            if not info:
                return False
            pid = info.get("pid")
            if not processo_vivo(pid):
                self._estado.pop(jogo_id, None)
                self._guardar_estado()
                return False
            esperado_exe = info.get("exe")
            if esperado_exe and platform.system() == "Windows":
                real = executavel_do_pid(pid)
                if real and os.path.normpath(real).lower() != os.path.normpath(esperado_exe).lower():
                    self._estado.pop(jogo_id, None)
                    self._guardar_estado()
                    return False
                elif not real and not os.path.exists(esperado_exe):
                    self._estado.pop(jogo_id, None)
                    self._guardar_estado()
                    return False
            return True

    def config(self, jogo_id):
        jogo_id = str(jogo_id)
        with self.lock:
            return self.configs.get(jogo_id, configuracao_de_omissao(jogo_id))

    def guardar_config(self, jogo_id, dados):
        jogo_id = str(jogo_id)
        with self.lock:
            if jogo_id not in self.configs:
                self.configs[jogo_id] = configuracao_de_omissao(jogo_id)
            self.configs[jogo_id].update(dados)
            _guardar_json(FICHEIRO_CONFIG_FIXES, self.configs)
            return {"ok": True, "config": self.configs[jogo_id]}

    def resumo(self, jogo_id):
        jogo_id = str(jogo_id)
        correndo = self.a_correr(jogo_id)
        fase = "a correr" if correndo else "parado"
        return {"id": jogo_id, "fase": fase, "a_correr": correndo}

    def registo(self, jogo_id):
        jogo_id = str(jogo_id)
        with self.lock:
            return list(self.registos.get(jogo_id, []))

    def obter_registo(self, jogo_id):
        return {"ok": True, "linhas": self.registo(jogo_id)}

    def arrancar(self, jogo_id):
        return self.arrancar_servidor(jogo_id)

    def parar(self, jogo_id):
        return self.parar_servidor(jogo_id)

    def arrancar_servidor(self, jogo_id):
        jogo_id = str(jogo_id)
        with self.lock:
            if self.a_correr(jogo_id):
                return {"ok": True, "fase": "a correr"}

            jogo = self.jogos.get(jogo_id) or JOGOS.get(jogo_id)
            pasta_jogo = self.pasta(jogo_id)

            if jogo and jogo.get("exe"):
                caminho_exe = jogo["exe"]
                if not os.path.isabs(caminho_exe):
                    caminho_exe = os.path.join(pasta_jogo, caminho_exe)
                
                if not os.path.exists(caminho_exe):
                    return {"ok": False, "error": "Install the server first"}

                c = self.config(jogo_id)
                args = argumentos(jogo_id, c, pasta_jogo) if callable(jogo.get("argumentos")) else []

                cmd = [caminho_exe] + args
                
                # Para testes com Python falso
                if caminho_exe.endswith(".py") or sys.executable in caminho_exe:
                    cmd = [sys.executable] + args

                # Consola própria, para o Ctrl+C do `parar_servidor` lhe chegar sem
                # apanhar o Ludus. Sem CREATE_NEW_PROCESS_GROUP: nesse modo o
                # Windows desliga o Ctrl+C no processo novo, e o servidor nunca
                # gravava o mundo antes de ser morto.
                cflags = subprocess.CREATE_NEW_CONSOLE if platform.system() == "Windows" else 0
                if platform.system() == "Windows":
                    # O processo novo herda se o Ctrl+C está desligado; tem de
                    # nascer com ele ligado para o conseguir receber.
                    try:
                        import ctypes
                        ctypes.windll.kernel32.SetConsoleCtrlHandler(None, False)
                    except Exception:
                        pass
                proc = subprocess.Popen(
                    cmd,
                    cwd=pasta_jogo,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.STDOUT,
                    text=True,
                    bufsize=1,
                    creationflags=cflags
                )
                self._processos[jogo_id] = proc
                self._estado[jogo_id] = {"pid": proc.pid, "exe": caminho_exe}
                self._guardar_estado()

                # Thread leitora de registo
                def _ler():
                    for line in iter(proc.stdout.readline, ''):
                        with self.lock:
                            if jogo_id not in self.registos:
                                self.registos[jogo_id] = []
                            self.registos[jogo_id].append(line.strip())
                    proc.stdout.close()

                threading.Thread(target=_ler, daemon=True).start()
                return {"ok": True, "fase": "a correr", "pid": proc.pid}

            # Caso seja jogo instalado do Ludus
            s = self.obter_servidor(jogo_id)
            if s and s.get("installDir") and s.get("exe"):
                exe_path = os.path.join(s["installDir"], s["exe"])
                if os.path.isfile(exe_path):
                    subprocess.Popen([exe_path], cwd=s["installDir"])
                    return {"ok": True, "fase": "a correr", "mensagem": "Jogo iniciado!"}

            return {"ok": False, "error": "Executavel nao encontrado"}

    def parar_servidor(self, jogo_id):
        jogo_id = str(jogo_id)
        with self.lock:
            proc = self._processos.get(jogo_id)
            pid = self._estado.get(jogo_id, {}).get("pid")

            if pid and processo_vivo(pid):
                if platform.system() == "Windows":
                    try:
                        import ctypes
                        k32 = ctypes.windll.kernel32
                        k32.FreeConsole()
                        if k32.AttachConsole(int(pid)):
                            # O Ludus ignora o Ctrl+C só enquanto está ligado
                            # à consola do servidor. Ficar a ignorá-lo para
                            # sempre passava esse estado aos servidores
                            # lançados depois, que nunca mais gravavam ao parar.
                            k32.SetConsoleCtrlHandler(None, True)
                            k32.GenerateConsoleCtrlEvent(0, 0)
                            time.sleep(0.25)
                            k32.FreeConsole()
                            k32.SetConsoleCtrlHandler(None, False)
                        else:
                            k32.GenerateConsoleCtrlEvent(0, int(pid))
                    except Exception:
                        pass
                else:
                    try:
                        import signal
                        os.kill(int(pid), signal.SIGINT)
                    except Exception:
                        pass

                limite = time.time() + 5
                while time.time() < limite:
                    if not processo_vivo(pid):
                        break
                    time.sleep(0.15)

                if processo_vivo(pid):
                    if proc:
                        try:
                            proc.terminate()
                            proc.wait(timeout=2)
                        except Exception:
                            proc.kill()
                    if processo_vivo(pid):
                        matar_arvore(pid)

            self._processos.pop(jogo_id, None)
            self._estado.pop(jogo_id, None)
            self._guardar_estado()
            return {"ok": True, "fase": "parado"}

    # ── MÉTODOS ONLINE-FIX E JOGOS INSTALADOS ─────────────────────────────────

    def _obter_jogos_instalados(self, procurar_exe=True):
        """Lê todos os jogos instalados registados no Ludus."""
        instalados = _carregar_json(FICHEIRO_INSTALADOS)
        biblioteca_raw = _carregar_json(FICHEIRO_BIBLIOTECA)
        bib_dict = {}
        if isinstance(biblioteca_raw, list):
            for item in biblioteca_raw:
                if isinstance(item, dict) and item.get("id"):
                    bib_dict[str(item["id"])] = item

        jogos = {}
        if isinstance(instalados, dict):
            for jid, dados in instalados.items():
                if not isinstance(dados, dict):
                    continue
                pasta = dados.get("installDir")
                if not pasta or not os.path.isdir(pasta):
                    continue
                
                info_bib = bib_dict.get(str(jid), {})
                nome = dados.get("name") or dados.get("gameName") or info_bib.get("name") or f"Jogo {jid}"
                exe = dados.get("executable") or dados.get("exe") or ""

                if procurar_exe and (not exe or not os.path.isfile(os.path.join(pasta, exe))):
                    exe = self._encontrar_executavel(pasta, nome)

                jogos[str(jid)] = {
                    "id": str(jid),
                    "nome": nome,
                    "pasta": pasta,
                    "exe": exe,
                    "downloadDir": dados.get("downloadDir", "")
                }
        # Jogos instalados pela Steam não precisam de ser importados no Ludus.
        for jid, dados in _jogos_instalados_steam().items():
            if jid not in jogos:
                jogos[jid] = dict(dados, exe=self._encontrar_executavel(dados["pasta"], dados["nome"]) if procurar_exe else "")
        return jogos

    def _encontrar_executavel(self, pasta, nome_jogo):
        if not os.path.isdir(pasta):
            return ""
        exes = []
        for root, _, files in os.walk(pasta):
            for f in files:
                if f.lower().endswith(".exe") and not any(ign in f.lower() for ign in ["unins", "setup", "crash", "unity"]):
                    caminho_rel = os.path.relpath(os.path.join(root, f), pasta)
                    exes.append(caminho_rel)
        if not exes:
            return ""
        nome_limpo = re.sub(r"[^a-zA-Z0-9]", "", nome_jogo.lower())
        for e in exes:
            if nome_limpo[:5] in re.sub(r"[^a-zA-Z0-9]", "", e.lower()):
                return e
        return exes[0]

    def _verificar_fix_instalado(self, pasta):
        if not os.path.isdir(pasta):
            return False, []
        encontrados = []
        for raiz, _, ficheiros in os.walk(pasta):
            for f in ficheiros:
                if f.lower() in [fix.lower() for fix in FICHEIROS_ONLINEFIX]:
                    encontrados.append(os.path.relpath(os.path.join(raiz, f), pasta))
        return bool(encontrados), encontrados

    def listar_correcoes(self):
        """Primeira pintura sem esperar pela pesquisa recursiva nos discos."""
        jogos = self._obter_jogos_instalados(procurar_exe=False)
        agora = time.monotonic()
        with self.lock:
            pastas = {j["pasta"] for j in jogos.values()}
            self._estado_fixes = {p: v for p, v in self._estado_fixes.items() if p in pastas}
            pendentes = [p for p in pastas if p not in self._estado_fixes
                         or agora - self._estado_fixes[p][0] >= 180]
            if pendentes and not self._a_verificar:
                self._a_verificar = True
                threading.Thread(target=self._verificar_pastas, args=(pendentes,), daemon=True).start()
            return [{"id": jid, "fase": self._estado_fixes.get(j["pasta"], (0, "a verificar"))[1]}
                    for jid, j in jogos.items()]

    def _verificar_pastas(self, pastas):
        nomes = {f.lower() for f in FICHEIROS_ONLINEFIX}
        try:
            for pasta in pastas:
                inicio = time.monotonic()
                # Basta a primeira ocorrência. Não seguir ligações ou junções.
                fase = "por instalar"
                for raiz, dirs, ficheiros in os.walk(pasta):
                    if any(f.lower() in nomes for f in ficheiros):
                        fase = "instalado"
                        break
                    dirs[:] = [d for d in dirs if not os.path.isjunction(os.path.join(raiz, d))]
                with self.lock:
                    if self._estado_fixes.get(pasta, (-1,))[0] < inicio:
                        self._estado_fixes[pasta] = (inicio, fase)
        finally:
            with self.lock:
                self._a_verificar = False

    def obter_servidores(self):
        """Retorna tanto os jogos instalados (com suporte Online-Fix) quanto os servidores dedicados."""
        with self.lock:
            if os.path.normpath(self.base) != os.path.normpath(os.path.join(PASTA_LUDUS, "servidores")):
                resultado = []
                for jid, srv in self.jogos.items():
                    resultado.append({
                        "id": jid,
                        "jogo": srv.get("jogo", 0),
                        "nome": srv.get("nome", jid),
                        "fase": "a correr" if self.a_correr(jid) else "parado",
                        "config": self.config(jid),
                        "tamanho_gb": srv.get("tamanho_gb", 1.0),
                        "campos": srv.get("campos", []),
                        "max_jogadores": srv.get("max_jogadores", 8),
                        "senha_minima": srv.get("senha_minima", 0),
                        "erro": None,
                        "mensagem": "",
                        "progresso": None,
                        "inicio": None,
                        "entrar": srv.get("entrar", ""),
                        "codigo": f"AppID {srv.get('servidor')}",
                        "portas": portas(jid, self.config(jid)),
                        "exe": srv.get("exe", "")
                    })
                return resultado
            resultado = []
            jogos_inst = self._obter_jogos_instalados()

            # Jogos instalados (excluindo os marcados como excluídos)
            for jid, info in jogos_inst.items():
                pasta = info["pasta"]
                tem_fix, ficheiros_fix = self._verificar_fix_instalado(pasta)
                fase = "instalado" if tem_fix else "por instalar"

                config_jogo = self.configs.get(jid, {
                    "nickname": "Player",
                    "arquivo_fix": "",
                    "idioma": "english"
                })

                ini_path = os.path.join(pasta, "OnlineFix.ini")
                if os.path.isfile(ini_path) and "nickname" not in self.configs.get(jid, {}):
                    try:
                        with open(ini_path, "r", encoding="utf-8", errors="ignore") as f:
                            for linha in f:
                                if linha.strip().startswith("Nickname"):
                                    partes = linha.split("=", 1)
                                    if len(partes) == 2:
                                        config_jogo["nickname"] = partes[1].strip()
                    except Exception:
                        pass

                fix_local = self._procurar_arquivo_fix(jid, info, config_jogo)
                fix_detectado_nome = os.path.basename(fix_local) if fix_local else None

                resultado.append({
                    "id": jid,
                    "jogo": jid,
                    "nome": info["nome"],
                    "fase": fase,
                    "config": config_jogo,
                    "tamanho_gb": 0,
                    "campos": CAMPOS,
                    "max_jogadores": 4,
                    "senha_minima": 0,
                    "erro": None,
                    "mensagem": "Correcao Online-Fix ativa" if tem_fix else "Pronto para aplicar correcao",
                    "progresso": None,
                    "inicio": None,
                    "entrar": f"Pasta: {pasta}",
                    "codigo": f"AppID {jid}",
                    "portas": [],
                    "installDir": pasta,
                    "exe": info["exe"],
                    "tem_fix": tem_fix,
                    "ficheiros_fix": ficheiros_fix,
                    "fix_detectado": fix_detectado_nome
                })

            return resultado

    def obter_servidor(self, jogo_id):
        todos = self.obter_servidores()
        for s in todos:
            if s["id"] == str(jogo_id):
                return s
        if str(jogo_id) in self.jogos:
            srv = self.jogos[str(jogo_id)]
            return {
                "id": str(jogo_id),
                "jogo": srv.get("jogo", 0),
                "nome": srv.get("nome", jogo_id),
                "fase": "a correr" if self.a_correr(jogo_id) else "parado",
                "config": self.config(jogo_id),
                "tamanho_gb": srv.get("tamanho_gb", 1.0),
                "campos": srv.get("campos", []),
                "max_jogadores": srv.get("max_jogadores", 8),
                "senha_minima": srv.get("senha_minima", 0),
                "portas": portas(jogo_id, self.config(jogo_id)),
                "exe": srv.get("exe", "")
            }
        return None

    def _procurar_arquivo_fix(self, jid, info, config_jogo):
        """Procura arquivos de fix com detecção melhorada."""
        caminho_manual = config_jogo.get("arquivo_fix")
        if caminho_manual and os.path.exists(caminho_manual):
            return os.path.normpath(caminho_manual)

        pastas_a_verificar = []
        if info.get("downloadDir") and os.path.isdir(info["downloadDir"]):
            pastas_a_verificar.append(info["downloadDir"])
        
        pasta_downloads = os.path.join(os.path.expanduser("~"), "Downloads")
        if os.path.isdir(pasta_downloads):
            pastas_a_verificar.append(pasta_downloads)
        
        # Adicionar pasta de fixes do Ludus
        if os.path.isdir(PASTA_FIXES):
            pastas_a_verificar.append(PASTA_FIXES)

        # Nunca usar um arquivo genérico: pode pertencer a outro jogo ou ao Ludus.
        for pasta in pastas_a_verificar:
            for ficheiro in sorted(os.listdir(pasta)):
                caminho = os.path.join(pasta, ficheiro)
                if os.path.isfile(caminho) and _arquivo_fix_do_jogo(ficheiro, jid, info["nome"]):
                    return os.path.normpath(caminho)
        return None

    def _descarregar_fix_automatico(self, jid, info):
        from onlinefix_download import descarregar
        return descarregar(jid, info['nome'], PASTA_FIXES)

    def instalar_servidor(self, jogo_id):
        """Aplica ou reinstala a correção Online-Fix na pasta do jogo."""
        jogo_id = str(jogo_id)
        jogos = self._obter_jogos_instalados(procurar_exe=False)
        info = jogos.get(jogo_id)

        if not info:
            return {"ok": False, "error": "Instala este jogo antes de adicionar uma correção."}

        pasta_jogo = info["pasta"]
        config_jogo = self.configs.get(jogo_id, {})
        caminho_fix = self._procurar_arquivo_fix(jogo_id, info, config_jogo)

        if not caminho_fix or not os.path.isfile(caminho_fix):
            # Tentar download automático
            logger.info(f"Fix não encontrado localmente, tentando download automático para {info['nome']}")
            try:
                caminho_fix = self._descarregar_fix_automatico(jogo_id, info)
            except Exception as erro:
                from onlinefix_download import ErroFix
                mensagem = str(erro) if isinstance(erro, ErroFix) else 'Não foi possível descarregar a correção. Verifica a ligação e tenta novamente.'
                return {"ok": False, "error": mensagem}
            
            if not caminho_fix or not os.path.isfile(caminho_fix):
                return {
                    "ok": False,
                    "error": "Não foi encontrado um ZIP de correção para este jogo. Coloca em Downloads um ZIP com o nome completo do jogo ou o seu AppID e a palavra fix.",
                    "sugestao": f"Procure por '{info['nome']}' fix em online-fix.me e coloque na pasta Downloads"
                }

        return self.instalar_correcao(jogo_id, caminho_fix)

    def instalar_correcao(self, jogo_id, arquivo_fix):
        jogo_id = str(jogo_id)
        jogos = self._obter_jogos_instalados(procurar_exe=False)
        info = jogos.get(jogo_id)
        if not info:
            return {"ok": False, "error": "Jogo nao encontrado"}

        pasta_jogo = info["pasta"]
        if not os.path.isdir(pasta_jogo):
            return {"ok": False, "error": f"Pasta do jogo nao existe: {pasta_jogo}"}

        ficheiros_copiados = []
        ficheiros_backup = []
        
        try:
            if arquivo_fix.lower().endswith(".zip"):
                with zipfile.ZipFile(arquivo_fix, "r") as z:
                    z.setpassword(b"online-fix.me")
                    from safe_files import zip_plan, archive_target
                    plan = zip_plan(z, pasta_jogo, strip_prefix=True)
                    if z.testzip() is not None:
                        return {"ok": False, "error": "O ZIP de correção está danificado."}
                    for membro, destino in plan:
                        if membro.is_dir():
                            continue
                        nome_rel = os.path.relpath(destino, pasta_jogo)
                        destino = archive_target(pasta_jogo, nome_rel)
                        os.makedirs(os.path.dirname(destino), exist_ok=True)
                        
                        # Criar backup de DLLs existentes
                        if os.path.isfile(destino) and destino.lower().endswith(".dll"):
                            backup = self.criar_backup_se_necessario(destino)
                            if backup:
                                ficheiros_backup.append(backup)

                        with z.open(membro) as src, open(destino, "wb") as dst:
                            shutil.copyfileobj(src, dst)
                        ficheiros_copiados.append(nome_rel)
            else:
                return {"ok": False, "error": "Por segurança, esta correção deve estar em formato ZIP validado."}

            # Configurar OnlineFix.ini se existir
            from safe_files import archive_target
            ini_path = archive_target(pasta_jogo, "OnlineFix.ini")
            if os.path.isfile(ini_path):
                cfg = self.configs.get(jogo_id, {})
                nick = cfg.get("nickname") or "Player"
                lang = cfg.get("idioma") or "english"
                try:
                    with open(ini_path, "r", encoding="utf-8", errors="ignore") as f:
                        linhas = f.readlines()
                    novas = []
                    nickname_configurado = False
                    language_configurado = False
                    for linha in linhas:
                        if linha.strip().startswith("Nickname"):
                            novas.append(f"Nickname={nick}\n")
                            nickname_configurado = True
                        elif linha.strip().startswith("Language"):
                            novas.append(f"Language={lang}\n")
                            language_configurado = True
                        else:
                            novas.append(linha)
                    
                    # Adicionar configurações se não existirem
                    if not nickname_configurado:
                        novas.append(f"Nickname={nick}\n")
                    if not language_configurado:
                        novas.append(f"Language={lang}\n")
                        
                    with open(ini_path, "w", encoding="utf-8") as f:
                        f.writelines(novas)
                except Exception as e:
                    logger.warning(f"Aviso ao configurar OnlineFix.ini: {e}")

            with self.lock:
                self._estado_fixes[pasta_jogo] = (time.monotonic(), "instalado")
            return {
                "ok": True,
                "mensagem": f"Correção Online-Fix aplicada com sucesso! {len(ficheiros_copiados)} ficheiros copiados.",
                "ficheiros_copiados": len(ficheiros_copiados),
                "ficheiros_backup": len(ficheiros_backup),
                "detalhes": f"Backups criados: {len(ficheiros_backup)}, Ficheiros: {len(ficheiros_copiados)}"
            }
        except Exception as e:
            # Tentar restaurar backups em caso de erro
            if ficheiros_backup:
                for backup in ficheiros_backup:
                    try:
                        original = backup[:-4]  # remover .bak
                        if os.path.isfile(backup):
                            shutil.copy2(backup, original)
                    except Exception:
                        pass
            return {"ok": False, "error": f"Falha ao extrair correção: {e}"}

    def restaurar_originais(self, jogo_id):
        jogo_id = str(jogo_id)
        jogos = self._obter_jogos_instalados(procurar_exe=False)
        info = jogos.get(jogo_id)
        if not info:
            return {"ok": False, "error": "Jogo nao encontrado"}
        pasta = info["pasta"]
        restaurados = 0
        for root, _, files in os.walk(pasta):
            for f in files:
                if f.endswith(".bak"):
                    caminho_bak = os.path.join(root, f)
                    caminho_orig = caminho_bak[:-4]
                    try:
                        shutil.copy2(caminho_bak, caminho_orig)
                        os.remove(caminho_bak)
                        restaurados += 1
                    except Exception:
                        pass
        with self.lock:
            self._estado_fixes.pop(pasta, None)
        return {"ok": True, "restaurados": restaurados}

    def excluir_da_lista(self, jogo_id):
        """Remove um jogo da lista de correções (não desinstala o jogo)."""
        jogo_id = str(jogo_id)
        with self.lock:
            if jogo_id not in self.excluidos:
                self.excluidos.append(jogo_id)
                _guardar_json(FICHEIRO_EXCLUIDOS_FIXES, self.excluidos)
        return {"ok": True, "mensagem": "Jogo removido da lista de correções"}

    def incluir_na_lista(self, jogo_id):
        """Adiciona um jogo de volta à lista de correções."""
        jogo_id = str(jogo_id)
        with self.lock:
            if jogo_id in self.excluidos:
                self.excluidos.remove(jogo_id)
                _guardar_json(FICHEIRO_EXCLUIDOS_FIXES, self.excluidos)
        return {"ok": True, "mensagem": "Jogo adicionado à lista de correções"}

    def abrir_pasta(self, caminho):
        if not caminho:
            return {"ok": False, "erro": "Caminho vazio"}

        alvo = os.path.normpath(os.path.abspath(caminho))
        if not os.path.exists(alvo):
            return {"ok": False, "erro": f"Caminho nao existe: {alvo}"}

        pasta_destino = alvo if os.path.isdir(alvo) else os.path.dirname(alvo)

        try:
            if platform.system() == "Windows":
                # Lista de argumentos e não uma linha montada à mão: com a
                # linha, um caminho a acabar em `\` escapava a aspa de fecho e
                # o resto passava a ser lido como outros argumentos.
                if os.path.isfile(alvo):
                    subprocess.Popen(["explorer.exe", "/select,", alvo])
                else:
                    subprocess.Popen(["explorer.exe", pasta_destino])
                try:
                    import ctypes
                    user32 = ctypes.windll.user32
                    hwnd = user32.FindWindowW("CabinetWClass", None)
                    if hwnd:
                        user32.ShowWindow(hwnd, 9)
                        user32.SetForegroundWindow(hwnd)
                except Exception:
                    pass
            elif platform.system() == "Darwin":
                # Numa pasta ia um "" como argumento, e o `open` tentava abrir
                # um ficheiro sem nome e falhava.
                subprocess.Popen(["open", "-R", alvo] if os.path.isfile(alvo) else ["open", alvo])
            else:
                subprocess.Popen(["xdg-open", pasta_destino])

            return {"ok": True, "pasta": pasta_destino}
        except Exception as e:
            return {"ok": False, "erro": str(e)}

    def criar_backup_se_necessario(self, dll_path):
        if not os.path.isfile(dll_path):
            return None
        bak_path = dll_path + ".bak"
        if not os.path.exists(bak_path):
            shutil.copy2(dll_path, bak_path)
            return bak_path
        return bak_path

    def procurar_fix_descarregado(self, nome_jogo):
        info = {"nome": nome_jogo}
        return self._procurar_arquivo_fix("", info, {})

    def procurar_pasta_instalacao(self, nome_jogo, steam_id=None):
        jogos = self._obter_jogos_instalados()
        if steam_id and str(steam_id) in jogos:
            return jogos[str(steam_id)]["pasta"]
        for j in jogos.values():
            if nome_jogo.lower() in j["nome"].lower():
                return j["pasta"]
        return None


_gestor_global = None


def get_gestor():
    global _gestor_global
    if _gestor_global is None:
        _gestor_global = GestorOnlineFix()
    return _gestor_global


# Funções expostas a nível de módulo
def abrir_pasta(caminho):
    return get_gestor().abrir_pasta(caminho)


def criar_backup_se_necessario(dll_path):
    return get_gestor().criar_backup_se_necessario(dll_path)


def procurar_fix_descarregado(nome_jogo):
    return get_gestor().procurar_fix_descarregado(nome_jogo)


def procurar_pasta_instalacao(nome_jogo, steam_id=None):
    return get_gestor().procurar_pasta_instalacao(nome_jogo, steam_id)


Gestor = GestorOnlineFix
GestorServidoresOnlineTeste = GestorOnlineFix
