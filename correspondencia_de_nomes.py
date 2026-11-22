# -*- coding: utf-8 -*-
"""Dizer se o título de uma entrada de fonte é o jogo que se procura.

O nome vem da loja ("Call of Duty®: Modern Warfare® 4") e o título vem de quem
fez o repack ("Call of Duty: Modern Warfare 4 – v13.1.29465156 (Campaign
Only)"). Os dois escrevem o mesmo jogo de maneiras diferentes, e o trabalho
daqui é deitar fora o que não distingue jogos — versões, etiquetas, palavras
de edição, ® e ™ — sem deitar fora o que distingue.

## O que distingue

Comparar só as palavras não chega. "Call of Duty 4: Modern Warfare" (2007)
tem exactamente as mesmas palavras que "Call of Duty: Modern Warfare 4"
(2026), e era isso que punha o repack de 2007 na janela do jogo de 2026. Por
isso, para além das palavras em comum:

  * **a ordem** — as palavras que os dois partilham têm de aparecer pela mesma
    ordem. O "4" a seguir a "duty" não é o "4" a seguir a "warfare".
  * **os números** — um título não pode trazer um número que o nome não tem
    ("Modern Warfare 3" não é "Modern Warfare"), e o último número do nome,
    que é quase sempre o da sequela, tem de estar no título ("Left 4 Dead"
    não é "Left 4 Dead 2"). Numerais romanos contam como os árabes.
  * **o ano** — quando se sabe o ano do jogo e o título traz um entre
    parênteses, não podem estar a mais de um ano de distância.

## O núcleo do título

Os títulos trazem atrás do nome tudo o que lhes apetece: "+ 4 Bonus
Soundtracks", "Free Download", ", v9.7", "| RePack". Esses números não são o
da sequela, por isso o título é cortado no primeiro separador destes antes de
se comparar. O hífen simples fica: é com ele que muitos repacks escrevem o
subtítulo ("Black Ops - Collection Edition").
"""
import re

LIMITE_POR_OMISSAO = 70

_EDICOES = re.compile(
    r'\b(repack|remaster(?:ed)?|definitive|complete|goty|gold|deluxe'
    r'|enhanced|edition|ultimate|anniversary|redux)\b')

# Onde acaba o nome do jogo dentro do título de uma entrada.
_FIM_DO_NOME = re.compile(
    # " – " e " — " antes de uma versão, como a FitGirl escreve. Antes de
    # outra coisa é um subtítulo ("Inspector Schmidt – A Bavarian Tale").
    r'\s[–—]\s(?=v\.?\s*\d|build\b|update\b|rev\b|\d)'
    r'|\s\+\s'                     # "+ 4 DLCs"
    r'|\s\|\s'                     # "PC | RePack"
    r'|\s/\s'                      # "(Campaign) / v10.24"
    r'|\bfree download\b'          # SteamRIP
    r'|,\s*(?:v\s*\d|build\b|update\b)')

_ANO = re.compile(r'[\(\[]\s*((?:19|20)\d\d)\b')

_ROMANOS = {
    'ii': 2, 'iii': 3, 'iv': 4, 'v': 5, 'vi': 6, 'vii': 7, 'viii': 8,
    'ix': 9, 'x': 10, 'xi': 11, 'xii': 12, 'xiii': 13, 'xiv': 14, 'xv': 15,
}


def normalizar(texto, e_titulo=True):
    """O texto reduzido a letras, dígitos e espaços, sem o que não distingue.

    Com `e_titulo`, corta no fim do nome (ver `_FIM_DO_NOME`). O nome que vem
    da loja não se corta: "ReThink | Evolved 4" é o nome todo.
    """
    s = (texto or "").lower()
    # "Marvel's Spider-Man 2" na loja, "Marvels Spider Man 2" em metade das
    # fontes. O possessivo cola-se à palavra para os dois darem "marvels".
    s = re.sub(r"(\w)['’`´]s\b", r'\1s', s)
    s = re.sub(r'\[.*?\]', ' ', s)
    s = re.sub(r'\(.*?\)', ' ', s)
    if e_titulo:
        s = _FIM_DO_NOME.split(s, 1)[0]
    # "v1.2", "v 10.4", "v.1.14.00", "v. build", "rev.2023" e "build 1013.20"
    # são versões, não sequelas.
    s = re.sub(r'\bv\.?\s*\d[\d.]*|\bv\.', ' ', s)
    s = re.sub(r'\b(?:build|rev)[\s.]*\d[\d.]*', ' ', s)
    if e_titulo:
        # Nos títulos, "1.2.2.0" e "1.1-129167" também. No nome da loja um
        # número com ponto é parte do nome ("Occupation 2.5").
        s = re.sub(r'\b\d+(?:[.\-]\d+)+[a-z]?\b', ' ', s)
    if e_titulo:
        # "MULTi22" e "REPACK2" dos títulos de cena ("Jogo.MULTi22.REPACK-KaOs")
        # traziam um número que o nome do jogo não tem, e a entrada era
        # recusada como se fosse outra sequela.
        s = re.sub(r'\bmulti\s?\d+\b|\brepack\d+\b', ' ', s)
    s = _EDICOES.sub(' ', s)
    s = re.sub(r'[^a-z0-9\s]', ' ', s)
    # "Hades II" e "Hades 2" são o mesmo jogo.
    return ' '.join(str(_ROMANOS.get(palavra, palavra)) for palavra in s.split())


def ano_entre_parenteses(texto):
    """O ano que o texto traz entre parênteses ou parênteses rectos, ou None."""
    achado = _ANO.search(texto or "")
    return int(achado.group(1)) if achado else None


def ano_de_uma_data(texto):
    """O ano de uma data escrita como vier ("17 Oct, 2026", "2026-10-17")."""
    achado = re.search(r'\b((?:19|20)\d\d)\b', str(texto or ""))
    return int(achado.group(1)) if achado else None


def _numeros(palavras):
    # Os numerais romanos já chegam aqui convertidos pelo `normalizar`.
    return [int(palavra) for palavra in palavras if palavra.isdigit()]


# Palavras que mudam de sítio sem mudar o jogo ("LEGO The Lord of the Rings"
# e "LEGO Lord of the Rings").
_PALAVRAS_SOLTAS = {'the', 'of', 'a', 'an', 'and', 'in', 'to', 'for', 's'}


def _mesma_ordem(palavras_q, palavras_t):
    """As palavras partilhadas aparecem pela mesma ordem nos dois lados."""
    comuns = (set(palavras_q) & set(palavras_t)) - _PALAVRAS_SOLTAS

    def sequencia(palavras):
        vistas = []
        for palavra in palavras:
            if palavra in comuns and palavra not in vistas:
                vistas.append(palavra)
        return vistas

    return sequencia(palavras_q) == sequencia(palavras_t)


def _numeros_batem(palavras_q, palavras_t):
    numeros_q = _numeros(palavras_q)
    numeros_t = _numeros(palavras_t)
    if not set(numeros_t) <= set(numeros_q):
        return False
    return not numeros_q or numeros_q[-1] in numeros_t


def _pontos_por_palavras(q, t, palavras_q, palavras_t):
    if q == t:
        return 100
    if q in t:
        return 90
    if t in q:
        # O título mais curto do que o nome. Só serve se lhe faltar o
        # princípio, que é o nome da editora ou da série ("Tom Clancy's
        # Rainbow Six Siege" e "Rainbow Six Siege"). Se lhe faltar o fim, é o
        # subtítulo, e o subtítulo é o que separa jogos da mesma série:
        # "Elden Ring" não é "Elden Ring Nightreign", "Call of Duty" não é
        # "Call of Duty: Modern Warfare". E "The Forest" é curto de mais para
        # ser o fim de "Trapped in the Forest" por acaso.
        if q.endswith(' ' + t) and len(set(palavras_t) - _PALAVRAS_SOLTAS) >= 2:
            return 90
        return 0
    conjunto_q = set(palavras_q)
    comuns = conjunto_q & set(palavras_t)
    if comuns == conjunto_q and len(conjunto_q) >= 2:
        return 85
    racio = len(comuns) / len(conjunto_q)
    if racio >= 0.8 and len(comuns) >= 2:
        return int(70 * racio)
    return 0


def pontuar(q, t):
    """De 0 a 100, quanto o título normalizado `t` serve o nome normalizado `q`.

    Os dois já vêm do `normalizar`. 0 quer dizer que é outro jogo.
    """
    if not q or not t:
        return 0
    palavras_q = q.split()
    palavras_t = t.split()
    pontos = _pontos_por_palavras(q, t, palavras_q, palavras_t)
    if not pontos or pontos == 100:
        return pontos
    if not _numeros_batem(palavras_q, palavras_t):
        return 0
    if not _mesma_ordem(palavras_q, palavras_t):
        return 0
    return pontos


def anos_compativeis(ano_do_jogo, titulo):
    """Falso só quando os dois anos se conhecem e estão a mais de um de distância.

    Um ano de diferença tolera-se: os repacks escrevem às vezes o ano do
    lançamento noutra região ou o da versão que fizeram.
    """
    if not ano_do_jogo:
        return True
    ano_do_titulo = ano_entre_parenteses(titulo)
    return ano_do_titulo is None or abs(ano_do_titulo - ano_do_jogo) <= 1


def mesmo_jogo(nome, titulo, ano_do_jogo=None, limite=LIMITE_POR_OMISSAO):
    """Se `titulo` (de uma fonte) é o jogo `nome` (da loja). Textos em bruto."""
    ano = ano_do_jogo or ano_entre_parenteses(nome)
    if not anos_compativeis(ano, titulo):
        return False
    return pontuar(normalizar(nome, e_titulo=False), normalizar(titulo)) >= limite


def pesquisas_para_o_site(nome):
    """O que escrever na caixa de pesquisa de um site para encontrar o jogo.

    Primeiro o nome todo; depois o que vem depois dos dois pontos, porque a
    pesquisa da Xatab, com "call of duty" à frente, devolve outra série e
    deixa de fora o "Modern Warfare 4".

    Aqui não se passa pelo `normalizar`: o site procura o texto como as
    pessoas o escrevem, "Hades II" e não "hades 2".
    """
    def como_se_escreve(texto):
        return ' '.join(re.sub(r'[^\w\s]', ' ', texto.lower()).split())

    pesquisas = []
    completo = como_se_escreve(nome or '')
    if completo:
        pesquisas.append(completo)
    if ':' in (nome or ''):
        subtitulo = como_se_escreve(nome.split(':', 1)[1])
        if len(subtitulo.split()) >= 2 and subtitulo not in pesquisas:
            pesquisas.append(subtitulo)
    return pesquisas
