"""Valida, descarrega e guarda imagens externas em cache.

Inclui cache de falhas e composição de capas verticais. A escolha da imagem
de cada jogo fica no backend. As funções deste módulo não dependem de Flask.
"""

import hashlib as _img_hashlib
import io
import os
import threading
import time
from urllib.parse import urljoin as _urljoin, urlparse as _urlparse

import requests as http_requests

from caminhos import CACHE_FOLDER as PASTA_CACHE_IMAGENS
from consola import security_log as log_seguranca, safe_print
from steam_api import _steam_asset_url

try:
    from PIL import Image as PILImage
except ImportError:
    PILImage = None


IMG_CACHE_DIR = PASTA_CACHE_IMAGENS
try:
    os.makedirs(IMG_CACHE_DIR, exist_ok=True)
except Exception:
    pass

_IMG_DISK_TTL   = 30 * 24 * 3600     # 30 dias
_IMG_NEG_TTL    = 15 * 60            # não repetir buscas falhadas durante 15 min
_img_neg_cache  = {}
_img_neg_lock   = threading.Lock()
_IMG_EXT_CT     = (('.jpg', 'image/jpeg'), ('.png', 'image/png'), ('.webp', 'image/webp'))

# Sessão HTTP partilhada: reaproveita as ligações TLS ao CDN da Steam em vez de
# abrir uma nova por cada imagem (era isto que tornava o carregamento lento).
_img_session = http_requests.Session()
try:
    _img_adapter = http_requests.adapters.HTTPAdapter(
        pool_connections=16, pool_maxsize=64, max_retries=0)
    _img_session.mount('https://', _img_adapter)
    _img_session.mount('http://', _img_adapter)
except Exception:
    pass
_img_session.headers.update({
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    'Referer': 'https://store.steampowered.com/',
    'Accept': 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
})

# Só destes sítios é que se aceita ir buscar uma imagem. Sem esta lista, um
# endereço da rede local fazia este servidor ir lá buscar o que estivesse — e
# devolver o resultado a quem pediu.
_ALLOWED_IMG_HOSTS = (
    'steamstatic.com', 'steampowered.com', 'steamgriddb.com',
    'akamaihd.net', 'epicgames.com', 'egdata.app',
)

# As cores da imagem de substituição. O jogo escolhe sempre a mesma, pelo id,
# para a loja não mudar de cor de cada vez que se abre.
_PLACEHOLDER_TINTS = ('#0A60D6', '#3f7fe0', '#5b6fd8', '#2f8fc4', '#4a63c9', '#1f74cc')


def _img_cache_base(key):
    h = _img_hashlib.sha1(key.encode('utf-8')).hexdigest()
    return os.path.join(IMG_CACHE_DIR, h[:2], h)


def _img_cache_lookup(key):
    """Devolve (bytes, content_type) se a imagem estiver em cache e fresca."""
    base = _img_cache_base(key)
    for ext, ct in _IMG_EXT_CT:
        path = base + ext
        try:
            if not os.path.isfile(path):
                continue
            if time.time() - os.path.getmtime(path) > _IMG_DISK_TTL:
                continue
            with open(path, 'rb') as f:
                data = f.read()
            if data:
                return data, ct
        except Exception:
            continue
    return None


def _img_cache_store(key, content, ct):
    if not content:
        return
    ext = '.png' if 'png' in ct else ('.webp' if 'webp' in ct else '.jpg')
    path = _img_cache_base(key) + ext
    try:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        tmp = path + '.tmp'
        with open(tmp, 'wb') as f:
            f.write(content)
        os.replace(tmp, path)
    except Exception:
        pass


def _img_neg_hit(key):
    with _img_neg_lock:
        ts = _img_neg_cache.get(key, 0)
    return ts and (time.time() - ts) < _IMG_NEG_TTL


def _img_neg_mark(key):
    with _img_neg_lock:
        _img_neg_cache[key] = time.time()


def _is_allowed_img_url(url):
    try:
        p = _urlparse(url)
        if p.scheme not in ('http', 'https'):
            return False
        host = (p.hostname or '').lower()
        return any(host == h or host.endswith('.' + h) for h in _ALLOWED_IMG_HOSTS)
    except Exception:
        return False


def _proxy_image_url(url, timeout=6):
    """Descarrega uma imagem de um host da lista. None se não servir.

    Os redireccionamentos são seguidos **à mão**, e cada salto volta a passar
    pela lista de hosts. Deixá-los ao `requests` era deixar o primeiro host
    decidir o segundo: um `302` de um host permitido para `127.0.0.1` ou para
    um endereço da rede local fazia este servidor ir lá buscar o que
    estivesse -- e devolver o resultado a quem pediu.
    """
    conteudo, _ = _proxy_image_url_detalhado(url, timeout)
    return conteudo


def _proxy_image_url_detalhado(url, timeout=6):
    """Como o `_proxy_image_url`, mas diz também se a resposta foi conclusiva.

    Devolve `(resultado, conclusiva)`. `conclusiva` é True quando se ficou a
    saber alguma coisa de facto: a Steam respondeu e não tem a imagem, ou o
    endereço nem sequer é de um sítio permitido. É False quando a pergunta
    ficou sem resposta — um timeout, a ligação a cair, um 5xx do outro lado.

    A diferença existe por causa de quem chama isto: a cache negativa guarda
    falhas durante quinze minutos, e o `_img_session` está montado com
    `max_retries=0`. Sem separar as duas coisas, um único soluço de rede
    apagava da loja durante um quarto de hora uma capa que está lá.
    """
    if not _is_allowed_img_url(url):
        return None, True
    try:
        saltos = 0
        while True:
            r = _img_session.get(url, timeout=timeout, allow_redirects=False)
            if r.status_code in (301, 302, 303, 307, 308):
                # Três chega para o encaminhamento normal de um CDN. Mais do
                # que isso é uma cadeia a levar a algum lado, ou um ciclo.
                saltos += 1
                if saltos > 3:
                    return None, True
                seguinte = r.headers.get("Location") or ""
                url = _urljoin(url, seguinte)
                if not _is_allowed_img_url(url):
                    log_seguranca("redireccionamento de imagem para fora da "
                                   "lista: " + url[:120])
                    return None, True
                continue
            break
        if r.status_code == 200 and r.content:
            ct = r.headers.get('Content-Type', 'image/jpeg')
            if 'image' in ct or ct == 'application/octet-stream':
                return (r.content, ct), True
        # O outro lado respondeu. Se foi um erro dele (5xx), pode estar apenas
        # a passar mal e valer a pena perguntar outra vez daqui a pouco.
        return None, r.status_code < 500
    except Exception:
        return None, False


def _cover_svg_placeholder(game_id, game_name=''):
    letter = (game_name[:1].upper() if game_name else str(game_id)[-1])
    tint = _PLACEHOLDER_TINTS[int(game_id) % len(_PLACEHOLDER_TINTS)]
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450" viewBox="0 0 300 450">'
        f'<rect width="300" height="450" fill="#0e1015"/>'
        f'<rect width="300" height="450" fill="{tint}" opacity="0.12"/>'
        f'<rect x="0" y="0" width="300" height="3" fill="{tint}" opacity="0.75"/>'
        f'<text x="150" y="212" font-family="Inter,system-ui,sans-serif" font-size="92" font-weight="700" '
        f'fill="{tint}" opacity="0.85" text-anchor="middle" dominant-baseline="middle">{letter}</text>'
        f'<text x="150" y="300" font-family="Inter,system-ui,sans-serif" font-size="12" '
        f'letter-spacing="2" fill="#4a4d55" text-anchor="middle">{game_id}</text>'
        f'</svg>'
    )


def _is_landscape_cover_url(url):
    if not url:
        return False
    u = url.lower().split('?')[0]
    LANDSCAPE_PATTERNS = (
        'header.jpg', 'header_292x136.jpg', 'header_460x215.jpg',
        'capsule_231x87.jpg', 'capsule_467x181.jpg', 'capsule_616x353.jpg',
        'capsule_sm_120.jpg', 'capsule_184x69.jpg',
        '/capsule_image', 'ss_', 'library_hero',
    )
    return any(p in u for p in LANDSCAPE_PATTERNS)


def _compose_portrait_cover(img_bytes):
    if PILImage is None:
        return None
    try:
        from PIL import ImageFilter as _F
    except Exception:
        _F = None
    try:
        W, H = 600, 900
        src = PILImage.open(io.BytesIO(img_bytes)).convert('RGB')
        sw, sh = src.size
        if sw == 0 or sh == 0 or sh >= sw:
            return None
        scale = max(W / sw, H / sh)
        bw, bh = max(1, int(sw * scale)), max(1, int(sh * scale))
        bg = src.resize((bw, bh), PILImage.LANCZOS)
        left, top = (bw - W) // 2, (bh - H) // 2
        bg = bg.crop((left, top, left + W, top + H))
        if _F is not None:
            bg = bg.filter(_F.GaussianBlur(28))
        bg = PILImage.blend(bg, PILImage.new('RGB', (W, H), (0, 0, 0)), 0.38)
        fh = max(1, int(sh * (W / sw)))
        fg = src.resize((W, fh), PILImage.LANCZOS)
        bg.paste(fg, (0, (H - fh) // 2))
        out = io.BytesIO()
        bg.save(out, format='JPEG', quality=95)
        return out.getvalue()
    except Exception as e:
        safe_print(f'[cover] compose erro: {e}')
        return None


def _steam_image_candidates(appid, filename, prefer_api=False):
    """Gera os URLs candidatos por ordem de custo.

    Primeiro o CDN directo (funciona para a esmagadora maioria dos jogos e não
    exige qualquer pedido extra); só se esses falharem é que se consulta a API
    de assets da Steam — que era, antes, feita sempre e para cada imagem, o que
    acrescentava um round-trip à Steam por cada capa mostrada.

    Com prefer_api=True a ordem inverte-se: usa-se quando o cliente já tentou o
    CDN directo e falhou (jogos recentes, cujos ficheiros têm nome em hash),
    evitando repetir do lado do servidor um pedido que já se sabe que falha.
    """
    cdn_urls = [
        f'https://cdn.cloudflare.steamstatic.com/steam/apps/{appid}/{filename}',
        f'https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/{appid}/{filename}',
    ]
    if prefer_api:
        resolved = _steam_asset_url(appid, filename)
        if resolved:
            yield resolved
            cdn_urls = [u for u in cdn_urls if u != resolved]
        for url in cdn_urls:
            yield url
        return

    seen = set()
    for url in cdn_urls:
        if url not in seen:
            seen.add(url)
            yield url
    resolved = _steam_asset_url(appid, filename)
    if resolved and resolved not in seen:
        yield resolved
