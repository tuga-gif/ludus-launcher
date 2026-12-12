# -*- coding: utf-8 -*-
"""
Plugins da comunidade.

Um plugin é uma pasta com um ``manifest.json`` e uma página (HTML, JS, CSS,
imagens). Fica em ``~/.subludus/plugins/<id>/`` e só altera o Ludus deste PC.
O utilizador instala-o a partir do GitHub, ativa-o, desativa-o e apaga-o
quando quiser; em modo de desenvolvimento pode carregá-lo de uma pasta local.

Isolamento:
  * a página do plugin corre num iframe com ``sandbox="allow-scripts"`` e com
    a mesma regra na CSP dos seus ficheiros: origem opaca, sem acesso à janela
    da app, ao token da API local, à sessão nem ao IPC do Electron;
  * ``connect-src 'none'``: o plugin não faz pedidos de rede, a não ser aos
    sites públicos que declara em ``network`` (permissão ``network``), que o
    utilizador vê antes de o ligar. Com o Ludus só fala por ``postMessage``, e
    cada pedido é verificado contra as permissões do manifest na página que o
    aloja e outra vez aqui no servidor;
  * os painéis noutras páginas (Loja, Modo TV...) são iframes iguais: não
    veem a página à volta;
  * o CSS da permissão ``style`` é filtrado (sem ``url()`` para fora, sem
    ``@import``, sem ``<`` nem escapes) e nunca entra na página /plugins, para
    haver sempre maneira de desativar ou apagar um plugin.
"""

import io
import json
import os
import re
import shutil
import stat
import tempfile
import threading
import urllib.parse
import zipfile

API = 1

PERMISSOES = {
    "library:read": "See your game list (names and hours played)",
    "playing:read": "See which game you are playing right now",
    "storage": "Save its own data on this PC",
    "notifications": "Show notifications",
    "open-pages": "Open Ludus pages (library, store, TV mode, a game's page)",
    "style": "Change how Ludus looks (CSS)",
    "network": "Connect to the internet sites it lists",
}

MAX_SITES = 5
# Só nomes públicos: com ponto, terminados em letras (nada de IPs) e fora dos
# domínios reservados a redes locais. Sem porta, esquema nem asterisco.
_SITE = re.compile(r"^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$")
_SUFIXOS_LOCAIS = (".localhost", ".local", ".internal", ".intranet", ".lan", ".home",
                   ".home.arpa", ".corp", ".test", ".invalid", ".example", ".onion")

# Páginas da app onde um plugin pode pôr um painel: chave -> (caminho, nome).
# O painel é um iframe com a mesma sandbox da página do plugin; não vê nada
# da página à volta, só recebe o contexto que a ponte lhe dá.
PAGINAS_DE_PAINEL = {
    "library": ("/biblioteca", "Library"),
    "store": ("/catalogue", "Store"),
    "tv": ("/tv", "TV mode"),
    "game": ("/details", "Game page"),
}
MAX_PAINEIS = 4

ORIGENS_DA_APP = ("http://127.0.0.1:5000", "http://localhost:5000")
PREFIXO_FICHEIROS = "/plugin-files/"

# Páginas onde o CSS dos plugins nunca entra: a de gerir plugins (para se
# poder sempre desligar um plugin que estrague o aspeto), as de entrar na
# conta e o HUD por cima dos jogos.
_SEM_ESTILO = {"/plugins", "/login", "/register", "/reset-password",
               "/email-confirmado", "/hud"}

_TIPOS = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".txt": "text/plain; charset=utf-8",
    ".md": "text/plain; charset=utf-8",
}

MAX_ZIP = 5 * 1024 * 1024
MAX_DESCOMPRIMIDO = 20 * 1024 * 1024
MAX_FICHEIROS = 200
MAX_MANIFEST = 16 * 1024
MAX_DADOS = 256 * 1024
MAX_CSS = 64 * 1024
MAX_JOGOS = 5000

ANFITRIOES_DE_DOWNLOAD = {
    "github.com", "codeload.github.com", "raw.githubusercontent.com",
    "objects.githubusercontent.com", "release-assets.githubusercontent.com",
}

_ID = re.compile(r"^[a-z0-9][a-z0-9-]{1,39}$")
_PARTE_INVALIDA = re.compile(
    r'[<>:"|?*\x00-\x1f]|[. ]$|^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$', re.IGNORECASE)
_VERSAO = re.compile(r"^\d{1,5}\.\d{1,5}\.\d{1,5}(?:[-+][0-9A-Za-z.-]{1,40})?$")
_NOME_GITHUB = re.compile(r"^[A-Za-z0-9_.-]{1,100}$")
_REDIRECCOES = (301, 302, 303, 307, 308)


class ErroDePlugin(Exception):
    """Erro com uma mensagem que pode ser mostrada ao utilizador."""


# ── Regras puras ─────────────────────────────────────────────────────────

def relativo_seguro(caminho):
    """Caminho relativo normalizado com "/", ou None se sair da pasta, for
    absoluto, passar por ficheiros ocultos ou usar nomes que o Windows não
    aceita (CON, NUL, "a.", caracteres reservados)."""
    caminho = str(caminho or "").replace("\\", "/")
    if not caminho or caminho.startswith("/") or re.match(r"^[A-Za-z]:", caminho):
        return None
    partes = [p for p in caminho.split("/") if p not in ("", ".")]
    if not partes or len(caminho) > 240:
        return None
    if any(p == ".." or p.startswith(".") or _PARTE_INVALIDA.search(p) for p in partes):
        return None
    return "/".join(partes)


def _dentro(base, relativo):
    """Caminho absoluto de `relativo` dentro de `base`, já sem ligações
    simbólicas; None se, resolvido, ficar fora de `base`."""
    rel = relativo_seguro(relativo)
    if not rel:
        return None
    raiz = os.path.realpath(base)
    alvo = os.path.realpath(os.path.join(raiz, *rel.split("/")))
    try:
        if os.path.commonpath([raiz, alvo]) != raiz:
            return None
    except ValueError:
        return None
    return alvo


def _texto(valor, maximo):
    return isinstance(valor, str) and 0 < len(valor.strip()) <= maximo


def validar_manifest(m):
    """Lista de erros do manifest (vazia quando está bom)."""
    if not isinstance(m, dict):
        return ["manifest.json must be a JSON object"]
    erros = []
    if not isinstance(m.get("id"), str) or not _ID.match(m["id"]):
        erros.append("id: 2-40 characters, lowercase letters, digits and '-'")
    if not _texto(m.get("name"), 60):
        erros.append("name: required, up to 60 characters")
    if not isinstance(m.get("version"), str) or not _VERSAO.match(m["version"]):
        erros.append("version: use x.y.z (for example 1.0.0)")
    if "author" in m and not _texto(m.get("author"), 60):
        erros.append("author: up to 60 characters")
    if "description" in m and not (isinstance(m.get("description"), str)
                                   and len(m["description"]) <= 300):
        erros.append("description: up to 300 characters")

    if "entry" in m or not (m.get("panels") or m.get("style")):
        entrada = relativo_seguro(m.get("entry"))
        if not entrada or not entrada.lower().endswith(".html"):
            erros.append("entry: a relative path to an .html file")
    erros.extend(_erros_dos_paineis(m.get("panels")))

    permissoes = m.get("permissions", [])
    if not isinstance(permissoes, list) or not all(isinstance(p, str) for p in permissoes):
        erros.append("permissions: a list of strings")
        permissoes = []
    desconhecidas = [p for p in permissoes if p not in PERMISSOES]
    if desconhecidas:
        erros.append("unknown permissions: " + ", ".join(sorted(set(desconhecidas)))[:200])
    if len(set(permissoes)) != len(permissoes):
        erros.append("permissions: repeated entries")

    if "style" in m:
        estilo = relativo_seguro(m.get("style"))
        if not estilo or not estilo.lower().endswith(".css"):
            erros.append("style: a relative path to a .css file")
        if "style" not in permissoes:
            erros.append("style: needs the 'style' permission")

    if "network" in m or "network" in permissoes:
        erros.extend(_erros_dos_sites(m.get("network"), "network" in permissoes))

    versao_api = m.get("ludus", API)
    if not isinstance(versao_api, int) or isinstance(versao_api, bool) or versao_api < 1:
        erros.append("ludus: the plugin API version, a whole number")
    elif versao_api > API:
        erros.append(f"needs plugin API {versao_api}; this Ludus has {API}. Update Ludus.")
    return erros


def site_publico(nome):
    """True se `nome` é um nome de site público que um plugin pode usar."""
    if not isinstance(nome, str) or nome != nome.strip().lower():
        return False
    return bool(_SITE.match(nome)) and not ("." + nome).endswith(_SUFIXOS_LOCAIS)


def _erros_dos_sites(sites, tem_permissao):
    if not tem_permissao:
        return ["network: needs the 'network' permission"]
    if not isinstance(sites, list) or not 1 <= len(sites) <= MAX_SITES:
        return [f"network: a list of 1 to {MAX_SITES} sites, like \"api.example.org\""]
    erros = [f"network: '{str(s)[:60]}' is not a public site name (no https://, port, IP or *)"
             for s in sites if not site_publico(s)]
    if len(set(map(str, sites))) != len(sites):
        erros.append("network: repeated sites")
    return erros


def sites_do_manifest(m):
    if "network" not in (m.get("permissions") or []):
        return []
    return [s for s in (m.get("network") or []) if site_publico(s)]


def _erros_dos_paineis(paineis):
    if paineis is None:
        return []
    if not isinstance(paineis, list) or len(paineis) > MAX_PAINEIS:
        return [f"panels: a list with up to {MAX_PAINEIS} panels"]
    erros, vistas = [], set()
    for i, p in enumerate(paineis):
        if not isinstance(p, dict):
            erros.append(f"panels[{i}]: must be an object")
            continue
        pagina = p.get("page")
        if pagina not in PAGINAS_DE_PAINEL:
            erros.append(f"panels[{i}].page: one of " + ", ".join(sorted(PAGINAS_DE_PAINEL)))
        elif pagina in vistas:
            erros.append(f"panels[{i}].page: only one panel per page")
        vistas.add(pagina)
        entrada = relativo_seguro(p.get("entry"))
        if not entrada or not entrada.lower().endswith(".html"):
            erros.append(f"panels[{i}].entry: a relative path to an .html file")
        altura = p.get("height", 200)
        if not isinstance(altura, int) or isinstance(altura, bool) or not 60 <= altura <= 600:
            erros.append(f"panels[{i}].height: a number from 60 to 600")
    return erros


def paineis_do_manifest(m):
    """Os painéis já validados, com os valores por omissão."""
    return [{"page": p["page"], "entry": relativo_seguro(p["entry"]),
             "height": p.get("height", 200)} for p in (m.get("panels") or [])]


def pagina_de_painel(caminho):
    """A chave da página (library, store...) se `caminho` aceita painéis."""
    caminho = (caminho or "/").rstrip("/") or "/"
    if caminho.endswith(".html"):
        caminho = caminho[:-5]
    for chave, (rota, _nome) in PAGINAS_DE_PAINEL.items():
        if caminho == rota:
            return chave
    return None


def politica_com_paineis(politica):
    """A CSP da página com os ficheiros dos plugins acrescentados ao frame-src
    (as outras origens que lá estavam continuam)."""
    extra = " ".join(o + PREFIXO_FICHEIROS for o in ORIGENS_DA_APP)
    diretivas, tinha = [], False
    for d in (politica or "").split(";"):
        d = d.strip()
        if not d:
            continue
        if d.lower().startswith("frame-src"):
            fontes = d.split()[1:]
            fontes = [f for f in fontes if f != "'none'"]
            d = "frame-src " + " ".join(fontes + [extra])
            tinha = True
        diretivas.append(d)
    if not tinha:
        diretivas.append("frame-src " + extra)
    return "; ".join(diretivas)


def ler_manifest(pasta):
    """(manifest, erros) da pasta de um plugin."""
    ficheiro = os.path.join(pasta, "manifest.json")
    if not os.path.isfile(ficheiro):
        return None, ["manifest.json is missing"]
    if os.path.getsize(ficheiro) > MAX_MANIFEST:
        return None, ["manifest.json is too big"]
    try:
        with open(ficheiro, encoding="utf-8-sig") as f:
            manifest = json.load(f)
    except (OSError, ValueError):
        return None, ["manifest.json is not valid JSON"]
    erros = validar_manifest(manifest)
    if erros:
        return manifest if isinstance(manifest, dict) else None, erros
    ficheiros = [(c, manifest[c]) for c in ("entry", "style") if c in manifest]
    ficheiros += [(f"panels ({p['page']})", p["entry"]) for p in paineis_do_manifest(manifest)]
    for chave, relativo in ficheiros:
        alvo = _dentro(pasta, relativo)
        if not alvo or not os.path.isfile(alvo):
            erros.append(f"{chave}: file not found ({relativo})")
    return manifest, erros


def sanitizar_css(texto):
    """(css, None) se o CSS for aceite, ou (None, motivo).

    O CSS vai para dentro das páginas da app, por isso fecha-se tudo o que o
    tiraria do <style> ou o poria a falar com a rede: '<', escapes com '\\'
    (que escrevem 'url' sem as letras), @import e url() que não seja data:.
    """
    if not isinstance(texto, str):
        return None, "not text"
    if len(texto.encode("utf-8")) > MAX_CSS:
        return None, "bigger than 64 KB"
    css = re.sub(r"/\*.*?\*/", "", texto, flags=re.S)
    if "<" in css or "\\" in css:
        return None, "'<' and '\\' are not allowed"
    baixo = css.lower()
    for proibido in ("@import", "expression(", "javascript:", "-moz-binding",
                     "behavior:", "image-set(", "cross-fade(", "element(", "src("):
        if proibido in baixo:
            return None, f"'{proibido}' is not allowed"
    for m in re.finditer(r"url\(", baixo):
        resto = baixo[m.end():].lstrip(" \t\r\n'\"")
        if not (resto.startswith("data:image/") or resto.startswith("data:font/")):
            return None, "url() can only use data:image/ or data:font/"
    return css.strip(), None


def pagina_aceita_estilo(caminho):
    caminho = (caminho or "/").rstrip("/") or "/"
    if caminho.endswith(".html"):
        caminho = caminho[:-5]
    return caminho not in _SEM_ESTILO and not caminho.startswith(PREFIXO_FICHEIROS.rstrip("/"))


def normalizar_url(url):
    """Endereço do .zip a descarregar, a partir do que o utilizador colou.

    Aceita o endereço de um repositório (github.com/dono/repo, com ou sem
    /tree/<ramo>) ou um .zip das releases/archive do GitHub."""
    try:
        partes = urllib.parse.urlsplit(str(url or "").strip())
    except ValueError:
        raise ErroDePlugin("That is not a valid link.")
    if partes.scheme != "https" or partes.username or partes.password or partes.port:
        raise ErroDePlugin("Use an https:// link from GitHub.")
    anfitriao = (partes.hostname or "").lower()
    if anfitriao not in ANFITRIOES_DE_DOWNLOAD:
        raise ErroDePlugin("Only GitHub links are accepted.")
    caminho = [urllib.parse.unquote(p) for p in partes.path.split("/") if p]
    if anfitriao != "github.com":
        if not partes.path.lower().endswith(".zip") and anfitriao != "codeload.github.com":
            raise ErroDePlugin("The link must point to a .zip file.")
        return urllib.parse.urlunsplit(("https", anfitriao, partes.path, partes.query, ""))

    if len(caminho) < 2:
        raise ErroDePlugin("Paste the link of the plugin's GitHub repository.")
    dono, repo = caminho[0], caminho[1]
    if repo.endswith(".git"):
        repo = repo[:-4]
    if not _NOME_GITHUB.match(dono) or not _NOME_GITHUB.match(repo):
        raise ErroDePlugin("That GitHub link is not valid.")
    base = f"https://codeload.github.com/{dono}/{repo}/zip/"
    if len(caminho) == 2:
        return base + "HEAD"
    if caminho[2] == "tree" and len(caminho) >= 4:
        return base + urllib.parse.quote("/".join(caminho[3:]), safe="/")
    if caminho[2] in ("releases", "archive") and partes.path.lower().endswith(".zip"):
        return urllib.parse.urlunsplit(("https", anfitriao, partes.path, "", ""))
    raise ErroDePlugin("Paste the repository link or a .zip from its releases.")


def _destino_permitido(url):
    partes = urllib.parse.urlsplit(url)
    return (partes.scheme == "https" and not partes.username and not partes.port
            and (partes.hostname or "").lower() in ANFITRIOES_DE_DOWNLOAD)


def politica_do_plugin(origem, pid, sites=()):
    """CSP dos ficheiros de um plugin. `sites` são os sites aprovados da
    permissão 'network': só esses entram em connect-src (e nas imagens)."""
    base = origem.rstrip("/") + PREFIXO_FICHEIROS + pid + "/"
    sites = [s for s in sites if site_publico(s)]
    ligacoes = " ".join(f"https://{s} wss://{s}" for s in sites) or "'none'"
    imagens = "".join(f" https://{s}" for s in sites)
    return "; ".join([
        "sandbox allow-scripts",
        "default-src 'none'",
        f"script-src {base} 'unsafe-inline'",
        f"style-src {base} 'unsafe-inline'",
        f"img-src {base} data: blob:{imagens}",
        f"font-src {base} data:",
        f"media-src {base} data: blob:",
        f"connect-src {ligacoes}",
        "frame-src 'none'",
        "worker-src 'none'",
        "object-src 'none'",
        "form-action 'none'",
        "base-uri 'none'",
        "frame-ancestors " + " ".join(ORIGENS_DA_APP),
    ])


def politica_da_pagina(politica_base):
    """A CSP normal da app, com frame-src só para os ficheiros dos plugins."""
    diretivas = [d.strip() for d in (politica_base or "").split(";")
                 if d.strip() and not d.strip().lower().startswith("frame-src")]
    diretivas.append("frame-src " + " ".join(o + PREFIXO_FICHEIROS for o in ORIGENS_DA_APP))
    return "; ".join(diretivas)


# ── Gestor ───────────────────────────────────────────────────────────────

class Plugins:
    def __init__(self, pasta, ler_biblioteca=None, sessao=None, ler_jogo_atual=None):
        self.pasta = pasta
        self.ler_biblioteca = ler_biblioteca or (lambda: [])
        self.ler_jogo_atual = ler_jogo_atual or (lambda: None)
        self._sessao = sessao
        self._cadeado = threading.RLock()
        self._cache_css = (None, "")

    # estado: {"ativos": [ids], "dev": {id: pasta}}
    def _ficheiro_estado(self):
        return os.path.join(self.pasta, "estado.json")

    def _estado(self):
        try:
            with open(self._ficheiro_estado(), encoding="utf-8") as f:
                estado = json.load(f)
        except (OSError, ValueError):
            estado = {}
        ativos = estado.get("ativos") if isinstance(estado, dict) else None
        dev = estado.get("dev") if isinstance(estado, dict) else None
        return {
            "ativos": [a for a in (ativos or []) if isinstance(a, str) and _ID.match(a)],
            "dev": {k: v for k, v in (dev or {}).items()
                    if isinstance(k, str) and _ID.match(k) and isinstance(v, str)},
        }

    def _gravar_json(self, ficheiro, valor):
        os.makedirs(os.path.dirname(ficheiro), exist_ok=True)
        temporario = ficheiro + ".tmp"
        with open(temporario, "w", encoding="utf-8") as f:
            json.dump(valor, f, ensure_ascii=False, indent=2)
        os.replace(temporario, ficheiro)

    def _gravar_estado(self, estado):
        self._gravar_json(self._ficheiro_estado(), estado)

    def _pasta_de(self, pid, estado):
        if not isinstance(pid, str) or not _ID.match(pid):
            return None, False
        if pid in estado["dev"]:
            return estado["dev"][pid], True
        pasta = os.path.join(self.pasta, pid)
        return (pasta, False) if os.path.isdir(pasta) else (None, False)

    def _ids(self, estado):
        ids = set(estado["dev"])
        try:
            for nome in os.listdir(self.pasta):
                if _ID.match(nome) and os.path.isdir(os.path.join(self.pasta, nome)):
                    ids.add(nome)
        except OSError:
            pass
        return sorted(ids)

    def _utilizavel(self, pid):
        """(pasta, manifest) de um plugin ativo e válido; senão ErroDePlugin."""
        if not isinstance(pid, str) or not _ID.match(pid):
            raise ErroDePlugin("Unknown plugin.")
        estado = self._estado()
        pasta, _dev = self._pasta_de(pid, estado)
        if not pasta or pid not in estado["ativos"]:
            raise ErroDePlugin("This plugin is not active.")
        manifest, erros = ler_manifest(pasta)
        if erros or manifest.get("id") != pid:
            raise ErroDePlugin("This plugin is not valid.")
        return pasta, manifest

    def _exigir(self, pid, permissao):
        pasta, manifest = self._utilizavel(pid)
        if permissao not in manifest.get("permissions", []):
            raise ErroDePlugin(f"The plugin did not ask for '{permissao}'.")
        return pasta, manifest

    # ── listar / ativar / remover ────────────────────────────────────────
    def listar(self):
        with self._cadeado:
            estado = self._estado()
            saida = []
            for pid in self._ids(estado):
                pasta, dev = self._pasta_de(pid, estado)
                manifest, erros = ler_manifest(pasta) if pasta else (None, ["folder not found"])
                manifest = manifest or {}
                if manifest.get("id") not in (None, pid):
                    erros = erros + [f"the manifest id ({manifest.get('id')}) is not the folder id ({pid})"]
                permissoes = [p for p in manifest.get("permissions", []) if p in PERMISSOES] \
                    if isinstance(manifest.get("permissions"), list) else []
                paineis = [] if erros else paineis_do_manifest(manifest)
                entrada = None if erros else relativo_seguro(manifest.get("entry"))
                saida.append({
                    "id": pid,
                    "name": str(manifest.get("name") or pid)[:60],
                    "version": str(manifest.get("version") or "")[:40],
                    "author": str(manifest.get("author") or "")[:60],
                    "description": str(manifest.get("description") or "")[:300],
                    "permissions": [{"id": p, "label": PERMISSOES[p]} for p in permissoes],
                    "active": pid in estado["ativos"] and not erros,
                    "dev": dev,
                    "path": pasta if dev else None,
                    "errors": erros,
                    "url": PREFIXO_FICHEIROS + pid + "/" + entrada if entrada else None,
                    "panels": [{"page": p["page"], "label": PAGINAS_DE_PAINEL[p["page"]][1]}
                               for p in paineis],
                    "network": [] if erros else sites_do_manifest(manifest),
                })
            return saida

    def paineis(self, pagina):
        """Os painéis dos plugins ligados para uma página (library, tv...)."""
        if pagina not in PAGINAS_DE_PAINEL:
            return []
        estado = self._estado()
        saida = []
        for pid in estado["ativos"]:
            pasta, _dev = self._pasta_de(pid, estado)
            if not pasta:
                continue
            manifest, erros = ler_manifest(pasta)
            if erros or manifest.get("id") != pid:
                continue
            for p in paineis_do_manifest(manifest):
                if p["page"] == pagina:
                    saida.append({
                        "id": pid, "name": manifest["name"], "version": manifest["version"],
                        "permissions": [{"id": x, "label": PERMISSOES[x]}
                                        for x in manifest.get("permissions", [])],
                        "url": PREFIXO_FICHEIROS + pid + "/" + p["entry"],
                        "height": p["height"],
                    })
        return saida

    def ativar(self, pid, ativo):
        with self._cadeado:
            estado = self._estado()
            pasta, _dev = self._pasta_de(pid, estado) if _ID.match(str(pid)) else (None, False)
            if not pasta:
                raise ErroDePlugin("Unknown plugin.")
            if ativo:
                manifest, erros = ler_manifest(pasta)
                if erros or manifest.get("id") != pid:
                    raise ErroDePlugin("Fix the plugin errors before enabling it.")
                if pid not in estado["ativos"]:
                    estado["ativos"].append(pid)
            else:
                estado["ativos"] = [a for a in estado["ativos"] if a != pid]
            self._gravar_estado(estado)
            self._cache_css = (None, "")

    def remover(self, pid):
        """Apaga o plugin e os dados dele. Um plugin de desenvolvimento só é
        esquecido: a pasta dele é do programador e não se toca."""
        with self._cadeado:
            if not _ID.match(str(pid)):
                raise ErroDePlugin("Unknown plugin.")
            estado = self._estado()
            pasta, dev = self._pasta_de(pid, estado)
            if not pasta:
                raise ErroDePlugin("Unknown plugin.")
            if dev:
                del estado["dev"][pid]
            else:
                shutil.rmtree(pasta, ignore_errors=True)
            estado["ativos"] = [a for a in estado["ativos"] if a != pid]
            self._gravar_estado(estado)
            try:
                os.remove(self._ficheiro_dados(pid))
            except OSError:
                pass
            self._cache_css = (None, "")

    # ── desenvolvimento ──────────────────────────────────────────────────
    def carregar_dev(self, caminho):
        caminho = os.path.abspath(str(caminho or "").strip().strip('"'))
        if not os.path.isdir(caminho):
            raise ErroDePlugin("That folder does not exist.")
        manifest, erros = ler_manifest(caminho)
        if not manifest or not isinstance(manifest.get("id"), str) or not _ID.match(manifest["id"]):
            raise ErroDePlugin("; ".join(erros) or "manifest.json needs a valid id.")
        pid = manifest["id"]
        with self._cadeado:
            estado = self._estado()
            if os.path.isdir(os.path.join(self.pasta, pid)):
                raise ErroDePlugin(f"'{pid}' is already installed. Remove it first.")
            estado["dev"][pid] = caminho
            self._gravar_estado(estado)
        return {"id": pid, "errors": erros}

    # ── instalar ─────────────────────────────────────────────────────────
    def baixar(self, url):
        import requests
        sessao = self._sessao or requests.Session()
        atual = normalizar_url(url)
        for _ in range(6):
            try:
                r = sessao.get(atual, stream=True, timeout=20, allow_redirects=False,
                               headers={"User-Agent": "Ludus-Plugins"})
            except Exception:
                raise ErroDePlugin("Could not reach GitHub.")
            try:
                if r.status_code in _REDIRECCOES:
                    destino = urllib.parse.urljoin(atual, r.headers.get("Location", ""))
                    if not _destino_permitido(destino):
                        raise ErroDePlugin("GitHub sent the download somewhere else; stopped.")
                    atual = destino
                    continue
                if r.status_code == 404:
                    raise ErroDePlugin("Not found on GitHub. Is the repository public?")
                if r.status_code != 200:
                    raise ErroDePlugin(f"GitHub answered {r.status_code}.")
                if int(r.headers.get("Content-Length") or 0) > MAX_ZIP:
                    raise ErroDePlugin("The plugin is bigger than 5 MB.")
                corpo = io.BytesIO()
                for bloco in r.iter_content(64 * 1024):
                    corpo.write(bloco)
                    if corpo.tell() > MAX_ZIP:
                        raise ErroDePlugin("The plugin is bigger than 5 MB.")
                return corpo.getvalue()
            except ErroDePlugin:
                raise
            except Exception:
                raise ErroDePlugin("The download was interrupted. Try again.")
            finally:
                r.close()
        raise ErroDePlugin("Too many redirects.")

    def instalar_de_url(self, url):
        return self.instalar_zip(self.baixar(url))

    def instalar_zip(self, dados):
        if len(dados) > MAX_ZIP:
            raise ErroDePlugin("The plugin is bigger than 5 MB.")
        try:
            arquivo = zipfile.ZipFile(io.BytesIO(dados))
        except zipfile.BadZipFile:
            raise ErroDePlugin("The download is not a .zip file.")
        os.makedirs(self.pasta, exist_ok=True)
        temporario = None
        with arquivo:
            membros = [i for i in arquivo.infolist() if not i.is_dir()]
            if not membros:
                raise ErroDePlugin("The .zip is empty.")
            if len(membros) > MAX_FICHEIROS:
                raise ErroDePlugin(f"The .zip has more than {MAX_FICHEIROS} files.")
            if sum(i.file_size for i in membros) > MAX_DESCOMPRIMIDO:
                raise ErroDePlugin("The plugin is bigger than 20 MB unpacked.")
            nomes = [i.filename.replace("\\", "/") for i in membros]
            prefixo = ""
            if "manifest.json" not in nomes:
                # Os .zip do GitHub trazem tudo dentro de "<repo>-<ramo>/".
                topo = {n.split("/", 1)[0] for n in nomes}
                if len(topo) == 1 and all("/" in n for n in nomes):
                    prefixo = topo.pop() + "/"
            if prefixo + "manifest.json" not in nomes:
                raise ErroDePlugin("manifest.json must be at the top of the .zip.")

            temporario = tempfile.mkdtemp(prefix="_tmp-", dir=self.pasta)
            try:
                escritos = 0
                for info, nome in zip(membros, nomes):
                    rel = relativo_seguro(nome[len(prefixo):]) if nome.startswith(prefixo) else None
                    if not rel:
                        raise ErroDePlugin(f"Unsafe path in the .zip: {nome[:80]}")
                    if os.path.splitext(rel)[1].lower() not in _TIPOS:
                        raise ErroDePlugin(f"File type not allowed: {rel[:80]}")
                    if stat.S_ISLNK(info.external_attr >> 16):
                        raise ErroDePlugin("Links are not allowed in the .zip.")
                    destino = os.path.join(temporario, *rel.split("/"))
                    os.makedirs(os.path.dirname(destino), exist_ok=True)
                    try:
                        with arquivo.open(info) as origem, open(destino, "wb") as saida:
                            while True:
                                bloco = origem.read(64 * 1024)
                                if not bloco:
                                    break
                                escritos += len(bloco)
                                if escritos > MAX_DESCOMPRIMIDO:
                                    raise ErroDePlugin("The plugin is bigger than 20 MB unpacked.")
                                saida.write(bloco)
                    except ErroDePlugin:
                        raise
                    except Exception:
                        raise ErroDePlugin(f"Could not unpack {rel[:80]} (damaged or encrypted .zip).")

                manifest, erros = ler_manifest(temporario)
                if erros:
                    raise ErroDePlugin("The plugin is not valid: " + "; ".join(erros))
                pid = manifest["id"]
                with self._cadeado:
                    estado = self._estado()
                    if pid in estado["dev"]:
                        raise ErroDePlugin(f"'{pid}' is loaded in developer mode. Remove it first.")
                    final = os.path.join(self.pasta, pid)
                    existia = os.path.isdir(final)
                    antigo = ler_manifest(final)[0] if existia else None
                    try:
                        if existia:
                            shutil.rmtree(final)
                        os.replace(temporario, final)
                    except OSError:
                        raise ErroDePlugin("Could not replace the installed version. "
                                           "Close the plugin and try again.")
                    temporario = None
                    # Uma atualização que peça permissões ou painéis novos
                    # volta a ficar desligada, para o utilizador os aprovar.
                    def pedidos(m):
                        m = m if isinstance(m, dict) else {}
                        perms = m.get("permissions") if isinstance(m.get("permissions"), list) else []
                        paineis = m.get("panels") if isinstance(m.get("panels"), list) else []
                        sites = m.get("network") if isinstance(m.get("network"), list) else []
                        return set(map(str, perms)) | {
                            "panel:" + str(p.get("page")) for p in paineis if isinstance(p, dict)
                        } | {"site:" + str(s) for s in sites}
                    novas = pedidos(manifest) - pedidos(antigo)
                    desligado = False
                    if novas and pid in estado["ativos"]:
                        estado["ativos"].remove(pid)
                        self._gravar_estado(estado)
                        desligado = True
                    self._cache_css = (None, "")
                return {"id": pid, "name": manifest["name"],
                        "updated": existia, "disabled": desligado}
            finally:
                if temporario:
                    shutil.rmtree(temporario, ignore_errors=True)

    # ── o que o plugin pode pedir ────────────────────────────────────────
    def sites(self, pid):
        """Os sites a que um plugin ligado se pode ligar (permissão 'network')."""
        try:
            return sites_do_manifest(self._utilizavel(pid)[1])
        except ErroDePlugin:
            return []

    def ficheiro(self, pid, relativo):
        """(caminho, tipo) de um ficheiro de um plugin ativo, ou (None, None)."""
        try:
            pasta, _manifest = self._utilizavel(pid)
        except ErroDePlugin:
            return None, None
        alvo = _dentro(pasta, relativo)
        tipo = _TIPOS.get(os.path.splitext(alvo or "")[1].lower())
        if not alvo or not tipo or not os.path.isfile(alvo):
            return None, None
        return alvo, tipo

    def biblioteca(self, pid):
        self._exigir(pid, "library:read")
        jogos = []
        for jogo in list(self.ler_biblioteca() or [])[:MAX_JOGOS]:
            try:
                jogos.append({"id": str(jogo["id"])[:80], "name": str(jogo["name"])[:160],
                              "seconds": int(jogo.get("seconds") or 0)})
            except (KeyError, TypeError, ValueError):
                continue
        return jogos

    def a_jogar(self, pid):
        """O nome do jogo que está a correr agora, ou None."""
        self._exigir(pid, "playing:read")
        nome = self.ler_jogo_atual()
        return str(nome)[:160] if nome else None

    def _ficheiro_dados(self, pid):
        return os.path.join(self.pasta, "_dados", pid + ".json")

    def ler_dados(self, pid):
        self._exigir(pid, "storage")
        try:
            with open(self._ficheiro_dados(pid), encoding="utf-8") as f:
                return json.load(f)
        except (OSError, ValueError):
            return None

    def gravar_dados(self, pid, valor):
        self._exigir(pid, "storage")
        texto = json.dumps(valor, ensure_ascii=False)
        if len(texto.encode("utf-8")) > MAX_DADOS:
            raise ErroDePlugin("Plugin data is limited to 256 KB.")
        self._gravar_json(self._ficheiro_dados(pid), valor)

    def css_ativo(self):
        """O CSS filtrado dos plugins ativos com a permissão 'style'."""
        estado = self._estado()
        fontes = []
        for pid in estado["ativos"]:
            pasta, _dev = self._pasta_de(pid, estado)
            if not pasta:
                continue
            manifest, erros = ler_manifest(pasta)
            if erros or "style" not in manifest.get("permissions", []) or "style" not in manifest:
                continue
            alvo = _dentro(pasta, manifest["style"])
            try:
                fontes.append((pid, alvo, os.path.getmtime(alvo)))
            except (OSError, TypeError):
                continue
        assinatura = tuple(fontes)
        if self._cache_css[0] == assinatura:
            return self._cache_css[1]
        partes = []
        for pid, alvo, _ in fontes:
            try:
                with open(alvo, encoding="utf-8") as f:
                    css, _motivo = sanitizar_css(f.read(MAX_CSS + 1))
            except (OSError, UnicodeDecodeError):
                css = None
            if css:
                partes.append(f"/* plugin {pid} */\n{css}")
        html = "\n".join(partes)
        self._cache_css = (assinatura, html)
        return html

    def erro_de_estilo(self, pid):
        """Porque é que o CSS de um plugin foi recusado (para a aba de dev)."""
        estado = self._estado()
        pasta, _dev = self._pasta_de(pid, estado)
        manifest = ler_manifest(pasta)[0] if pasta else None
        if not manifest or "style" not in manifest:
            return None
        alvo = _dentro(pasta, manifest["style"])
        try:
            with open(alvo, encoding="utf-8") as f:
                return sanitizar_css(f.read(MAX_CSS + 1))[1]
        except (OSError, TypeError, UnicodeDecodeError):
            return "style file not readable"


# ── Rotas ────────────────────────────────────────────────────────────────

def registar_rotas(app, plugins, politica_das_paginas):
    """Liga as rotas. `politica_das_paginas()` devolve a CSP normal da app."""
    from flask import Response, jsonify, request, send_file

    def corpo():
        dados = request.get_json(silent=True)
        return dados if isinstance(dados, dict) else {}

    def falhou(erro, codigo=400):
        return jsonify({"ok": False, "error": str(erro)}), codigo

    @app.route("/plugins")
    def pagina_dos_plugins():
        from plugins_page import PLUGINS_HTML
        resposta = Response(PLUGINS_HTML, content_type="text/html; charset=utf-8")
        resposta.headers["Content-Security-Policy"] = politica_da_pagina(politica_das_paginas())
        return resposta

    @app.route(PREFIXO_FICHEIROS + "<pid>/<path:relativo>")
    def ficheiro_do_plugin(pid, relativo):
        alvo, tipo = plugins.ficheiro(pid, relativo)
        if not alvo:
            return Response("", status=404)
        resposta = send_file(alvo, mimetype=tipo, conditional=True, max_age=0)
        resposta.headers["Content-Security-Policy"] = politica_do_plugin(
            request.host_url, pid, plugins.sites(pid))
        resposta.headers["Cache-Control"] = "no-cache"
        # Fontes e módulos ES são pedidos em modo CORS pela origem opaca da
        # sandbox ("null"); só essa origem recebe autorização.
        if request.headers.get("Origin") == "null":
            resposta.headers["Access-Control-Allow-Origin"] = "null"
        return resposta

    @app.route("/api/plugins")
    def api_plugins():
        return jsonify({"ok": True, "api": API, "plugins": plugins.listar()})

    @app.route("/api/plugins/instalar", methods=["POST"])
    def api_plugins_instalar():
        try:
            return jsonify(dict(plugins.instalar_de_url(corpo().get("url")), ok=True))
        except ErroDePlugin as e:
            return falhou(e)

    @app.route("/api/plugins/dev/carregar", methods=["POST"])
    def api_plugins_dev_carregar():
        try:
            return jsonify(dict(plugins.carregar_dev(corpo().get("caminho")), ok=True))
        except ErroDePlugin as e:
            return falhou(e)

    @app.route("/api/plugins/<pid>/ativar", methods=["POST"])
    def api_plugins_ativar(pid):
        try:
            plugins.ativar(pid, bool(corpo().get("ativo")))
            return jsonify({"ok": True})
        except ErroDePlugin as e:
            return falhou(e)

    @app.route("/api/plugins/<pid>/remover", methods=["POST"])
    def api_plugins_remover(pid):
        try:
            plugins.remover(pid)
            return jsonify({"ok": True})
        except ErroDePlugin as e:
            return falhou(e, 404)

    @app.route("/api/plugins/<pid>/estilo")
    def api_plugins_estilo(pid):
        return jsonify({"ok": True, "error": plugins.erro_de_estilo(pid)})

    @app.route("/api/plugins/<pid>/biblioteca")
    def api_plugins_biblioteca(pid):
        try:
            return jsonify({"ok": True, "games": plugins.biblioteca(pid)})
        except ErroDePlugin as e:
            return falhou(e, 403)

    @app.route("/api/plugins/paineis")
    def api_plugins_paineis():
        return jsonify({"ok": True, "panels": plugins.paineis(request.args.get("pagina"))})

    @app.route("/api/plugins/<pid>/a-jogar")
    def api_plugins_a_jogar(pid):
        try:
            return jsonify({"ok": True, "playing": plugins.a_jogar(pid)})
        except ErroDePlugin as e:
            return falhou(e, 403)

    @app.route("/api/plugins/<pid>/dados", methods=["GET", "POST"])
    def api_plugins_dados(pid):
        try:
            if request.method == "POST":
                if (request.content_length or 0) > MAX_DADOS + 1024:
                    raise ErroDePlugin("Plugin data is limited to 256 KB.")
                plugins.gravar_dados(pid, corpo().get("dados"))
                return jsonify({"ok": True})
            return jsonify({"ok": True, "dados": plugins.ler_dados(pid)})
        except ErroDePlugin as e:
            return falhou(e, 403)
