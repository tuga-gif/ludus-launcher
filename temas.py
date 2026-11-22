# -*- coding: utf-8 -*-
"""Valida temas e calcula a paleta usada pela interface.

Parte das cores de fundo, texto e destaque para preencher as variáveis CSS.
As cores opcionais permitem ajustar valores individuais. A validação fica
no backend; o JavaScript aplica a paleta recebida.
"""

import re


class TemaRecusado(Exception):
    """O tema não passa. A mensagem é para ser mostrada a quem o escreveu."""


FORMATO = 1
MAX_NOME = 60
MAX_DESCRICAO = 200

# As famílias que a app já carrega. Uma família de fora não é um risco -- um
# nome de fonte não vai buscar nada -- mas é uma que não existe na máquina de
# quem vê, e o texto sairia na fonte por omissão sem ninguém perceber porquê.
FONTES = ("Inter", "Space Grotesk", "JetBrains Mono", "Rajdhani",
          "Share Tech Mono", "Courier Prime", "system-ui")

FUNDOS = ("solido", "gradiente", "aurora", "malha", "imagem")
DENSIDADES = ("compacta", "normal", "folgada")

# Os destinos do dock. Um tema troca o icone pelo destino e nao por uma
# posicao -- acrescentar uma pagina ao dock nao pode desalinhar os icones de
# toda a gente.
ICONES_ACEITES = ("/catalogue", "/gamebase", "/biblioteca", "/downloads",
                  "/comunidade", "/conquistas", "/fontes", "/extensoes",
                  "/cloud_save", "/settings", "/perfil")

# A densidade viaja na escala do texto porque deixou de poder usar `zoom`: o
# painel de definicoes que ja existia escreve `documentElement.style.zoom`
# inline, e um `zoom` inline ganha a uma regra de folha. Ver o comentario no
# `css/theme.css`.
_FACTOR_DENSIDADE = {"compacta": 0.94, "normal": 1.0, "folgada": 1.06}

# Limites de movimento. O mínimo não é estético: uma animação de fundo com
# período muito curto é luz a piscar, e há quem tenha epilepsia fotossensível.
VELOCIDADE_MIN, VELOCIDADE_MAX = 8, 120
TRANSICAO_MIN, TRANSICAO_MAX = 0, 900
RAIO_MIN, RAIO_MAX = 0, 28
# A força das sombras em percentagem da normal, e a transparência das barras
# de vidro. Opcionais: um tema que não os traga fica exactamente como era
# (100 % de sombra, 34 % de transparência -- os valores da folha original).
SOMBRA_MIN, SOMBRA_MAX, SOMBRA_OMISSAO = 0, 200, 100
TRANSPARENCIA_MIN, TRANSPARENCIA_MAX, TRANSPARENCIA_OMISSAO = 0, 80, 34
ESCALA_MIN, ESCALA_MAX = 0.85, 1.35

_HEX = re.compile(r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$")
_RGB = re.compile(
    r"^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*"
    r"(?:,\s*(0|1|0?\.\d+)\s*)?\)$")


# -- Cores -----------------------------------------------------------------

def ler_cor(valor):
    """`#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb()` ou `rgba()` -> (r, g, b, a).

    Devolve None se não for uma cor. É esta função que impede um `url(...)`,
    um `var(--outra)` ou um `expression(...)` de chegar a uma variável de CSS.
    """
    if not isinstance(valor, str):
        return None
    v = valor.strip()

    if _HEX.match(v):
        c = v[1:]
        if len(c) == 3:
            c = "".join(d * 2 for d in c)
        r, g, b = (int(c[i:i + 2], 16) for i in (0, 2, 4))
        a = int(c[6:8], 16) / 255 if len(c) == 8 else 1.0
        return (r, g, b, round(a, 3))

    achado = _RGB.match(v)
    if achado:
        r, g, b = (int(achado.group(i)) for i in (1, 2, 3))
        if max(r, g, b) > 255:
            return None
        a = float(achado.group(4)) if achado.group(4) is not None else 1.0
        return (r, g, b, round(a, 3))

    return None


def _texto(cor):
    r, g, b, a = cor
    if a >= 1:
        return "#%02x%02x%02x" % (r, g, b)
    return "rgba(%d,%d,%d,%s)" % (r, g, b, ("%.3f" % a).rstrip("0").rstrip("."))


def com_alfa(cor, alfa):
    r, g, b, _ = cor
    return _texto((r, g, b, round(max(0.0, min(1.0, alfa)), 3)))


def misturar(a, b, quanto):
    """`quanto` de `b` dentro de `a`, de 0 a 1. Para cores opacas de base."""
    q = max(0.0, min(1.0, quanto))
    return tuple(round(a[i] * (1 - q) + b[i] * q) for i in range(3)) + (1.0,)


def luminancia(cor):
    """Quão clara é a cor, de 0 a 1. A fórmula é a da percepção e não a média:
    o verde pesa cinco vezes mais do que o azul para o olho."""
    r, g, b, _ = cor
    return (r * 0.299 + g * 0.587 + b * 0.114) / 255


def e_clara(cor):
    return luminancia(cor) > 0.55


# -- A paleta derivada -----------------------------------------------------

_BRANCO = (255, 255, 255, 1.0)
_PRETO = (0, 0, 0, 1.0)

# Nome no tema -> nome da variável de CSS. Quem escreve o tema usa palavras
# nossas; quem lê a folha de estilos usa as dela.
CORES_ACEITES = {
    "fundo": "sl-bg", "texto": "sl-fg", "destaque": "sl-accent",
    "superficie": "sl-bg-card", "linha": "sl-line",
    "ok": "sl-ok", "aviso": "sl-warn", "perigo": "sl-danger",
    "ouro": "sl-gold",
}
OBRIGATORIAS = ("fundo", "texto", "destaque")


def derivar_paleta(cores, sombra_pct=SOMBRA_OMISSAO,
                   transparencia_pct=TRANSPARENCIA_OMISSAO):
    """As três cores de base viram a folha de estilos toda.

    As proporções são as da folha original (`css/theme.css`) -- não foram
    escolhidas agora, foram lidas de lá, para que um tema sem cores opcionais
    dê exactamente o aspecto a que a app já está desenhada.
    """
    bg = cores["fundo"]
    fg = cores["texto"]
    ac = cores["destaque"]
    clara = e_clara(bg)

    # Num fundo claro, "levantar" é escurecer. A folha original só existia em
    # escuro, e aplicá-la tal e qual a um tema claro dava cartões que
    # desapareciam dentro do fundo.
    para_relevo = _PRETO if clara else _BRANCO
    para_fundo = _BRANCO if clara else _PRETO
    sombra = (0.10 if clara else 0.42) * sombra_pct / 100.0
    # O vidro das barras: 34 % de transparência dá o 0.66 da folha original,
    # e o estado de cima fica sempre 22 pontos mais opaco.
    opaco = round(1 - transparencia_pct / 100.0, 3)

    p = {
        "sl-bg": _texto(bg),
        "sl-bg-raise": _texto(misturar(bg, para_relevo, 0.06)),
        "sl-bg-sunken": _texto(misturar(bg, para_fundo, 0.35)),
        "sl-bg-card": _texto(misturar(bg, para_relevo, 0.10)),

        "sl-surface": com_alfa(fg, 0.04),
        "sl-surface-h": com_alfa(fg, 0.07),
        "sl-surface-a": com_alfa(fg, 0.10),
        "sl-glass": com_alfa(bg, opaco),
        "sl-glass-h": com_alfa(misturar(bg, para_relevo, 0.06), opaco + 0.22),

        "sl-line": com_alfa(fg, 0.08),
        "sl-line-h": com_alfa(fg, 0.14),
        "sl-line-a": com_alfa(fg, 0.24),

        "sl-fg": _texto(fg),
        "sl-fg-2": com_alfa(fg, 0.68),
        "sl-fg-3": com_alfa(fg, 0.40),
        "sl-fg-4": com_alfa(fg, 0.20),

        "sl-accent": _texto(ac),
        "sl-accent-2": _texto(misturar(ac, _BRANCO, 0.42)),
        "sl-accent-soft": com_alfa(ac, 0.16),
        "sl-accent-line": com_alfa(ac, 0.38),
        "sl-accent-glow": com_alfa(ac, 0.45),
        # Texto por cima do destaque. Decidido pela luminância e não fixado a
        # branco: um destaque amarelo com texto branco não se lê.
        "sl-on-accent": "#0b0b0c" if e_clara(ac) else "#ffffff",

        "sl-shadow-sm": "0 2px 10px rgba(0,0,0,%.2f)" % (sombra * 0.7),
        "sl-shadow-md": "0 12px 32px rgba(0,0,0,%.2f)" % sombra,
        "sl-shadow-lg": "0 32px 72px rgba(0,0,0,%.2f)" % min(0.75, sombra * 1.3),
    }

    for nome, variavel in (("ok", "sl-ok"), ("aviso", "sl-warn"),
                           ("perigo", "sl-danger"), ("ouro", "sl-gold")):
        if nome in cores:
            p[variavel] = _texto(cores[nome])
    if "superficie" in cores:
        p["sl-bg-card"] = _texto(cores["superficie"])
    if "linha" in cores:
        p["sl-line"] = _texto(cores["linha"])
        p["sl-line-h"] = com_alfa(cores["linha"], min(1.0, cores["linha"][3] * 2))
    if "ok" in cores:
        p["sl-ok-h"] = _texto(misturar(cores["ok"], _PRETO, 0.12))

    p.update(_nomes_antigos(p))
    return p


def _nomes_antigos(p):
    """As páginas que ainda não passaram para os nomes `--sl-*`.

    São mais de vinte ficheiros a usar `--text-3`, `--border`, `--anim`. Sem
    isto, um tema mudava as páginas novas e deixava as antigas escuras -- que
    é precisamente o defeito do sistema antigo, e a razão de ninguém o usar.
    """
    return {
        "bg": p["sl-bg"], "bg-card": p["sl-bg-card"],
        "bg-card-h": p["sl-surface-h"], "bg-card-s": p["sl-surface-a"],
        "bg-glass": p["sl-glass"], "surface": p["sl-surface"],
        "text": p["sl-fg"], "text-main": p["sl-fg"], "text-2": p["sl-fg-2"],
        "text-3": p["sl-fg-3"], "text-4": p["sl-fg-4"],
        "text-muted": p["sl-fg-3"], "dim": p["sl-fg-3"], "muted": p["sl-fg-4"],
        "border": p["sl-line"], "border-h": p["sl-line-h"],
        "border-light": p["sl-line"],
        "accent": p["sl-accent"], "accent-blue": p["sl-accent"],
        "blue": p["sl-accent"], "apple-blue": p["sl-accent"],
        "accent-play": p["sl-accent"], "green": p.get("sl-ok", "#37d67a"),
        "gold": p.get("sl-gold", "#f0c14b"),
    }


# -- Fundos ----------------------------------------------------------------
# O CSS é montado aqui, a partir de valores já validados. Nenhum pedaço de
# texto do tema entra numa regra sem ter passado por `ler_cor` ou por um
# intervalo numérico -- é por isso que se pode escrever isto sem escapes.

def css_do_fundo(fundo, url_da_imagem=None):
    """A regra do fundo e, quando é animado, os fotogramas.

    Devolve texto de CSS pronto a meter num `<style>`.

    O fundo vai sempre para o `html` e o `body` fica transparente. Não é
    detalhe: a ordem de pintura manda o fundo do `body` por cima de um filho
    com `z-index:-1`, e a camada da aurora é exactamente isso -- sem o `body`
    transparente, a animação existia e ficava tapada. E como cada página
    escreve o seu próprio fundo no `body`, o `!important` é o que faz o tema
    valer em todas em vez de só nas que não o escrevem.
    """
    if not isinstance(fundo, dict):
        return ""
    tipo = fundo.get("tipo")
    cores = fundo.get("cores") or []
    veloc = fundo.get("velocidade", 24)
    limpar = (":root{--sl-page:transparent;}"
              "body{background:transparent !important;}")

    if tipo == "solido":
        cor = cores[0] if cores else "var(--sl-bg)"
        return limpar + "html{background:%s;}" % cor

    if tipo == "gradiente":
        if not cores:
            return ""
        return limpar + (
            "html{background:linear-gradient(%ddeg,%s) fixed;"
            "background-size:cover;}" % (fundo.get("angulo", 160), ",".join(cores)))

    if tipo == "imagem":
        if not url_da_imagem:
            return ""
        # As aspas do url() são nossas e o endereço é construído pela rota
        # local -- nunca vem do tema.
        return limpar + (
            "html{background-image:linear-gradient(rgba(0,0,0,.4),"
            "rgba(0,0,0,.4)),url('%s');background-size:cover;"
            "background-position:center;background-attachment:fixed;}"
            % url_da_imagem)

    if tipo == "aurora":
        return _css_animado(cores, veloc, "aurora", limpar)
    if tipo == "malha":
        return _css_animado(cores, veloc, "malha", limpar)
    return ""


_POSICOES = ((18, 22), (82, 18), (28, 84), (76, 78), (50, 50))

_FORMAS = {
    # As manchas da aurora são grandes e sobrepõem-se; as da malha são
    # pequenas e espalhadas. É a diferença entre um fundo que se impõe e um
    # que só se nota ao segundo olhar.
    "aurora": ("ellipse 62% 58%", 22, 0.85, 0.12),
    "malha": ("circle 34%", 18, 0.62, 0.09),
}


def _css_animado(cores, veloc, forma, limpar):
    """Blobs of colour drifting slowly behind everything."""
    tamanho, desfoque, opacidade, deslocacao = _FORMAS[forma]
    camadas = []
    for i, cor in enumerate(cores[:5]):
        x, y = _POSICOES[i % len(_POSICOES)]
        camadas.append(
            "radial-gradient(%s at %d%% %d%%,%s 0%%,transparent 62%%)"
            % (tamanho, x, y, cor))
    if not camadas:
        return ""
    d = deslocacao * 100
    return limpar + (
        "html{background:var(--sl-bg);}"
        "#sl-fundo{position:fixed;inset:-25%%;z-index:-1;pointer-events:none;"
        "background:%s;filter:blur(%dpx);opacity:%.2f;"
        "will-change:transform;"
        "animation:sl-fundo-%s %ds ease-in-out infinite alternate;}"
        "@keyframes sl-fundo-%s{"
        "0%%{transform:translate3d(0,0,0) scale(1)}"
        "50%%{transform:translate3d(%.1f%%,-%.1f%%,0) scale(1.08)}"
        "100%%{transform:translate3d(-%.1f%%,%.1f%%,0) scale(1.04)}}"
        # Quem pediu menos movimento ao sistema operativo pediu-o a serio: as
        # manchas ficam onde estao, e o fundo continua a ser o do tema.
        "@media (prefers-reduced-motion:reduce){#sl-fundo{animation:none;}}"
        % (",".join(camadas), desfoque, opacidade, forma, veloc, forma,
           d, d * 1.2, d * 1.2, d))


# -- A validação -----------------------------------------------------------

def _inteiro(valor, minimo, maximo, omissao, onde):
    if valor is None:
        return omissao
    try:
        n = int(valor)
    except (TypeError, ValueError):
        raise TemaRecusado("%s has to be a number." % onde)
    if not minimo <= n <= maximo:
        raise TemaRecusado("%s has to be between %s and %s." % (onde, minimo, maximo))
    return n


def _decimal(valor, minimo, maximo, omissao, onde):
    if valor is None:
        return omissao
    try:
        n = float(valor)
    except (TypeError, ValueError):
        raise TemaRecusado("%s has to be a number." % onde)
    if not minimo <= n <= maximo:
        raise TemaRecusado("%s has to be between %s and %s." % (onde, minimo, maximo))
    return round(n, 3)


def _cor(bruto, chave):
    lida = ler_cor(bruto)
    if lida is None:
        raise TemaRecusado(
            "«%s» is not a colour. Use #rrggbb, for example #1a1a2e." % chave)
    return lida


def validar(bruto):
    """Um tema de fora -> um tema pronto a aplicar. Ou `TemaRecusado`.

    O que sai daqui já não tem nada do que entrou: os nomes são cortados, os
    números são forçados aos intervalos e as cores foram reconstruídas a
    partir dos seus componentes.
    """
    if not isinstance(bruto, dict):
        raise TemaRecusado("A theme is a JSON object.")

    nome = str(bruto.get("nome") or "").strip()[:MAX_NOME]
    if not nome:
        raise TemaRecusado("The theme needs a name.")

    cores_brutas = bruto.get("cores")
    if not isinstance(cores_brutas, dict):
        raise TemaRecusado("The «cores» block is missing.")
    em_falta = [c for c in OBRIGATORIAS if not cores_brutas.get(c)]
    if em_falta:
        raise TemaRecusado("Missing colours: %s." % ", ".join(em_falta))

    cores = {}
    for chave, valor in cores_brutas.items():
        if chave not in CORES_ACEITES:
            # Ignorada e não recusada: uma chave a mais é uma versão futura do
            # formato, não um erro de quem escreveu o tema.
            continue
        cores[chave] = _cor(valor, chave)

    formas = bruto.get("formas") if isinstance(bruto.get("formas"), dict) else {}
    sombra = _inteiro(formas.get("sombra"), SOMBRA_MIN, SOMBRA_MAX,
                      SOMBRA_OMISSAO, "A força das sombras")
    transparencia = _inteiro(formas.get("transparencia"), TRANSPARENCIA_MIN,
                             TRANSPARENCIA_MAX, TRANSPARENCIA_OMISSAO,
                             "A transparência das barras")
    paleta = derivar_paleta(cores, sombra, transparencia)

    fonte = bruto.get("fonte") if isinstance(bruto.get("fonte"), dict) else {}
    corpo = str(fonte.get("corpo") or "Inter").strip()
    titulos = str(fonte.get("titulos") or "Space Grotesk").strip()
    for familia in (corpo, titulos):
        if familia not in FONTES:
            raise TemaRecusado(
                "The font «%s» does not ship with Ludus. Available: %s."
                % (familia, ", ".join(FONTES)))
    escala = _decimal(fonte.get("escala"), ESCALA_MIN, ESCALA_MAX, 1.0,
                      "A escala do texto")

    raio = _inteiro(formas.get("raio"), RAIO_MIN, RAIO_MAX, 12,
                    "O raio dos cantos")
    densidade = str(formas.get("densidade") or "normal").strip()
    if densidade not in DENSIDADES:
        raise TemaRecusado("Density can only be: %s." % ", ".join(DENSIDADES))

    movimento = (bruto.get("movimento")
                 if isinstance(bruto.get("movimento"), dict) else {})
    transicao = _inteiro(movimento.get("transicao"), TRANSICAO_MIN,
                         TRANSICAO_MAX, 280, "A duração das transições")

    fundo = _validar_fundo(bruto.get("fundo"), cores)
    icones = _validar_icones(bruto.get("icones"))

    paleta["sl-r-xs"] = "%dpx" % max(0, raio - 6)
    paleta["sl-r-sm"] = "%dpx" % max(0, raio - 3)
    paleta["sl-r-md"] = "%dpx" % raio
    paleta["sl-r-lg"] = "%dpx" % (raio + 4)
    paleta["sl-r-xl"] = "%dpx" % (raio + 8)
    paleta["r"] = "%dpx" % raio
    paleta["radius-sm"] = "%dpx" % max(0, raio - 3)
    paleta["sl-motion"] = "%dms" % transicao
    paleta["anim"] = "%dms" % transicao
    paleta["sl-type-body"] = "'%s',system-ui,sans-serif" % corpo
    paleta["sl-type-display"] = "'%s','%s',sans-serif" % (titulos, corpo)
    paleta["font-body"] = paleta["sl-type-body"]
    paleta["font"] = paleta["sl-type-body"]

    # A escala final junta o que o tema pediu com o que a densidade implica, e
    # e limitada ao intervalo que o aplicador aceita -- 1.35 vezes folgada
    # dava 1.43, que ele deitava fora em silencio e ninguem percebia porque.
    escala_final = round(min(ESCALA_MAX, max(ESCALA_MIN,
                             escala * _FACTOR_DENSIDADE[densidade])), 3)

    return {
        "formato": FORMATO,
        "nome": nome,
        "autor": str(bruto.get("autor") or "").strip()[:MAX_NOME],
        "descricao": str(bruto.get("descricao") or "").strip()[:MAX_DESCRICAO],
        "claro": e_clara(cores["fundo"]),
        "variaveis": paleta,
        "escala": escala_final,
        "densidade": densidade,
        "fundo": fundo,
        # O logótipo e o nome «Ludus» são da app e nenhum tema os muda. O
        # campo fica, sempre vazio, para os temas antigos que ainda trazem
        # `marca` continuarem a instalar-se (só sem ela).
        "marca": None,
        "icones": icones,
        # Para o cartão da lista: as cores como quem as escreveu as deu.
        "amostra": [_texto(cores["fundo"]), _texto(cores["destaque"]),
                    _texto(cores["texto"])],
    }


def _validar_icones(bruto):
    """Os ícones do dock, por destino.

    Um destino desconhecido é ignorado em vez de recusar o tema: as páginas do
    dock mudam com o tempo, e um tema escrito para uma versão com mais uma
    página não pode deixar de funcionar por causa disso.
    """
    if not isinstance(bruto, dict):
        return None
    import temas_imagens
    saida = {}
    for destino, valor in bruto.items():
        if destino not in ICONES_ACEITES or not valor:
            continue
        try:
            saida[destino] = temas_imagens.normalizar(
                valor, temas_imagens.ICONE_MAX, "O ícone de %s" % destino)
        except temas_imagens.ImagemRecusada as recusa:
            raise TemaRecusado(str(recusa))
    return saida or None


def _validar_fundo(bruto, cores):
    if not isinstance(bruto, dict):
        return {"tipo": "solido", "cores": [_texto(cores["fundo"])]}

    tipo = str(bruto.get("tipo") or "solido").strip()
    if tipo not in FUNDOS:
        raise TemaRecusado("The background can only be: %s." % ", ".join(FUNDOS))

    if tipo == "imagem":
        import assets_repos
        ficheiro = bruto.get("ficheiro")
        if not assets_repos.caminho_seguro(ficheiro):
            raise TemaRecusado(
                "O ficheiro do fundo tem de ser um caminho dentro do "
                "repositório, como «fundos/nebulosa.webp».")
        return {"tipo": "imagem", "ficheiro": ficheiro}

    brutas = bruto.get("cores")
    if not isinstance(brutas, list) or not brutas:
        brutas = [_texto(cores["destaque"])]
    lidas = []
    for valor in brutas[:5]:
        lida = ler_cor(valor)
        if lida is None:
            raise TemaRecusado("«%s» is not a valid background colour." % valor)
        lidas.append(_texto(lida))

    saida = {"tipo": tipo, "cores": lidas}
    if tipo == "gradiente":
        saida["angulo"] = _inteiro(bruto.get("angulo"), 0, 360, 160,
                                   "O ângulo do gradiente")
    if tipo in ("aurora", "malha"):
        saida["velocidade"] = _inteiro(bruto.get("velocidade"), VELOCIDADE_MIN,
                                       VELOCIDADE_MAX, 24,
                                       "A velocidade do fundo")
    return saida
