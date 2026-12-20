



















from collections.abc import Sequence
from collections import Counter, OrderedDict
from concurrent.futures import ThreadPoolExecutor, as_completed
import re
import sys
import json
import time
import subprocess
import threading
import os
import shutil
import platform
import urllib.parse
import urllib.request
import logging
import unicodedata

import ligacao_rom

try:
    import requests as http_requests
    from bs4 import BeautifulSoup
    _DEPS_OK = True
except ImportError as _e:
    _DEPS_OK = False
    logging.warning(f"[GAMEBASE] Dependências em falta: {_e}. Instala: pip install requests beautifulsoup4")

logger = logging.getLogger("GameBaseDownloader")
logging.basicConfig(level=logging.INFO, format="[%(name)s] %(message)s")



def _default_downloads_dir() -> str:
    """
    Devolve a pasta Downloads do utilizador, cross-platform.
    Windows : C:\\Users\\<user>\\Downloads
    Linux   : ~/Downloads  (XDG_DOWNLOAD_DIR se definido)
    macOS   : ~/Downloads
    """
    system = platform.system()
    home   = os.path.expanduser("~")

    if system == "Windows":

        try:
            import winreg
            key = winreg.OpenKey(
                winreg.HKEY_CURRENT_USER,
                r"Software\Microsoft\Windows\CurrentVersion\Explorer\Shell Folders"
            )
            val, _ = winreg.QueryValueEx(key, "{374DE290-123F-4565-9164-39C4925E467B}")
            winreg.CloseKey(key)
            if val and os.path.isdir(val):
                return val
        except Exception:
            pass
        return os.path.join(home, "Downloads")

    elif system == "Linux":

        xdg = os.environ.get("XDG_DOWNLOAD_DIR", "")
        if xdg and os.path.isdir(xdg):
            return xdg

        ud_file = os.path.join(home, ".config", "user-dirs.dirs")
        if os.path.exists(ud_file):
            try:
                with open(ud_file, encoding="utf-8") as f:
                    for line in f:
                        m = re.match(r'XDG_DOWNLOAD_DIR="([^"]+)"', line.strip())
                        if m:
                            p = m.group(1).replace("$HOME", home)
                            if os.path.isdir(p):
                                return p
            except Exception:
                pass
        return os.path.join(home, "Downloads")

    else:
        return os.path.join(home, "Downloads")




_CONFIG_DIR  = os.path.join(os.path.expanduser("~"), ".subludus")
_CONFIG_FILE = os.path.join(_CONFIG_DIR, "gamebase_save_dir.json")


_CONFIG_FILE_ANTIGO = os.path.join(_CONFIG_DIR, "roms_save_dir.json")


def _migrar_do_nome_antigo() -> str:
    """Traz para o nome novo o que ficou do tempo em que isto se chamava ROMs.

    Duas coisas ficaram para trás quando a funcionalidade mudou de nome: a
    pasta escolhida pelo utilizador, guardada em roms_save_dir.json, e a pasta
    de destino por omissão, SubLudus/ROMs. Sem isto, quem já tinha jogos
    descarregados via-os desaparecer da app — os ficheiros continuavam lá, mas
    a app passava a olhar para outro sítio.

    Devolve o caminho a usar, ou "" se não houver nada de antigo.
    """
    escolhida = ""
    try:
        if os.path.exists(_CONFIG_FILE_ANTIGO):
            with open(_CONFIG_FILE_ANTIGO, encoding="utf-8") as ficheiro:
                guardado = (json.load(ficheiro) or {}).get("save_dir", "")
            if guardado and isinstance(guardado, str):
                escolhida = guardado
    except Exception:
        pass

    antiga = os.path.join(_default_downloads_dir(), "SubLudus", "ROMs")
    nova = os.path.join(_default_downloads_dir(), "SubLudus", "GameBase")

    # A pasta por omissão muda de nome, levando os ficheiros com ela. Só quando
    # a nova ainda não existe: se existirem as duas, não se mistura nada.
    if os.path.isdir(antiga) and not os.path.exists(nova):
        try:
            os.rename(antiga, nova)
            logger.info("[GAMEBASE] Pasta SubLudus/ROMs renomeada para SubLudus/GameBase.")
            if escolhida and os.path.normpath(escolhida) == os.path.normpath(antiga):
                escolhida = nova
        except OSError as erro:
            # Não deu para mudar o nome (ficheiro aberto, permissões): usa-se a
            # antiga como está, que é melhor do que perder de vista os jogos.
            logger.warning("[GAMEBASE] Não deu para renomear a pasta antiga: %s", erro)
            if not escolhida:
                escolhida = antiga

    return escolhida


def _pasta_temporaria(caminho: str) -> bool:
    """Se a pasta fica dentro da pasta de temporários do sistema.

    Uma instalação ficou com a pasta do GameBase a apontar para
    `%TEMP%\\val18-…\\roms`, deixada por um ensaio. Os jogos iam para lá, e
    tanto a limpeza do Windows como a de qualquer optimizador os apagam sem
    avisar. Uma pasta guardada assim ignora-se e volta-se à de omissão.
    """
    import tempfile
    try:
        temporarios = os.path.normcase(os.path.realpath(tempfile.gettempdir()))
        alvo = os.path.normcase(os.path.realpath(caminho))
        return os.path.commonpath([temporarios, alvo]) == temporarios
    except (OSError, ValueError):
        return False


def _load_save_dir() -> str:
    """Carrega pasta guardada. Se não existir, devolve o default (Downloads/SubLudus/GameBase)."""
    try:
        if os.path.exists(_CONFIG_FILE):
            with open(_CONFIG_FILE, encoding="utf-8") as f:
                data = json.load(f)
                saved = data.get("save_dir", "")
                if saved and isinstance(saved, str) and not _pasta_temporaria(saved):
                    return saved
    except Exception:
        pass

    herdada = _migrar_do_nome_antigo()
    if herdada:
        _persist_save_dir(herdada)
        return herdada

    return os.path.join(_default_downloads_dir(), "SubLudus", "GameBase")


def _persist_save_dir(path: str):
    """Guarda a pasta escolhida em ~/.subludus/gamebase_save_dir.json."""
    try:
        os.makedirs(_CONFIG_DIR, exist_ok=True)
        with open(_CONFIG_FILE, "w", encoding="utf-8") as f:
            json.dump({"save_dir": path}, f, ensure_ascii=False, indent=2)
        logger.info(f"[CONFIG] Pasta guardada: {path}")
    except Exception as e:
        logger.warning(f"[CONFIG] Erro ao guardar pasta: {e}")



_current_save_dir: str = _load_save_dir()
_save_dir_lock = threading.Lock()


def get_current_save_dir() -> str:
    with _save_dir_lock:
        return _current_save_dir


def set_save_dir(path: str, persist: bool = True) -> dict:
    """
    Altera a pasta de destino em runtime.
    Se persist=True, guarda em disco para próximas sessões.
    Retorna {"ok": True, "save_dir": path} ou {"ok": False, "error": "..."}.
    """
    global _current_save_dir
    path = path.strip()


    path = os.path.expanduser(path)

    if not path:
        return {"ok": False, "error": "Empty path."}

    # A pasta vinha do pedido e era criada tal e qual. Escolher onde guardar as
    # O GameBase é uma funcionalidade legítima, por isso valida-se em vez de proibir:
    # o validar_destino recusa pastas de sistema, raízes de disco e a própria
    # pasta pessoal, que é onde uma escrita descuidada faz estragos.
    try:
        import instalador as _inst
        aceite, motivo = _inst.validar_destino(path)
        if not aceite:
            return {"ok": False, "error": motivo}
    except ImportError:
        pass

    try:
        os.makedirs(path, exist_ok=True)
    except Exception as e:
        return {"ok": False, "error": f"Não foi possível criar '{path}': {e}"}

    if not os.access(path, os.W_OK):
        return {"ok": False, "error": f"Sem permissão de escrita em '{path}'."}

    with _save_dir_lock:
        _current_save_dir = path

    if persist:
        _persist_save_dir(path)

    return {"ok": True, "save_dir": path}




ROMSPEDIA_BASE = "https://www.romspedia.com"

HEADERS = {
    "User-Agent":      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Accept":          "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "Accept-Language": "pt-PT,pt;q=0.9,en-US;q=0.8,en;q=0.7",
    "Accept-Encoding": "gzip, deflate, br",
    "Connection":      "keep-alive",
    "Upgrade-Insecure-Requests": "1",
}

# Pasta de cada consola no Romspedia (www.romspedia.com/roms/<pasta>). Têm de
# ser exactamente as do site: com "playstation" em vez de "playstation-1" a
# PS1 nunca encontrava o jogo pelo caminho directo. O GameCube não existe no
# site, por isso esses pedidos acabam em "não encontrado", nunca noutro jogo.
PLATFORM_SLUGS = {
    "PSP":  "playstation-portable",
    "PS2":  "playstation-2",
    "PS1":  "playstation-1",
    "GBA":  "gameboy-advance",
    "GBC":  "gameboy-color",
    "GB":   "gameboy",
    "NDS":  "nintendo-ds",
    "N64":  "nintendo-64",
    "SNES": "super-nintendo",
    "NES":  "nintendo",
    "GCN":  "gamecube",
    "GC":   "gamecube",
    "WII":  "nintendo-wii",
    "NGC":  "gamecube",
}


_active_downloads: dict = {}
_gid_counter = 0
_lock = threading.Lock()


def _new_gid() -> str:
    global _gid_counter
    with _lock:
        _gid_counter += 1
        return f"ROM_{_gid_counter:06d}_{int(time.time())}"


def _make_session(aquecer: bool = True) -> "http_requests.Session":
    """Sessão HTTP. `aquecer` visita a página inicial do Romspedia para obter os
    cookies do site; para descarregar um ficheiro já resolvido não é preciso."""
    s = http_requests.Session()
    s.headers.update(HEADERS)
    ligacao_rom.aplicar_tolerancia_de_validade(s)
    if aquecer:
        try:
            s.get(ROMSPEDIA_BASE, timeout=10)
        except Exception:
            pass
    return s


def _name_to_slug(name: str) -> str:
    slug = name.lower()
    slug = re.sub(r"[''`]", "", slug)
    slug = re.sub(r"[^a-z0-9\s\-]", " ", slug)
    slug = re.sub(r"\s+", "-", slug.strip())
    slug = re.sub(r"-+", "-", slug).strip("-")
    return slug


# ── Dizer se uma ROM é o jogo pedido ───────────────────────────────────────
# O Romspedia escreve o mesmo jogo de várias maneiras: "Super Mario World ROM"
# no resultado da pesquisa, "Super Mario World (USA).zip" no ficheiro,
# "Legend of Zelda, The - A Link to the Past" no catálogo do Libretro. Tira-se
# o que não distingue jogos (região, versão, etiquetas entre parênteses,
# pontuação, "the", "version") e o resto tem de ser IGUAL. Não basta conter:
# "Super Mario World 2" e "Super Mario All-Stars + Super Mario World" contêm
# "Super Mario World" e são outros jogos.

# Só os numerais romanos com mais de uma letra: "X" e "V" sozinhos são muitas
# vezes letras ("Mega Man X" não é "Mega Man 10").
_ROMANOS_ROM = {
    "ii": "2", "iii": "3", "iv": "4", "vi": "6", "vii": "7", "viii": "8",
    "ix": "9", "xi": "11", "xii": "12", "xiii": "13", "xiv": "14", "xv": "15",
}


def _assinatura_rom(titulo: str) -> str:
    """O título reduzido ao que distingue um jogo de outro."""
    titulo = re.sub(r"\s+ROM\s*$", "", titulo or "", flags=re.IGNORECASE)
    titulo = re.sub(r"\.(zip|7z|rar|iso|bin|cso|chd|smc|sfc|nes|gba|gbc|gb|nds|z64|n64|v64)$",
                    "", titulo.strip(), flags=re.IGNORECASE)
    # Número de lançamento à cabeça, como nas colecções antigas de ROMs:
    # "1695 - Pokemon Fire Red (U)(Independent).zip".
    titulo = re.sub(r"^\d{3,5}\s+-\s+", "", titulo)
    # Sem acentos: "Pokémon" e "Pokemon" são a mesma palavra.
    titulo = "".join(c for c in unicodedata.normalize("NFKD", titulo)
                     if not unicodedata.combining(c))
    palavras = [_ROMANOS_ROM.get(p, p) for p in _libretro_tokens(titulo)]
    # Junto e sem espaços: "FireRed" e "Fire Red" são o mesmo jogo.
    return "".join(palavras)


def _mesma_rom(pedido: str, titulo: str) -> bool:
    """True se `titulo` (resultado, página ou ficheiro) é o jogo `pedido`."""
    assinatura = _assinatura_rom(pedido)
    return bool(assinatura) and assinatura == _assinatura_rom(titulo)


def _preferencia_de_versao(titulo: str, href: str) -> tuple:
    """Entre várias versões do mesmo jogo, prefere a americana ou a sem região,
    depois a europeia, depois a japonesa. Hacks, demos, betas e os discos a
    partir do segundo (o jogo começa no disco 1) ficam para o fim."""
    texto = f"{titulo} {href}".lower()
    para_o_fim = bool(re.search(r"\b(hack|demo|beta|proto|prototype|sample)\b", texto)
                      or re.search(r"disc[\s_-]*0*[2-9]", texto))
    if re.search(r"\(j\)|japan|-j\b|-jp\b", texto):
        regiao = 1
    elif re.search(r"\(eu\)|europe|-eur?\b", texto):
        regiao = 2
    else:
        regiao = 3
    return (not para_o_fim, regiao)


def _caminho(url: str) -> str:
    return urllib.parse.urlsplit(url).path.rstrip("/")


def _pagina_e_do_jogo(url: str, platform_slug: str) -> bool:
    """O URL é a página de um jogo desta consola (/roms/<consola>/<jogo>)?"""
    partes = [p for p in _caminho(url).split("/") if p]
    return len(partes) == 3 and partes[0] == "roms" and partes[1] == platform_slug


def _titulo_da_pagina(session, url: str, platform_slug: str) -> str | None:
    """Abre a página de um jogo e devolve o título dela, ou None se não existir
    ou se o site tiver redireccionado para outra consola."""
    try:
        r = session.get(url, timeout=12, allow_redirects=True)
    except Exception:
        return None
    if r.status_code != 200 or not _pagina_e_do_jogo(r.url, platform_slug):
        return None
    cabecalho = BeautifulSoup(r.text, "html.parser").find("h1")
    return cabecalho.get_text(" ", strip=True) if cabecalho else None


def _consultas_de_pesquisa(name: str) -> list:
    """Frases a tentar na pesquisa do site, da mais exacta à mais larga.

    A pesquisa do Romspedia não devolve nada para nomes compridos ou com
    pontuação ("Grand Theft Auto: Vice City Stories" dá zero resultados), por
    isso também se tenta o nome sem pontuação e o título principal. As frases
    largas trazem jogos a mais, mas os resultados são filtrados pelo nome.
    """
    sem_pontuacao = " ".join(re.sub(r"[^\w\s]", " ", name).split())
    partes = [p.strip() for p in re.split(r"\s*[:–]\s*|\s+-\s+", name) if p.strip()]
    palavras = sem_pontuacao.split()
    consultas = [name, sem_pontuacao, partes[0] if partes else "",
                 # O subtítulo sozinho: é a única forma de o site encontrar
                 # "Legend of Zelda, The - A Link to the Past".
                 partes[-1] if len(partes) > 1 else "",
                 " ".join(palavras[:3]), " ".join(palavras[:2])]
    return [c for c in dict.fromkeys(consultas) if c]


def _pesquisar_no_site(session, consulta: str) -> list:
    """Resultados da pesquisa do site, de todas as consolas: [(titulo, url)].

    A página traz sempre uma barra de jogos populares; os resultados
    verdadeiros são os únicos links com title="... ROM". Cada frase só é pedida
    uma vez por sessão.
    """
    cache = getattr(session, "_pesquisas", None)
    if cache is None:
        cache = {}
        try:
            session._pesquisas = cache
        except AttributeError:
            pass
    if consulta in cache:
        return cache[consulta]
    try:
        r = session.get(f"{ROMSPEDIA_BASE}/search",
                        params={"search_term_string": consulta}, timeout=15)
    except Exception as e:
        logger.warning(f"[SEARCH] Erro: {e}")
        return []
    if getattr(r, "status_code", None) != 200:
        return []
    resultados, vistos = [], set()
    for a in BeautifulSoup(r.text, "html.parser").find_all("a", href=True):
        titulo = (a.get("title") or "").strip()
        url = urllib.parse.urljoin(ROMSPEDIA_BASE + "/", a["href"])
        if titulo and url not in vistos:
            vistos.add(url)
            resultados.append((titulo, url))
    cache[consulta] = resultados
    return resultados


def _resultados_da_pesquisa(session, consulta: str, platform_slug: str) -> list:
    """Resultados da pesquisa só desta consola: [(titulo, url)]."""
    return [(t, u) for t, u in _pesquisar_no_site(session, consulta)
            if _pagina_e_do_jogo(u, platform_slug)]


def _search_game(session, name: str, platform_slug: str) -> str | None:
    """Encontra a página do jogo `name` na consola `platform_slug`.

    Só devolve uma página cujo título seja o jogo pedido e que esteja na pasta
    da consola pedida. Antes devolvia o primeiro link de jogo que aparecesse na
    página de pesquisa, de qualquer consola — e como a pesquisa era feita com
    um parâmetro que o site ignora, esse link era sempre o primeiro "popular":
    God of War - Ghost of Sparta (PSP), gravado na pasta da SNES.
    """
    slug = _name_to_slug(name)
    # O site acrescenta às vezes a região ou "-rom" ao endereço do jogo.
    for tentativa in (slug, slug + "-usa", slug + "-rom"):
        url = f"{ROMSPEDIA_BASE}/roms/{platform_slug}/{tentativa}"
        titulo = _titulo_da_pagina(session, url, platform_slug)
        if titulo and _mesma_rom(name, titulo):
            logger.info(f"[SEARCH] URL directa ok: {url} ({titulo})")
            return url

    for consulta in _consultas_de_pesquisa(name):
        iguais = [(titulo, url) for titulo, url
                  in _resultados_da_pesquisa(session, consulta, platform_slug)
                  if _mesma_rom(name, titulo)]
        if iguais:
            # max() fica com o primeiro em caso de empate, e o site ordena por
            # popularidade, por isso o desempate é a versão mais descarregada.
            titulo, url = max(iguais, key=lambda c: _preferencia_de_versao(*c))
            logger.info(f"[SEARCH] Pesquisa '{consulta}' → {url} ({titulo})")
            return url

    logger.info(f"[SEARCH] '{name}' não existe em /roms/{platform_slug}/")
    return None


def _ficheiro_e_do_jogo(game_name: str, filename: str) -> bool:
    """Última verificação antes de gravar: o ficheiro que a fonte vai entregar
    tem o nome do jogo pedido? Apanha um link trocado depois da pesquisa
    (outro jogo na página de download, redireccionamento para outro ficheiro)."""
    return bool(filename) and _mesma_rom(game_name, filename)


def _consolas_com_o_jogo(session, name: str, excepto_slug: str) -> list:
    """Consolas suportadas onde o Romspedia tem este jogo, exceto a pedida.

    Reaproveita as pesquisas já feitas por _search_game (cache da sessão).
    Se a rede falhar devolve lista vazia."""
    slug_para_nome = {}
    for consola, slug in PLATFORM_SLUGS.items():
        slug_para_nome.setdefault(slug, _PLATFORM_NAMES.get(consola, consola))
    nomes, vistos = [], set()
    for consulta in _consultas_de_pesquisa(name):
        for titulo, url in _pesquisar_no_site(session, consulta):
            if not _mesma_rom(name, titulo):
                continue
            partes = [p for p in _caminho(url).split("/") if p]
            if len(partes) == 3 and partes[0] == "roms":
                slug = partes[1]
                nome_consola = slug_para_nome.get(slug)
                if slug != excepto_slug and nome_consola and nome_consola not in vistos:
                    vistos.add(nome_consola)
                    nomes.append(nome_consola)
        if nomes:
            break
    return nomes


# ── Fonte de reserva: archive.org ──────────────────────────────────────────
# Usada quando o Romspedia não tem o jogo para a consola pedida. Um item só é
# aceite se o título for o jogo, se o título/identificador/assuntos indicarem a
# consola e se não for hack, mod, patch, demo ou versão de outra plataforma.
ARCHIVE_BASE = "https://archive.org"

_GAMECUBE = r"game[\s_-]*cube|\bgcn\b|\bngc\b"
_ARCHIVE_PLATAFORMA = {consola: re.compile(padrao, re.IGNORECASE) for consola, padrao in {
    "PS2":  r"playstation[\s_-]*2|\bps2\b",
    "PSP":  r"playstation[\s_-]*portable|\bpsp\b",
    "PS1":  r"playstation[\s_-]*(1|one)\b|\bps1\b|\bpsx\b|\bpsone\b",
    "GBA":  r"game[\s_-]*boy[\s_-]*advance|\bgba\b",
    "GBC":  r"game[\s_-]*boy[\s_-]*colou?r|\bgbc\b",
    "GB":   r"(?:game[\s_-]*boy|gameboy)(?![\s_-]*(?:advance|colou?r))",
    "NDS":  r"nintendo[\s_-]*ds\b|\bnds\b",
    "N64":  r"nintendo[\s_-]*64|\bn64\b",
    "SNES": r"super[\s_-]*nintendo|\bsnes\b|super[\s_-]*famicom|\bsfc\b",
    "NES":  r"nintendo[\s_-]*entertainment[\s_-]*system|\bnes\b|\bfamicom\b",
    "GCN":  _GAMECUBE,
    "GC":   _GAMECUBE,
    "NGC":  _GAMECUBE,
    "WII":  r"\bwii\b(?!\s*u)",
}.items()}

_ARCHIVE_LIXO = re.compile(
    r"\b(hack|mod|modpack|bootleg|patch|trainer|savegame|texture|cheat|demo|"
    r"beta|proto|prototype|sample|definitive|remaster(?:ed)?|pc|android|xbox|"
    r"repro|tool|emulator|theme|soundtrack|ost|manual|guide|dlc)\b",
    re.IGNORECASE)

# Por ordem de preferência.
_ARCHIVE_EXT = (".iso", ".chd", ".cso", ".rvz", ".gcm", ".wbfs", ".zip", ".7z",
                ".rar", ".bin", ".nds", ".gba", ".gbc", ".gb", ".z64", ".n64",
                ".v64", ".smc", ".sfc", ".nes")
_ARCHIVE_TAMANHO_MINIMO = 64 * 1024
_ARCHIVE_IDENT = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$")
_LUCENE_ESPECIAIS = re.compile(r'[+\-&|!(){}\[\]^"~*?:\\/]')


def _archive_pesquisar(session, name: str) -> list:
    """Itens [(identificador, titulo)] cujo título é este jogo."""
    termos = " ".join(_LUCENE_ESPECIAIS.sub(" ", name).split())
    if not termos:
        return []
    params = {"q": f"title:({termos}) AND mediatype:(software)",
              "fl[]": ["identifier", "title"], "rows": 40, "output": "json"}
    try:
        r = session.get(f"{ARCHIVE_BASE}/advancedsearch.php", params=params, timeout=20)
        docs = r.json().get("response", {}).get("docs", [])
    except Exception as e:
        logger.warning(f"[ARCHIVE] pesquisa falhou: {e}")
        return []
    itens = []
    for d in docs:
        titulo = str(d.get("title") or "").strip()
        ident = str(d.get("identifier") or "")
        if (_ARCHIVE_IDENT.match(ident) and _mesma_rom(name, titulo)
                and not _ARCHIVE_LIXO.search(titulo)):
            itens.append((ident, titulo))
    return itens


def _archive_melhor_ficheiro(meta: dict) -> str | None:
    """O ficheiro de jogo do item: formato mais direto, versão US, maior."""
    candidatos = []
    for f in meta.get("files") or []:
        nome = str(f.get("name") or "")
        ext = next((e for e in _ARCHIVE_EXT if nome.lower().endswith(e)), None)
        if not ext or ".." in nome or _ARCHIVE_LIXO.search(nome):
            continue
        try:
            tam = int(f.get("size") or 0)
        except (TypeError, ValueError):
            tam = 0
        if tam and tam < _ARCHIVE_TAMANHO_MINIMO:
            continue
        prefere, regiao = _preferencia_de_versao(nome, nome)
        candidatos.append((prefere, -_ARCHIVE_EXT.index(ext), regiao, tam, nome))
    return max(candidatos)[-1] if candidatos else None


def _procurar_no_archive(session, name: str, consola: str) -> tuple:
    """(url, nome_a_gravar) do jogo no archive.org, ou (None, None).

    O ficheiro é gravado com o nome do jogo para a biblioteca o reconhecer."""
    padrao = _ARCHIVE_PLATAFORMA.get(consola)
    if not padrao:
        return None, None
    for ident, titulo in _archive_pesquisar(session, name)[:10]:
        try:
            meta = session.get(f"{ARCHIVE_BASE}/metadata/{ident}", timeout=20).json()
        except Exception as e:
            logger.warning(f"[ARCHIVE] metadata de '{ident}' falhou: {e}")
            continue
        md = meta.get("metadata") or {}
        assuntos = md.get("subject")
        if isinstance(assuntos, list):
            assuntos = " ".join(map(str, assuntos))
        texto = " ".join(str(x) for x in (titulo, ident, md.get("title"), assuntos) if x)
        if not padrao.search(texto):
            logger.info(f"[ARCHIVE] '{titulo}' ({ident}) não indica {consola}; ignorado.")
            continue
        ficheiro = _archive_melhor_ficheiro(meta)
        if not ficheiro:
            continue
        ext = os.path.splitext(ficheiro)[1].lower()
        legivel = re.sub(r"\s*[:/\\]\s*", " - ", name)
        nome_a_gravar = _nome_de_ficheiro_seguro(legivel + ext)
        url = f"{ARCHIVE_BASE}/download/{ident}/{urllib.parse.quote(ficheiro)}"
        logger.info(f"[ARCHIVE] {name} ({consola}) → {url} (gravar como {nome_a_gravar})")
        return url, nome_a_gravar
    logger.info(f"[ARCHIVE] '{name}' ({consola}) não encontrado.")
    return None, None


def _extract_direct_url(session, game_url: str, speed: str = "fast") -> tuple:
    try:
        logger.info(f"[DL] game_url recebido: {game_url}")
        time.sleep(0.8)
        r = session.get(game_url, timeout=15)
        logger.info(f"[DL] GET game_url -> status={r.status_code} url_final={r.url} len={len(r.text)}")
        if _caminho(r.url) != _caminho(game_url):
            logger.warning(f"[DL] A página do jogo redireccionou para {r.url}; ignorada.")
            return None, None
        soup = BeautifulSoup(r.text, "html.parser")

        # Só os links de download DESTE jogo. A página também mostra outros
        # jogos (relacionados, populares), cada um com o seu /download.
        caminho_do_download = _caminho(game_url) + "/download"
        links_do_jogo = []
        for a in soup.find_all("a", href=True):
            completo = urllib.parse.urljoin(ROMSPEDIA_BASE + "/", a["href"])
            if _caminho(completo) == caminho_do_download:
                links_do_jogo.append(completo)
        logger.info(f"[DL] links /download deste jogo: {links_do_jogo}")

        quer_rapido = speed == "fast"
        dl_page_url = next((u for u in links_do_jogo
                            if ("speed=fast" in u) == quer_rapido), None)
        if not dl_page_url:
            dl_page_url = ROMSPEDIA_BASE + caminho_do_download
            if quer_rapido:
                dl_page_url += "?speed=fast"

        logger.info(f"[DL] dl_page_url escolhida: {dl_page_url}")

        time.sleep(1.2)
        r2 = session.get(dl_page_url, timeout=20, allow_redirects=True)
        final_url    = r2.url
        content_disp = r2.headers.get("Content-Disposition", "")
        content_type = r2.headers.get("Content-Type", "")
        logger.info(f"[DL] GET dl_page_url -> status={r2.status_code} url_final={final_url} "
                    f"content_type={content_type} content_disp={content_disp!r} len={len(r2.text) if r2.text else 0}")

        if "application/" in content_type or "octet-stream" in content_type or content_disp:
            logger.info("[DL] Resposta já é o ficheiro binário direto.")
            return final_url, _url_to_filename(final_url, content_disp)

        soup2 = BeautifulSoup(r2.text, "html.parser")

        candidates = [a["href"] for a in soup2.find_all("a", href=True)
                      if "downloads.romspedia.com" in a["href"] or a["href"].endswith((".zip",".7z",".rar",".iso",".bin",".cso"))]
        logger.info(f"[DL] candidatos <a href> encontrados: {candidates}")

        for href in candidates:
            logger.info(f"[DL] Link direto encontrado via <a href>: {href}")
            return href, _url_to_filename(href)

        for script in soup2.find_all("script"):
            text = script.string or script.get_text() or ""
            for pat in [
                r'["\'](https?://downloads\.romspedia\.com/[^"\']+)["\']',
                r'["\'](https?://[^"\']+\.(?:zip|7z|rar|iso|bin|cso))["\']',
                r'window\.location\s*=\s*["\']([^"\']+)["\']',
                r'location\.href\s*=\s*["\']([^"\']+)["\']',
                r'location\.replace\s*\(\s*["\']([^"\']+)["\']',
            ]:
                m = re.search(pat, text, re.IGNORECASE)
                if m:
                    u = m.group(1)
                    if u.startswith("http"):
                        logger.info(f"[DL] Link encontrado via <script> regex: {u}")
                        return u, _url_to_filename(u)

        meta = soup2.find("meta", attrs={"http-equiv": re.compile("refresh", re.I)})
        if meta and meta.get("content"):
            m = re.search(r"url=(.+)", meta["content"], re.I)
            if m:
                loc = m.group(1).strip().strip("'\"")
                if loc.startswith("http"):
                    logger.info(f"[DL] Link encontrado via meta refresh: {loc}")
                    return loc, _url_to_filename(loc)

        try:
            r3 = session.get(dl_page_url, timeout=20, allow_redirects=False)
            if r3.status_code in (301,302,303,307,308):
                loc = r3.headers.get("Location","")
                if loc.startswith("http"):
                    logger.info(f"[DL] Link encontrado via redirect {r3.status_code}: {loc}")
                    return loc, _url_to_filename(loc)
        except Exception:
            pass

        logger.warning(f"[DL] NENHUMA estratégia encontrou link. Primeiros 500 chars da página de download:\n{r2.text[:500]}")
        return None, None
    except Exception as e:
        logger.exception(f"[DL] Erro ao extrair URL: {e}")
        return None, None


def _nome_de_ficheiro_seguro(nome: str) -> str:
    """Reduz um nome vindo de fora a um nome de ficheiro, sem caminho nenhum.

    O nome chega no cabeçalho Content-Disposition do servidor do jogo, ou do
    próprio URL — dois sítios que não controlamos. Sem limpeza, um servidor
    comprometido respondia com

        Content-Disposition: attachment; filename=../../Startup/malware.bat

    e o ficheiro aterrava fora da pasta do GameBase, porque tanto o aria2c --out
    como o os.path.join aceitam caminhos relativos.
    """
    nome = urllib.parse.unquote(str(nome or "")).strip()
    # Fica só a última parte, seja qual for o separador que o servidor use.
    nome = re.split(r"[\\/]", nome)[-1]
    # Windows não aceita estes; e os pontos à cabeça dão ".." e ficheiros ocultos.
    nome = re.sub(r'[<>:"|?*\x00-\x1f]', "", nome).lstrip(". ")
    if not nome or nome in (".", ".."):
        return "rom_download.zip"
    return nome[:150]


def _url_to_filename(url: str, content_disp: str = "") -> str:
    if content_disp:
        m = re.search(r'filename[*]?=["\']?([^"\';\n]+)', content_disp)
        if m:
            return _nome_de_ficheiro_seguro(m.group(1))
    return _nome_de_ficheiro_seguro(url.split("?")[0].split("/")[-1])


def _referer(url: str) -> str | None:
    """O Romspedia exige o referer do site; os outros anfitriões não o recebem."""
    anfitriao = (urllib.parse.urlsplit(url).hostname or "").lower()
    return ROMSPEDIA_BASE + "/" if anfitriao.endswith("romspedia.com") else None


def _download_with_requests(session, url: str, save_path: str, info: dict):
    """Download nativo. Grava em <ficheiro>.part e só renomeia no fim, para um
    download interrompido não ficar na pasta com o nome de um jogo completo."""
    parcial = save_path + ".part"
    cabecalhos = dict(HEADERS)
    referer = _referer(url)
    if referer:
        cabecalhos["Referer"] = referer
    try:
        with session.get(url, stream=True, timeout=60, headers=cabecalhos) as r:
            r.raise_for_status()
            total = int(r.headers.get("Content-Length", 0))
            recebido = recebido_antes = 0
            os.makedirs(os.path.dirname(save_path), exist_ok=True)
            with open(parcial, "wb") as f:
                t_antes = time.monotonic()
                for bloco in r.iter_content(chunk_size=1024 * 1024):
                    if not bloco:
                        continue
                    f.write(bloco)
                    recebido += len(bloco)
                    agora = time.monotonic()
                    if agora - t_antes >= 1.5:
                        kbs = (recebido - recebido_antes) / (agora - t_antes) / 1024
                        info["speed"] = f"{kbs:.0f}KB/s"
                        recebido_antes, t_antes = recebido, agora
                    if total > 0:
                        info["progress"] = int(recebido * 100 / total)
        if total and recebido < total:
            raise IOError(f"download incompleto ({recebido} de {total} bytes)")
        os.replace(parcial, save_path)
        info["progress"] = 100
        info["status"] = "complete"
        logger.info(f"[DL] Concluído: {save_path}")
    except Exception as e:
        try:
            os.remove(parcial)
        except OSError:
            pass
        info["error"] = str(e) or e.__class__.__name__
        info["status"] = "error"
        logger.error(f"[DL] Erro no download nativo: {e}")


_ARIA2C_PERCENTAGEM = re.compile(r"\((\d+)%\)")
_ARIA2C_VELOCIDADE = re.compile(r"DL:(\S+)")


def _download_with_aria2c(url: str, save_dir: str, filename: str, info: dict):
    """aria2c com 8 ligações e certificado sempre verificado. Se falhar ou não
    existir, usa o download nativo (ver ligacao_rom)."""
    save_path = os.path.join(save_dir, filename)
    aria2c_path = shutil.which("aria2c")
    if not aria2c_path:
        logger.warning("[DL] aria2c não encontrado → download nativo")
        info["method"] = "requests"
        _download_with_requests(_make_session(aquecer=False), url, save_path, info)
        return

    info["method"] = "aria2c"
    cmd = [
        aria2c_path, url,
        "--dir", save_dir, "--out", filename,
        "--max-connection-per-server=8", "--split=8",
        "--min-split-size=1M", "--continue=true",
        "--user-agent", HEADERS["User-Agent"],
        "--console-log-level=notice", "--download-result=default",
        "--file-allocation=none",
    ]
    referer = _referer(url)
    if referer:
        cmd += ["--referer", referer]
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                            text=True, encoding="utf-8", errors="replace")
    info["pid"] = proc.pid
    for linha in proc.stdout:
        pct = _ARIA2C_PERCENTAGEM.search(linha)
        if pct:
            info["progress"] = int(pct.group(1))
        vel = _ARIA2C_VELOCIDADE.search(linha)
        if vel:
            info["speed"] = vel.group(1)
    proc.wait()
    if proc.returncode == 0:
        info["status"] = "complete"
        info["progress"] = 100
        return

    logger.warning(f"[DL] aria2c saiu com código {proc.returncode} → download nativo")
    for resto in (save_path, save_path + ".aria2"):
        try:
            os.remove(resto)
        except OSError:
            pass
    info.update({"method": "requests", "progress": 0, "speed": None})
    _download_with_requests(_make_session(aquecer=False), url, save_path, info)


def _outra_ligacao(speed: str) -> str:
    return "slow" if speed == "fast" else "fast"


def start_romspedia_download(
    game_name: str,
    platform: str = "PSP",
    speed: str = "fast",
    save_dir: str = None,
) -> dict:
    # A consola decide a pasta no site e a pasta no disco, por isso só se
    # aceitam as conhecidas. Vinda do pedido tal e qual, uma consola errada
    # procurava noutro sítio, e uma com "../" gravava fora da pasta do GameBase.
    consola = (platform or "").strip().upper()
    platform_slug = PLATFORM_SLUGS.get(consola)
    if not platform_slug:
        return {"status": "error",
                "error": f"Consola desconhecida: '{platform}'. Não foi descarregado nada."}

    gid = _new_gid()
    resolved_save_dir = os.path.join(save_dir or get_current_save_dir(), consola)
    os.makedirs(resolved_save_dir, exist_ok=True)

    _active_downloads[gid] = {
        "status":   "starting",
        "progress": 0,
        "speed":    None,
        "url":      None,
        "file":     None,
        "save_path":None,
        "error":    None,
        "method":   None,
        "save_dir": resolved_save_dir,
        # Quem é: o modo TV mostra os que estão a descer junto dos jogos de consola.
        "game_name": game_name,
        "platform": consola,
        "started": time.time(),
    }

    def _run():
        info = _active_downloads[gid]
        nome_da_consola = _PLATFORM_NAMES.get(consola, consola)
        try:
            session = _make_session()
            direct_url = filename = rejeitado = None

            # 1. Romspedia: a ligação escolhida e depois a outra; só se aceita
            #    um ficheiro com o nome do jogo.
            info["status"] = "searching"
            game_url = _search_game(session, game_name, platform_slug)
            if game_url:
                info["status"] = "resolving"
                for ligacao in (speed, _outra_ligacao(speed)):
                    url, nome = _extract_direct_url(session, game_url, ligacao)
                    if not url:
                        continue
                    if _ficheiro_e_do_jogo(game_name, nome):
                        direct_url, filename = url, nome
                        break
                    rejeitado = nome
                    logger.warning(f"[ROMS:{gid}] Ligação '{ligacao}' ofereceu '{nome}' "
                                   f"para '{game_name}' ({consola}); recusado.")

            # 2. archive.org, se o Romspedia não deu nada.
            if not direct_url:
                info["status"] = "searching"
                direct_url, filename = _procurar_no_archive(session, game_name, consola)

            # 3. Sem fonte. O erro é preenchido antes do estado, porque o ecrã
            #    lê os dois e não pode apanhar "error" ainda sem mensagem.
            if not direct_url:
                if rejeitado:
                    mensagem = (
                        f"A fonte ofereceu outro ficheiro ('{rejeitado}') em vez de "
                        f"'{game_name}' ({nome_da_consola}). Por segurança, não foi gravado nada."
                    )
                else:
                    alternativas = _consolas_com_o_jogo(session, game_name, platform_slug)
                    if alternativas:
                        mensagem = (
                            f"'{game_name}' não existe para {nome_da_consola} nas fontes de "
                            f"download, mas está disponível para: {', '.join(alternativas)}."
                        )
                    else:
                        mensagem = (
                            f"Não encontrei '{game_name}' para {nome_da_consola} nas fontes "
                            f"de download. Este jogo pode não estar disponível para esta consola."
                        )
                info["error"] = mensagem
                info["status"] = "error"
                return

            save_path = os.path.join(resolved_save_dir, filename)
            info.update({"url": direct_url, "file": filename,
                         "save_path": save_path, "status": "downloading"})

            logger.info(f"[ROMS:{gid}] {direct_url} → {save_path}")
            _download_with_aria2c(direct_url, resolved_save_dir, filename, info)

        except Exception as e:
            info["error"] = str(e) or e.__class__.__name__
            info["status"] = "error"
            logger.exception(f"[ROMS:{gid}] Erro inesperado: {e}")

    threading.Thread(target=_run, daemon=True, name=f"RomDL_{gid}").start()
    return {"status": "started", "gid": gid, "url": None, "file": None,
            "save_path": None, "save_dir": resolved_save_dir}


def list_downloads() -> list:
    """Os que ainda estão a descer, e os que falharam há pouco (10 min)."""
    agora, saem = time.time(), []
    for gid, info in list(_active_downloads.items()):
        estado = info.get("status")
        if estado == "complete" or not info.get("game_name"):
            continue
        if estado == "error" and agora - (info.get("started") or 0) > 600:
            continue
        saem.append({"gid": gid, "name": info.get("game_name"), "platform": info.get("platform"),
                     "status": estado, "progress": info.get("progress") or 0,
                     "speed": info.get("speed"), "error": info.get("error")})
    return saem


def get_download_status(gid: str) -> dict:
    if gid not in _active_downloads:
        return {"status": "not_found", "error": "Invalid GID"}
    info = _active_downloads[gid].copy()
    return {k: info.get(k) for k in
            ("status","progress","url","file","save_path","speed","error","method","save_dir")}













# ── Cache das capas ────────────────────────────────────────────────────────
# Resolver a capa de um jogo pode encadear até cinco fontes externas, por isso
# o resultado tem de sobreviver a reinícios: sem isto, cada arranque voltava a
# fazer as mesmas dezenas de pesquisas e a loja demorava uma eternidade.
_artwork_cache: dict = {}
_artwork_lock = threading.Lock()
_artwork_dirty = False

_ARTWORK_CACHE_FILE = os.path.join(
    os.path.expanduser("~"), ".subludus", "cache", "gamebase_artwork.json")
_ARTWORK_MISS_TTL = 7 * 24 * 3600      # tentar de novo passada uma semana
_ARTWORK_MISS_ANTES_DE = 1795305600     # 2026-11-22: capas passaram para o GitHub


def _artwork_cache_load():
    global _artwork_cache
    try:
        if os.path.isfile(_ARTWORK_CACHE_FILE):
            with open(_ARTWORK_CACHE_FILE, encoding="utf-8") as f:
                data = json.load(f)
            if isinstance(data, dict):
                agora = time.time()
                limpo = {}
                for k, v in data.items():
                    if isinstance(v, dict):
                        # As falhas expiram; os acertos ficam.
                        if not v.get("url") and agora - v.get("ts", 0) > _ARTWORK_MISS_TTL:
                            continue
                        # Falhas de antes da mudança para o GitHub (e da
                        # correcção do "&") voltam a ser tentadas já.
                        if not v.get("url") and v.get("ts", 0) < _ARTWORK_MISS_ANTES_DE:
                            continue
                        # As capas guardadas do servidor antigo deitam-se fora
                        # e voltam a ser procuradas no índice novo. Não basta
                        # trocar o anfitrião: muitos nomes do servidor antigo
                        # são ligações simbólicas no GitHub, e aí o raw devolve
                        # o texto do caminho em vez da imagem.
                        if str(v.get("url") or "").startswith(_LIBRETRO_ANTIGO):
                            continue
                        limpo[k] = v
                _artwork_cache = limpo
                logger.info(f"[artwork] cache carregada: {len(limpo)} entradas")
    except Exception as exc:
        logger.debug(f"[artwork] falha a carregar cache: {exc}")


def _artwork_cache_save():
    global _artwork_dirty
    try:
        os.makedirs(os.path.dirname(_ARTWORK_CACHE_FILE), exist_ok=True)
        with _artwork_lock:
            dados = dict(_artwork_cache)
            _artwork_dirty = False
        tmp = _ARTWORK_CACHE_FILE + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(dados, f, ensure_ascii=False)
        os.replace(tmp, _ARTWORK_CACHE_FILE)
    except Exception as exc:
        logger.debug(f"[artwork] falha a gravar cache: {exc}")


def _artwork_cache_get(key):
    """Devolve (encontrado, url)."""
    with _artwork_lock:
        v = _artwork_cache.get(key)
    if v is None:
        return False, None
    if isinstance(v, dict):
        if not v.get("url") and time.time() - v.get("ts", 0) > _ARTWORK_MISS_TTL:
            return False, None
        return True, v.get("url")
    return True, v          # formato antigo (string simples)


def _artwork_cache_put(key, url):
    global _artwork_dirty
    with _artwork_lock:
        _artwork_cache[key] = {"url": url, "ts": time.time()}
        _artwork_dirty = True


_artwork_save_timer = None


def _artwork_cache_save_soon():
    """Agrupa as gravações — resolver 120 capas não deve escrever 120 vezes."""
    global _artwork_save_timer
    if _artwork_save_timer is not None:
        return
    def _run():
        global _artwork_save_timer
        _artwork_save_timer = None
        if _artwork_dirty:
            _artwork_cache_save()
    _artwork_save_timer = threading.Timer(3.0, _run)
    _artwork_save_timer.daemon = True
    _artwork_save_timer.start()


# A cache das capas carrega-se mais abaixo, depois do _LIBRETRO_ANTIGO, que
# ela usa para largar os endereços do servidor antigo.



_LIBRETRO_SYSTEMS = {
    "PSP":  "Sony - PlayStation Portable",
    "PS2":  "Sony - PlayStation 2",
    "PS1":  "Sony - PlayStation",
    "GBA":  "Nintendo - Game Boy Advance",
    "GBC":  "Nintendo - Game Boy Color",
    "GB":   "Nintendo - Game Boy",
    "NDS":  "Nintendo - Nintendo DS",
    "N64":  "Nintendo - Nintendo 64",
    "SNES": "Nintendo - Super Nintendo Entertainment System",
    "NES":  "Nintendo - Nintendo Entertainment System",
    "GCN":  "Nintendo - GameCube",
}
_PLATFORM_NAMES = {
    "PSP":  "PlayStation Portable",
    "PS2":  "PlayStation 2",
    "PS1":  "PlayStation",
    "GBA":  "Game Boy Advance",
    "GBC":  "Game Boy Color",
    "GB":   "Game Boy",
    "NDS":  "Nintendo DS",
    "N64":  "Nintendo 64",
    "SNES": "Super Nintendo",
    "NES":  "Nintendo Entertainment System",
    "GCN":  "GameCube",
}
def _norm_rom_name(s: str) -> str:
    """Título reduzido a letras e números — mesma regra usada no cliente, para
    se conseguir cruzar o nome do ficheiro guardado com o do catálogo."""
    s = re.sub(r"\([^)]*\)", " ", s or "")
    s = re.sub(r"\[[^\]]*\]", " ", s)
    s = unicodedata.normalize("NFKD", s).lower().replace("&", " and ")
    return re.sub(r"[^a-z0-9]+", "", s)


# "and" é ruído porque o libretro escreve o "&" como "_" ("Mario _ Luigi"):
# se o "&" virasse "and", "Mario & Luigi" nunca batia com o ficheiro.
_LIBRETRO_NOISE = {"the", "version", "edition", "and"}
# Títulos que o libretro escreve de outra maneira.
_LIBRETRO_NOMES = {"okami": "Ookami"}
_libretro_index_cache: dict = {}


def _libretro_tokens(s: str) -> list:
    """Normaliza um título em tokens comparáveis (remove região, pontuação, ruído)."""
    s = re.sub(r"\([^)]*\)", " ", s)
    s = re.sub(r"\[[^\]]*\]", " ", s)
    s = s.lower().replace("&", " ")
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return [t for t in s.split() if t and t not in _LIBRETRO_NOISE]


# As capas vêm do espelho do libretro no GitHub. O thumbnails.libretro.com,
# de onde vinham antes, ficou vazio (a listagem de / não tem nada e cada capa
# dá 404) -- e era por isso que a GameBase ficava sem imagens. O GitHub tem os
# mesmos ficheiros, com os mesmos nomes, um repositório por sistema.
_LIBRETRO_ANTIGO = "https://thumbnails.libretro.com/"
_LIBRETRO_RAW = "https://raw.githubusercontent.com/libretro-thumbnails/"
_LIBRETRO_INDEX_TTL = 7 * 24 * 3600


def _libretro_repo(system: str) -> str:
    """'Sony - PlayStation 2' -> 'Sony_-_PlayStation_2'."""
    return system.replace(" ", "_")


def _libretro_capa_url(system: str, fname: str) -> str:
    return (_LIBRETRO_RAW + _libretro_repo(system) + "/master/Named_Boxarts/"
            + urllib.parse.quote(fname))


_artwork_cache_load()


def _libretro_index_ficheiro(system: str) -> str:
    return os.path.join(os.path.expanduser("~"), ".subludus", "cache",
                        "libretro_" + _libretro_repo(system) + ".json")


def _libretro_index_do_disco(system: str):
    """(ficheiros, idade em segundos) da última listagem guardada, ou (None, None)."""
    try:
        with open(_libretro_index_ficheiro(system), encoding="utf-8") as f:
            dados = json.load(f)
        ficheiros = dados.get("files")
        if isinstance(ficheiros, list):
            return ficheiros, time.time() - float(dados.get("ts", 0))
    except Exception:
        pass
    return None, None


_index_locks = {s: threading.Lock() for s in _LIBRETRO_SYSTEMS.values()}


def _libretro_index(system: str) -> list:
    if system in _libretro_index_cache:
        return _libretro_index_cache[system] or []
    with _index_locks.get(system, threading.Lock()):
        return _ler_indice_libretro(system)


def _ler_indice_libretro(system: str) -> list:
    """Lista (com cache em memória e em disco) as Named_Boxarts de um sistema.

    A lista vem da API do GitHub, que sem sessão aceita 60 pedidos por hora.
    Por isso fica guardada em disco uma semana: a app aberta e fechada várias
    vezes não volta a pedir, e se a API falhar serve a lista guardada.
    """
    if system in _libretro_index_cache:
        return _libretro_index_cache[system] or []

    guardados, idade = _libretro_index_do_disco(system)
    if guardados is not None and idade < _LIBRETRO_INDEX_TTL:
        _libretro_index_cache[system] = guardados
        return guardados

    url = ("https://api.github.com/repos/libretro-thumbnails/"
           + urllib.parse.quote(_libretro_repo(system))
           + "/git/trees/master:Named_Boxarts")
    dados = None
    try:
        if _DEPS_OK:
            dados = _art_get(url, json_mode=True, timeout=15)
        else:
            req = urllib.request.Request(url, headers=_ART_HEADERS)
            with urllib.request.urlopen(req, timeout=15) as resp:
                dados = json.loads(resp.read().decode("utf-8", "replace"))
    except Exception as exc:
        logger.debug(f"[artwork] Libretro index falhou ({system}): {exc}")

    files = []
    if isinstance(dados, dict):
        for e in dados.get("tree") or []:
            # Só ficheiros normais: uma ligação simbólica no raw devolve o
            # texto do caminho, não a imagem.
            caminho = e.get("path") or ""
            if e.get("type") == "blob" and e.get("mode") == "100644" \
                    and caminho.lower().endswith(".png"):
                files.append(caminho)

    if not files:
        _libretro_index_cache[system] = guardados  # a lista velha, se houver
        return guardados or []

    _libretro_index_cache[system] = files
    try:
        destino = _libretro_index_ficheiro(system)
        os.makedirs(os.path.dirname(destino), exist_ok=True)
        with open(destino, "w", encoding="utf-8") as f:
            json.dump({"ts": time.time(), "files": files}, f)
    except Exception as exc:
        logger.debug(f"[artwork] falha a gravar índice libretro ({system}): {exc}")
    return files


def _libretro_region_score(fname: str) -> int:
    """Prefere versões USA/World/Europe e penaliza demos/betas/protos."""
    low = fname.lower()
    if   "(usa"    in low: s = 100
    elif "(world"  in low: s = 90
    elif "(europe" in low: s = 80
    elif "(japan"  in low or "(asia" in low: s = 40
    else: s = 50
    for bad in ("demo", "beta", "proto", "kiosk", "sample", "alternate"):
        if bad in low:
            s -= 30
    return s


_libretro_tokens_cache = OrderedDict()
_tokens_lock = threading.Lock()


def _libretro_index_tokens(system: str) -> list:
    """(ficheiro, palavras) de cada capa do sistema, calculados uma vez.

    Antes cada procura voltava a partir em palavras os milhares de nomes do
    índice: os 219 jogos da lista curada davam 1,1 milhões de chamadas e a
    primeira pesquisa na GameBase esperava 13 s pelo catálogo.
    """
    files = _libretro_index(system)
    with _tokens_lock:
        guardado = _libretro_tokens_cache.get(system)
        if guardado is not None and guardado[0] is files:
            _libretro_tokens_cache.move_to_end(system)
            return guardado[1]
    # As palavras ficam numa frase só (" super mario 64 ") e não num conjunto
    # por capa: são 54 mil, e os conjuntos ocupavam 36 MB contra 5.
    lista = [(f, " " + " ".join(sorted(set(_libretro_tokens(f[:-4])))) + " ")
             for f in files]
    with _tokens_lock:
        _libretro_tokens_cache[system] = (files, lista)
        # Os índices de nomes continuam em cache. Só se mantêm as tabelas
        # auxiliares das últimas três consolas usadas para procurar capas.
        if len(_libretro_tokens_cache) > 3:
            _libretro_tokens_cache.popitem(last=False)
    return lista


def _artwork_from_libretro(name: str, platform: str) -> str | None:
    """Boxart oficial via Libretro Thumbnails com matching aproximado por tokens."""
    system = _LIBRETRO_SYSTEMS.get(platform.upper())
    if not system:
        return None
    name = _LIBRETRO_NOMES.get(name.strip().lower(), name)
    indice = _libretro_index_tokens(system)
    if not indice:
        return None
    want = set(_libretro_tokens(name))
    if not want:
        return None
    cands = []
    primeira, *outras = sorted((f" {w} " for w in want), key=len, reverse=True)
    for f, palavras in indice:
        if primeira in palavras and all(w in palavras for w in outras):
            extra = palavras.count(" ") - 1 - len(want)
            cands.append((extra, _libretro_region_score(f), f))
    if not cands:
        return None
    min_extra = min(c[0] for c in cands)
    best = max((c for c in cands if c[0] == min_extra), key=lambda c: c[1])[2]
    return _libretro_capa_url(system, best)





class _ListaDeJogos(Sequence):
    """Catálogo da GameBase guardado em tuplos; cada jogo vira dicionário ao sair.

    São 30 mil jogos e cada página só mostra uns 200. Como dicionários, com o
    endereço da capa já montado, ocupavam 29 MB enquanto a app estivesse aberta.
    """

    __slots__ = ("_itens",)

    def __init__(self, itens=()):
        self._itens = list(itens)

    @staticmethod
    def compactar(jogo: dict, ficheiro: str | None = None) -> tuple:
        # Com `ficheiro`, a capa guarda-se como o nome que já está no índice.
        return (jogo["name"], jogo["platform"], sys.intern(jogo["genres"][0]),
                jogo["id"], ficheiro or jogo["cover"], ficheiro is not None)

    @staticmethod
    def _abrir(item: tuple) -> dict:
        nome, plat, genero, jid, capa, e_ficheiro = item
        return {"id": jid, "name": nome, "platform": plat,
                "platform_slug": PLATFORM_SLUGS.get(plat, ""), "genres": [genero],
                "cover": (_libretro_capa_url(_LIBRETRO_SYSTEMS[plat], capa)
                          if e_ficheiro else capa)}

    def __len__(self):
        return len(self._itens)

    def __getitem__(self, i):
        if isinstance(i, slice):
            return [self._abrir(x) for x in self._itens[i]]
        return self._abrir(self._itens[i])

    def com_nome(self, texto: str) -> "_ListaDeJogos":
        return _ListaDeJogos(x for x in self._itens if texto in x[0].lower())


_catalog_cache: dict = {}

_GENRE_KEYWORDS = [
    (("mario kart", "gran turismo", "need for speed", "burnout", "f-zero", "wipeout",
      "rally", "motogp", "colin mcrae", "midnight club", "ridge racer", "racing", "kart"), "Racing"),
    (("super mario", "sonic", "kirby", "donkey kong", "rayman", "crash", "spyro",
      "banjo", "kazooie", "yoshi", "platform"), "Platformer"),
    (("pokemon", "pokémon", "final fantasy", "dragon quest", "persona", "kingdom hearts",
      "zelda", "fire emblem", "chrono", "tales of", "shin megami", "golden sun",
      "xenoblade", "disgaea", "ys "), "RPG"),
    (("street fighter", "tekken", "mortal kombat", "super smash", "dragon ball", "naruto",
      "king of fighters", "soulcalibur", "guilty gear", "marvel vs", "injustice",
      "budokai", "fighter"), "Fighting"),
    (("call of duty", "battlefield", "doom", "quake", "halo", "goldeneye",
      "medal of honor", "counter-strike", "perfect dark", "timesplitters"), "FPS"),
    (("resident evil", "silent hill", "fatal frame", "outlast", "dead space",
      "horror", "amnesia", "siren"), "Horror"),
    (("metal gear", "splinter cell", "hitman", "assassin", "thief", "stealth"), "Stealth"),
    (("grand theft auto", "saints row", "red dead", "mafia", "just cause", "watch dogs"), "Open World"),
    (("god of war", "devil may cry", "bayonetta", "castlevania", "ninja gaiden",
      "prince of persia", "darksiders", "onimusha"), "Action"),
    (("fifa", "pes", "pro evolution", "nba", "madden", "tony hawk", "skate",
      "sports", "wwe", "mlb", "nhl"), "Sports"),
    (("civilization", "age of empires", "command", "starcraft", "advance wars",
      "strategy", "total war", "tactics"), "Strategy"),
    (("the legend of zelda", "tomb raider", "uncharted", "metroid", "monster hunter",
      "adventure", "shadow of the colossus"), "Adventure"),
]


def _guess_genre(name: str) -> str:
    low = name.lower()
    for kws, g in _GENRE_KEYWORDS:
        for kw in kws:
            if kw in low:
                return g
    return "Other"


def _clean_rom_name(fname: str) -> str:
    """Converte um nome de ficheiro No-Intro/Libretro num título legível."""
    s = fname[:-4] if fname.lower().endswith(".png") else fname
    s = re.sub(r"\([^)]*\)", "", s)
    s = re.sub(r"\[[^\]]*\]", "", s)
    s = s.replace("_", " ")

    m = re.match(r"^(.*),\s*(The|A|An|Los|Las|El|La)\b(.*)$", s.strip())
    if m:
        s = m.group(2) + " " + m.group(1) + m.group(3)
    s = re.sub(r"\s{2,}", " ", s).strip(" -–·")
    return s.strip()




_STATIC_CATALOG = {
    "PSP": [
        ("Grand Theft Auto: Vice City Stories", "Open World"), ("Grand Theft Auto: Liberty City Stories", "Open World"),
        ("God of War: Chains of Olympus", "Action"), ("God of War: Ghost of Sparta", "Action"),
        ("Crisis Core: Final Fantasy VII", "RPG"), ("Final Fantasy Tactics: The War of the Lions", "Strategy"),
        ("Metal Gear Solid: Peace Walker", "Stealth"), ("Monster Hunter Freedom Unite", "Action"),
        ("Tekken 6", "Fighting"), ("Tekken: Dark Resurrection", "Fighting"), ("Soulcalibur: Broken Destiny", "Fighting"),
        ("Persona 3 Portable", "RPG"), ("Need for Speed: Most Wanted 5-1-0", "Racing"), ("Gran Turismo", "Racing"),
        ("Daxter", "Platformer"), ("Ratchet & Clank: Size Matters", "Platformer"), ("LittleBigPlanet", "Platformer"),
        ("Patapon", "Strategy"), ("LocoRoco", "Platformer"), ("Dissidia: Final Fantasy", "Fighting"),
        ("Kingdom Hearts: Birth by Sleep", "RPG"), ("Naruto Shippuden: Ultimate Ninja Impact", "Fighting"),
        ("Dragon Ball Z: Shin Budokai", "Fighting"), ("Burnout Legends", "Racing"), ("Midnight Club 3: DUB Edition", "Racing"),
        ("WWE SmackDown vs. Raw 2011", "Sports"), ("Grand Theft Auto: Chinatown Wars", "Open World"),
        ("Assassin's Creed: Bloodlines", "Action"), ("Resistance: Retribution", "FPS"), ("Killzone: Liberation", "Action"),
    ],
    "PS2": [
        ("Grand Theft Auto: San Andreas", "Open World"), ("Grand Theft Auto: Vice City", "Open World"), ("Grand Theft Auto III", "Open World"),
        ("God of War", "Action"), ("God of War II", "Action"), ("Shadow of the Colossus", "Adventure"), ("Ico", "Adventure"),
        ("Metal Gear Solid 2: Sons of Liberty", "Stealth"), ("Metal Gear Solid 3: Snake Eater", "Stealth"),
        ("Kingdom Hearts", "RPG"), ("Kingdom Hearts II", "RPG"), ("Final Fantasy X", "RPG"), ("Final Fantasy XII", "RPG"),
        ("Dragon Ball Z: Budokai Tenkaichi 3", "Fighting"), ("Tekken 5", "Fighting"), ("Soulcalibur II", "Fighting"), ("Mortal Kombat: Armageddon", "Fighting"),
        ("Burnout 3: Takedown", "Racing"), ("Gran Turismo 4", "Racing"), ("Need for Speed: Most Wanted", "Racing"),
        ("Silent Hill 2", "Horror"), ("Silent Hill 3", "Horror"), ("Resident Evil 4", "Horror"),
        ("Devil May Cry 3: Dante's Awakening", "Action"), ("Okami", "Adventure"), ("Jak and Daxter: The Precursor Legacy", "Platformer"),
        ("Ratchet & Clank", "Platformer"), ("Sly Cooper and the Thievius Raccoonus", "Platformer"),
        ("Bully", "Open World"), ("Star Wars: Battlefront II", "FPS"), ("Black", "FPS"), ("Persona 4", "RPG"),
        ("Dragon Quest VIII", "RPG"), ("Tony Hawk's Underground", "Sports"), ("WWE SmackDown! Here Comes the Pain", "Sports"),
    ],
    "GBA": [
        ("Pokemon FireRed", "RPG"), ("Pokemon LeafGreen", "RPG"), ("Pokemon Ruby", "RPG"), ("Pokemon Sapphire", "RPG"), ("Pokemon Emerald", "RPG"),
        ("The Legend of Zelda: The Minish Cap", "Adventure"), ("The Legend of Zelda: A Link to the Past", "Adventure"),
        ("Metroid Fusion", "Action"), ("Metroid: Zero Mission", "Action"), ("Castlevania: Aria of Sorrow", "Action"), ("Castlevania: Circle of the Moon", "Action"),
        ("Fire Emblem", "Strategy"), ("Fire Emblem: The Sacred Stones", "Strategy"), ("Advance Wars", "Strategy"), ("Advance Wars 2", "Strategy"),
        ("Final Fantasy VI Advance", "RPG"), ("Final Fantasy Tactics Advance", "Strategy"), ("Golden Sun", "RPG"), ("Golden Sun: The Lost Age", "RPG"),
        ("Mario Kart: Super Circuit", "Racing"), ("Super Mario Advance", "Platformer"), ("Super Mario World: Super Mario Advance 2", "Platformer"),
        ("Mario & Luigi: Superstar Saga", "RPG"), ("Kirby: Nightmare in Dream Land", "Platformer"), ("Sonic Advance", "Platformer"),
        ("Dragon Ball Z: The Legacy of Goku II", "RPG"), ("Mega Man Zero", "Action"), ("Wario Land 4", "Platformer"),
    ],
    "NDS": [
        ("Pokemon Diamond", "RPG"), ("Pokemon Pearl", "RPG"), ("Pokemon Platinum", "RPG"), ("Pokemon HeartGold", "RPG"), ("Pokemon SoulSilver", "RPG"), ("Pokemon Black", "RPG"), ("Pokemon White", "RPG"),
        ("The Legend of Zelda: Phantom Hourglass", "Adventure"), ("The Legend of Zelda: Spirit Tracks", "Adventure"),
        ("Mario Kart DS", "Racing"), ("New Super Mario Bros.", "Platformer"), ("Super Mario 64 DS", "Platformer"),
        ("Mario & Luigi: Bowser's Inside Story", "RPG"), ("Kirby: Canvas Curse", "Platformer"), ("Kirby Super Star Ultra", "Platformer"),
        ("Castlevania: Dawn of Sorrow", "Action"), ("Castlevania: Order of Ecclesia", "Action"), ("Grand Theft Auto: Chinatown Wars", "Open World"),
        ("Dragon Quest IX", "RPG"), ("Chrono Trigger", "RPG"), ("Final Fantasy IV", "RPG"), ("The World Ends with You", "RPG"),
        ("Animal Crossing: Wild World", "Adventure"), ("Professor Layton and the Curious Village", "Adventure"), ("Sonic Rush", "Platformer"),
    ],
    "N64": [
        ("The Legend of Zelda: Ocarina of Time", "Adventure"), ("The Legend of Zelda: Majora's Mask", "Adventure"),
        ("Super Mario 64", "Platformer"), ("Mario Kart 64", "Racing"), ("GoldenEye 007", "FPS"), ("Perfect Dark", "FPS"),
        ("Banjo-Kazooie", "Platformer"), ("Banjo-Tooie", "Platformer"), ("Donkey Kong 64", "Platformer"), ("Conker's Bad Fur Day", "Platformer"),
        ("Super Smash Bros.", "Fighting"), ("Star Fox 64", "Action"), ("F-Zero X", "Racing"), ("Diddy Kong Racing", "Racing"),
        ("Paper Mario", "RPG"), ("Mario Party", "Strategy"), ("Mario Party 2", "Strategy"), ("Mario Party 3", "Strategy"),
        ("Pokemon Stadium", "Strategy"), ("Pokemon Snap", "Adventure"), ("Yoshi's Story", "Platformer"), ("Kirby 64: The Crystal Shards", "Platformer"),
        ("Mario Tennis", "Sports"), ("Mario Golf", "Sports"), ("Wave Race 64", "Racing"), ("1080 Snowboarding", "Sports"),
    ],
    "SNES": [
        ("Super Mario World", "Platformer"), ("Super Mario Kart", "Racing"), ("Super Metroid", "Action"), ("The Legend of Zelda: A Link to the Past", "Adventure"),
        ("Donkey Kong Country", "Platformer"), ("Donkey Kong Country 2", "Platformer"), ("Super Mario World 2: Yoshi's Island", "Platformer"),
        ("Chrono Trigger", "RPG"), ("Final Fantasy VI", "RPG"), ("Secret of Mana", "RPG"), ("Super Mario RPG", "RPG"),
        ("Street Fighter II Turbo", "Fighting"), ("Super Star Wars", "Action"), ("Mega Man X", "Action"), ("Castlevania: Dracula X", "Action"),
        ("F-Zero", "Racing"), ("Kirby Super Star", "Platformer"), ("EarthBound", "RPG"), ("Contra III: The Alien Wars", "Action"),
    ],
    "NES": [
        ("Super Mario Bros.", "Platformer"), ("Super Mario Bros. 3", "Platformer"), ("The Legend of Zelda", "Adventure"), ("Zelda II: The Adventure of Link", "Adventure"),
        ("Metroid", "Action"), ("Mega Man 2", "Action"), ("Castlevania", "Action"), ("Contra", "Action"),
        ("Duck Hunt", "Action"), ("Kirby's Adventure", "Platformer"), ("Final Fantasy", "RPG"), ("Punch-Out!!", "Sports"),
        ("Excitebike", "Racing"), ("Bomberman", "Action"), ("Ninja Gaiden", "Action"),
    ],
    "GBC": [
        ("Pokemon Gold", "RPG"), ("Pokemon Silver", "RPG"), ("Pokemon Crystal", "RPG"), ("The Legend of Zelda: Oracle of Ages", "Adventure"),
        ("The Legend of Zelda: Oracle of Seasons", "Adventure"), ("The Legend of Zelda: Link's Awakening DX", "Adventure"),
        ("Super Mario Bros. Deluxe", "Platformer"), ("Wario Land 3", "Platformer"), ("Dragon Warrior Monsters", "RPG"),
    ],
    "GB": [
        ("Pokemon Red", "RPG"), ("Pokemon Blue", "RPG"), ("Pokemon Yellow", "RPG"), ("The Legend of Zelda: Link's Awakening", "Adventure"),
        ("Super Mario Land", "Platformer"), ("Super Mario Land 2: 6 Golden Coins", "Platformer"), ("Tetris", "Strategy"), ("Kirby's Dream Land", "Platformer"),
    ],
    "PS1": [
        ("Final Fantasy VII", "RPG"), ("Final Fantasy VIII", "RPG"), ("Final Fantasy IX", "RPG"), ("Metal Gear Solid", "Stealth"),
        ("Crash Bandicoot", "Platformer"), ("Crash Bandicoot 2: Cortex Strikes Back", "Platformer"), ("Spyro the Dragon", "Platformer"),
        ("Resident Evil 2", "Horror"), ("Resident Evil 3: Nemesis", "Horror"), ("Tekken 3", "Fighting"), ("Gran Turismo 2", "Racing"),
        ("Crash Team Racing", "Racing"), ("Castlevania: Symphony of the Night", "Action"), ("Tony Hawk's Pro Skater 2", "Sports"),
    ],
    "GCN": [
        ("Super Smash Bros. Melee", "Fighting"), ("The Legend of Zelda: The Wind Waker", "Adventure"), ("Metroid Prime", "FPS"),
        ("Super Mario Sunshine", "Platformer"), ("Mario Kart: Double Dash!!", "Racing"), ("Luigi's Mansion", "Adventure"),
        ("Resident Evil 4", "Horror"), ("Paper Mario: The Thousand-Year Door", "RPG"), ("Pikmin", "Strategy"), ("F-Zero GX", "Racing"),
    ],
}


def _static_games(plat: str) -> list:
    slug = PLATFORM_SLUGS.get(plat, "")
    out = []
    for name, genre in _STATIC_CATALOG.get(plat, []):
        cover = None
        try:
            cover = _artwork_from_libretro(name, plat)
        except Exception:
            cover = None
        out.append({
            "id": 100000 + (abs(hash(plat + name.lower())) % 800000),
            "name": name, "platform": plat, "platform_slug": slug,
            "genres": [genre], "cover": cover,
        })
    return out


def build_platform_catalog(platform: str) -> Sequence:
    """Catálogo de uma consola: Libretro (grande, com capas) quando há rede,
    SEMPRE com fallback estático garantido para nunca ficar vazio."""
    plat = platform.upper()
    if plat in _catalog_cache:
        return _catalog_cache[plat]

    system = _LIBRETRO_SYSTEMS.get(plat)
    games: list = []
    seen = set()

    if system:
        try:
            files = _libretro_index(system)
        except Exception:
            files = []
        best: dict = {}
        for f in files:
            if not f.lower().endswith(".png"):
                continue
            disp = _clean_rom_name(f)
            if not disp:
                continue
            key = disp.lower()
            score = _libretro_region_score(f)
            if key not in best or score > best[key][0]:
                best[key] = (score, disp, f)
        for key, (score, disp, fname) in best.items():
            games.append(_ListaDeJogos.compactar({
                "id": 100000 + (abs(hash(plat + key)) % 800000),
                "name": disp,
                "platform": plat,
                "genres": [_guess_genre(disp)],
                "cover": None,
            }, fname))
            seen.add(key)


    for g in _static_games(plat):
        if g["name"].lower() in seen:
            continue
        games.append(_ListaDeJogos.compactar(g))
        seen.add(g["name"].lower())

    games.sort(key=lambda g: g[0].lower())
    lista = _ListaDeJogos(games)

    if games:
        _catalog_cache[plat] = lista
    return lista



_CURATED_GAMES = [
    {"id": 712, "name": "Grand Theft Auto: Vice City Stories", "platform": "PSP", "genres": ["Open World", "Action"]},
    {"id": 720, "name": "God of War: Chains of Olympus", "platform": "PSP", "genres": ["Action"]},
    {"id": 730, "name": "Crisis Core: Final Fantasy VII", "platform": "PSP", "genres": ["RPG"]},
    {"id": 740, "name": "Metal Gear Solid: Peace Walker", "platform": "PSP", "genres": ["Stealth"]},
    {"id": 780, "name": "Persona 3 Portable", "platform": "PSP", "genres": ["RPG"]},
    {"id": 1001, "name": "Grand Theft Auto: San Andreas", "platform": "PS2", "genres": ["Open World"]},
    {"id": 1010, "name": "God of War", "platform": "PS2", "genres": ["Action"]},
    {"id": 1020, "name": "Shadow of the Colossus", "platform": "PS2", "genres": ["Adventure"]},
    {"id": 1031, "name": "Metal Gear Solid 3: Snake Eater", "platform": "PS2", "genres": ["Stealth"]},
    {"id": 1040, "name": "Kingdom Hearts", "platform": "PS2", "genres": ["RPG"]},
    {"id": 1070, "name": "Silent Hill 2", "platform": "PS2", "genres": ["Horror"]},
    {"id": 2001, "name": "Pokemon FireRed", "platform": "GBA", "genres": ["RPG"]},
    {"id": 2002, "name": "Pokemon Emerald", "platform": "GBA", "genres": ["RPG"]},
    {"id": 2010, "name": "The Legend of Zelda: The Minish Cap", "platform": "GBA", "genres": ["Adventure"]},
    {"id": 2020, "name": "Metroid Fusion", "platform": "GBA", "genres": ["Action"]},
    {"id": 3001, "name": "Pokemon Diamond", "platform": "NDS", "genres": ["RPG"]},
    {"id": 3002, "name": "Pokemon HeartGold", "platform": "NDS", "genres": ["RPG"]},
    {"id": 3020, "name": "Mario Kart DS", "platform": "NDS", "genres": ["Racing"]},
    {"id": 3030, "name": "New Super Mario Bros.", "platform": "NDS", "genres": ["Platformer"]},
    {"id": 4001, "name": "The Legend of Zelda: Ocarina of Time", "platform": "N64", "genres": ["Adventure"]},
    {"id": 4010, "name": "Super Mario 64", "platform": "N64", "genres": ["Platformer"]},
    {"id": 4020, "name": "Mario Kart 64", "platform": "N64", "genres": ["Racing"]},
    {"id": 4030, "name": "GoldenEye 007", "platform": "N64", "genres": ["FPS"]},
    {"id": 4040, "name": "Banjo-Kazooie", "platform": "N64", "genres": ["Platformer"]},
]
_curated_cache: list = []


def curated_games_with_covers() -> list:
    """Lista curada com capa resolvida (cache)."""
    global _curated_cache
    if _curated_cache:
        return _curated_cache
    out = []
    for g in _CURATED_GAMES:
        cover = None
        try:
            cover = _artwork_from_libretro(g["name"], g["platform"])
        except Exception:
            cover = None
        out.append({
            "id": g["id"], "name": g["name"], "platform": g["platform"],
            "platform_slug": PLATFORM_SLUGS.get(g["platform"], ""),
            "genres": g["genres"], "cover": cover,
        })
    _curated_cache = out
    return out



_all_catalog_cache = None
_all_catalog_lock = threading.Lock()


def build_all_catalog() -> Sequence:
    with _all_catalog_lock:
        return _build_all_catalog()


def _build_all_catalog() -> Sequence:
    """Junta os catálogos de todas as consolas num só (>2k jogos quando há rede).
    Faz pré-carregamento dos índices Libretro em paralelo para ser rápido, e
    nunca fica vazio (cada consola tem fallback estático)."""
    global _all_catalog_cache
    if _all_catalog_cache is not None:
        return _all_catalog_cache

    plats = list(_LIBRETRO_SYSTEMS.keys())


    try:
        from concurrent.futures import ThreadPoolExecutor
        systems = [_LIBRETRO_SYSTEMS[p] for p in plats]
        with ThreadPoolExecutor(max_workers=8) as ex:
            list(ex.map(_libretro_index, systems))
    except Exception:
        pass

    merged, seen = [], set()
    for p in plats:
        try:
            cat = build_platform_catalog(p)
            itens = cat._itens if isinstance(cat, _ListaDeJogos) \
                else [_ListaDeJogos.compactar(g) for g in cat]
        except Exception:
            itens = []
        for g in itens:
            key = (g[1], g[0].lower())
            if key in seen:
                continue
            seen.add(key)
            merged.append(g)

    merged.sort(key=lambda g: g[0].lower())
    lista = _ListaDeJogos(merged)
    if merged:
        _all_catalog_cache = lista
    return lista



_RAWG_PLATFORM_IDS = {
    "PSP":  [17],
    "PS2":  [15],
    "PS1":  [16],
    "GBA":  [24],
    "NDS":  [77],
    "N64":  [83],
    "SNES": [79],
    "NES":  [49],
    "GCN":  [105],
    "GBC":  [43],
    "GB":   [26],
}

_MOBYGAMES_PLATFORMS = {
    "PSP":  "psp",
    "PS2":  "ps2",
    "PS1":  "psx",
    "GBA":  "gba",
    "NDS":  "ds",
    "N64":  "n64",
    "SNES": "snes",
    "NES":  "nes",
    "GCN":  "gcn",
    "GBC":  "gbc",
    "GB":   "gameboy",
}

_ROMSPEDIA_SLUGS = {
    "PSP":  "playstation-portable",
    "PS2":  "playstation-2",
    "PS1":  "playstation",
    "GBA":  "gameboy-advance",
    "NDS":  "nintendo-ds",
    "N64":  "nintendo-64",
    "SNES": "super-nintendo",
    "NES":  "nintendo",
    "GCN":  "gamecube",
    "GBC":  "gameboy-color",
    "GB":   "gameboy",
}

_ART_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "en-US,en;q=0.9",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
}


def _art_get(url: str, *, params=None, json_mode=False, timeout=8):
    """Wrapper de GET com headers e timeout padronizados. Devolve None em falha."""
    try:
        r = http_requests.get(url, params=params, headers=_ART_HEADERS,
                              timeout=timeout, allow_redirects=True)
        if not r.ok:
            return None
        return r.json() if json_mode else r.text
    except Exception:
        return None


def _artwork_from_rawg(name: str, platform: str) -> str | None:
    """Pesquisa na API pública do RAWG (sem key) e devolve a URL da capa."""
    pids = _RAWG_PLATFORM_IDS.get(platform.upper(), [])
    params: dict = {"search": name, "page_size": 5, "search_exact": "false"}
    if pids:
        params["platforms"] = ",".join(str(p) for p in pids)

    data = _art_get("https://api.rawg.io/api/games", params=params, json_mode=True)
    if not data:

        return None

    results = data.get("results", [])
    if not results:

        params.pop("platforms", None)
        data2 = _art_get("https://api.rawg.io/api/games", params=params, json_mode=True)
        results = (data2 or {}).get("results", [])

    for g in results:
        img = g.get("background_image")
        if img and img.startswith("http"):
            return img
    return None


def _artwork_from_mobygames(name: str, platform: str) -> str | None:
    """Scraping da página de pesquisa do MobyGames."""
    plat_slug = _MOBYGAMES_PLATFORMS.get(platform.upper(), "")
    search_url = "https://www.mobygames.com/search/"
    params = {"q": name, "type": "game"}
    if plat_slug:
        params["platform"] = plat_slug

    html = _art_get(search_url, params=params)
    if not html:
        return None

    import re

    imgs = re.findall(
        r'<img[^>]+src="(https://[^"]*mobygames[^"]*(?:thumbnail|small|cover)[^"]*\.(?:jpg|jpeg|png|webp))"',
        html, re.IGNORECASE
    )
    if imgs:

        return re.sub(r'/thumbnail/', '/large/', imgs[0])


    og = re.findall(r'<meta[^>]+property="og:image"[^>]+content="([^"]+)"', html)
    return og[0] if og else None


def _artwork_from_romspedia(name: str, platform: str) -> str | None:
    """Scraping da página do jogo no Romspedia (og:image)."""
    plat_slug = _ROMSPEDIA_SLUGS.get(platform.upper(), "")
    if not plat_slug:
        return None

    import re

    name_slug = re.sub(r"[^a-z0-9\-]", "",
                       re.sub(r"\s+", "-", name.lower().strip()))
    url = f"https://www.romspedia.com/{plat_slug}/{name_slug}/"
    html = _art_get(url)
    if not html:

        html = _art_get(
            "https://www.romspedia.com/",
            params={"s": name}
        )
    if not html:
        return None

    og = re.findall(r'<meta[^>]+property="og:image"[^>]+content="([^"]+)"', html)
    if og:
        return og[0]


    imgs = re.findall(
        r'<img[^>]+(?:class="[^"]*wp-post-image[^"]*"|class="[^"]*cover[^"]*")[^>]+src="([^"]+)"',
        html, re.IGNORECASE
    )
    return imgs[0] if imgs else None


def _artwork_from_wikipedia(name: str, platform: str) -> str | None:
    """Pesquisa na Wikipedia e devolve og:image da primeira página de resultado."""

    search_data = _art_get(
        "https://en.wikipedia.org/w/api.php",
        params={
            "action": "query", "list": "search",
            "srsearch": f"{name} video game",
            "srlimit": 2, "format": "json",
        },
        json_mode=True
    )
    if not search_data:
        return None

    results = search_data.get("query", {}).get("search", [])
    for hit in results:
        title = hit.get("title", "")

        page_data = _art_get(
            "https://en.wikipedia.org/w/api.php",
            params={
                "action": "query", "titles": title,
                "prop": "pageimages", "pithumbsize": 400,
                "format": "json",
            },
            json_mode=True
        )
        if not page_data:
            continue
        pages = page_data.get("query", {}).get("pages", {})
        for p in pages.values():
            thumb = p.get("thumbnail", {}).get("source")
            if thumb:
                return thumb
    return None


def _fetch_artwork(name: str, platform: str) -> str | None:
    """
    Tenta obter a URL da capa do jogo por múltiplas fontes.
    Devolve a primeira URL válida encontrada, ou None.
    Resultado fica em cache de sessão.
    """
    key = f"{name.lower()}|{platform.lower()}"
    encontrado, cached = _artwork_cache_get(key)
    if encontrado:
        return cached

    url: str | None = None


    try:
        url = _artwork_from_libretro(name, platform)
    except Exception as exc:
        logger.debug(f"[artwork] Libretro falhou para '{name}': {exc}")


    if not url and not _DEPS_OK:
        _artwork_cache_put(key, None)
        _artwork_cache_save_soon()
        return None


    if not url:
        try:
            url = _artwork_from_rawg(name, platform)
        except Exception as exc:
            logger.debug(f"[artwork] RAWG falhou para '{name}': {exc}")


    if not url:
        try:
            url = _artwork_from_mobygames(name, platform)
        except Exception as exc:
            logger.debug(f"[artwork] MobyGames falhou para '{name}': {exc}")


    if not url:
        try:
            url = _artwork_from_romspedia(name, platform)
        except Exception as exc:
            logger.debug(f"[artwork] Romspedia falhou para '{name}': {exc}")


    if not url:
        try:
            url = _artwork_from_wikipedia(name, platform)
        except Exception as exc:
            logger.debug(f"[artwork] Wikipedia falhou para '{name}': {exc}")

    _artwork_cache_put(key, url)
    _artwork_cache_save_soon()
    if url:
        logger.info(f"[artwork] '{name}' ({platform}) → {url[:80]}")
    else:
        logger.debug(f"[artwork] Sem capa encontrada para '{name}' ({platform})")
    return url




_featured_cache = None
_featured_lock = threading.Lock()


def build_featured() -> dict:
    """Prateleiras da entrada da loja, construídas uma única vez.

    As capas passam pela cache persistente das artes: sem isso, cada abertura
    da loja voltava a cruzar 200 títulos contra o índice do Libretro, o que
    demorava segundos e não deixava a página pintar.
    """
    global _featured_cache
    if _featured_cache is not None:
        return _featured_cache

    # O lock cobre a construção inteira: se o arranque e a primeira visita
    # coincidirem, só uma delas faz o trabalho e a outra espera pelo resultado.
    with _featured_lock:
        if _featured_cache is not None:
            return _featured_cache
        return _build_featured_locked()


def _build_featured_locked() -> dict:
    global _featured_cache
    destaques, por_consola = [], []
    for plat, jogos in _STATIC_CATALOG.items():
        linha = []
        slug = PLATFORM_SLUGS.get(plat, "")
        for nome, genero in jogos:
            chave = f"{nome.lower()}|{plat.lower()}"
            encontrado, cover = _artwork_cache_get(chave)
            if not encontrado:
                # O cliente resolve por lote só as capas visíveis. A primeira
                # abertura não espera pelos índices de todas as consolas.
                cover = None
            linha.append({
                "id": 100000 + (abs(hash(plat + nome.lower())) % 800000),
                "name": nome, "platform": plat, "platform_slug": slug,
                "genres": [genero], "cover": cover,
            })
        if linha:
            por_consola.append({"platform": plat,
                                "name": _PLATFORM_NAMES.get(plat, plat),
                                "games": linha})
            destaques.extend(linha[:3])

    _featured_cache = {"ok": True, "shelves": por_consola, "featured": destaques}
    return _featured_cache


_art_pool = ThreadPoolExecutor(max_workers=4, thread_name_prefix="gb-capas")


def _pagina_catalogo(jogos, q, genero, ordem, offset, limite):
    """Conta e filtra a coleção inteira sem expandir imagens fora da página."""
    compacta = isinstance(jogos, _ListaDeJogos)
    itens = jogos._itens if compacta else jogos
    def nome(j):
        return j[0] if compacta else j["name"]
    def categorias(j):
        return (j[2],) if compacta else (j.get("genres") or ["Other"])
    if q:
        busca = _norm_rom_name(q) or q
        itens = [j for j in itens if q in nome(j).lower() or busca in _norm_rom_name(nome(j))]
    contagem = Counter(g for j in itens for g in categorias(j))
    if genero and genero != "all":
        itens = [j for j in itens if genero in categorias(j)]
    if ordem == "za":
        itens = itens[::-1]
    pagina = itens[offset:offset + limite]
    if compacta:
        pagina = [_ListaDeJogos._abrir(j) for j in pagina]
    return pagina, len(itens), dict(contagem)


def register_gamebase_routes(app):
    from flask import request, jsonify, Response

    @app.route("/roms")
    @app.route("/gamebase")
    def gamebase_store_page():
        # A loja GameBase já mostra as consolas como secção própria, por isso
        # /roms abre directamente a loja — tal como acontece na loja principal,
        # que também não tem um ecrã de escolha antes.
        from gamebase_games import GAMEBASE_GAMES_HTML
        return Response(GAMEBASE_GAMES_HTML, content_type="text/html; charset=utf-8")

    @app.route("/gamebase/games")
    def gamebase_games_page():
        from gamebase_games import GAMEBASE_GAMES_HTML
        return Response(GAMEBASE_GAMES_HTML, content_type="text/html; charset=utf-8")

    @app.route("/gamebase/details")
    def gamebase_details_page():
        from gamebase_details import GAMEBASE_DETAILS_HTML
        return Response(GAMEBASE_DETAILS_HTML, content_type="text/html; charset=utf-8")

    # A ficha do jogo (resumo, ano, produtora…) para a página de detalhes.
    import gamebase_ficha
    gamebase_ficha.registar_rotas(app)


    @app.route("/api/gamebase/save-dir", methods=["GET"])
    def api_gamebase_get_save_dir():
        return jsonify({
            "save_dir": get_current_save_dir(),
            "default":  os.path.join(_default_downloads_dir(), "SubLudus", "GameBase"),
            "platform": platform.system(),
        })


    @app.route("/api/gamebase/save-dir", methods=["POST"])
    def api_gamebase_set_save_dir():
        data = request.get_json(silent=True) or {}
        path = data.get("save_dir", "").strip()
        if not path:
            return jsonify({"ok": False, "error": "Missing 'save_dir' field."}), 400
        result = set_save_dir(path, persist=True)
        status_code = 200 if result["ok"] else 400
        return jsonify(result), status_code


    @app.route("/api/gamebase/browse-folder", methods=["POST"])
    def api_gamebase_browse_folder():
        result = {"path": None, "cancelled": False, "error": None}

        if platform.system() == "Linux":
            # O pacote de Linux não leva o tkinter: usa-se a janela do sistema.
            from emulador_preparar import janela_em_linux
            chosen = janela_em_linux("Choose the destination folder for GameBase", pasta=True)
            if chosen is not None:
                return jsonify({"ok": True, "path": chosen[0]} if chosen
                               else {"ok": True, "cancelled": True})

        def _open_dialog():
            try:
                import tkinter as tk
                from tkinter import filedialog
                root = tk.Tk()
                root.withdraw()
                root.attributes("-topmost", True)

                initial = get_current_save_dir() or _default_downloads_dir()
                path = filedialog.askdirectory(
                    title="Choose the destination folder for GameBase",
                    initialdir=initial if os.path.isdir(initial) else _default_downloads_dir(),
                )
                root.destroy()
                if path:
                    result["path"] = os.path.normpath(path)
                else:
                    result["cancelled"] = True
            except Exception as e:
                result["error"] = str(e)

        t = threading.Thread(target=_open_dialog, daemon=True)
        t.start()
        t.join(timeout=120)

        if result["error"]:
            return jsonify({"ok": False, "error": result["error"]}), 500
        if result["cancelled"]:
            return jsonify({"ok": True, "cancelled": True})
        return jsonify({"ok": True, "path": result["path"]})


    @app.route("/api/gamebase/download", methods=["POST"])
    def api_gamebase_download():
        data      = request.get_json(silent=True) or {}
        game_name = str(data.get("game_name") or "").strip()
        speed     = "slow" if data.get("speed") == "slow" else "fast"

        if not game_name:
            return jsonify({"status": "error", "error": "game_name missing"}), 400

        # O platform_slug que o cliente manda é ignorado: a pasta no site sai
        # sempre da consola, pela tabela do servidor.
        result = start_romspedia_download(
            game_name=game_name,
            platform=str(data.get("platform") or "PSP"),
            speed=speed,
            save_dir=data.get("save_dir") or None,
        )
        return jsonify(result), (400 if result.get("status") == "error" else 200)


    @app.route("/api/gamebase/downloads")
    def api_gamebase_downloads():
        return jsonify({"ok": True, "downloads": list_downloads()})

    @app.route("/api/gamebase/status")
    def api_gamebase_status():
        gid = request.args.get("gid", "")
        return jsonify(get_download_status(gid))




    @app.route("/api/gamebase/games")
    def api_gamebase_games():
        platform = request.args.get("platform", "").strip().upper()
        q        = request.args.get("q", "").strip().lower()
        try:
            limit = int(request.args.get("limit", 200))
        except Exception:
            limit = 200
        try:
            offset = int(request.args.get("offset", 0))
        except Exception:
            offset = 0
        limit  = max(1, min(limit, 600))
        offset = max(0, offset)

        if not platform or platform == "ALL":
            games = build_all_catalog()
            if not games:
                games = curated_games_with_covers()
        else:
            games = build_platform_catalog(platform)

        page, total, genres = _pagina_catalogo(
            games, q, request.args.get("genre"), request.args.get("order"), offset, limit)
        return jsonify({
            "games":    page,
            "genres":   genres,
            "total":    total,
            "offset":   offset,
            "limit":    limit,
            "platform": platform or "ALL",
        })


    @app.route("/api/gamebase/platforms")
    def api_gamebase_platforms():
        return jsonify([
            {"id": "PSP",  "name": "PlayStation Portable"},
            {"id": "PS2",  "name": "PlayStation 2"},
            {"id": "PS1",  "name": "PlayStation"},
            {"id": "GBA",  "name": "Game Boy Advance"},
            {"id": "GBC",  "name": "Game Boy Color"},
            {"id": "GB",   "name": "Game Boy"},
            {"id": "NDS",  "name": "Nintendo DS"},
            {"id": "N64",  "name": "Nintendo 64"},
            {"id": "SNES", "name": "Super Nintendo"},
            {"id": "NES",  "name": "Nintendo Entertainment System"},
            {"id": "GCN",  "name": "GameCube"},
        ])


    @app.route("/api/gamebase/artwork")
    def api_gamebase_artwork():
        name     = request.args.get("name",     "").strip()
        platform = request.args.get("platform", "").strip()
        if not name:
            return jsonify({"url": None}), 400
        url = _fetch_artwork(name, platform)
        return jsonify({"url": url})


    @app.route("/api/gamebase/downloaded")
    def api_gamebase_downloaded():
        """Nomes do GameBase já guardadas na pasta de destino, normalizados para a
        loja poder marcar os cartões com «Guardado»."""
        raiz = get_current_save_dir()
        import emulador
        jogos = [{"id": j["id"], "name": j["name"], "platform": j["system"],
                  "size": j["size"], "mode": j["mode"]}
                 for j in emulador.listar_jogos(raiz)]
        nomes = {_norm_rom_name(j["name"]) for j in jogos}
        return jsonify(ok=True, dir=raiz, games=jogos, names=sorted(nomes))


    @app.route("/api/gamebase/featured")
    def api_gamebase_featured():
        """Jogos em destaque por consola — a lista curada, que é o que faz
        sentido mostrar de entrada. O catálogo completo está ordenado por nome
        e começava em títulos obscuros, o que dava uma péssima primeira
        impressão da loja."""
        return jsonify(build_featured())


    @app.route("/api/gamebase/artwork-batch", methods=["POST"])
    def api_gamebase_artwork_batch():
        """Resolve várias capas de uma vez.

        A loja pedia uma capa por cartão, o que dava dezenas de pedidos em fila
        — cada um capaz de consultar cinco fontes externas. Aqui devolvemos de
        imediato tudo o que já está em cache e resolvemos o resto em paralelo,
        com um tempo-limite para a página nunca ficar à espera.
        """
        body  = request.get_json(silent=True) or {}
        itens = body.get("items") or []
        if not isinstance(itens, list):
            return jsonify({"ok": False, "error": "items must be a list."}), 400

        pedidos, art, pendentes = [], {}, []
        vistos = set()
        for it in itens[:200]:
            if isinstance(it, dict):
                nome = str(it.get("name") or "").strip()
                plat = str(it.get("platform") or "").strip()
            else:
                nome, plat = str(it or "").strip(), ""
            if not nome:
                continue
            chave = f"{nome.lower()}|{plat.lower()}"
            if chave in vistos:
                continue
            vistos.add(chave)
            encontrado, url = _artwork_cache_get(chave)
            if encontrado:
                art[chave] = url
            else:
                pedidos.append((chave, nome, plat))

        if pedidos:
            prazo = time.time() + 12          # orçamento total do pedido
            futuros = {}
            try:
                futuros = {_art_pool.submit(_fetch_artwork, n, p): c for c, n, p in pedidos[:60]}
                for fut in as_completed(futuros, timeout=max(1, prazo - time.time())):
                    chave = futuros[fut]
                    try:
                        art[chave] = fut.result()
                    except Exception:
                        art[chave] = None
            except Exception:
                # Tempo esgotado: o que faltar fica para o próximo pedido.
                for fut in futuros:
                    fut.cancel()
            for chave, _n, _p in pedidos:
                if chave not in art:
                    pendentes.append(chave)

        return jsonify({"ok": True, "art": art, "pending": pendentes})

    logger.info("[GAMEBASE] Rotas registadas com sucesso.")
