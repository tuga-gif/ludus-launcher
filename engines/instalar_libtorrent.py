# -*- coding: utf-8 -*-
"""Instalar o libtorrent a pedido — e saber, antes de tentar, se vale a pena.

O motor Swarm precisa do libtorrent e o libtorrent não vem com a app. O painel
de download mostrava-o apagado, com o motivo, e ficava por aí: quem quisesse
resolver tinha de saber que existe um `pip`, qual é o Python que o backend usa,
e escrever o comando à mão.

O botão faz isso. O que ele **não** faz é fingir que consegue sempre.

## As duas vezes em que não dá, e porquê

**Num executável empacotado.** O `backend.exe` é um pacote fechado feito pelo
PyInstaller: não tem `site-packages` onde acrescentar seja o que for, e o que
lá não está no dia da compilação não passa a estar. Instalar aqui era escrever
ficheiros que ninguém ia ler. O sítio de o resolver é o `BUILD_EXE_FIXED.bat`.

**Num Python demasiado novo.** O libtorrent é código C++ compilado, portanto só
existe já feito para as versões de Python para que alguém o compilou. Hoje, em
Windows 64 bits, isso é do 3.9 ao 3.13 — tanto na versão 2.0.13 como na 2.1.1.
Em 3.14 não há, e o `pip` responde `No matching distribution found`. Compilar a
partir do código-fonte precisa do Boost e de um compilador de C++, demora horas
e falha quase sempre em Windows: não é caminho para um botão.

Nesses dois casos diz-se o que se passa e o que fazer, em vez de deixar o `pip`
falhar e mostrar o erro dele. `No matching distribution found for libtorrent`
não diz a ninguém que o problema é a versão do Python.
"""

import os
import subprocess
import sys

# As versões de Python para que há libtorrent já compilado em Windows 64 bits.
# Confirmado no PyPI: as rodas `win_amd64` das versões 2.0.13 e 2.1.1 vão de
# cp39 a cp313, e mais nenhuma.
PRIMEIRA_SUPORTADA = (3, 9)
ULTIMA_SUPORTADA = (3, 13)

# A mesma que o requirements.txt fixa. Não se instala "a mais recente": uma
# versão que ninguém experimentou aqui não é melhor por ser nova.
VERSAO = "2.0.13"

_TEMPO_LIMITE = 300


def _versao_do_python():
    return sys.version_info[0], sys.version_info[1]


def _texto(versao):
    return "%d.%d" % versao


def ja_instalado():
    try:
        import libtorrent  # noqa: F401
        return True
    except Exception:
        return False


def pode_instalar(empacotado=None, versao=None):
    """`(pode, motivo)` — o motivo é para se mostrar, não para se registar.

    Devolve o motivo já escrito para quem o vai ler no ecrã: quem carrega no
    botão quer saber o que fazer a seguir, não o que correu mal por dentro.
    """
    if empacotado is None:
        empacotado = bool(getattr(sys, "frozen", False))
    if versao is None:
        versao = _versao_do_python()

    if ja_instalado():
        return False, "O libtorrent já está instalado."
    if empacotado:
        return False, ("Esta é a versão instalada do Ludus, e o que ela traz "
                       "fica decidido quando é compilada. O libtorrent tem de "
                       "entrar na compilação, não daqui.")
    if versao < PRIMEIRA_SUPORTADA or versao > ULTIMA_SUPORTADA:
        return False, ("Não há libtorrent para o Python %s. Existe do %s ao %s "
                       "— o backend teria de correr numa dessas versões."
                       % (_texto(versao), _texto(PRIMEIRA_SUPORTADA),
                          _texto(ULTIMA_SUPORTADA)))
    return True, ""


def instalar(correr=None):
    """Instala o libtorrent. Devolve `(ok, mensagem)`.

    O `correr` é injectado para isto se poder testar sem instalar nada.

    Nunca levanta excepção: isto é um botão, e um botão que rebenta o pedido
    deixa quem carregou nele sem saber se instalou ou não.
    """
    pode, motivo = pode_instalar()
    if not pode:
        return False, motivo

    executar = correr or _pip
    try:
        codigo, saida = executar(["-m", "pip", "install",
                                  "libtorrent==" + VERSAO])
    except Exception as erro:
        return False, "Could not call pip: %s" % erro

    if codigo == 0:
        # Não se diz "pronto a usar": o módulo só entra num processo que arranque
        # depois disto. Prometer o contrário dava um Swarm que continua apagado
        # com uma mensagem a dizer que está instalado.
        return True, ("libtorrent %s installed. Close and open Ludus so "
                      "Swarm becomes available." % VERSAO)

    if "No matching distribution" in saida:
        return False, ("pip found no libtorrent for Python %s."
                       % _texto(_versao_do_python()))
    return False, _ultima_linha_util(saida) or "pip failed."


def _pip(argumentos):
    proc = subprocess.run([sys.executable] + argumentos,
                          capture_output=True, text=True,
                          encoding="utf-8", errors="replace",
                          timeout=_TEMPO_LIMITE,
                          creationflags=(0x08000000 if os.name == "nt" else 0))
    return proc.returncode, (proc.stdout or "") + (proc.stderr or "")


def _ultima_linha_util(saida):
    """A última linha com conteúdo. O pip diz o essencial no fim, e as
    anteriores são barras de progresso que não ajudam ninguém."""
    for linha in reversed((saida or "").splitlines()):
        linha = linha.strip()
        if linha:
            return linha[:200]
    return ""
