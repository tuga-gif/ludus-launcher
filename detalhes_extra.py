# -*- coding: utf-8 -*-
"""O que a página de detalhes mostra além do básico.

A ficha da Steam (`appdetails`) e a do SteamSpy já chegavam ao servidor com
muito mais do que a página usava: idiomas e se têm voz, plataformas, comando,
classificação etária, site oficial, DLCs, funcionalidades (um jogador,
cooperativo, Steam Cloud…), o espaço em disco escrito nos requisitos, o tempo
médio de jogo e as etiquetas que os jogadores dão ao jogo.

Aqui só se arruma isso num dicionário simples. Nada do que sai daqui leva HTML:
a página escreve tudo com `textContent`. O único endereço que sai (o site
oficial) tem de ser http(s).
"""
import re
from html import unescape

_ETIQUETA = re.compile(r"<[^>]+>")


def _texto(html):
    return re.sub(r"\s+", " ", unescape(_ETIQUETA.sub(" ", str(html or "")))).strip()


def idiomas(html):
    """"Inglês<strong>*</strong>, Português - Brasil<br><strong>*</strong>idiomas com voz"
    → [{"name": "Inglês", "audio": True}, {"name": "Português - Brasil", "audio": False}]."""
    html = str(html or "")
    # A nota do fim ("*idiomas com suporte de áudio") vem depois de um <br>.
    html = re.split(r"<br\s*/?>", html, maxsplit=1, flags=re.I)[0]
    saida, vistos = [], set()
    for parte in html.split(","):
        audio = "*" in parte
        nome = _texto(parte.replace("*", ""))
        if nome and nome.lower() not in vistos and len(nome) < 60:
            vistos.add(nome.lower())
            saida.append({"name": nome, "audio": audio})
    return saida


def espaco_em_disco(requisitos):
    """O espaço pedido nos requisitos mínimos ("60 GB"), ou ""."""
    if not isinstance(requisitos, dict):
        return ""
    texto = _texto(requisitos.get("minimum") or requisitos.get("recommended") or "")
    # "Espaço no disco: Requer 60 GB de espaço livre", "Storage: 60 GB available space"…
    m = re.search(r"(?:armazenamento|storage|espa[cç]o(?: (?:em|no) disco)?|disco r[ií]gido|hard (?:disk|drive))"
                  r"[^:]{0,30}:\D{0,24}?(\d+(?:[.,]\d+)?)\s*(GB|MB|TB)", texto, re.I)
    if not m:
        return ""
    return m.group(1).replace(",", ".") + " " + m.group(2).upper()


def _horas(minutos):
    try:
        minutos = int(minutos or 0)
    except (TypeError, ValueError):
        return 0
    return round(minutos / 60, 1) if minutos > 0 else 0


def compatibilidade(d):
    comando = d.get("controller_support")
    if comando not in ("full", "partial"):
        categorias = {str(c.get("id")) for c in d.get("categories") or [] if isinstance(c, dict)}
        comando = "full" if "28" in categorias else "partial" if "18" in categorias else ""
    lista = idiomas(d.get("supported_languages"))
    portugues = [i for i in lista if "portugu" in i["name"].lower()]
    return {
        "controller": comando,
        "languages": lista,
        "portuguese": {"text": bool(portugues), "audio": any(i["audio"] for i in portugues)},
    }


def extra(d, spy):
    """Os campos novos da página, a partir da ficha da Steam `d` e do SteamSpy."""
    d = d if isinstance(d, dict) else {}
    spy = spy if isinstance(spy, dict) else {}

    plataformas = [nome for chave, nome in (("windows", "Windows"), ("mac", "macOS"), ("linux", "Linux"))
                   if (d.get("platforms") or {}).get(chave)]

    idade = 0
    try:
        idade = int(d.get("required_age") or 0)
    except (TypeError, ValueError):
        idade = 0
    pegi = ((d.get("ratings") or {}).get("pegi") or {}).get("rating") or ""
    if not str(pegi).isdigit():
        pegi = ""

    site = str(d.get("website") or "").strip()
    if not re.match(r"^https?://[^\s\"'<>]+$", site):
        site = ""

    funcionalidades = []
    for c in d.get("categories") or []:
        if not isinstance(c, dict):
            continue
        nome = _texto((c or {}).get("description"))
        if nome and nome not in funcionalidades:
            funcionalidades.append(nome)

    # As etiquetas do SteamSpy vêm como {nome: votos}; ficam as mais votadas.
    etiquetas = spy.get("tags") or {}
    if isinstance(etiquetas, dict):
        etiquetas = [n for n, _v in sorted(etiquetas.items(), key=lambda kv: -int(kv[1] or 0))]
    else:
        etiquetas = []

    return {
        **compatibilidade(d),
        "platforms": plataformas,
        "age": int(pegi) if pegi else idade,
        "website": site,
        "dlc_count": len(d.get("dlc") or []),
        "features": funcionalidades[:16],
        "storage": espaco_em_disco(d.get("pc_requirements")),
        "playtime_avg": _horas(spy.get("average_forever")),
        "playtime_median": _horas(spy.get("median_forever")),
        "owners": _texto(spy.get("owners"))[:40],
        "user_tags": [_texto(t) for t in etiquetas[:14] if _texto(t)],
    }
