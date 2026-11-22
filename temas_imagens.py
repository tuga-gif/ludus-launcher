# -*- coding: utf-8 -*-
"""As imagens que um tema traz dentro de si: o logótipo e os ícones.

## Porque vão dentro do ficheiro, e não ao lado dele

Um tema com o logótipo num ficheiro à parte precisa de duas coisas para
funcionar: o `tema.json` e a imagem, no caminho certo, no mesmo repositório.
Quem publica tem de acertar nos dois, e quem instala fica dependente de o
segundo continuar lá.

Um logótipo tem uns quantos KB. Metê-lo dentro do JSON, em base64, custa mais
um terço disso e faz o tema passar a ser **um ficheiro**: arrasta-se, envia-se,
copia-se. Publicar deixa de ter passos.

Os fundos continuam de fora, por caminho no repositório. Um fundo é uma
fotografia, e essas têm megabytes -- não cabem num sítio que também vive no
`localStorage`.

## O que aqui não se confia

Nada. A cadeia que chega é escrita por outra pessoa.

Uma imagem que venha de fora nunca é reencaminhada como veio: é descodificada
até aos pixels e **gravada de novo** pelo Pillow, o que deita fora perfis,
EXIF, blocos de texto e o que mais lá estivesse escondido. A cadeia de base64
que sai daqui foi montada por nós a partir dos bytes que nós gravámos.

E só se aceitam três tipos, por assinatura e não pelo que o `data:` diz ser.
**SVG não entra** -- é o mesmo motivo da loja de assets: um SVG é um documento,
pode trazer `<script>` lá dentro, e um logótipo não precisa de ser um
documento.
"""

import base64
import io
import re

import assets_publicos_validacao as val


class ImagemRecusada(Exception):
    """A mensagem é para ser mostrada a quem está a fazer o tema."""


# Um logótipo é uma faixa; um ícone é um quadrado pequeno. Os limites não são
# só de tamanho de ficheiro: o tema inteiro vai para o `localStorage`, que
# ronda os 5 MB por origem, e um tema que não caiba lá não se aplica.
LOGO_MAX = (600, 200)
ICONE_MAX = (128, 128)
MAX_BYTES_IMAGEM = 400 * 1024
MAX_BYTES_TEMA = 1500 * 1024

_DATA_URI = re.compile(r"^data:image/(png|jpe?g|webp);base64,(?P<dados>[A-Za-z0-9+/=\s]+)$",
                       re.I)


def ler_data_uri(texto):
    """Os bytes de um `data:` de imagem, ou None se não for um."""
    if not isinstance(texto, str):
        return None
    achado = _DATA_URI.match(texto.strip())
    if not achado:
        return None
    try:
        return base64.b64decode(achado.group("dados"), validate=False)
    except Exception:
        return None


def _encolher(dados, maximo):
    """Grava de novo, e encolhe se for preciso. Devolve bytes de PNG."""
    from PIL import Image

    limpa = val.recodificar(dados)          # pixels, e mais nada
    largura_max, altura_max = maximo
    with Image.open(io.BytesIO(limpa)) as imagem:
        if imagem.width <= largura_max and imagem.height <= altura_max:
            return limpa
        copia = imagem.copy()
        # `thumbnail` mantém a proporção. Esticar o logótipo de outra pessoa
        # para caber numa caixa é estragá-lo em silêncio.
        copia.thumbnail((largura_max, altura_max), Image.LANCZOS)
        saida = io.BytesIO()
        copia.save(saida, format="PNG", optimize=True)
        return saida.getvalue()


def normalizar(texto, maximo, onde):
    """Uma imagem de fora -> um `data:` de PNG feito por nós.

    Levanta `ImagemRecusada` com uma frase que diz o que fazer.
    """
    dados = ler_data_uri(texto)
    if dados is None:
        raise ImagemRecusada(
            "%s: só PNG, JPEG ou WebP. SVG não entra -- um SVG é um documento "
            "e pode trazer código lá dentro." % onde)
    if len(dados) > val.MAX_BYTES:
        raise ImagemRecusada("%s: imagem grande de mais." % onde)

    try:
        limpa = _encolher(dados, maximo)
    except val.AssetRecusado as recusa:
        raise ImagemRecusada("%s: %s" % (onde, recusa))
    except Exception as e:
        raise ImagemRecusada("%s: não consegui ler a imagem (%s)." % (onde, e))

    if len(limpa) > MAX_BYTES_IMAGEM:
        raise ImagemRecusada(
            "%s: mesmo depois de encolhida tem %d KB, e o limite é %d KB. "
            "Uma imagem com menos cores ou mais pequena resolve."
            % (onde, len(limpa) // 1024, MAX_BYTES_IMAGEM // 1024))

    return "data:image/png;base64," + base64.b64encode(limpa).decode("ascii")
