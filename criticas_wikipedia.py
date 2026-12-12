# -*- coding: utf-8 -*-
u"""O que a crítica disse de um jogo, tirado da Wikipédia.

A Steam recusa o pedido das análises escritas a algumas redes, e a GOG só tem
as dos jogos que vende. A Wikipédia tem, para quase todos os jogos conhecidos,
a secção «Reception»: o resumo da crítica e a tabela com as notas (Metacritic,
OpenCritic, IGN, GameSpot...). A API é pública, sem chave, e o texto é CC BY-SA:
a página mostra de onde vem, com o endereço do artigo.

Só se lê o que a página precisa: os parágrafos da subsecção onde está a
tabela das notas (é aí que fica a crítica) e as duas tabelas. As referências
([12]) e os estilos saem; o texto vai tal e qual, e quem o desenha escapa-o.
"""

import json
import os
import re
import threading
import time
import unicodedata
from html.parser import HTMLParser
from urllib.parse import quote

import requests

from caminhos import CACHE_FOLDER

_API = "https://%s.wikipedia.org/w/api.php"
# A Wikipédia pede um User-Agent que diga quem é; sem contactos pessoais.
_CABECALHOS = {"User-Agent": "Ludus/1.8 (game launcher; reviews tab)"}
_SECCAO = {
    "en": re.compile(r"^(critical\s+)?(reception|response)$", re.I),
    "pt": re.compile(r"^(recep[cç][aã]o(\s+cr[ií]tica)?|cr[ií]tica)$", re.I),
}
_MAX_PARAGRAFOS = 4
_MAX_LETRAS = 2200
_VALIDADE = 7 * 86400
_VALIDADE_SEM_NADA = 86400

_FICHEIRO = os.path.join(CACHE_FOLDER, "criticas_wikipedia.json")
_cadeado = threading.Lock()
_cache = None


# ── Ler o HTML da secção ────────────────────────────────────────────────────

class _Leitor(HTMLParser):
    """Os parágrafos fora de tabelas, e as linhas das duas tabelas de notas."""

    _SALTAR = {"sup", "style", "script"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.paragrafos, self.agregadores, self.notas = [], [], []
        self._saltar = 0
        self._mesas = []          # o tipo de cada tabela aberta, de fora para dentro
        self._p = None
        self._linha = None
        self._celula = None

    def handle_starttag(self, tag, attrs):
        if tag in self._SALTAR:
            self._saltar += 1         # só estas se contam: o fecho delas desconta
            return
        if self._saltar:
            return
        classe = dict(attrs).get("class") or ""
        if tag == "table":
            self._mesas.append("agregadores" if "vgr-aggregators" in classe
                               else "notas" if "vgr-reviews" in classe else "")
        elif tag == "tr" and self._mesas:
            self._linha = []
        elif tag in ("td", "th") and self._linha is not None:
            self._celula = [] if tag == "td" else None
            if tag == "th":
                self._linha = None        # é a linha dos títulos da tabela
        elif tag == "br" and self._celula is not None:
            self._celula.append("\n")
        elif tag == "p" and not self._mesas:
            self._p = []

    def handle_startendtag(self, tag, attrs):
        if tag == "br" and self._celula is not None and not self._saltar:
            self._celula.append("\n")

    def handle_endtag(self, tag):
        if self._saltar:
            if tag in self._SALTAR:
                self._saltar -= 1
            return
        if tag == "table" and self._mesas:
            self._mesas.pop()
        elif tag == "td" and self._celula is not None and self._linha is not None:
            self._linha.append("".join(self._celula))
            self._celula = None
        elif tag == "tr" and self._linha is not None:
            tipo = self._mesas[-1] if self._mesas else ""
            if tipo and len(self._linha) >= 2:
                nome, nota = _limpo(self._linha[0]), _nota(self._linha[1])
                if nome and nota:
                    (self.agregadores if tipo == "agregadores" else self.notas).append({"nome": nome, "nota": nota})
            self._linha = None
        elif tag == "p" and self._p is not None:
            texto = _limpo("".join(self._p))
            if len(texto) > 40:
                self.paragrafos.append(texto)
            self._p = None

    def handle_data(self, data):
        if self._saltar:
            return
        if self._celula is not None:
            self._celula.append(data)
        elif self._p is not None:
            self._p.append(data)


def _limpo(texto):
    texto = re.sub(r"\[(\d+|[a-z]|citation needed|nota \d+)\]", "", texto or "", flags=re.I)
    return re.sub(r"\s+", " ", texto).strip()


def _nota(celula):
    """A nota de uma célula. Com uma por plataforma, a do PC; sem ela, a primeira."""
    linhas = [_limpo(l) for l in (celula or "").split("\n")]
    linhas = [l for l in linhas if l and l not in ("N/A", "—", "-")]
    if not linhas:
        return ""
    escolhida = next((l for l in linhas if re.match(r"^(PC|WIN|Windows)\b", l, re.I)), linhas[0])
    # «PC: 86/100» -> «86/100»; «PC (Ultimate): 9/10» -> «9/10».
    return re.sub(r"^[^:]{1,40}:\s*", "", escolhida)[:40]


def _blocos(html):
    """A secção partida pelos subtítulos: [(título, html), ...]."""
    partes = re.split(r"<h[2-6][^>]*>(.*?)</h[2-6]>", html, flags=re.S)
    blocos = [("", partes[0])]
    for k in range(1, len(partes) - 1, 2):
        blocos.append((re.sub(r"<[^>]+>", "", partes[k]).strip(), partes[k + 1]))
    return blocos


def ler_seccao(html):
    """O que interessa de uma secção «Reception» já em HTML."""
    blocos = _blocos(html or "")
    # A crítica está junto da tabela das notas; sem tabela, no início.
    com_tabela = [b for b in blocos if "vgr-reviews" in b[1] or "vgr-aggregators" in b[1]]
    escolhido = com_tabela[0] if com_tabela else None
    tudo = _Leitor()
    tudo.feed(html or "")
    paragrafos = []
    for _titulo, parte in ([escolhido] if escolhido else []) + blocos:
        leitor = _Leitor()
        leitor.feed(parte)
        if leitor.paragrafos:
            paragrafos = leitor.paragrafos
            break
    saem, letras = [], 0
    for p in paragrafos[:_MAX_PARAGRAFOS]:
        if letras + len(p) > _MAX_LETRAS and saem:
            break
        saem.append(p)
        letras += len(p)
    return {"paragrafos": saem, "agregadores": tudo.agregadores[:6], "notas": tudo.notas[:12]}


# ── Encontrar o artigo ──────────────────────────────────────────────────────

def _simples(texto):
    texto = unicodedata.normalize("NFKD", str(texto or "")).encode("ascii", "ignore").decode()
    texto = re.sub(r"\s*\((?:\d{4} )?(?:video ?game|jogo eletr[oô]nico|videojogo|jogo)\)\s*$", "", texto, flags=re.I)
    return re.sub(r"[^a-z0-9]+", " ", texto.lower().replace("&", " and ")).strip()


def _pedir(lingua, **params):
    params.update({"format": "json", "formatversion": "2"})
    r = requests.get(_API % lingua, params=params, headers=_CABECALHOS, timeout=10)
    r.raise_for_status()
    return r.json()


def escolher_titulo(nome, titulos):
    """O artigo do jogo entre os resultados da pesquisa, ou None."""
    alvo = _simples(nome)
    if not alvo:
        return None
    for t in titulos:
        if _simples(t) == alvo:
            return t
    return None


def _titulo_em_ingles(nome):
    d = _pedir("en", action="query", list="search", srsearch='%s video game' % nome, srlimit=8, srnamespace=0)
    titulos = [r.get("title", "") for r in (d.get("query") or {}).get("search") or []]
    return escolher_titulo(nome, titulos)


def _seccao(lingua, titulo):
    """O índice da secção da crítica, e o HTML dela; ou (None, '')."""
    d = _pedir(lingua, action="parse", page=titulo, prop="sections", redirects=1)
    seccoes = (d.get("parse") or {}).get("sections") or []
    indice = next((s.get("index") for s in seccoes
                   if _SECCAO[lingua].match(re.sub(r"<[^>]+>", "", s.get("line") or "").strip())), None)
    if not indice:
        return None, ""
    d = _pedir(lingua, action="parse", page=titulo, section=indice, prop="text", redirects=1, disableeditsection=1)
    return indice, (d.get("parse") or {}).get("text") or ""


def _titulo_em_portugues(titulo_en):
    d = _pedir("en", action="query", titles=titulo_en, prop="langlinks", lllang="pt", redirects=1)
    for pagina in (d.get("query") or {}).get("pages") or []:
        for l in pagina.get("langlinks") or []:
            if l.get("lang") == "pt" and l.get("title"):
                return l["title"]
    return None


def _url(lingua, titulo):
    return "https://%s.wikipedia.org/wiki/%s" % (lingua, quote(titulo.replace(" ", "_")))


def _montar(nome, lingua):
    titulo = _titulo_em_ingles(nome)
    if not titulo:
        return None
    _i, html = _seccao("en", titulo)
    if not html:
        return None
    en = ler_seccao(html)
    saida = {"titulo": titulo, "url": _url("en", titulo), "lingua": "en",
             "paragrafos": en["paragrafos"], "agregadores": en["agregadores"], "notas": en["notas"]}
    if lingua == "pt":
        try:
            titulo_pt = _titulo_em_portugues(titulo)
            if titulo_pt:
                _i, html_pt = _seccao("pt", titulo_pt)
                pt = ler_seccao(html_pt) if html_pt else None
                if pt and pt["paragrafos"]:
                    saida.update({"titulo": titulo_pt, "url": _url("pt", titulo_pt), "lingua": "pt",
                                  "paragrafos": pt["paragrafos"]})
        except Exception:
            pass                       # fica o texto em inglês
    if not (saida["paragrafos"] or saida["agregadores"] or saida["notas"]):
        return None
    return saida


# ── Cache e entrada ─────────────────────────────────────────────────────────

def _ler_cache():
    global _cache
    if _cache is None:
        try:
            with open(_FICHEIRO, "r", encoding="utf-8") as f:
                _cache = json.load(f)
        except (OSError, ValueError):
            _cache = {}
    return _cache


def _guardar_cache():
    try:
        os.makedirs(os.path.dirname(_FICHEIRO), exist_ok=True)
        temporario = _FICHEIRO + ".tmp"
        with open(temporario, "w", encoding="utf-8") as f:
            json.dump(_cache, f, ensure_ascii=False)
        os.replace(temporario, _FICHEIRO)
    except OSError:
        pass


def critica(nome, lingua="en"):
    """{ok, encontrado, titulo, url, lingua, paragrafos, agregadores, notas, licenca}."""
    nome = re.sub(r"[™®©]", "", str(nome or "")).strip()[:120]
    lingua = "pt" if lingua == "pt" else "en"
    vazio = {"ok": True, "encontrado": False}
    if not nome:
        return {"ok": False, "encontrado": False}
    chave = "%s|%s" % (_simples(nome), lingua)
    with _cadeado:
        guardada = _ler_cache().get(chave)
    if isinstance(guardada, dict):
        validade = _VALIDADE if guardada.get("dados") else _VALIDADE_SEM_NADA
        if time.time() - guardada.get("quando", 0) < validade:
            d = guardada.get("dados")
            return dict(d, ok=True, encontrado=True, licenca="CC BY-SA 4.0") if d else vazio
    try:
        dados = _montar(nome, lingua)
    except Exception:
        return {"ok": False, "encontrado": False}    # sem rede: tenta-se da próxima
    with _cadeado:
        _ler_cache()[chave] = {"quando": int(time.time()), "dados": dados}
        _guardar_cache()
    return dict(dados, ok=True, encontrado=True, licenca="CC BY-SA 4.0") if dados else vazio
