# -*- coding: utf-8 -*-
"""Quanto espaço cada jogo ocupa, e o que é seguro apagar.

O Ludus instala jogos e nunca mais fala do assunto. Quem tiver o disco cheio
não tem, dentro da app, maneira nenhuma de saber qual dos jogos está a ocupar
oitenta gigabytes — e a única coisa parecida que existia era uma extensão que
dava dois totais: a pasta de downloads e a pasta de dados. Um total não diz a
ninguém o que apagar.

## Arquivar, e não apagar

A ideia vem das consolas, e é boa: apagar os ficheiros do jogo e **manter tudo
o resto** — o jogo continua na biblioteca, com a capa, o tempo jogado e as
conquistas, e ganha um botão para o voltar a transferir. Os saves nunca são
tocados.

Apagar um jogo da biblioteca é dizer «não quero saber deste jogo». Libertar
espaço é outra coisa completamente diferente, e a app não tinha maneira de
distinguir as duas.

## A parte perigosa

Isto apaga ficheiros do disco de quem usa a app, e isso não se desfaz. As
regras estão aqui, em funções puras, para poderem ser lidas e corridas sem
nada à volta:

  * só se apaga um caminho que a **própria app registou** como pasta de
    instalação. Nunca um caminho que venha de um pedido;
  * e só se ele estiver **contido** numa das raízes conhecidas — a comparação
    é feita em `realpath`, com igualdade ou prefixo mais separador, para um
    `..` ou uma ligação simbólica não saírem da pasta;
  * nunca uma raiz inteira. Apagar a pasta de downloads porque um jogo foi lá
    parar directamente levava tudo o resto atrás;
  * nunca um jogo instalado pela Steam. Esses ficheiros são dela, e apagá-los
    por baixo dela deixa-a a acreditar que o jogo está instalado.
"""

import os


# ---- inicio das regras do que se pode apagar ----
# Puras: recebem caminhos e devolvem uma decisao. E o que o
# tests/test_dados_do_disco.py corre.

def _normalizar(caminho):
    """O caminho real, sem `..`, sem ligacoes simbolicas e sem barra no fim.

    A comparacao tem de ser feita depois disto: `downloads/../../Windows` e um
    caminho que parece estar dentro da pasta e nao esta.
    """
    if not caminho:
        return ""
    try:
        return os.path.realpath(str(caminho)).rstrip(os.sep) or os.sep
    except Exception:
        return ""


def esta_contido(caminho, raiz):
    """Se `caminho` esta mesmo dentro de `raiz`.

    Prefixo mais separador, e nao so prefixo: sem o separador, uma pasta
    chamada `Downloads-antigos` passava por estar dentro de `Downloads`.
    """
    c, r = _normalizar(caminho), _normalizar(raiz)
    if not c or not r:
        return False
    return c == r or c.startswith(r + os.sep)


def pode_apagar(caminho, raizes, e_da_steam=False):
    """`(True, None)` ou `(False, motivo)`.

    O motivo e devolvido para ser mostrado a quem carregou no botao: um
    "nao da" sem explicacao faz a pessoa tentar outra vez.
    """
    c = _normalizar(caminho)
    if not c:
        return False, "I do not know where this game is installed."
    if e_da_steam:
        return False, ("This game was installed by Steam. Remove it from there — "
                       "the files belong to it, and deleting them behind its "
                       "back leaves it thinking they are still here.")
    if not os.path.isdir(c):
        return False, "This game's folder no longer exists."

    for raiz in raizes or []:
        r = _normalizar(raiz)
        if not r:
            continue
        # Nunca a raiz inteira. Um jogo que tenha sido descarregado
        # directamente para a pasta de downloads levava tudo o resto atras.
        if c == r:
            return False, ("This game's files sit loose in the downloads folder, "
                           "not in a folder of their own. Deleting there "
                           "would take everything else with them.")
        if esta_contido(c, r):
            return True, None

    return False, ("This game's folder is outside the Ludus folders. To be "
                   "safe, only what the app installed gets deleted.")


def formatar_bytes(quantos):
    """Para se ler de relance. Uma casa decimal a partir de GB: `84.3 GB` diz
    o que `84 GB` esconde, e `84.31 GB` nao acrescenta nada."""
    try:
        n = float(quantos or 0)
    except (TypeError, ValueError):
        return "0 B"
    if n < 1024:
        return "%d B" % int(n)
    for unidade, casas in (("KB", 0), ("MB", 0), ("GB", 1), ("TB", 2)):
        n /= 1024.0
        if n < 1024 or unidade == "TB":
            return ("%." + str(casas) + "f %s") % (n, unidade)
    return "%.2f TB" % n
# ---- fim das regras do que se pode apagar ----


def tamanho_da_pasta(caminho, tecto_de_ficheiros=200000):
    """Quantos bytes ocupa, ou 0.

    O tecto existe por uma razao pratica: isto corre a pedido de um ecra, e
    uma pasta com um milhao de ficheiros pequenos deixava a resposta pendurada
    minutos. Ao bater no tecto devolve o que somou ate ali -- um numero
    aproximado a horas mostra-se; um ecra que nunca carrega, nao.
    """
    total = 0
    contados = 0
    try:
        for raiz, _pastas, ficheiros in os.walk(caminho):
            for nome in ficheiros:
                try:
                    total += os.path.getsize(os.path.join(raiz, nome))
                except OSError:
                    pass
                contados += 1
                if contados >= tecto_de_ficheiros:
                    return total
    except Exception:
        pass
    return total


def espaco_livre(caminho):
    """Bytes livres no disco onde este caminho vive, ou None."""
    try:
        return os.statvfs(caminho).f_bavail * os.statvfs(caminho).f_frsize
    except AttributeError:
        # Windows nao tem statvfs.
        try:
            import shutil
            return shutil.disk_usage(caminho).free
        except Exception:
            return None
    except Exception:
        return None
