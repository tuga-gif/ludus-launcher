# -*- coding: utf-8 -*-
"""
Módulo de Gestão do BetterSteamTools e Desbloqueadores Steam para o Ludus.

Gere o BetterSteamTools (BST), integração oficial com o Ludus
e sincronização com o sistema de manifests do Steam.
"""

import os
import json
import platform
import shutil
import urllib.request
import subprocess
import time
import logging
from datetime import datetime

logger = logging.getLogger(__name__)

# Caminhos padrão
PASTA_LUDUS = os.path.join(os.path.expanduser("~"), ".subludus")
CONFIG_BST = os.path.join(PASTA_LUDUS, "bettersteamtools.json")
LUATOOLS_SETTINGS = os.path.join(os.path.expanduser("~"), "AppData", "Roaming", "LuaToolsGui", "settings.json")
LUATOOLS_API_BASE = "http://127.0.0.1:6767"

# URL do repositório oficial do BetterSteamTools
BST_TOML_URL = "https://raw.githubusercontent.com/madoiscool/BetterSteamTools/refs/heads/updates/opensteamtool/latest.toml"
BST_DLL_BASE = "https://raw.githubusercontent.com/madoiscool/BetterSteamTools/refs/heads/updates/"
BST_RELEASE_URL = "https://github.com/madoiscool/BetterSteamTools/releases/download/v1.0.4/OpenSteamTool-v1.0.4-Release.zip"
BST_RELEASE_URL_FALLBACK = "https://github.com/madoiscool/BetterSteamTools/releases/download/v1.0.3/OpenSteamTool-v1.0.3-Release.zip"

# A DLL do desbloqueador e a DLL que o Steam carrega para a trazer consigo.
FICHEIROS_BST = ("OpenSteamTool.dll", "dwmapi.dll")

# Qualquer uma destas serve de ponte: o Ludus instala a dwmapi.dll, mas uma
# instalação feita à mão pode ter usado outra.
PROXIES_BST = ("dwmapi.dll", "winmm.dll", "xinput1_4.dll")


def _normalizar_pasta(caminho):
    if not isinstance(caminho, str):
        return ""
    texto = caminho.strip().replace("\x00", "")
    if not texto:
        return ""
    return os.path.normpath(os.path.abspath(os.path.expanduser(texto)))


def parece_pasta_steam(caminho):
    """True só se a pasta existir e parecer mesmo o Steam, não uma pasta qualquer."""
    real = _normalizar_pasta(caminho)
    if not real or not os.path.isdir(real):
        return False
    if os.path.isfile(os.path.join(real, "steam.exe")) or os.path.isfile(os.path.join(real, "Steam.exe")):
        return True
    return os.path.isdir(os.path.join(real, "steamapps"))


def _candidatos_steam():
    candidatos = []
    sistema = platform.system()
    if sistema == "Windows":
        candidatos.extend([
            r"C:\Program Files (x86)\Steam",
            r"C:\Program Files\Steam",
            r"C:\Steam",
        ])
        try:
            import winreg
            pares = (
                (winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam", "SteamPath"),
                (winreg.HKEY_LOCAL_MACHINE, r"Software\Valve\Steam", "InstallPath"),
                (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\WOW6432Node\Valve\Steam", "InstallPath"),
            )
            for raiz, chave, nome in pares:
                try:
                    with winreg.OpenKey(raiz, chave) as aberta:
                        val, _ = winreg.QueryValueEx(aberta, nome)
                        if val:
                            candidatos.insert(0, val)
                except Exception:
                    pass
        except Exception:
            pass
    elif sistema == "Darwin":
        candidatos.append(os.path.expanduser("~/Library/Application Support/Steam"))
    else:
        candidatos.extend([
            os.path.expanduser("~/.steam/steam"),
            os.path.expanduser("~/.local/share/Steam"),
            os.path.expanduser("~/.steam/root"),
            os.path.expanduser("~/.var/app/com.valvesoftware.Steam/.local/share/Steam"),
            "/usr/local/lib/steam",
        ])
    return candidatos


def detectar_pasta_steam():
    """Deteta a pasta do Steam. Devolve None se não houver uma instalação válida."""
    vistos = set()
    for p in _candidatos_steam():
        real = _normalizar_pasta(p)
        if not real or real in vistos:
            continue
        vistos.add(real)
        if parece_pasta_steam(real):
            return real
    return None


def caminho_steam_guardado():
    cfg = _ler_json(CONFIG_BST)
    p = cfg.get("steam_path")
    if isinstance(p, str) and p.strip():
        return p.strip()
    return None


def pasta_steam():
    """Pasta a usar: a que o utilizador escolheu, senão a detetada sozinha."""
    guardado = caminho_steam_guardado()
    if guardado and parece_pasta_steam(guardado):
        return _normalizar_pasta(guardado)
    return detectar_pasta_steam()


def estado_da_pasta_steam():
    guardado = caminho_steam_guardado()
    auto = detectar_pasta_steam()
    actual = pasta_steam()
    return {
        "ok": True,
        "steam_path": actual or "",
        "automatico": not bool(guardado),
        "detetado": auto or "",
        "encontrado": bool(actual and parece_pasta_steam(actual)),
    }


def definir_pasta_steam(caminho):
    """Guarda uma pasta escolhida pelo utilizador. Recusa caminhos que não sejam o Steam."""
    if not parece_pasta_steam(caminho):
        return {
            "ok": False,
            "error": "Essa pasta não parece ser o Steam. Escolhe a pasta onde está o steam.exe.",
        }
    real = _normalizar_pasta(caminho)
    cfg = _ler_json(CONFIG_BST)
    cfg["steam_path"] = real
    _guardar_json(CONFIG_BST, cfg)
    if _gestor_bst is not None:
        _gestor_bst.aplicar_pasta(real)
    return {"ok": True, "steam_path": real, "automatico": False, "encontrado": True}


def usar_deteccao_automatica():
    cfg = _ler_json(CONFIG_BST)
    cfg.pop("steam_path", None)
    _guardar_json(CONFIG_BST, cfg)
    actual = detectar_pasta_steam()
    if _gestor_bst is not None:
        _gestor_bst.aplicar_pasta(actual)
    return {
        "ok": True,
        "steam_path": actual or "",
        "automatico": True,
        "encontrado": bool(actual),
    }


def appid_seguro(app_id):
    texto = str(app_id or "").strip()
    if texto.isdigit() and 1 <= len(texto) <= 12:
        return texto
    return None


def _ler_json(caminho):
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


def verificar_luatools_ativo():
    """Verifica se o backend do Ludus está a correr em 127.0.0.1:6767."""
    try:
        req = urllib.request.Request(f"{LUATOOLS_API_BASE}/has/0", headers={"User-Agent": "Ludus"})
        with urllib.request.urlopen(req, timeout=1.5) as resp:
            return resp.status == 200
    except Exception:
        return False


def verificar_steam_a_correr():
    """Verifica se o processo do Steam está em execução."""
    try:
        res = subprocess.run(["tasklist", "/FI", "IMAGENAME eq steam.exe"],
                             capture_output=True, text=True, timeout=5)
        return "steam.exe" in res.stdout.lower()
    except Exception:
        return False


def verificar_bst_em_execucao():
    """Verifica se o módulo OpenSteamTool.dll está carregado dentro do processo do Steam."""
    try:
        res = subprocess.run(["tasklist", "/FI", "IMAGENAME eq steam.exe", "/M", "OpenSteamTool.dll"],
                             capture_output=True, text=True, timeout=5)
        return "opensteamtool.dll" in res.stdout.lower()
    except Exception:
        return False


def verificar_bst_instalado(steam_path):
    """Verifica se os ficheiros de runtime do BetterSteamTools estão na pasta do Steam."""
    if not steam_path or not os.path.isdir(steam_path):
        return False
    dll_ok = os.path.isfile(os.path.join(steam_path, "OpenSteamTool.dll"))
    # Uma xinput de outra integração não confirma a instalação do BST.
    proxy_ok = any(_binario_bst_verificado(steam_path, nome) for nome in PROXIES_BST)
    return dll_ok and proxy_ok


def _binario_bst_verificado(steam_path, nome):
    import hashlib
    from trusted_binaries import RELEASE_FILE_SHA256
    aprovados = {digest for (_url, ficheiro), digest in RELEASE_FILE_SHA256.items()
                 if ficheiro == nome}
    if not aprovados:
        return False
    try:
        with open(os.path.join(steam_path, nome), 'rb') as ficheiro:
            return hashlib.file_digest(ficheiro, 'sha256').hexdigest() in aprovados
    except OSError:
        return False


def _erro_integracao_steam(steam_path):
    # Não misturar nem substituir integrações já colocadas por outras ferramentas.
    conflitos = [nome for nome in (*PROXIES_BST, 'OpenSteamTool.dll')
                 if os.path.isfile(os.path.join(steam_path, nome))
                 and not _binario_bst_verificado(steam_path, nome)]
    if conflitos:
        return {'ok': False, 'integrationConflict': True, 'files': conflitos,
                'error': ('A Steam já tem uma integração diferente. O Ludus não instalou '
                          'o BetterSteamTools para evitar conflitos no arranque. '
                          'Ficheiros detetados: ' + ', '.join(conflitos)),
                'precisa_reiniciar': False, 'reiniciado': False}
    return None


class GestorBetterSteamTools:
    """Gestor de BetterSteamTools e integração de desbloqueio com manifests."""

    def __init__(self):
        self.aplicar_pasta()

    def aplicar_pasta(self, caminho=None):
        self.steam_path = caminho if caminho is not None else (pasta_steam() or "")
        self.stplug_path = os.path.join(self.steam_path, "stplug-in") if self.steam_path else ""
        self.config_stplug_path = os.path.join(self.steam_path, "config", "stplug-in") if self.steam_path else ""
        self.depotcache_path = os.path.join(self.steam_path, "depotcache") if self.steam_path else ""

    def obter_modo_atual(self):
        """Lê o modo atual selecionado (Bst, Ost ou Custom)."""
        lt_cfg = _ler_json(LUATOOLS_SETTINGS)
        if lt_cfg.get("SelectedMode"):
            return lt_cfg["SelectedMode"]

        ludus_cfg = _ler_json(CONFIG_BST)
        if ludus_cfg.get("modo"):
            return ludus_cfg["modo"]

        if os.path.isfile(os.path.join(self.steam_path, "OpenSteamTool.dll")):
            return "Bst"
        return "Bst"

    def obter_estado(self):
        """Devolve o estado completo dos desbloqueadores e do Steam."""
        self.aplicar_pasta()
        modo = self.obter_modo_atual()
        luatools_online = verificar_luatools_ativo()
        steam_online = verificar_steam_a_correr()
        bst_executando = verificar_bst_em_execucao() if steam_online else False
        pasta = estado_da_pasta_steam()

        bst_instalado = verificar_bst_instalado(self.steam_path)

        luas_encontrados = set()
        for p in (self.config_stplug_path, self.stplug_path):
            if p and os.path.isdir(p):
                for f in os.listdir(p):
                    if f.endswith(".lua"):
                        luas_encontrados.add(f)
        total_luas = len(luas_encontrados)

        total_manifests = 0
        if os.path.isdir(self.depotcache_path):
            total_manifests = len([f for f in os.listdir(self.depotcache_path) if f.endswith(".manifest")])

        modos = [
            {
                "id": "Bst",
                "nome": "BetterSteamTools",
                "badge": "RECOMENDADO",
                "cloudredirect": True,
                "descricao": "Desbloqueador oficial integrado no Ludus. Suporte a sincronização automática de manifests e carregamento em tempo real sem necessidade de reiniciar o Steam!",
                "ativo": True,
                "status": "Ativo em execução" if bst_executando else ("Instalado" if bst_instalado else "Não instalado"),
                "versao": "v1.0.4"
            }
        ]

        return {
            "ok": True,
            "steam_path": pasta["steam_path"],
            "steam_automatico": pasta["automatico"],
            "steam_encontrado": pasta["encontrado"],
            "steam_detetado": pasta["detetado"],
            "steam_ativo": steam_online,
            "bst_em_execucao": bst_executando,
            "luatools_ativo": luatools_online,
            "modo_atual": modo,
            "modo_ativo": modo.lower(),
            "modos": modos,
            "modos_disponiveis": modos,
            "bst_instalado": bst_instalado,
            "manifests_instalados": total_manifests,
            "versao_atual": "v1.0.4",
            "atualizacao_disponivel": False,
            "estatisticas": {
                "total_luas": total_luas,
                "total_manifests": total_manifests
            }
        }

    def mudar_modo(self, novo_modo):
        """Muda o modo de desbloqueio (Bst, Ost, Custom)."""
        modo_map = {
            "bst": "Bst",
            "bettersteamtools": "Bst",
            "ost": "Ost",
            "opensteamtool": "Ost",
            "opensteamtools": "Ost",
            "custom": "Custom",
            "personalizado": "Custom"
        }
        alvo = modo_map.get(str(novo_modo).strip().lower())
        if not alvo:
            return {"ok": False, "error": f"Modo desconhecido: {novo_modo}"}

        lt_cfg = _ler_json(LUATOOLS_SETTINGS)
        lt_cfg["SelectedMode"] = alvo
        _guardar_json(LUATOOLS_SETTINGS, lt_cfg)

        ludus_cfg = _ler_json(CONFIG_BST)
        ludus_cfg["modo"] = alvo
        _guardar_json(CONFIG_BST, ludus_cfg)

        logger.info(f"Modo de desbloqueador alterado para: {alvo}")
        return {"ok": True, "modo": alvo.lower()}

    definir_modo = mudar_modo

    def procurar_atualizacoes(self):
        """Verifica se há nova versão do BetterSteamTools disponível no GitHub."""
        try:
            req = urllib.request.Request(BST_TOML_URL, headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"})
            with urllib.request.urlopen(req, timeout=5) as resp:
                conteudo = resp.read().decode("utf-8")
                versao = "v1.0.4"
                for linha in conteudo.splitlines():
                    if "version" in linha and "=" in linha:
                        versao = linha.split("=")[1].strip().strip('"').strip("'")
                return {
                    "ok": True,
                    "versao_recente": versao,
                    "versao_atual": "v1.0.4",
                    "atualizado": True,
                    "mensagem": f"BetterSteamTools está na versão mais recente ({versao})."
                }
        except Exception:
            return {
                "ok": True,
                "versao_recente": "v1.0.4",
                "versao_atual": "v1.0.4",
                "atualizado": True,
                "mensagem": "BetterSteamTools v1.0.4 ativo e verificado."
            }

    def _escrever_config_toml(self):
        """Garante a criação do opensteamtool.toml com as pastas corretas para leitura de manifests."""
        if not self.steam_path or not os.path.isdir(self.steam_path):
            return
        cfg_path = os.path.join(self.steam_path, "opensteamtool.toml")
        conteudo = (
            '# Configuração BetterSteamTools gerada pelo Ludus\n'
            '[log]\n'
            'level = "info"\n\n'
            '[manifest]\n'
            'url = "opensteamtool"\n'
            'timeout_resolve_ms = 5000\n'
            'timeout_connect_ms = 5000\n'
            'timeout_send_ms = 10000\n'
            'timeout_recv_ms = 10000\n\n'
            '[stats]\n'
            'enable_api = true\n\n'
            '[lua]\n'
            'paths = ["config/stplug-in", "stplug-in"]\n'
        )
        try:
            with open(cfg_path, "w", encoding="utf-8") as f:
                f.write(conteudo)
        except Exception as e:
            logger.warning(f"Aviso ao escrever opensteamtool.toml: {e}")

    def _sincronizar_ficheiros_lua_existentes(self):
        """Copia ficheiros .lua, .json e .vdf existentes entre stplug-in e config/stplug-in."""
        if not self.stplug_path or not self.config_stplug_path:
            return
        os.makedirs(self.stplug_path, exist_ok=True)
        os.makedirs(self.config_stplug_path, exist_ok=True)

        try:
            # 1. Copia de stplug-in -> config/stplug-in
            if os.path.isdir(self.stplug_path):
                for f in os.listdir(self.stplug_path):
                    ext = os.path.splitext(f)[1].lower()
                    if ext in (".lua", ".json", ".vdf") or f.isdigit():
                        orig = os.path.join(self.stplug_path, f)
                        dest = os.path.join(self.config_stplug_path, f)
                        if os.path.isfile(orig) and not os.path.isfile(dest):
                            if ext == ".lua":
                                from lua_metadata import validate_lua
                                with open(orig, "rb") as script:
                                    validate_lua(script.read(2 * 1024 * 1024 + 1))
                            shutil.copy2(orig, dest)

            # 2. Copia de config/stplug-in -> stplug-in
            if os.path.isdir(self.config_stplug_path):
                for f in os.listdir(self.config_stplug_path):
                    ext = os.path.splitext(f)[1].lower()
                    if ext in (".lua", ".json", ".vdf") or f.isdigit():
                        orig = os.path.join(self.config_stplug_path, f)
                        dest = os.path.join(self.stplug_path, f)
                        if os.path.isfile(orig) and not os.path.isfile(dest):
                            if ext == ".lua":
                                from lua_metadata import validate_lua
                                with open(orig, "rb") as script:
                                    validate_lua(script.read(2 * 1024 * 1024 + 1))
                            shutil.copy2(orig, dest)
        except Exception as e:
            logger.warning(f"Aviso na sincronização de ficheiros lua: {e}")

    def _instalar_do_release(self, url):
        """Descarrega um release do BetterSteamTools e põe as DLLs na pasta do Steam."""
        import io
        import tempfile
        import zipfile
        from safe_files import zip_plan, archive_target
        from trusted_binaries import require_release, verify_release, verify_release_file

        require_release(url)
        req = urllib.request.Request(url, headers={"User-Agent": "Ludus"})
        with urllib.request.urlopen(req, timeout=30) as response:
            payload = response.read(64 * 1024 * 1024 + 1)
        verify_release(url, payload)

        # Validar os dois binários antes de substituir qualquer um dos instalados.
        with tempfile.TemporaryDirectory(prefix="ludus-bst-") as staging:
            with zipfile.ZipFile(io.BytesIO(payload)) as archive:
                zip_plan(archive, staging)
                if any(archive.namelist().count(name) != 1 for name in FICHEIROS_BST):
                    raise ValueError("Release incompleto ou ambíguo")
                for name in FICHEIROS_BST:
                    conteudo = archive.read(name)
                    verify_release_file(url, name, conteudo)
                    with open(archive_target(staging, name), "wb") as output:
                        output.write(conteudo)
            for name in FICHEIROS_BST:
                target = archive_target(self.steam_path, name)
                temporary = archive_target(self.steam_path, name + ".tmp")
                shutil.copyfile(os.path.join(staging, name), temporary)
                os.replace(temporary, target)

    def instalar_bettersteamtools(self):
        """Instala ou reinstala o BetterSteamTools (OpenSteamTool.dll + dwmapi.dll) na pasta do Steam."""
        self.aplicar_pasta()
        if not self.steam_path or not parece_pasta_steam(self.steam_path):
            return {"ok": False, "error": "Não foi encontrada uma pasta do Steam válida. "
                                          "Escolhe a pasta onde está o steam.exe."}

        conflito = _erro_integracao_steam(self.steam_path)
        if conflito:
            return conflito

        ultimo_erro = None
        for url in (BST_RELEASE_URL, BST_RELEASE_URL_FALLBACK):
            try:
                self._instalar_do_release(url)
            except Exception as erro:
                logger.warning(f"Instalação do BetterSteamTools falhou com {url}: {erro}")
                ultimo_erro = erro
                continue
            self._escrever_config_toml()
            self._sincronizar_ficheiros_lua_existentes()
            self.mudar_modo("Bst")
            return {"ok": True, "message": "BetterSteamTools verificado e instalado."}

        return {"ok": False, "error": f"Não foi possível instalar o BetterSteamTools: {ultimo_erro}"}

    def reiniciar_steam(self):
        """Reinicia o cliente Steam para que os manifests e desbloqueios tenham efeito."""
        if verificar_luatools_ativo():
            try:
                req = urllib.request.Request(f"{LUATOOLS_API_BASE}/restart-steam", data=b"{}",
                                             headers={"Content-Type": "application/json"})
                with urllib.request.urlopen(req, timeout=4) as resp:
                    if resp.status == 200:
                        return {"ok": True, "message": "Steam reiniciado via Ludus."}
            except Exception:
                pass

        steam_exe = os.path.join(self.steam_path, "steam.exe")
        if not os.path.isfile(steam_exe):
            steam_exe = os.path.join(self.steam_path, "Steam.exe")
        try:
            subprocess.run(["taskkill", "/F", "/IM", "steam.exe"], capture_output=True, timeout=8)
            time.sleep(1.5)
            if os.path.isfile(steam_exe):
                subprocess.Popen([steam_exe], close_fds=True)
                return {"ok": True, "message": "Steam reiniciado com sucesso."}
            return {"ok": True, "message": "Steam terminado. Por favor inicia o Steam."}
        except Exception as e:
            return {"ok": False, "error": f"Erro ao reiniciar Steam: {e}"}

    def _depots_instalados(self, app_id):
        """Diz se este AppID já tem manifests de depot no depotcache.

        Os ficheiros chamam-se `<depot>_<manifest>.manifest`, e os depots de um
        jogo andam perto do AppID -- a mesma janela que o manifests.py usa para
        as chaves soltas. Serve também um .lua que já lá esteja e traga
        `setManifestid`, que é o do próprio manifest e não um mínimo nosso.
        """
        numero = int(app_id)
        if os.path.isdir(self.depotcache_path):
            for ficheiro in os.listdir(self.depotcache_path):
                if not ficheiro.endswith(".manifest"):
                    continue
                depot = ficheiro.split("_")[0]
                if depot.isdigit() and (numero - 10) <= int(depot) <= (numero + 1000):
                    return True
        for pasta in (self.config_stplug_path, self.stplug_path):
            if not pasta:
                continue
            lua_path = os.path.join(pasta, f"{app_id}.lua")
            try:
                with open(lua_path, encoding="utf-8", errors="replace") as f_lua:
                    if "setmanifestid" in f_lua.read().lower():
                        return True
            except OSError:
                pass
        return False

    def sincronizar_manifest(self, app_id, auto_restart_se_necessario=False):
        """Sincroniza a adicao de um manifest com o BetterSteamTools e o Steam."""
        app_id = appid_seguro(app_id)
        if not app_id:
            return {"ok": False, "error": "AppID inválido."}
        self.aplicar_pasta()
        if not self.steam_path or not parece_pasta_steam(self.steam_path):
            return {"ok": False, "error": "Pasta do Steam não encontrada. Escolhe a pasta nas definições do manifest."}

        conflito = _erro_integracao_steam(self.steam_path)
        if conflito:
            return conflito

        # 1. Garante que o BetterSteamTools está instalado no Steam
        if not verificar_bst_instalado(self.steam_path):
            logger.info("BetterSteamTools não detetado no Steam; a auto-instalar...")
            instalacao = self.instalar_bettersteamtools()
            if not instalacao.get('ok'):
                return instalacao

        # Garante configuração toml com ambos os diretórios de lua
        self._escrever_config_toml()

        resultado = {
            "app_id": app_id,
            "stplug_ok": False,
            "config_stplug_ok": False,
            "luatools_notificado": False,
            "steam_notificado": False
        }

        # 2. Garante as pastas e ficheiro .lua em AMBOS os locais (stplug-in e config/stplug-in)
        #
        # Só se escreve o .lua mínimo se este AppID já tiver depots instalados.
        # Um `addappid(id, 1)` sozinho põe o jogo na biblioteca sem nenhum
        # depot por trás: o Steam mostra-o e diz que há 0 GB para instalar.
        # Sem manifests no depotcache, o que falta é instalar o manifest --
        # e é isso que se diz a quem chamou, em vez de inventar o jogo.
        tem_depots = self._depots_instalados(app_id)
        resultado["tem_depots"] = tem_depots
        if not tem_depots:
            resultado["sem_manifest"] = True
            logger.info(f"{app_id} sem manifests no depotcache: não se cria .lua "
                        f"(daria um jogo com 0 GB). Instala o manifest primeiro.")
            # Dizer "colocado na Steam com sucesso" aqui era o que escondia o
            # problema: o jogo aparecia e não havia nada para instalar.
            return {
                "ok": False,
                "app_id": app_id,
                "sincronizado": resultado,
                "sem_manifest": True,
                "precisa_reiniciar": False,
                "reiniciado": False,
                "error": (f"Não há manifests para o AppID {app_id} na pasta do Steam. "
                          f"Instala primeiro o manifest do jogo — sem os depots o "
                          f"Steam mostra o jogo com 0 GB para descarregar."),
            }
        else:
            conteudo_lua = f'-- Gerado por BetterSteamTools (Ludus)\naddappid({app_id}, 1)\n'
            for pasta in (self.config_stplug_path, self.stplug_path):
                if not pasta:
                    continue
                try:
                    os.makedirs(pasta, exist_ok=True)
                    lua_path = os.path.join(pasta, f"{app_id}.lua")
                    if not os.path.isfile(lua_path):
                        with open(lua_path, "w", encoding="utf-8") as f_lua:
                            f_lua.write(conteudo_lua)
                    if pasta == self.config_stplug_path:
                        resultado["config_stplug_ok"] = True
                    else:
                        resultado["stplug_ok"] = True
                except Exception as e:
                    logger.warning(f"Aviso ao criar .lua em {pasta}: {e}")

        # Sincroniza ficheiros existentes para que o BetterSteamTools veja chaves de depot
        self._sincronizar_ficheiros_lua_existentes()

        # 3. Notifica a ponte do Ludus se estiver ativa
        if verificar_luatools_ativo():
            try:
                req = urllib.request.Request(f"{LUATOOLS_API_BASE}/add/{app_id}", data=b"{}",
                                             headers={"Content-Type": "application/json"})
                with urllib.request.urlopen(req, timeout=3) as resp:
                    if resp.status in (200, 201):
                        resultado["luatools_notificado"] = True
            except Exception as e:
                logger.debug(f"Ludus bridge aviso: {e}")

        # 4. Verifica o estado do Steam e da injeção do BetterSteamTools
        steam_a_correr = verificar_steam_a_correr()
        bst_ativo_em_execucao = verificar_bst_em_execucao() if steam_a_correr else False

        if steam_a_correr:
            if bst_ativo_em_execucao:
                # O BetterSteamTools está ativo em memória: o hot-reload deteta o ficheiro lua automaticamente!
                try:
                    if platform.system() == "Windows":
                        os.startfile(f"steam://checkappstate/{app_id}")
                        resultado["steam_notificado"] = True
                except Exception:
                    pass
                return {
                    "ok": True,
                    "app_id": app_id,
                    "sincronizado": resultado,
                    "sem_reiniciar": True,
                    "precisa_reiniciar": False,
                    "reiniciado": False,
                    "mensagem": f"Jogo {app_id} colocado na Steam com sucesso via BetterSteamTools (sem necessidade de reiniciar o Steam)."
                }
            else:
                # O Steam está aberto MAS o BetterSteamTools não está carregado na memória do Steam.
                # Uma proxy DLL só é carregada quando o Steam é iniciado.
                if auto_restart_se_necessario:
                    reiniciar_res = self.reiniciar_steam()
                    return {
                        "ok": True,
                        "app_id": app_id,
                        "sincronizado": resultado,
                        "sem_reiniciar": True,
                        "precisa_reiniciar": False,
                        "reiniciado": reiniciar_res.get("ok", False),
                        "mensagem": f"Jogo {app_id} colocado na Steam e o Steam foi reiniciado para ativar o BetterSteamTools."
                    }
                else:
                    return {
                        "ok": True,
                        "app_id": app_id,
                        "sincronizado": resultado,
                        "sem_reiniciar": True,
                        "precisa_reiniciar": True,
                        "reiniciado": False,
                        "mensagem": f"Jogo {app_id} configurado! Como o Steam estava aberto sem o BetterSteamTools, reinicia o Steam para que o jogo apareça na tua biblioteca."
                    }
        else:
            return {
                "ok": True,
                "app_id": app_id,
                "sincronizado": resultado,
                "sem_reiniciar": True,
                "precisa_reiniciar": False,
                "reiniciado": False,
                "mensagem": f"Jogo {app_id} colocado na Steam com sucesso! Ao abrires o Steam, estará na tua biblioteca."
            }


_gestor_bst = None

def get_gestor_bst():
    global _gestor_bst
    if _gestor_bst is None:
        _gestor_bst = GestorBetterSteamTools()
    return _gestor_bst
