# -*- coding: utf-8 -*-
"""Serviço de Nexus para o Ludus.

Obtém o catálogo e arquivos de jogos com nexus (Ubisoft, EA, Rockstar, Denuvo,
PlayStation, etc.), no formato do Project Lightning:
- Catálogo: o Ludus não traz nenhum. Quem usa a página cola os links (um ou
  mais) e eles ficam guardados em ~/.subludus/ghostpass_links.json.
- Nexus API Worker: NEXUS_WORKER_URLS, com ?appid={appid}&type=fix
- Extração automática via 7-Zip na pasta do jogo.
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
import hashlib
from urllib.parse import urlsplit, urlencode
from caminhos import CACHE_FOLDER as PASTA_CACHE, LUDUS_FOLDER

# Os links do catálogo não vêm no Ludus: quem usa a página cola-os. Cada link
# serve um JSON no formato do Project Lightning (secções UBISOFT, EA, ROCKSTAR,
# DENUVO, OTHERS). Com mais de um, manda o primeiro: cada secção que ele traga
# substitui por inteiro a mesma secção dos seguintes.
FICHEIRO_DOS_LINKS = os.path.join(LUDUS_FOLDER, "ghostpass_links.json")
MAXIMO_DE_LINKS = 5
SECOES_DO_CATALOGO = {"UBISOFT", "EA", "ROCKSTAR", "DENUVO", "OTHERS", "PlayStation"}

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
        "logo": "/img/nexus/Ubisoft_logo_white.png",
        "fundo": "/img/nexus/backgrounds/Ubisoft.jpg",
    },
    "ea": {
        "id": "ea",
        "key": "EA",
        "nome": "Electronic Arts",
        "cor": "#FF4C4C",
        "logo": "/img/nexus/EA_Logo.png",
        "fundo": "/img/nexus/backgrounds/EA.jpg",
    },
    "rockstar": {
        "id": "rockstar",
        "key": "ROCKSTAR",
        "nome": "Rockstar Games",
        "cor": "#FFBF4B",
        "logo": "/img/nexus/Rockstar_Games_Logo.png",
        "fundo": "/img/nexus/backgrounds/Rockstar_Games.jpg",
    },
    "denuvo": {
        "id": "denuvo",
        "key": "DENUVO",
        "nome": "Denuvo",
        "cor": "#E5E7EB",
        "logo": "/img/nexus/Denuvo_logo_white.png",
        "fundo": "/img/nexus/backgrounds/Denuvo.jpg",
    },
    "playstation": {
        "id": "playstation",
        "key": "PlayStation",
        "nome": "PlayStation",
        "cor": "#4F7CFF",
        "logo": "/img/nexus/PlayStation_logo.png",
        "fundo": "/img/nexus/backgrounds/PlayStation.jpg",
    },
    "other": {
        "id": "other",
        "key": "OTHERS",
        "nome": "Outros Jogos",
        "cor": "#E9B5FF",
        "logo": "/img/nexus/Other_games_logo.png",
        "fundo": "/img/nexus/backgrounds/Others.jpg",
    },
}

# ── ARRUMAÇÃO POR EDITORA ───────────────────────────────────────────────────
# O catálogo de origem agrupa à sua maneira, e há jogos de uma editora com
# separador próprio arrumados noutro (o Dragon Age Inquisition, da EA, vinha no
# Denuvo). Cada um passa para o separador da sua editora. O separador
# PlayStation deixou de aparecer: o que lá vem cai no "Outros", salvo se for
# de uma editora com separador.
_ABAS_ESCONDIDAS = {"playstation"}

# appid -> separador. A editora de cada jogo dos separadores Denuvo, Outros e
# PlayStation foi confirmada na loja da Steam (campo "publishers" do
# appdetails) a 2026-11-22; só este era de uma editora com separador. Os do
# "Outros" são da Activision, Xbox, 2K, Capcom e outras sem separador.
_ABA_POR_APPID = {
    "1222690": "ea",    # Dragon Age Inquisition (Electronic Arts), vinha no Denuvo
}


def _aba_do_jogo(appid, aba_de_origem):
    """O separador onde o jogo aparece."""
    destino = _ABA_POR_APPID.get(str(appid))
    if destino:
        return destino
    if aba_de_origem in _ABAS_ESCONDIDAS:
        return "other"
    return aba_de_origem


_cache_lock = threading.Lock()
_catalogo_em_memoria = None
_catalogo_timestamp = 0
CACHE_TTL = 3600  # 1 hora

# Dicionário de tarefas em execução: appid -> dict(status, percent, mensagem, erro, ...)
_jobs_lock = threading.Lock()
_jobs = {}


class SemLinks(Exception):
    """Ainda ninguém colou um link de catálogo."""


class LinkInvalido(ValueError):
    """Um link que não é endereço web, ou que não serve um catálogo."""


def _caminho_cache_do_link(url):
    # Uma cache por link: o nome vem do próprio endereço, para a cópia de um
    # catálogo nunca ser servida no lugar da de outro.
    marca = hashlib.sha1(url.encode("utf-8")).hexdigest()[:16]
    return os.path.join(PASTA_CACHE, f"ghostpass_catalogo_{marca}.json")


def _limpar_link(texto):
    """O link como se guarda, ou LinkInvalido. Só http(s), sem espaços."""
    url = str(texto or "").strip()
    partes = urlsplit(url)
    if partes.scheme not in ("http", "https") or not partes.netloc or any(c.isspace() for c in url):
        raise LinkInvalido("Isto não é um link web (tem de começar por https://).")
    return url


def obter_links():
    """Os links guardados, pela ordem em que mandam."""
    try:
        with open(FICHEIRO_DOS_LINKS, "r", encoding="utf-8") as f:
            dados = json.load(f)
    except (OSError, ValueError):
        return []
    links = []
    for texto in (dados.get("links") if isinstance(dados, dict) else None) or []:
        try:
            url = _limpar_link(texto)
        except LinkInvalido:
            continue
        if url not in links:
            links.append(url)
    return links[:MAXIMO_DE_LINKS]


def _e_um_catalogo(dados):
    return isinstance(dados, dict) and any(
        isinstance(dados.get(secao), dict) for secao in SECOES_DO_CATALOGO)


def guardar_links(textos):
    """Guarda os links e devolve-os limpos.

    Um link que ainda não estava guardado é experimentado antes: se não
    responder com um catálogo, nada se guarda e o erro diz qual foi.
    """
    global _catalogo_em_memoria, _catalogo_timestamp
    if not isinstance(textos, list):
        raise LinkInvalido("Lista de links inválida.")
    links = []
    for texto in textos:
        url = _limpar_link(texto)
        if url not in links:
            links.append(url)
    if len(links) > MAXIMO_DE_LINKS:
        raise LinkInvalido(f"No máximo {MAXIMO_DE_LINKS} links.")

    ja_guardados = set(obter_links())
    agora = time.time()
    for url in links:
        if url in ja_guardados:
            continue
        try:
            dados = _buscar_catalogo(url, _caminho_cache_do_link(url), True, agora)
        except Exception:
            raise LinkInvalido(f"Este link não respondeu: {url}")
        if not _e_um_catalogo(dados):
            raise LinkInvalido(f"Este link não tem um catálogo GhostPass: {url}")

    os.makedirs(os.path.dirname(FICHEIRO_DOS_LINKS), exist_ok=True)
    temporario = FICHEIRO_DOS_LINKS + ".tmp"
    with open(temporario, "w", encoding="utf-8") as f:
        json.dump({"links": links}, f, ensure_ascii=False, indent=2)
    os.replace(temporario, FICHEIRO_DOS_LINKS)
    with _cache_lock:
        _catalogo_em_memoria = None
        _catalogo_timestamp = 0
    return links


def _buscar_catalogo(url, caminho_disco, forcar, agora):
    """Um catálogo: da cópia em disco se for recente, senão da rede; e, se a
    rede falhar, da cópia em disco por velha que seja."""
    if not forcar and os.path.isfile(caminho_disco):
        try:
            if agora - os.path.getmtime(caminho_disco) < CACHE_TTL:
                with open(caminho_disco, "r", encoding="utf-8") as f:
                    return json.load(f)
        except Exception:
            pass
    try:
        req = urllib.request.Request(
            url + ("&" if "?" in url else "?") + f"v={int(agora)}",
            headers={"User-Agent": "Ludus-App/1.8 (Windows)"}
        )
        with urllib.request.urlopen(req, timeout=15) as resp:
            conteudo = resp.read().decode("utf-8")
        dados = json.loads(conteudo)
        try:
            os.makedirs(os.path.dirname(caminho_disco), exist_ok=True)
            with open(caminho_disco, "w", encoding="utf-8") as f:
                f.write(conteudo)
        except Exception:
            pass
        return dados
    except Exception:
        if os.path.isfile(caminho_disco):
            with open(caminho_disco, "r", encoding="utf-8") as f:
                return json.load(f)
        raise


def obter_caminho_7z():
    """Encontra o binário do 7-Zip disponível no sistema ou na pasta da aplicação."""
    base_dir = os.path.dirname(os.path.abspath(__file__))
    # Só caminhos absolutos. Havia aqui um "7z.exe" solto, resolvido contra a
    # pasta actual do processo: um 7z.exe deixado nessa pasta corria em vez
    # do verdadeiro, com o arquivo descarregado como argumento.
    candidatos = [
        os.path.join(base_dir, "node_modules", "electron-winstaller", "vendor", "7z.exe"),
        os.path.join(base_dir, "ferramentas", "7z.exe"),
        os.path.join(os.environ.get("ProgramFiles", r"C:\Program Files"), "7-Zip", "7z.exe"),
        os.path.join(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)"), "7-Zip", "7z.exe"),
        os.path.join(os.environ.get("APPDATA", ""), "ProjectLightningV5", "resources", "binaries", "win", "7z.exe"),
    ]
    for c in candidatos:
        # Sem APPDATA o último ficava relativo outra vez.
        if os.path.isabs(c) and os.path.isfile(c):
            return c
    # Verificar no PATH
    caminho_path = shutil.which("7z") or shutil.which("7za")
    if caminho_path and os.path.isfile(caminho_path):
        return caminho_path
    return None


def obter_catalogo_bruto(forcar=False):
    """O catálogo, juntando o de cada link guardado.

    Cada secção (UBISOFT, EA…) vem do primeiro link que a traga; as que esse
    não traga vêm dos seguintes. Um link que não responda é saltado, desde
    que outro responda. Sem link nenhum levanta SemLinks.
    """
    global _catalogo_em_memoria, _catalogo_timestamp

    links = obter_links()
    if not links:
        raise SemLinks("Ainda não há nenhum link de catálogo.")

    with _cache_lock:
        agora = time.time()
        if not forcar and _catalogo_em_memoria and (agora - _catalogo_timestamp < CACHE_TTL):
            return _catalogo_em_memoria

        erros = []
        catalogos = []
        for url in links:
            try:
                catalogos.append(_buscar_catalogo(url, _caminho_cache_do_link(url), forcar, agora))
            except Exception as e:
                erros.append(e)
        catalogos = [c for c in catalogos if isinstance(c, dict)]
        if not catalogos:
            raise RuntimeError(f"Não foi possível obter o catálogo nexus: {erros[0] if erros else 'vazio'}")

        # Do último para o primeiro: o primeiro escreve por cima de todos.
        dados = {}
        for catalogo in reversed(catalogos):
            for secao, jogos in catalogo.items():
                if isinstance(jogos, dict) and jogos:
                    dados[secao] = jogos

        _catalogo_em_memoria = dados
        _catalogo_timestamp = agora
        return dados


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
    # Cada jogo vai para o separador da sua editora (ver _aba_do_jogo), e não
    # forçosamente para aquele em que o catálogo de origem o pôs.
    por_aba = {cat_id: [] for cat_id in CATEGORIAS_CONFIG}

    for cat_id, conf in CATEGORIAS_CONFIG.items():
        chave_cat = conf["key"]
        jogos_dict = bruto.get(chave_cat, {})

        for appid, info in jogos_dict.items():
            appid_str = str(appid)
            nome = info.get("name", f"Jogo {appid_str}")
            custom = info.get("custom_images") or {}
            
            cover = custom.get("cover_image") or f"https://cdn.akamai.steamstatic.com/steam/apps/{appid_str}/library_600x900.jpg"
            hero = custom.get("hero_image_x2") or custom.get("background") or f"https://cdn.akamai.steamstatic.com/steam/apps/{appid_str}/library_hero.jpg"
            logo = custom.get("logo") or f"https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{appid_str}/logo.png"

            instalado_info = instalados.get(appid_str)

            por_aba[_aba_do_jogo(appid_str, cat_id)].append({
                "appid": appid_str,
                "name": nome,
                "cover": cover,
                "hero": hero,
                "logo": logo,
                "disponivel": info.get("disponible", True) is not False,
                "launch_steam": bool(info.get("launch_steam")),
                "launch_exe": bool(info.get("launch_exe")),
                "exclusion": bool(info.get("exclusion")),
                "nombre_fix": info.get("nombre_fix", f"{nome} - GhostPass"),
                "programas_necesarios": info.get("programas_necesarios") or [],
                "errores": info.get("errores") or [],
                "comentarios": info.get("comentarios") or "Enjoy the game ♥",
                "instalado_localmente": bool(instalado_info),
                "pasta_instalacao": instalado_info["pasta"] if instalado_info else "",
            })

    for cat_id, conf in CATEGORIAS_CONFIG.items():
        if cat_id in _ABAS_ESCONDIDAS:
            continue
        jogos_lista = por_aba[cat_id]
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


# O appid vem do pedido e acaba num caminho (a pasta temporária, que no fim
# se apaga com `rmtree`) e num endereço. Um `..\..\` aqui apagava uma pasta
# qualquer do disco; um `&` acrescentava parâmetros ao pedido ao Worker.
_APPID_VALIDO = re.compile(r"^[A-Za-z0-9_-]{1,40}$")
_NOME_RESERVADO_WINDOWS = re.compile(r"^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\.|$)", re.I)


def _appid_seguro(appid):
    """O appid se for só letras, dígitos, `_` ou `-`; senão ''."""
    texto = str(appid if appid is not None else "").strip()
    return texto if _APPID_VALIDO.match(texto) else ""


def _nome_de_ficheiro_seguro(nome, indice):
    """O nome com que o ficheiro do Worker se grava na pasta temporária.

    O nome vem do JSON do Worker -- um servidor de fora. Sem isto, um
    `..\\..\\AppData\\...\\Startup\\x.exe` gravava onde quisesse.
    """
    if not nome:
        return f"nexus_{indice}.zip"
    texto = str(nome).replace("\\", "/")
    base = texto.rsplit("/", 1)[-1].strip()
    if (base != texto.strip() or not base or base in (".", "..")
            or base.rstrip(". ") != base
            or _NOME_RESERVADO_WINDOWS.match(base)
            or any(c in base for c in '<>:"|?*')
            or any(ord(c) < 32 for c in base)
            or len(base) > 180):
        raise RuntimeError(f"O servidor mandou um nome de ficheiro inválido: {str(nome)[:80]!r}")
    return base


def _url_de_download_valida(url):
    """Só http(s), com servidor e sem credenciais no endereço."""
    try:
        partes = urlsplit(str(url or ""))
    except ValueError:
        return False
    return (partes.scheme in ("http", "https") and bool(partes.hostname)
            and not partes.username and not partes.password)


_VOLUME_SEGUINTE = re.compile(r"(\.(?!001$)\d{3}|\.part(?!0*1\.rar$)\d+\.rar|\.r\d{2})$", re.I)


def _e_volume_seguinte(caminho):
    """Se é a segunda (ou seguinte) parte de um arquivo dividido."""
    return bool(_VOLUME_SEGUINTE.search(os.path.basename(caminho)))


def obter_ficheiros_download(appid):
    """Consulta os servidores do Nexus API Worker para obter os links directos do fix."""
    appid_str = _appid_seguro(appid)
    if not appid_str:
        return {"ok": False, "error": "AppID inválido."}
    ultimo_erro = None

    for base_url in NEXUS_WORKER_URLS:
        url = f"{base_url}?{urlencode({'appid': appid_str, 'type': 'fix'})}"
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

    return {"ok": False, "error": f"Não foi possível obter links de download do fix: {ultimo_erro or 'Servidores indisponíveis'}"}


def _trabalho_aplicar_fix(appid, destino):
    """Executa o download e a extração do fix em segundo plano com acompanhamento de progresso."""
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
    if not arquivos or not isinstance(arquivos, list):
        atualizar_progresso("error", 0, "Nenhum arquivo disponível para este jogo.")
        return

    pasta_temp = os.path.join(PASTA_CACHE, "nexus_temp", appid_str)
    try:
        os.makedirs(pasta_temp, exist_ok=True)
        os.makedirs(destino, exist_ok=True)
    except OSError as e:
        # Fora disto a thread morria e o estado ficava em "fetching" para sempre.
        atualizar_progresso("error", 0, "Não foi possível preparar as pastas", erro=str(e))
        return

    arquivos_descarregados = []
    total_bytes = 0
    for f in arquivos:
        # Um `size` que não é número (ou nem há dict) rebentava aqui, fora do
        # `try`: a thread morria e a página ficava em "fetching" para sempre.
        try:
            total_bytes += max(0, int((f or {}).get("size") or 0))
        except (TypeError, ValueError, AttributeError):
            pass
    bytes_baixados = 0

    try:
        # 2. Descarregar cada arquivo
        for i, f_info in enumerate(arquivos):
            if not isinstance(f_info, dict):
                raise RuntimeError("Resposta do servidor de download inválida.")
            nome_arq = _nome_de_ficheiro_seguro(f_info.get("name"), i)
            url_dl = f_info.get("download_url")
            if not _url_de_download_valida(url_dl):
                raise RuntimeError(f"Link de download recusado para {nome_arq}.")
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
            if _e_volume_seguinte(arq):
                # O 7-Zip lê as partes seguintes sozinho ao abrir a primeira.
                # Antes, uma `.002` caía no "arquivo simples" e era copiada
                # tal e qual para a pasta do jogo; uma `.part2.rar` era
                # extraída outra vez e dava erro.
                continue
            if ext in [".zip", ".rar", ".7z", ".001", ".tar", ".gz"]:
                if binario_7z:
                    cmd = [binario_7z, "x", arq, f"-o{destino}", "-y", "-aoa"]
                    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                          timeout=1800)
                    if proc.returncode not in (0, 1):
                        raise RuntimeError(f"Erro ao extrair com 7-Zip (código {proc.returncode}): {proc.stderr.decode('utf-8', errors='ignore')}")
                elif ext == ".zip":
                    # O extractall não verifica bombas de compressão nem
                    # ligações simbólicas; o safe_files valida tudo antes de
                    # escrever o primeiro byte.
                    import zipfile
                    from safe_files import extract_zip
                    with zipfile.ZipFile(arq, "r") as zf:
                        extract_zip(zf, destino)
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
        atualizar_progresso("error", 0, "Erro ao aplicar o GhostPass", erro=str(e))


def aplicar_fix_async(appid, destino):
    """Inicia o processo de descarregar e aplicar o fix numa thread separada."""
    appid_str = _appid_seguro(appid)
    destino_str = str(destino).strip()

    if not appid_str:
        return {"ok": False, "error": "AppID inválido."}
    if not destino_str or not os.path.isabs(destino_str) or not os.path.isdir(destino_str):
        return {"ok": False, "error": "A pasta de destino não existe ou não foi selecionada."}

    with _jobs_lock:
        if appid_str in _jobs:
            job_atual = _jobs[appid_str]
            if job_atual.get("status") in ("fetching", "downloading", "extracting"):
                return {"ok": False, "error": "Já existe uma instalação em curso para este jogo."}
        # Marca-se já, dentro do trinco. Antes só a thread o marcava: dois
        # cliques seguidos passavam ambos a verificação acima e corriam dois
        # downloads para a mesma pasta temporária, um a apagar a do outro.
        _jobs[appid_str] = {"status": "fetching", "percent": 0,
                            "mensagem": "A preparar…", "erro": None,
                            "timestamp": time.time()}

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
