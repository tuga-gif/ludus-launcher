# -*- coding: utf-8 -*-
"""
Ligações HTTPS às fontes de ROMs.

O ``downloads.romspedia.com`` já teve o certificado expirado (outubro de 2026).
Para esses anfitriões, a sessão ``requests`` ignora só a data do certificado; a
cadeia e o nome do anfitrião continuam a ser verificados. O aria2c não tem esta
opção (ou verifica tudo ou nada), por isso verifica sempre tudo e, se falhar, o
download passa para o ``requests``.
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
