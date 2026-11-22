# -*- coding: utf-8 -*-
"""Obtém a playlist de áudio dos trailers HLS da Steam.

Alguns manifestos separam o áudio do vídeo. Como a versão light de hls.js
usada pelo Ludus não inclui o controlador de faixas alternativas, o cliente
toca essa playlist num elemento audio sincronizado com o vídeo.
"""

import re
import time
import urllib.parse
import urllib.request

HOSTS = ("video.akamai.steamstatic.com", "video.cloudflare.steamstatic.com")

# O manifesto não muda; o que muda é o jogo. Uma hora chega para não repetir o
# pedido em cada visita e não guardar endereços que expiraram.
_VALIDO_SEGUNDOS = 3600
_MAX_ENTRADAS = 400
_cache = {}

_MEDIA_AUDIO = re.compile(
    r'^#EXT-X-MEDIA:(?=[^\r\n]*TYPE=AUDIO)[^\r\n]*URI="([^"]+)"', re.M)


def _log(*a):
    try:
        print("[TRAILER]", *a)
    except Exception:
        pass


def _host_permitido(url):
    try:
        return urllib.parse.urlparse(url).hostname in HOSTS
    except Exception:
        return False


def _arrumar():
    if len(_cache) <= _MAX_ENTRADAS:
        return
    velhas = sorted(_cache.items(), key=lambda p: p[1][0])[:len(_cache) // 3]
    for chave, _ in velhas:
        _cache.pop(chave, None)


def audio_do_manifesto(url_do_manifesto, buscar=None):
    """O endereço da playlist de áudio, ou '' se o manifesto não tiver uma.

    `buscar` existe para os testes: recebe um endereço e devolve o texto.
    """
    if not url_do_manifesto or not _host_permitido(url_do_manifesto):
        return ""

    agora = time.time()
    guardado = _cache.get(url_do_manifesto)
    if guardado and agora - guardado[0] < _VALIDO_SEGUNDOS:
        return guardado[1]

    try:
        if buscar is None:
            pedido = urllib.request.Request(
                url_do_manifesto,
                headers={"User-Agent": "Mozilla/5.0", "Accept": "*/*"})
            with urllib.request.urlopen(pedido, timeout=12) as resposta:
                # Um manifesto tem uns kilobytes. Ler mais do que isto seria
                # deixar uma resposta de fora decidir quanta memoria se gasta.
                texto = resposta.read(96 * 1024).decode("utf-8", "replace")
        else:
            texto = buscar(url_do_manifesto) or ""
    except Exception as erro:
        _log("ler manifesto:", erro)
        return ""

    achado = _MEDIA_AUDIO.search(texto)
    if not achado:
        _cache[url_do_manifesto] = (agora, "")
        _arrumar()
        return ""

    # Resolvido contra o endereço do próprio manifesto. Um `URI` absoluto para
    # outro sítio não passa no teste do host logo a seguir.
    absoluto = urllib.parse.urljoin(url_do_manifesto, achado.group(1))
    if not _host_permitido(absoluto):
        _log("URI de audio fora dos hosts da Steam:", absoluto[:80])
        absoluto = ""

    _cache[url_do_manifesto] = (agora, absoluto)
    _arrumar()
    return absoluto
