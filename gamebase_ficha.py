# -*- coding: utf-8 -*-
"""A ficha de um jogo do GameBase: resumo, ano, quem o fez, géneros, modos.

O catálogo do GameBase só sabe o nome, a consola e (às vezes) o género. O resto
vem da Wikipedia e da Wikidata, que são abertas, não pedem chave e já servem
as capas (`gamebase_downloader._artwork_from_wikipedia`).

  1. Procura-se o artigo na Wikipedia inglesa (é a que tem quase todos os jogos
     de consola) e aceita-se o primeiro resultado que seja um jogo e cujo
     título se pareça com o nome procurado.
  2. A Wikidata desse artigo dá a data de lançamento, a produtora, a editora,
     os géneros e os modos, e diz se há artigo em português.
  3. Havendo artigo em português, o resumo vem de lá.

Só se fala com `en.wikipedia.org`, `pt.wikipedia.org` e `www.wikidata.org`, por
endereços montados aqui; nada do que vem da resposta é usado como endereço.
O resultado fica em cache no disco (30 dias; um jogo sem ficha, 3 dias), para
a página abrir de imediato da segunda vez.
"""
import json
import os
import re
import threading
import time
import unicodedata
from urllib.parse import quote

from caminhos import LUDUS_FOLDER

_CACHE = os.path.join(LUDUS_FOLDER, "cache", "gamebase_fichas.json")
_VALIDADE = 30 * 86400
_VALIDADE_SEM_FICHA = 3 * 86400
_cadeado = threading.Lock()
_memoria = None

_CABECALHOS = {"User-Agent": "Ludus/2.1 (game details; https://luduslauncher.store/)",
               "Accept": "application/json"}

# O nome da consola em inglês, para afinar a pesquisa.
_CONSOLAS = {
    "PSP": "PlayStation Portable", "PS2": "PlayStation 2", "PS1": "PlayStation",
    "GBA": "Game Boy Advance", "GBC": "Game Boy Color", "GB": "Game Boy",
    "NDS": "Nintendo DS", "N64": "Nintendo 64", "SNES": "Super Nintendo",
    "NES": "Nintendo Entertainment System", "GCN": "GameCube", "WII": "Wii",
    "MD": "Sega Genesis", "SMS": "Master System", "GG": "Game Gear",
}

# Propriedades da Wikidata que interessam.
_DATA, _PRODUTORA, _EDITORA, _GENERO, _MODO = "P577", "P178", "P123", "P136", "P404"


# ── Cache ───────────────────────────────────────────────────────────────────

def _ler_cache():
    global _memoria
    if _memoria is None:
        try:
            with open(_CACHE, encoding="utf-8") as f:
                dados = json.load(f)
            _memoria = dados if isinstance(dados, dict) else {}
        except (OSError, ValueError):
            _memoria = {}
    return _memoria


def _guardar_cache():
    try:
        os.makedirs(os.path.dirname(_CACHE), exist_ok=True)
        provisorio = _CACHE + ".novo"
        with open(provisorio, "w", encoding="utf-8") as f:
            json.dump(_memoria, f, ensure_ascii=False)
        os.replace(provisorio, _CACHE)
    except OSError:
        pass


def _chave(nome, consola):
    return normalizar(nome) + "|" + (consola or "").upper()


# ── Comparar nomes ──────────────────────────────────────────────────────────

def normalizar(texto):
    """"Pokémon: Emerald (USA)" → "pokemon emerald"."""
    texto = unicodedata.normalize("NFKD", str(texto or ""))
    texto = "".join(c for c in texto if not unicodedata.combining(c)).lower()
    texto = re.sub(r"\([^)]*\)|\[[^\]]*\]", " ", texto).replace("&", " and ")
    return re.sub(r"[^a-z0-9]+", " ", texto).strip()


# Palavras que os nomes das ROMs trazem e os títulos dos artigos não.
_PALAVRAS_VAZIAS = ("the", "a", "of", "and", "version", "edition", "usa", "europe", "japan")


def _modo_curto(texto):
    t = texto.lower()
    if "um jogador" in t or "single" in t:
        return "Um jogador"
    if "cooperativ" in t or "co-op" in t:
        return "Cooperativo"
    if "multijogador" in t or "multiplayer" in t or "hotseat" in t:
        return "Multijogador"
    return texto[:1].upper() + texto[1:]


def _parecido(procurado, titulo):
    """O título do artigo tem quase todas as palavras do nome procurado."""
    palavras = [p for p in normalizar(procurado).split() if p not in _PALAVRAS_VAZIAS]
    no_titulo = set(normalizar(re.sub(r"\(.*?\)", "", titulo)).split())
    if not palavras:
        return False
    return sum(1 for p in palavras if p in no_titulo) / len(palavras) >= 0.7


# ── Pedidos ─────────────────────────────────────────────────────────────────

def _pedir(url, params=None):
    import requests
    try:
        resposta = requests.get(url, params=params, headers=_CABECALHOS, timeout=7,
                                allow_redirects=False)
        if resposta.status_code != 200:
            return None
        return resposta.json()
    except Exception:
        return None


def _resumo(lingua, titulo):
    dados = _pedir("https://" + lingua + ".wikipedia.org/api/rest_v1/page/summary/"
                   + quote(titulo.replace(" ", "_"), safe=""))
    if not isinstance(dados, dict) or dados.get("type") not in ("standard", None):
        return None
    return dados


def _texto_longo(lingua, titulo):
    """Os primeiros parágrafos do artigo (não só a introdução), sem títulos."""
    dados = _pedir("https://" + lingua + ".wikipedia.org/w/api.php", {
        "action": "query", "prop": "extracts", "explaintext": 1, "exsectionformat": "plain",
        "exchars": 1500, "titles": titulo, "redirects": 1, "format": "json"})
    for pagina in (((dados or {}).get("query") or {}).get("pages") or {}).values():
        texto = pagina.get("extract") or ""
        # Os títulos das secções vêm como linhas curtas sem ponto final.
        linhas = [l.strip() for l in texto.split("\n")]
        paragrafos = [l for l in linhas if len(l) > 60 or l.endswith((".", "!", "?", "…"))]
        return "\n".join(paragrafos).strip()
    return ""


def _procurar_artigo(nome, consola):
    """O resumo do artigo da Wikipedia inglesa sobre este jogo, ou None."""
    perguntas = [nome + " " + _CONSOLAS.get(consola, "") + " video game", nome + " video game"]
    vistos = set()
    for pergunta in perguntas:
        dados = _pedir("https://en.wikipedia.org/w/api.php", {
            "action": "query", "list": "search", "srsearch": pergunta.strip(),
            "srlimit": 5, "format": "json"})
        for hit in ((dados or {}).get("query") or {}).get("search") or []:
            titulo = hit.get("title") or ""
            if titulo in vistos or not _parecido(nome, titulo):
                continue
            vistos.add(titulo)
            resumo = _resumo("en", titulo)
            descricao = ((resumo or {}).get("description") or "").lower()
            # "2010 video game" sim; "video game series/franchise" não: é a
            # série, e o jogo com o mesmo nome costuma vir logo a seguir.
            if resumo and "game" in descricao and not re.search(r"series|franchise|character|list", descricao):
                return resumo
    return None


def _ano_e_data(afirmacoes):
    datas = []
    for a in afirmacoes.get(_DATA) or []:
        valor = (((a.get("mainsnak") or {}).get("datavalue") or {}).get("value") or {})
        tempo = valor.get("time") or ""
        m = re.match(r"^\+(\d{4})-(\d{2})-(\d{2})", tempo)
        if m:
            precisao = valor.get("precision") or 9
            datas.append((m.group(1), m.group(2), m.group(3), precisao))
    if not datas:
        return "", ""
    ano, mes, dia, precisao = min(datas)
    data = ano if precisao < 11 or dia == "00" else dia + "/" + mes + "/" + ano
    return ano, data


def _ids(afirmacoes, propriedade, maximo=4):
    saida = []
    for a in afirmacoes.get(propriedade) or []:
        valor = (((a.get("mainsnak") or {}).get("datavalue") or {}).get("value") or {})
        qid = valor.get("id") if isinstance(valor, dict) else None
        if isinstance(qid, str) and re.match(r"^Q\d+$", qid) and qid not in saida:
            saida.append(qid)
    return saida[:maximo]


def _nomes(qids):
    """As etiquetas (em português, senão em inglês) destes itens da Wikidata."""
    if not qids:
        return {}
    dados = _pedir("https://www.wikidata.org/w/api.php", {
        "action": "wbgetentities", "ids": "|".join(qids[:40]), "props": "labels",
        "languages": "pt|en", "format": "json"})
    saida = {}
    for qid, item in ((dados or {}).get("entities") or {}).items():
        etiquetas = item.get("labels") or {}
        texto = (etiquetas.get("pt") or etiquetas.get("en") or {}).get("value")
        if texto:
            saida[qid] = texto
    return saida


def _montar_ficha(nome, consola):
    artigo = _procurar_artigo(nome, consola)
    if not artigo:
        return None
    ficha = {
        "title": artigo.get("title") or nome,
        "summary": artigo.get("extract") or "",
        "lang": "en",
        "url": ((artigo.get("content_urls") or {}).get("desktop") or {}).get("page") or "",
        "year": "", "released": "",
        "developers": [], "publishers": [], "genres": [], "modes": [],
    }
    titulo_pt = None
    qid = artigo.get("wikibase_item")
    if isinstance(qid, str) and re.match(r"^Q\d+$", qid):
        dados = _pedir("https://www.wikidata.org/w/api.php", {
            "action": "wbgetentities", "ids": qid, "props": "claims|sitelinks",
            "sitefilter": "ptwiki", "format": "json"})
        item = ((dados or {}).get("entities") or {}).get(qid) or {}
        afirmacoes = item.get("claims") or {}
        ficha["year"], ficha["released"] = _ano_e_data(afirmacoes)
        grupos = {"developers": _ids(afirmacoes, _PRODUTORA), "publishers": _ids(afirmacoes, _EDITORA),
                  "genres": _ids(afirmacoes, _GENERO), "modes": _ids(afirmacoes, _MODO, 3)}
        nomes = _nomes([q for lista in grupos.values() for q in lista])
        for campo, lista in grupos.items():
            ficha[campo] = [nomes[q] for q in lista if q in nomes]
        # A Wikidata mistura no "género" coisas como "jogo com personagem X".
        ficha["genres"] = [g[:1].upper() + g[1:] for g in ficha["genres"]
                           if not re.search(r"personage|character|\bcom\b|\bwith\b", g, re.I)]
        modos = []
        for m in map(_modo_curto, ficha["modes"]):
            if m not in modos:
                modos.append(m)
        ficha["modes"] = sorted(modos, key=lambda m: m != "Um jogador")
        titulo_pt = ((item.get("sitelinks") or {}).get("ptwiki") or {}).get("title")
        if titulo_pt:
            pt = _resumo("pt", titulo_pt)
            if pt and pt.get("extract"):
                ficha["summary"] = pt["extract"]
                ficha["lang"] = "pt"
                ficha["url"] = ((pt.get("content_urls") or {}).get("desktop") or {}).get("page") or ficha["url"]
    titulo_do_texto = titulo_pt if (titulo_pt and ficha["lang"] == "pt") else ficha["title"]
    longo = _texto_longo(ficha["lang"], titulo_do_texto)
    if len(longo) > len(ficha["summary"]):
        ficha["summary"] = longo
    # Só endereços da Wikipedia saem para a página.
    if not re.match(r"^https://(en|pt)\.wikipedia\.org/wiki/", ficha["url"]):
        ficha["url"] = ""
    ficha["summary"] = ficha["summary"][:1600]
    return ficha


def obter_ficha(nome, consola):
    """A ficha do jogo (dict) ou None se não se encontrar nada."""
    nome = str(nome or "").strip()[:160]
    consola = str(consola or "").strip().upper()[:8]
    if not nome:
        return None
    chave = _chave(nome, consola)
    with _cadeado:
        guardada = _ler_cache().get(chave)
    if isinstance(guardada, dict):
        validade = _VALIDADE if guardada.get("ficha") else _VALIDADE_SEM_FICHA
        if time.time() - guardada.get("quando", 0) < validade:
            return guardada.get("ficha")
    ficha = _montar_ficha(nome, consola)
    with _cadeado:
        _ler_cache()[chave] = {"quando": int(time.time()), "ficha": ficha}
        _guardar_cache()
    return ficha


def registar_rotas(app):
    from flask import jsonify, request

    @app.route("/api/gamebase/ficha")
    def api_gamebase_ficha():
        nome = request.args.get("name", "")
        if not nome.strip():
            return jsonify({"ok": False, "error": "Falta o nome."}), 400
        ficha = obter_ficha(nome, request.args.get("platform", ""))
        return jsonify({"ok": True, "found": bool(ficha), "details": ficha or {}})
