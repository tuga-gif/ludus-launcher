"""O que se pergunta à Steam sobre um jogo.

Duas perguntas diferentes, com dois serviços por trás:

  * **`appdetails`** — a ficha da loja: nome, descrição, géneros, capturas,
    requisitos. É a API antiga, e responde com `success: false` em vez de um
    erro quando não gosta dos parâmetros; daí quem chama voltar a tentar com
    menos filtros em vez de desistir.
  * **`IStoreBrowseService/GetItems`** — só os nomes dos ficheiros de arte.
    Existe porque os jogos recentes deixaram de guardar as imagens no caminho
    previsivel do CDN e passaram a usar nomes com hash: sem perguntar aqui,
    não há maneira de adivinhar o endereço da capa de um lançamento novo.

As respostas ficam em cache doze horas. A ficha de um jogo não muda de hora a
hora, e sem cache cada capa fria custava uma ida à Steam.

Não sabe nada de Flask nem do resto da aplicação — só do que a Steam responde.
"""

import json
import os
import re
import threading
import time

import requests as http_requests

from caminhos import CACHE_FOLDER
from consola import safe_print


_STORE_ASSET_ROOT   = "https://shared.cloudflare.steamstatic.com/store_item_assets/"
_STORE_ASSET_TTL    = 12 * 3600
_store_assets_cache = {}
_store_assets_lock  = threading.Lock()

# Os nomes por que a Steam trata cada ficheiro no `GetItems` não são os nomes
# dos ficheiros. Esta tabela é a tradução, e a ordem de cada tuplo importa: o
# `_2x` vem primeiro porque, quando existe, é a versão boa.
_STORE_ASSET_ALIASES = {
    "library_600x900.jpg":    ("library_capsule",),
    "library_600x900_2x.jpg": ("library_capsule_2x", "library_capsule"),
    "library_hero.jpg":       ("library_hero",),
    "library_hero_2x.jpg":    ("library_hero_2x", "library_hero"),
    "header.jpg":             ("header",),
    "header_2x.jpg":          ("header_2x", "header"),
    "capsule_616x353.jpg":    ("main_capsule",),
    "capsule_616x353_2x.jpg": ("main_capsule_2x", "main_capsule"),
    "capsule_231x87.jpg":     ("small_capsule",),
    "capsule_184x69.jpg":     ("small_capsule",),
    "capsule_467x181.jpg":    ("main_capsule",),
    "hero_capsule.jpg":       ("hero_capsule",),
    "page_bg_raw.jpg":        ("raw_page_background", "page_background"),
}


def _steam_store_assets(appid):
    key = str(appid)
    now = time.time()
    with _store_assets_lock:
        entry = _store_assets_cache.get(key)
        if entry and now - entry["ts"] < _STORE_ASSET_TTL:
            return entry["assets"]

    assets = {}
    try:
        payload = json.dumps({
            "ids": [{"appid": int(appid)}],
            "context": {"language": "english", "country_code": "US"},
            "data_request": {"include_assets": True},
        })
        r = http_requests.get(
            "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/",
            params={"input_json": payload}, timeout=8,
            headers={"User-Agent": "Mozilla/5.0"},
        )
        if r.status_code == 200:
            items = (r.json().get("response") or {}).get("store_items") or []
            if items and items[0].get("success") == 1:
                assets = items[0].get("assets") or {}
    except Exception as e:
        safe_print(f"[assets] falha {appid}: {e}")

    with _store_assets_lock:
        _store_assets_cache[key] = {"assets": assets, "ts": now}
    return assets


def _steam_asset_url(appid, filename):
    assets = _steam_store_assets(appid)
    fmt = assets.get("asset_url_format")
    if not fmt:
        return None
    for name in _STORE_ASSET_ALIASES.get(filename, ()):
        rel = (assets.get(name) or "").strip()
        if rel:
            return _STORE_ASSET_ROOT + fmt.replace("${FILENAME}", rel)
    return None


# ── A ficha partilhada ─────────────────────────────────────────────────────
#
# A página de um jogo pedia a mesma ficha três vezes, cada uma com os seus
# `filters`: o `/api/game/<id>`, o `/info` e o `/api/hero-img`. Eram três idas
# à Steam de ~0,9 s, e o `/info` só começava depois do `/api/game` acabar.
#
# Aqui pede-se sempre a ficha inteira (é um superconjunto de qualquer filtro e
# custa o mesmo tempo), uma vez por jogo e língua. Quem chega enquanto ela vem
# a caminho espera por essa em vez de abrir outra. Fica em memória e em disco
# doze horas, por isso reabrir o launcher não volta a pagar a ida à Steam.

_FICHA_TTL        = 12 * 3600
_FICHA_FALHA_TTL  = 60          # uma falha não se repete logo, mas não fica
_FICHA_MAX_MEM    = 400
_FICHA_PASTA      = os.path.join(CACHE_FOLDER, "steam_fichas")
_fichas           = {}          # chave -> (instante, entrada)
_fichas_lock      = threading.Lock()
_fichas_a_caminho = {}          # chave -> threading.Event


def _chave_da_ficha(appid, params):
    lingua = str(params.get('l') or '')
    pais = str(params.get('cc') or '')
    return f"{appid}_{lingua}_{pais}"


def _ficha_do_disco(chave):
    caminho = os.path.join(_FICHA_PASTA, re.sub(r'[^0-9A-Za-z_]', '', chave) + '.json')
    try:
        with open(caminho, encoding='utf-8') as f:
            guardado = json.load(f)
        if time.time() - float(guardado.get('ts', 0)) < _FICHA_TTL:
            entrada = guardado.get('entrada')
            if isinstance(entrada, dict) and entrada.get('success'):
                return float(guardado['ts']), entrada
    except (OSError, ValueError, TypeError, KeyError):
        pass
    return None


def _ficha_para_o_disco(chave, instante, entrada):
    caminho = os.path.join(_FICHA_PASTA, re.sub(r'[^0-9A-Za-z_]', '', chave) + '.json')
    try:
        os.makedirs(_FICHA_PASTA, exist_ok=True)
        temporario = caminho + '.tmp'
        with open(temporario, 'w', encoding='utf-8') as f:
            json.dump({'ts': instante, 'entrada': entrada}, f, ensure_ascii=False)
        os.replace(temporario, caminho)
    except OSError:
        pass


def _guardar_ficha(chave, instante, entrada):
    with _fichas_lock:
        _fichas[chave] = (instante, entrada)
        if len(_fichas) > _FICHA_MAX_MEM:
            velhas = sorted(_fichas.items(), key=lambda p: p[1][0])[:len(_fichas) // 4]
            for k, _ in velhas:
                _fichas.pop(k, None)


def _ficha_valida(chave, agora):
    guardada = _fichas.get(chave)
    if not guardada:
        return None
    instante, entrada = guardada
    prazo = _FICHA_TTL if entrada.get('success') else _FICHA_FALHA_TTL
    return entrada if agora - instante < prazo else None


def _steam_appdetails_request(appid, params):
    """A ficha de um jogo na loja da Steam, partilhada entre quem a pede.

    Os `filters` de `params` são ignorados de propósito: a ficha inteira tem
    todos os grupos, e assim um só pedido serve todas as rotas. Só a língua
    (`l`) e o país (`cc`) separam fichas."""
    chave = _chave_da_ficha(appid, params)
    with _fichas_lock:
        entrada = _ficha_valida(chave, time.time())
        if entrada is not None:
            return entrada
        evento = _fichas_a_caminho.get(chave)
        dono = evento is None
        if dono:
            evento = threading.Event()
            _fichas_a_caminho[chave] = evento

    if not dono:
        evento.wait(30)
        with _fichas_lock:
            entrada = _ficha_valida(chave, time.time())
        if entrada is not None:
            return entrada
        # O dono demorou demais ou falhou: pede-se directamente, sem guardar.
        return _pedir_appdetails(appid, params)

    try:
        do_disco = _ficha_do_disco(chave)
        if do_disco:
            _guardar_ficha(chave, *do_disco)
            return do_disco[1]
        sem_filtros = {k: v for k, v in params.items() if k != 'filters'}
        entrada = _pedir_appdetails(appid, sem_filtros)
        agora = time.time()
        _guardar_ficha(chave, agora, entrada if isinstance(entrada, dict) else {})
        if isinstance(entrada, dict) and entrada.get('success'):
            _ficha_para_o_disco(chave, agora, entrada)
        return entrada
    finally:
        with _fichas_lock:
            _fichas_a_caminho.pop(chave, None)
        evento.set()


def _pedir_appdetails(appid, params):
    """Pede dados à Steam Store API com pequenas tentativas em caso de
    falha temporária (rate limit / timeout)."""
    qs = '&'.join(f'{k}={v}' for k, v in params.items())
    url = f'https://store.steampowered.com/api/appdetails?appids={appid}'
    if qs:
        url += f'&{qs}'
    last_err = None
    for attempt in range(3):
        try:
            resp = http_requests.get(
                url, timeout=8,
                headers={'User-Agent': 'Mozilla/5.0'},
                cookies={
                    'birthtime': '568022401',
                    'lastagecheckage': '1-January-1990',
                    'wants_mature_content': '1',
                }
            )
            if resp.status_code == 429:
                time.sleep(1.2 * (attempt + 1))
                continue
            if resp.status_code != 200:
                continue
            body = resp.json()
            if not isinstance(body, dict):
                return {}
            direct = body.get(str(appid))
            if isinstance(direct, dict) and direct.get('success'):
                return direct
            # Algumas respostas usam a chave de outra edição. Só aceitar essa
            # entrada se o steam_appid dos dados confirmar o jogo pedido.
            for entry in body.values():
                if not isinstance(entry, dict) or not entry.get('success'):
                    continue
                data = entry.get('data')
                if isinstance(data, dict) and str(data.get('steam_appid')) == str(appid):
                    return entry
            return direct if isinstance(direct, dict) else {}
        except Exception as e:
            last_err = e
            time.sleep(0.6 * (attempt + 1))
    if last_err:
        safe_print(f'[game_details] erro steam {appid}: {last_err}')
    return {}


# ── As análises de quem jogou ───────────────────────────────────────────────
#
# A Steam publica as análises dos jogadores num endereço próprio, o
# `appreviews`: aberto, sem chave e documentado. É de propósito que a fonte é
# esta — os sites de jogos não deixam copiar o que lá está, e isto é a Steam a
# servir o que é dela e de quem escreveu.
#
# Guarda-se uma hora, e não as doze das fichas: a ficha de um jogo não muda,
# as análises mudam todos os dias.

_ANALISES_TTL    = 3600
_LIMITE_DO_TEXTO = 4000
_analises_cache  = {}
_analises_lock   = threading.Lock()

# O que a Steam deixa escrever à volta do texto. Tira-se, que a página não
# desenha marcação nenhuma e `[b]isto[/b]` lido em voz alta não é texto.
_BBCODE = re.compile(
    r'\[/?(?:b|i|u|strike|spoiler|h[1-3]|url(?:=[^\]]*)?|quote(?:=[^\]]*)?'
    r'|code|list|olist|\*|table|tr|th|td|img|noparse|hr'
    r'|previewyoutube[^\]]*)\]', re.I)


def _texto_da_analise(bruto):
    texto = _BBCODE.sub('', str(bruto or ''))
    # Três linhas vazias seguidas são de quem carregou no Enter, não parágrafos.
    texto = re.sub(r'\n{3,}', '\n\n', texto).strip()
    return texto[:_LIMITE_DO_TEXTO]


def _limpar_analises(bruto):
    """Só os campos que a página mostra.

    De quem escreveu não sai nada: nem o `steamid`, nem o perfil. A aba diz o
    que a pessoa achou do jogo e há quanto tempo o jogou, e isso não precisa de
    saber quem ela é.
    """
    vazio = {'ok': False, 'fonte': 'steam', 'analises': [], 'resumo': {}, 'proxima': ''}
    if not isinstance(bruto, dict) or not bruto.get('success'):
        return vazio
    resumo = bruto.get('query_summary') or {}
    saem = []
    for a in (bruto.get('reviews') or [])[:20]:
        if not isinstance(a, dict):
            continue
        texto = _texto_da_analise(a.get('review'))
        if not texto:
            continue
        autor = a.get('author') or {}
        saem.append({
            'id':        str(a.get('recommendationid') or ''),
            'texto':     texto,
            'gostou':    bool(a.get('voted_up')),
            'quando':    int(a.get('timestamp_created') or 0),
            'horas':     round((autor.get('playtime_at_review') or 0) / 60.0, 1),
            'uteis':     int(a.get('votes_up') or 0),
            'lingua':    str(a.get('language') or ''),
            'ofertado':  bool(a.get('received_for_free')),
        })
    return {
        'ok': True,
        'fonte': 'steam',
        'analises': saem,
        'proxima': str(bruto.get('cursor') or ''),
        'resumo': {
            'total':     int(resumo.get('total_reviews') or 0),
            'positivas': int(resumo.get('total_positive') or 0),
            'negativas': int(resumo.get('total_negative') or 0),
            'texto':     str(resumo.get('review_score_desc') or ''),
        },
    }


def _pedir_analises(appid, lingua, cursor):
    from urllib.parse import quote
    url = ('https://store.steampowered.com/appreviews/%s?json=1'
           '&filter=all&purchase_type=all&num_per_page=20&language=%s&cursor=%s'
           % (int(appid), quote(lingua, safe=''), quote(cursor, safe='')))
    for tentativa in range(3):
        try:
            resposta = http_requests.get(url, timeout=8,
                                         headers={'User-Agent': 'Mozilla/5.0'})
            if resposta.status_code == 429:
                time.sleep(1.2 * (tentativa + 1))
                continue
            if resposta.status_code != 200:
                return {}
            return resposta.json() or {}
        except Exception as erro:
            if tentativa == 2:
                safe_print('[analises] erro steam %s: %s' % (appid, erro))
            time.sleep(0.6 * (tentativa + 1))
    return {}


def analises(appid, lingua='all', cursor='*'):
    """As análises de um jogo na Steam, prontas para a aba de comentários."""
    chave = (str(appid), str(lingua), str(cursor))
    agora = time.time()
    with _analises_lock:
        guardada = _analises_cache.get(chave)
        if guardada and agora - guardada[0] < _ANALISES_TTL:
            return guardada[1]
    saida = _limpar_analises(_pedir_analises(appid, lingua, cursor))
    if saida.get('ok'):
        with _analises_lock:
            _analises_cache[chave] = (agora, saida)
    return saida
