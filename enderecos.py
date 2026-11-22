# -*- coding: utf-8 -*-
"""Que endereços é que a app pode pedir sozinha.

## Porque é que isto existe

O Ludus vai à rede por iniciativa própria, sem ninguém clicar em nada: ao
abrir a loja, o `_warm_link_alive_cache` manda verificar até 64 endereços em
segundo plano. Esses endereços vêm dos ficheiros JSON das fontes, que são
escritos por outras pessoas.

Sem esta guarda, quem controlasse um desses ficheiros punha a máquina de cada
utilizador a bater na rede local dele — no router, no NAS, no `127.0.0.1` — e
o resultado voltava à interface como o emblema de fonte do cartão. Um bit por
endereço chega para descobrir o que responde na rede de quem instalou a app.

## Porque é que não basta olhar para o texto

Recusar a palavra "localhost" não serve de nada. Isto é tudo o mesmo sítio:

    127.0.0.1   127.1   0x7f.0.0.1   2130706433   [::1]   localhost

e um nome de domínio qualquer pode resolver para `127.0.0.1` sem o dizer no
texto. Por isso resolve-se o nome e olha-se para os endereços IP — todos, não
só o primeiro, porque um nome pode devolver vários.

## O que isto não resolve, dito com todas as letras

Entre resolver o nome e ligar a ele há uma janela em que o DNS pode responder
outra coisa (*DNS rebinding*). Fechá-la obrigava a ligar ao IP já validado em
vez de ao nome, e isso é mexer no transporte do `requests`. Para o que está em
causa aqui — um oráculo de um bit sobre a rede local — a resolução chega.
Fica escrito para ninguém pensar que está mais fechado do que está.
"""

import ipaddress
import socket
from urllib.parse import urlsplit

ESQUEMAS = ("http", "https")

# Uma resposta de DNS por nome chega e sobra: a lista de endereços de um host
# não muda de segundo a segundo, e sem isto cada verificação de link pagava
# uma ida ao DNS.
_CACHE = {}
_CACHE_MAXIMO = 512


def _enderecos_do_nome(nome):
    """Todos os IPs para onde este nome aponta, ou None se não resolver."""
    if nome in _CACHE:
        return _CACHE[nome]
    try:
        infos = socket.getaddrinfo(nome, None)
    except (socket.gaierror, UnicodeError, ValueError, OSError):
        resultado = None
    else:
        resultado = sorted({info[4][0] for info in infos})
    if len(_CACHE) >= _CACHE_MAXIMO:
        _CACHE.clear()
    _CACHE[nome] = resultado
    return resultado


def _e_privado(ip):
    """Se este IP é de uma rede que não se pode pedir a partir daqui.

    O `is_global` do `ipaddress` já chumba loopback, privados, link-local,
    multicast e reservados. Os IPv6 mapeados de IPv4 (`::ffff:127.0.0.1`)
    passariam por cima dele, e por isso desembrulham-se primeiro.
    """
    try:
        endereco = ipaddress.ip_address(ip)
    except ValueError:
        return True                      # não se percebe: não se pede
    if getattr(endereco, "ipv4_mapped", None):
        endereco = endereco.ipv4_mapped
    return not endereco.is_global


def url_publica(url):
    """`(ok, motivo)` — se este endereço pode ser pedido pela app.

    Falha sempre fechada: um endereço que não se percebe, ou um nome que não
    resolve, é recusado. Não saber para onde se vai não é autorização.
    """
    if not isinstance(url, str) or not url.strip():
        return False, "empty address"

    try:
        partes = urlsplit(url.strip())
    except ValueError as erro:
        return False, "malformed address (%s)" % erro

    if partes.scheme.lower() not in ESQUEMAS:
        return False, "scheme not allowed: %s" % (partes.scheme or "(none)")

    try:
        nome = partes.hostname
    except ValueError as erro:
        return False, "malformed host (%s)" % erro
    if not nome:
        return False, "address without a host"

    # Um IP escrito à mão não precisa de DNS; um nome precisa.
    try:
        ipaddress.ip_address(nome)
        encontrados = [nome]
    except ValueError:
        encontrados = _enderecos_do_nome(nome)
        if not encontrados:
            return False, "host does not resolve: %s" % nome

    for ip in encontrados:
        if _e_privado(ip):
            return False, "private or local address: %s" % ip

    return True, ""


def limpar_cache():
    """Esquece o que o DNS disse. Serve aos testes e a quem mude de rede."""
    _CACHE.clear()
