# -*- coding: utf-8 -*-
"""Serviço de catalogação e gestão de pacotes para o Ludus.

Obtém o catálogo de títulos e os respetivos pacotes de correção,
descarregando e extraindo-os automaticamente para a pasta do utilizador.

Fonte de dados:
- Catálogo remoto (JSON hospedado em CDN)
- Worker de distribuição Nexus (links assinados)
- Extração automática via 7-Zip
"""

import os
import re
import json
import time
import glob
import shutil
import threading
import subprocess
import urllib.request
import urllib.error
from caminhos import CACHE_FOLDER as PASTA_CACHE

CATALOG_URL = "https://raw.githubusercontent.com/LightnigFast/Project-Lightning/main/bypass.json"
NEXUS_WORKER_URLS = [
    "https://nexus-images-2.pages.dev/api",
    "https://nexus-images.pages.dev/api",
    "https://nexus-worker-mirror.pages.dev/api",
    "https://nexus-worker-mirror.pages.dev",
]

CATEGORIAS_CONFIG = {
    "ubisoft": {
        "id": "ubisoft",
        "key": "UBISOFT",
        "nome": "Ubisoft",
        "cor": "#7C3AED",
        "logo": "/img/gp/Ubisoft_logo_white.png",
        "fundo": "/img/gp/backgrounds/Ubisoft.jpg",
    },
    "ea": {
        "id": "ea",
        "key": "EA",
        "nome": "Electronic Arts",
        "cor": "#FF4C4C",
        "logo": "/img/gp/EA_Logo.png",
        "fundo": "/img/gp/backgrounds/EA.jpg",
    },
    "rockstar": {
        "id": "rockstar",
        "key": "ROCKSTAR",
        "nome": "Rockstar Games",
        "cor": "#FFBF4B",
        "logo": "/img/gp/Rockstar_Games_Logo.png",
        "fundo": "/img/gp/backgrounds/Rockstar_Games.jpg",
    },
    "denuvo": {
        "id": "denuvo",
        "key": "DENUVO",
        "nome": "Denuvo",
        "cor": "#E5E7EB",
        "logo": "/img/gp/Denuvo_logo_white.png",
        "fundo": "/img/gp/backgrounds/Denuvo.jpg",
    },
    "playstation": {
        "id": "playstation",
        "key": "PlayStation",
        "nome": "PlayStation",
        "cor": "#4F7CFF",
        "logo": "/img/gp/PlayStation_logo.png",
        "fundo": "/img/gp/backgrounds/PlayStation.jpg",
    },
    "other": {
        "id": "other",
        "key": "OTHERS",
        "nome": "Outros Jogos",
        "cor": "#E9B5FF",
        "logo": "/img/gp/Other_games_logo.png",
        "fundo": "/img/gp/backgrounds/Others.jpg",
    },
}

_cache_lock = threading.Lock()
_catalogo_em_memoria = None
_catalogo_timestamp = 0
CACHE_TTL = 3600  # 1 hora

# Dicionário de tarefas em execução: appid -> dict(status, percent, mensagem, erro, ...)
_jobs_lock = threading.Lock()
_jobs = {}


def _caminho_cache_local():
    return os.path.join(PASTA_CACHE, "gp_catalog.json")


def obter_caminho_7z():
    """Encontra o binário do 7-Zip disponível no sistema ou na pasta da aplicação."""
    base_dir = os.path.dirname(os.path.abspath(__file__))
    candidatos = [
        os.path.join(base_dir, "node_modules", "electron-winstaller", "vendor", "7z.exe"),
        os.path.join(os.environ.get("APPDATA", ""), "ProjectLightningV5", "resources", "binaries", "win", "7z.exe"),
        os.path.join(base_dir, "ferramentas", "7z.exe"),
        "7z.exe",
    ]
    for c in candidatos:
        if os.path.isfile(c):
            return c
    # Verificar no PATH
    caminho_path = shutil.which("7z") or shutil.which("7za")
    if caminho_path and os.path.isfile(caminho_path):
        return caminho_path
    return None


def obter_catalogo_bruto(forcar=False):
    """Obtém o JSON bruto do catálogo remoto, com cache em disco e memória."""
    global _catalogo_em_memoria, _catalogo_timestamp

    with _cache_lock:
        agora = time.time()
        if not forcar and _catalogo_em_memoria and (agora - _catalogo_timestamp < CACHE_TTL):
            return _catalogo_em_memoria

        caminho_disco = _caminho_cache_local()
        # Se não estamos a forçar e o ficheiro em disco for recente, ler do disco
        if not forcar and os.path.isfile(caminho_disco):
            try:
                mtime = os.path.getmtime(caminho_disco)
                if agora - mtime < CACHE_TTL:
                    with open(caminho_disco, "r", encoding="utf-8") as f:
                        _catalogo_em_memoria = json.load(f)
                        _catalogo_timestamp = agora
                        return _catalogo_em_memoria
            except Exception:
                pass

        # Buscar da rede
        try:
            req = urllib.request.Request(
                CATALOG_URL + f"?v={int(agora)}",
                headers={"User-Agent": "Ludus-App/1.8 (Windows)"}
            )
            with urllib.request.urlopen(req, timeout=15) as resp:
                conteudo = resp.read().decode("utf-8")
                dados = json.loads(conteudo)
                _catalogo_em_memoria = dados
                _catalogo_timestamp = agora

                try:
                    os.makedirs(os.path.dirname(caminho_disco), exist_ok=True)
                    with open(caminho_disco, "w", encoding="utf-8") as f:
                        f.write(conteudo)
                except Exception:
                    pass

                return dados
        except Exception as e:
            # Fallback para o disco antigo se falhar a rede
            if os.path.isfile(caminho_disco):
                try:
                    with open(caminho_disco, "r", encoding="utf-8") as f:
                        _catalogo_em_memoria = json.load(f)
                        _catalogo_timestamp = agora
                        return _catalogo_em_memoria
                except Exception:
                    pass
            raise RuntimeError(f"Não foi possível obter o catálogo: {e}")


def obter_jogos_instalados_steam():
    """Detecta jogos Steam instalados em todos os discos/pastas de biblioteca."""
    try:
        from bettersteamtools import pasta_steam
        steam = pasta_steam()
    except Exception:
        steam = None

    if not steam:
        # Fallback de pastas comuns do Steam no Windows
        candidatos = [
            r"C:\Program Files (x86)\Steam",
            r"C:\Program Files\Steam",
            r"D:\Steam",
            r"E:\Steam",
        ]
        for c in candidatos:
            if os.path.isdir(c):
                steam = c
                break

    if not steam or not os.path.isdir(steam):
        return {}

    raizes = {os.path.join(steam, "steamapps")}
    try:
        vdf_path = os.path.join(steam, "steamapps", "libraryfolders.vdf")
        if os.path.isfile(vdf_path):
            with open(vdf_path, "r", encoding="utf-8", errors="replace") as f:
                for caminho in re.findall(r'"path"\s*"([^"]+)"', f.read()):
                    limpo = caminho.replace("\\\\", "\\")
                    raizes.add(os.path.join(limpo, "steamapps"))
    except Exception:
        pass

    jogos = {}
    for raiz in sorted(raizes):
        if not os.path.isdir(raiz):
            continue
        for manifesto in glob.glob(os.path.join(raiz, "appmanifest_*.acf")):
            try:
                with open(manifesto, "r", encoding="utf-8", errors="replace") as f:
                    conteudo = f.read()
                campos = dict(re.findall(r'"([^"\r\n]+)"\s*"([^"\r\n]*)"', conteudo))
                jid = str(campos.get("appid", "")).strip()
                subpasta = str(campos.get("installdir", "")).strip()
                comum = os.path.abspath(os.path.join(raiz, "common"))
                pasta = os.path.abspath(os.path.join(comum, subpasta))
                if not jid.isdigit() or not subpasta or not os.path.isdir(pasta):
                    continue
                jogos[jid] = {
                    "appid": jid,
                    "nome": campos.get("name", subpasta),
                    "pasta": pasta,
                }
            except Exception:
                continue

    return jogos


def obter_catalogo_formatado(forcar=False):
    """Devolve a lista de categorias e jogos com metadados para a interface do utilizador."""
    bruto = obter_catalogo_bruto(forcar=forcar)
    instalados = obter_jogos_instalados_steam()

    categorias_resultado = []
    total_jogos = 0

    for cat_id, conf in CATEGORIAS_CONFIG.items():
        chave_cat = conf["key"]
        jogos_dict = bruto.get(chave_cat, {})
        jogos_lista = []

        for appid, info in jogos_dict.items():
            appid_str = str(appid)
            nome = info.get("name", f"Jogo {appid_str}")
            custom = info.get("custom_images") or {}
            
            cover = custom.get("cover_image") or f"https://cdn.akamai.steamstatic.com/steam/apps/{appid_str}/library_600x900.jpg"
            hero = custom.get("hero_image_x2") or custom.get("background") or f"https://cdn.akamai.steamstatic.com/steam/apps/{appid_str}/library_hero.jpg"
            logo = custom.get("logo") or f"https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{appid_str}/logo.png"

            instalado_info = instalados.get(appid_str)

            jogos_lista.append({
                "appid": appid_str,
                "name": nome,
                "cover": cover,
                "hero": hero,
                "logo": logo,
                "disponivel": info.get("disponible", True) is not False,
                "launch_steam": bool(info.get("launch_steam")),
                "launch_exe": bool(info.get("launch_exe")),
                "exclusion": bool(info.get("exclusion")),
                "nombre_fix": info.get("nombre_fix", f"{nome} - fix"),
                "programas_necesarios": info.get("programas_necesarios") or [],
                "errores": info.get("errores") or [],
                "comentarios": info.get("comentarios") or "Enjoy the game ♥",
                "instalado_localmente": bool(instalado_info),
                "pasta_instalacao": instalado_info["pasta"] if instalado_info else "",
            })

        total_jogos += len(jogos_lista)
        categorias_resultado.append({
            "id": conf["id"],
            "key": conf["key"],
            "nome": conf["nome"],
            "cor": conf["cor"],
            "logo": conf["logo"],
            "fundo": conf["fundo"],
            "total": len(jogos_lista),
            "jogos": jogos_lista,
        })

    return {
        "ok": True,
        "total_jogos": total_jogos,
        "categorias": categorias_resultado,
    }


def obter_detalhes_jogo(appid):
    """Devolve detalhes completos de um jogo pelo appid."""
    appid_str = str(appid).strip()
    bruto = obter_catalogo_bruto()
    instalados = obter_jogos_instalados_steam()

    for cat_id, conf in CATEGORIAS_CONFIG.items():
        chave_cat = conf["key"]
        jogos_dict = bruto.get(chave_cat, {})
        if appid_str in jogos_dict:
            info = jogos_dict[appid_str]
            custom = info.get("custom_images") or {}
            instalado_info = instalados.get(appid_str)
            return {
                "ok": True,
                "appid": appid_str,
                "categoria": conf["id"],
                "categoria_nome": conf["nome"],
                "categoria_cor": conf["cor"],
                "name": info.get("name", f"Jogo {appid_str}"),
                "cover": custom.get("cover_image") or f"https://cdn.akamai.steamstatic.com/steam/apps/{appid_str}/library_600x900.jpg",
                "hero": custom.get("hero_image_x2") or custom.get("background") or f"https://cdn.akamai.steamstatic.com/steam/apps/{appid_str}/library_hero.jpg",
                "logo": custom.get("logo") or f"https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{appid_str}/logo.png",
                "disponivel": info.get("disponible", True) is not False,
                "launch_steam": bool(info.get("launch_steam")),
                "launch_exe": bool(info.get("launch_exe")),
                "exclusion": bool(info.get("exclusion")),
                "nombre_fix": info.get("nombre_fix", ""),
                "programas_necesarios": info.get("programas_necesarios") or [],
                "errores": info.get("errores") or [],
                "comentarios": info.get("comentarios") or "Enjoy the game ♥",
                "instalado_localmente": bool(instalado_info),
                "pasta_instalacao": instalado_info["pasta"] if instalado_info else "",
            }

    return {"ok": False, "error": f"Jogo com AppID {appid_str} não encontrado no catálogo."}


def obter_ficheiros_download(appid):
    """Consulta os servidores do Worker de distribuição para obter os links directos do pacote."""
    appid_str = str(appid).strip()
    ultimo_erro = None

    for base_url in NEXUS_WORKER_URLS:
        url = f"{base_url}?appid={appid_str}&type=fix"
        try:
            req = urllib.request.Request(
                url,
                headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}
            )
            with urllib.request.urlopen(req, timeout=12) as resp:
                conteudo = resp.read().decode("utf-8")
                if not conteudo.strip():
                    continue
                dados = json.loads(conteudo)
                if dados.get("success") and dados.get("files"):
                    return {"ok": True, "files": dados["files"], "branch": dados.get("branch", appid_str)}
                if dados.get("error"):
                    ultimo_erro = dados["error"]
        except Exception as e:
            ultimo_erro = str(e)
            continue

    return {"ok": False, "error": f"Não foi possível obter links de download: {ultimo_erro or 'Servidores indisponíveis'}"}


def _trabalho_aplicar_fix(appid, destino):
    """Executa o download e a extração do pacote em segundo plano com acompanhamento de progresso."""
    appid_str = str(appid).strip()

    def atualizar_progresso(status, percent, mensagem, erro=None):
        with _jobs_lock:
            _jobs[appid_str] = {
                "status": status,  # "fetching", "downloading", "extracting", "done", "error"
                "percent": percent,
                "mensagem": mensagem,
                "erro": erro,
                "timestamp": time.time(),
            }

    atualizar_progresso("fetching", 5, "A consultar servidores de download…")

    # 1. Obter lista de ficheiros
    res_arquivos = obter_ficheiros_download(appid_str)
    if not res_arquivos.get("ok"):
        atualizar_progresso("error", 0, "Falha ao obter links", erro=res_arquivos.get("error"))
        return

    arquivos = res_arquivos["files"]
    if not arquivos:
        atualizar_progresso("error", 0, "Nenhum arquivo disponível para este jogo.")
        return

    pasta_temp = os.path.join(PASTA_CACHE, "gp_temp", appid_str)
    os.makedirs(pasta_temp, exist_ok=True)
    os.makedirs(destino, exist_ok=True)

    arquivos_descarregados = []
    total_bytes = sum(int(f.get("size") or 0) for f in arquivos)
    bytes_baixados = 0

    try:
        # 2. Descarregar cada arquivo
        for i, f_info in enumerate(arquivos):
            nome_arq = f_info.get("name") or f"pkg_{i}.zip"
            url_dl = f_info.get("download_url")
            caminho_local = os.path.join(pasta_temp, nome_arq)

            atualizar_progresso("downloading", 10 + int(bytes_baixados / (total_bytes or 1) * 70), f"A descarregar {nome_arq}…")

            req = urllib.request.Request(url_dl, headers={"User-Agent": "Ludus-Downloader/1.8"})
            with urllib.request.urlopen(req, timeout=300) as resp:
                with open(caminho_local, "wb") as out_f:
                    while True:
                        bloco = resp.read(65536)
                        if not bloco:
                            break
                        out_f.write(bloco)
                        bytes_baixados += len(bloco)
                        percentual = 10 + int((bytes_baixados / (total_bytes or 1)) * 70)
                        percentual = min(85, max(10, percentual))
                        atualizar_progresso("downloading", percentual, f"A descarregar {nome_arq} ({percentual}%)…")

            arquivos_descarregados.append(caminho_local)

        # 3. Extrair ficheiros para a pasta de destino
        atualizar_progresso("extracting", 88, "A extrair arquivos para a pasta do jogo…")
        binario_7z = obter_caminho_7z()

        for arq in arquivos_descarregados:
            ext = os.path.splitext(arq)[1].lower()
            if ext in [".zip", ".rar", ".7z", ".001", ".tar", ".gz"]:
                if binario_7z:
                    cmd = [binario_7z, "x", arq, f"-o{destino}", "-y", "-aoa"]
                    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
                    if proc.returncode not in (0, 1):
                        raise RuntimeError(f"Erro ao extrair com 7-Zip (código {proc.returncode}): {proc.stderr.decode('utf-8', errors='ignore')}")
                elif ext == ".zip":
                    import zipfile
                    with zipfile.ZipFile(arq, "r") as zf:
                        zf.extractall(destino)
                else:
                    raise RuntimeError("Binário 7-Zip não encontrado para descompactar arquivo .rar/.7z.")
            else:
                # Arquivo simples, copiar para a pasta de destino
                shutil.copy2(arq, destino)

        # 4. Limpeza de temporários
        try:
            shutil.rmtree(pasta_temp, ignore_errors=True)
        except Exception:
            pass

        atualizar_progresso("done", 100, "GhostPass aplicado com sucesso!")

    except Exception as e:
        try:
            shutil.rmtree(pasta_temp, ignore_errors=True)
        except Exception:
            pass
        atualizar_progresso("error", 0, "Erro ao aplicar o pacote", erro=str(e))


def aplicar_fix_async(appid, destino):
    """Inicia o processo de descarregar e aplicar o pacote numa thread separada."""
    appid_str = str(appid).strip()
    destino_str = str(destino).strip()

    if not appid_str:
        return {"ok": False, "error": "AppID inválido."}
    if not destino_str or not os.path.isdir(destino_str):
        return {"ok": False, "error": "A pasta de destino não existe ou não foi selecionada."}

    with _jobs_lock:
        if appid_str in _jobs:
            job_atual = _jobs[appid_str]
            if job_atual.get("status") in ("fetching", "downloading", "extracting"):
                return {"ok": False, "error": "Já existe uma instalação em curso para este jogo."}

    t = threading.Thread(target=_trabalho_aplicar_fix, args=(appid_str, destino_str), daemon=True)
    t.start()
    return {"ok": True, "message": "Instalação iniciada com sucesso."}


def obter_progresso(appid):
    """Retorna o estado da tarefa em execução para o appid."""
    appid_str = str(appid).strip()
    with _jobs_lock:
        job = _jobs.get(appid_str)
        if not job:
            return {"ok": True, "status": "idle", "percent": 0, "mensagem": ""}
        return {
            "ok": True,
            "status": job["status"],
            "percent": job["percent"],
            "mensagem": job["mensagem"],
            "erro": job.get("erro"),
        }
