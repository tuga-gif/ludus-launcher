# -*- coding: utf-8 -*-
"""
Ligações HTTPS às fontes de ROMs.

O anfitrião que serve os ficheiros do Romspedia (``downloads.romspedia.com``)
deixou o certificado expirar a 14/10/2026. O site em si (``www.romspedia.com``)
continua com um certificado válido, por isso a procura do jogo funciona e só o
download é que rebenta, com:

    [SSL: CERTIFICATE_VERIFY_FAILED] certificate verify failed:
    certificate has expired

Quem tem o certificado expirado é a fonte, não o Ludus, e não há nada do nosso
lado que o renove. Para o download voltar a andar, este módulo abre uma excepção
só para os anfitriões listados em ``ANFITRIOES_COM_VALIDADE_TOLERADA`` e só
quanto à data: a cadeia de certificação e o nome do anfitrião continuam a ser
verificados como em qualquer outra ligação. Se a fonte renovar o certificado,
nada aqui precisa de mudar — deixar de verificar a data não impede que um
certificado válido passe.
"""

import ssl
import urllib.parse

try:
    import requests as http_requests
    from requests.adapters import HTTPAdapter
    _DEPS_OK = True
except ImportError:
    _DEPS_OK = False

# X509_V_FLAG_NO_CHECK_TIME. O módulo ssl do Python não dá nome a esta flag,
# mas passa-a ao OpenSSL, que é quem a usa para saltar a verificação da data.
_NAO_VERIFICAR_VALIDADE = 0x200000

# Anfitriões cujo certificado está expirado na origem. Manter esta lista curta
# e explícita: cada entrada é uma excepção à verificação normal.
ANFITRIOES_COM_VALIDADE_TOLERADA = frozenset({
    "downloads.romspedia.com",
})


def anfitriao_tolerado(url: str) -> bool:
    """Diz se o anfitrião do URL é um daqueles cujo certificado já expirou."""
    try:
        anfitriao = urllib.parse.urlsplit(url).hostname or ""
    except Exception:
        return False
    return anfitriao.lower() in ANFITRIOES_COM_VALIDADE_TOLERADA


def _contexto_sem_verificar_validade() -> ssl.SSLContext:
    """Contexto TLS normal, mas sem olhar para as datas do certificado."""
    contexto = ssl.create_default_context()
    contexto.verify_flags |= _NAO_VERIFICAR_VALIDADE
    return contexto


class _AdaptadorValidadeTolerada(HTTPAdapter if _DEPS_OK else object):
    """Adaptador do requests que usa o contexto tolerante à data."""

    def init_poolmanager(self, *args, **kwargs):
        kwargs["ssl_context"] = _contexto_sem_verificar_validade()
        return super().init_poolmanager(*args, **kwargs)

    def proxy_manager_for(self, *args, **kwargs):
        kwargs["ssl_context"] = _contexto_sem_verificar_validade()
        return super().proxy_manager_for(*args, **kwargs)


def aplicar_tolerancia_de_validade(sessao) -> None:
    """Liga o adaptador tolerante apenas aos anfitriões da lista."""
    if not _DEPS_OK:
        return
    adaptador = _AdaptadorValidadeTolerada()
    for anfitriao in ANFITRIOES_COM_VALIDADE_TOLERADA:
        sessao.mount(f"https://{anfitriao}", adaptador)


def argumentos_aria2c(url: str) -> list:
    """
    Argumentos extra para o aria2c quando o destino tem o certificado expirado.

    O aria2c não sabe ignorar só a data — ou verifica o certificado todo, ou não
    verifica nada. Como o link vem de uma página que já foi lida por HTTPS
    verificado e isto está limitado aos anfitriões conhecidos, desligar a
    verificação neste caso é preferível a não haver download nenhum.
    """
    if anfitriao_tolerado(url):
        return ["--check-certificate=false"]
    return []
