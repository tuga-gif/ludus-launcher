# -*- coding: utf-8 -*-
"""O que uma fonte pode pôr dentro do Ludus.

As fontes que vêm de origem apontam todas para a mesma conta de GitHub Pages.
Não há assinatura nem fixação: o que essa conta servir passa a ser o catálogo
de descarregamentos de todas as instalações. Quem a perder escolhe o que
aparece a toda a gente.

Isso é uma dependência, não um defeito — vive-se com ela. O que este ficheiro
faz é limitar o que ela consegue injectar, que é a diferença entre "confiamos
na fonte" e "confiamos na fonte para o que ela precisa de fazer".

O que passa:

  * endereços `magnet:` e `http(s)://`. Um `file://`, um `javascript:`, um
    `data:` ou um caminho UNC não são endereços de descarregamento.
  * entradas com pelo menos um endereço utilizável.
  * até `TECTO_ENTRADAS` entradas, com títulos até `TECTO_TITULO`.

## Porque é que a entrada má sai sozinha

Um tema recusa-se inteiro à primeira cor inválida, porque as cores dependem
umas das outras e uma cor trocada dá um tema que ninguém desenhou. Aqui é o
contrário: as entradas são independentes, e deitar a lista fora por causa de
uma linha estragada transformava o erro de quem escreve o JSON numa avaria
para quem o usa. Sai a entrada, fica o resto.
"""

import datetime
import re

ESQUEMAS_DE_DESCARREGAMENTO = ("magnet:", "http://", "https://")

TECTO_ENTRADAS = 100000
TECTO_TITULO = 400
TECTO_URIS = 40
TECTO_ENDERECO = 8192

# Caracteres que um endereço não devia trazer em bruto e que as fontes trazem
# na mesma: 356 das 63 mil ligações das fontes de novembro de 2026 tinham um
# apóstrofo ou um espaço no nome ("dn=Happy's+Humble+Burger+Cult"). Deitá-las
# fora tirava jogos a quem os procura, por isso codificam-se — `%27` é o mesmo
# apóstrofo para o servidor e para o cliente de torrents, e deixa de ser uma
# plica para o HTML onde o endereço vai parar (`data-magnet="..."`).
_A_CODIFICAR = {'"': "%22", "'": "%27", "<": "%3C", ">": "%3E", "`": "%60", " ": "%20"}
_CODIFICAR = re.compile("[" + re.escape("".join(_A_CODIFICAR)) + "]")
# Um endereço com uma mudança de linha ou outro carácter de controlo não se
# conserta: recusa-se.
_DE_CONTROLO = re.compile(r"[\x00-\x1f\x7f]")


def sanear_endereco(valor):
    """O endereço sem caracteres que o partam em HTML, ou "" se não servir."""
    if not endereco_utilizavel(valor):
        return ""
    return _CODIFICAR.sub(lambda achado: _A_CODIFICAR[achado.group(0)], valor.strip())


# Campos que a app lê de uma entrada. O que não estiver aqui não passa: uma
# fonte não tem razão nenhuma para acrescentar campos que ninguém pediu.
CAMPOS = ("title", "name", "fileSize", "file_size", "uploadDate",
          "upload_date", "magnetUrl", "magnet_url", "magnet", "uri", "url",
          "link", "download")


def endereco_utilizavel(valor):
    """Se isto é um endereço por onde se possa descarregar alguma coisa."""
    if not isinstance(valor, str):
        return False
    limpo = valor.strip()
    if not limpo:
        return False
    # `//maquina/partilha` e `\\maquina\partilha` são caminhos de rede, e o
    # primeiro passaria por um teste que só olhasse ao esquema.
    if limpo.startswith("//") or limpo.startswith("\\\\"):
        return False
    if _DE_CONTROLO.search(limpo) or len(limpo) > TECTO_ENDERECO:
        return False
    return limpo.lower().startswith(ESQUEMAS_DE_DESCARREGAMENTO)


def _uris_da_entrada(entrada):
    """Os endereços utilizáveis desta entrada, sem repetições e por ordem."""
    brutos = entrada.get("uris")
    if isinstance(brutos, str):
        brutos = [brutos]
    if not isinstance(brutos, (list, tuple)):
        brutos = []

    # Algumas fontes escrevem o endereço num campo solto em vez de na lista.
    for campo in ("magnetUrl", "magnet_url", "magnet", "uri", "url",
                  "link", "download"):
        valor = entrada.get(campo)
        if isinstance(valor, str):
            brutos = list(brutos) + [valor]

    vistos = set()
    saida = []
    for bruto in brutos:
        # Uma entrada pode trazer o endereço dentro de um dicionário.
        if isinstance(bruto, dict):
            bruto = bruto.get("url") or bruto.get("uri") or ""
        limpo = sanear_endereco(bruto)
        if not limpo:
            continue
        if limpo in vistos:
            continue
        vistos.add(limpo)
        saida.append(limpo)
        if len(saida) >= TECTO_URIS:
            break
    return saida


def limpar_entradas(entradas, tecto_entradas=TECTO_ENTRADAS):
    """As entradas de uma fonte, sem o que não devia lá estar.

    Devolve sempre uma lista. Lixo à entrada dá lista vazia, não excepção:
    isto corre no arranque e uma fonte estragada não pode travar a app.
    """
    if not isinstance(entradas, (list, tuple)):
        return []

    saida = []
    for entrada in entradas:
        if not isinstance(entrada, dict):
            continue

        uris = _uris_da_entrada(entrada)
        if not uris:
            continue

        limpa = {}
        for campo in CAMPOS:
            valor = entrada.get(campo)
            if isinstance(valor, str) and valor.strip():
                limpa[campo] = valor.strip()[:TECTO_TITULO]
        limpa["uris"] = uris

        # Um campo solto que tenha ficado com um endereço recusado sairia a
        # dizer ao resto da app que existe um link quando já não existe.
        for campo in ("magnetUrl", "magnet_url", "magnet", "uri", "url",
                      "link", "download"):
            if campo in limpa:
                saneado = sanear_endereco(limpa[campo])
                if saneado:
                    limpa[campo] = saneado
                else:
                    del limpa[campo]

        saida.append(limpa)
        if len(saida) >= tecto_entradas:
            break

    return saida


# ── Frescura ────────────────────────────────────────────────────────────────
#
# O ficheiro de uma fonte é uma cópia, e uma cópia pode deixar de ser
# actualizada sem ninguém dar por isso: em novembro de 2026 os seis espelhos
# desta instalação tinham a última entrada em 23 de julho, e um jogo de outubro
# aparecia noutro launcher com quatro repacks e aqui com nenhum. A app não
# consegue pôr lá o que o ficheiro não traz, mas consegue dizê-lo.

DIAS_ATE_ESTAR_PARADA = 45

_DATA_ISO = re.compile(r'^((?:19|20)\d\d)-(\d\d)-(\d\d)')


def data_mais_recente(entradas):
    """A data ("AAAA-MM-DD") da entrada mais nova, ou "" se nenhuma trouxer data."""
    mais_nova = ""
    for entrada in entradas or ():
        valor = entrada.get("uploadDate") or entrada.get("upload_date") or ""
        achado = _DATA_ISO.match(valor) if isinstance(valor, str) else None
        if achado and achado.group(0) > mais_nova:
            mais_nova = achado.group(0)
    return mais_nova


def esta_parada(data, hoje):
    """Se uma fonte cuja entrada mais nova é de `data` deixou de ser actualizada.

    `hoje` é um `datetime.date`. Sem data não se sabe, e não se acusa.
    """
    achado = _DATA_ISO.match(data or "")
    if not achado:
        return False
    try:
        ultima = datetime.date(*(int(parte) for parte in achado.groups()))
    except ValueError:
        return False
    return (hoje - ultima).days > DIAS_ATE_ESTAR_PARADA


# ── Tamanhos ────────────────────────────────────────────────────────────────
#
# Cada fonte escreve o tamanho à sua maneira: "56.7 GB" na maioria, "3.63 ГБ"
# em cerca de 280 entradas da Xatab, "46.9 gb", "435MB", "N/A", "16..62 GB",
# e a FitGirl no site "from 56.7 GB". A janela de instalar mostrava o texto
# tal e qual. Aqui fica tudo com a mesma cara; o que já vinha bem não muda.

_UNIDADES = {
    'b': 'B', 'kb': 'KB', 'mb': 'MB', 'gb': 'GB', 'tb': 'TB',
    'kib': 'KiB', 'mib': 'MiB', 'gib': 'GiB', 'tib': 'TiB',
    'кб': 'KB', 'мб': 'MB', 'гб': 'GB', 'тб': 'TB',
}
_NUMERO_E_UNIDADE = re.compile(r'(\d)\s*(kib|mib|gib|tib|kb|mb|gb|tb|кб|мб|гб|тб|b)\b',
                               re.IGNORECASE)


def _de_bytes(quantos):
    megas = quantos / 1048576
    if megas < 1024:
        return str(round(megas)) + " MB"
    return str(round(megas / 1024, 2)) + " GB"


def tamanho_legivel(valor):
    """O tamanho de uma entrada como texto para mostrar, ou "" se não houver."""
    if isinstance(valor, bool) or valor is None:
        return ""
    if isinstance(valor, (int, float)):
        return _de_bytes(valor) if valor > 0 else ""
    texto = str(valor).strip()
    if texto.isdigit():
        return _de_bytes(int(texto)) if int(texto) > 0 else ""
    if not re.search(r'\d', texto):
        return ""
    texto = re.sub(r'^(?:from|de|от)\s+', '', texto, flags=re.IGNORECASE)
    texto = re.sub(r'(\d)\.{2,}(\d)', r'\1.\2', texto)
    texto = _NUMERO_E_UNIDADE.sub(
        lambda m: m.group(1) + ' ' + _UNIDADES[m.group(2).lower()], texto)
    # O tamanho vem de fora (o JSON da fonte, o texto do site da FitGirl) e
    # vai parar a HTML. Num tamanho não há razão para "<", aspas ou "&": fica
    # só o que um tamanho pode ter ("1.8/2.3 GB", "32.0 ~ 245.1 GB",
    # "130 GB (Torrent)").
    texto = re.sub(r'[^\w .,/~()+\-]', '', texto)
    return re.sub(r'\s+', ' ', texto).strip()[:60]
