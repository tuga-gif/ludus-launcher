# -*- coding: utf-8 -*-
"""A raridade de cada conquista, e qual é a próxima a cair.

A página de conquistas mostrava uma lista: nome, descrição, ícone, e se está
desbloqueada. É o que a Steam dá — e é a informação menos interessante que
existe sobre uma conquista.

O que faz um troféu valer alguma coisa é saber que quase ninguém o tem. A
PlayStation percebeu isso há quinze anos, e é por isso que a percentagem
aparece em cada um. A Steam publica exactamente esse número, na
`GetGlobalAchievementPercentagesForApp` — que, ao contrário das outras, **não
precisa de chave nenhuma**: é pública.

O segundo número que falta é o contrário: qual é a **mais fácil** das que
faltam. Uma lista alfabética de conquistas por desbloquear não diz a ninguém
por onde começar; ordenada pela percentagem, a primeira é a que quase toda a
gente já tem — e é quase sempre a que está a um passo.

## Sobre o progresso parcial

A PS5 mostra «14/50 inimigos» nas conquistas que contam. Isso não está aqui, e
não é esquecimento: o esquema da Steam não publica o progresso por conquista.
Os jogos que o têm guardam-no em estatísticas próprias, com nomes que só o
jogo conhece, e não há ligação publicada entre uma estatística e a conquista
que ela alimenta. Inventar essa ligação por adivinhação dava barras erradas —
e uma barra errada é pior do que barra nenhuma.
"""

import json
import threading
import time

# ---- inicio das regras da raridade ----
# Puras: recebem numeros e devolvem classificacoes. E o que o
# tests/test_conquistas_raridade.py corre.

# Os degraus. Nao sao arbitrarios: seguem o que a PlayStation usa ha anos,
# porque e o que as pessoas ja sabem ler sem legenda.
#
# O limite de baixo e 5%: abaixo disso, a diferenca entre 4% e 1% nao muda o
# que a pessoa sente ao ver -- e as duas sao "quase ninguem".
DEGRAUS = [
    (50.0, "common"),
    (20.0, "uncommon"),
    (10.0, "rare"),
    (5.0,  "very rare"),
    (0.0,  "legendary"),
]


def classificar(percentagem):
    """O nome do degrau em que esta percentagem cai, ou None.

    `None` para o que nao tem numero -- e um estado diferente de "comum", e
    mostra-se de maneira diferente: uma conquista sem dados nao e uma
    conquista que toda a gente tem.
    """
    if percentagem is None:
        return None
    try:
        p = float(percentagem)
    except (TypeError, ValueError):
        return None
    # O `NaN` tem de ser apanhado antes do intervalo, e nao por ele: toda a
    # comparacao com `NaN` da falso, portanto `p < 0` e `p > 100` sao os dois
    # falsos e ele passava. E caia no ultimo degrau -- que e o de baixo, o
    # "lendária". Um numero sem sentido nenhum saia daqui a dizer que quase
    # ninguem tinha aquela conquista.
    if p != p:
        return None
    if p < 0 or p > 100:
        return None
    for limite, nome in DEGRAUS:
        if p >= limite:
            return nome
    return DEGRAUS[-1][1]


def juntar_raridade(conquistas, percentagens):
    """Poe a percentagem global e o degrau em cada conquista.

    As que nao aparecerem nas percentagens ficam com `None` -- acontece com
    conquistas escondidas, com jogos fora da Steam, e sempre que o pedido
    falha. Nao se inventa um zero: zero por cento quer dizer "ninguem tem", e
    isso e uma afirmacao muito diferente de "nao sei".
    """
    saida = []
    for c in conquistas or []:
        copia = dict(c or {})
        p = (percentagens or {}).get(copia.get("id"))
        copia["percentagem"] = p
        copia["raridade"] = classificar(p)
        saida.append(copia)
    return saida


def proximas(conquistas, quantas=3):
    """As que faltam, da mais facil para a mais dificil.

    Mais facil = maior percentagem de gente que ja a tem. Uma lista alfabetica
    das que faltam nao diz por onde comecar; esta diz.

    As que nao tem percentagem vao para o fim: sem numero nao ha como saber se
    sao faceis, e por-las a frente era um palpite disfarçado de sugestao.
    """
    faltam = [c for c in (conquistas or []) if not c.get("achieved")]
    com_numero = [c for c in faltam if c.get("percentagem") is not None]
    sem_numero = [c for c in faltam if c.get("percentagem") is None]
    com_numero.sort(key=lambda c: float(c["percentagem"]), reverse=True)
    return (com_numero + sem_numero)[:max(0, int(quantas))]


def resumo(conquistas):
    """Quantas ha, quantas se tem, e a percentagem -- em numeros redondos."""
    todas = list(conquistas or [])
    tem = sum(1 for c in todas if c.get("achieved"))
    return {
        "total": len(todas),
        "desbloqueadas": tem,
        "percentagem": round(tem / len(todas) * 100) if todas else 0,
        # A mais rara que se tem. E o troféu que se mostra aos amigos, e a
        # unica coisa desta pagina que responde a "de que e que me orgulho".
        "maisRara": _mais_rara(c for c in todas if c.get("achieved")),
    }


def _mais_rara(conquistas):
    melhor = None
    for c in conquistas:
        p = c.get("percentagem")
        if p is None:
            continue
        if melhor is None or float(p) < float(melhor.get("percentagem")):
            melhor = c
    return melhor
# ---- fim das regras da raridade ----


# As percentagens mudam devagar -- sao a media de milhoes de jogadores. Um dia
# de cache e generoso e continua a estar certo, e poupa um pedido por cada vez
# que alguem abre a pagina de um jogo.
_CACHE = {}
_CACHE_LOCK = threading.Lock()
_TTL = 24 * 3600


def percentagens_globais(appid, http_get, agora=None):
    """`{id: percentagem}` para um jogo da Steam, ou `{}`.

    O `http_get` e injectado para isto se poder testar sem rede.

    Nunca levanta excepcao: a raridade e um extra em cima da lista de
    conquistas, e a lista tem de aparecer na mesma quando a Steam nao
    responder. O que se perde e o numero, nao a pagina.
    """
    chave = str(appid or "")
    if not chave:
        return {}
    momento = agora if agora is not None else time.time()

    with _CACHE_LOCK:
        em_cache = _CACHE.get(chave)
        if em_cache and (momento - em_cache[0]) < _TTL:
            return dict(em_cache[1])

    try:
        # Publica: nao leva chave nenhuma, ao contrario das outras da Steam.
        resposta = http_get(
            "https://api.steampowered.com/ISteamUserStats/"
            "GetGlobalAchievementPercentagesForApp/v0002/?gameid=" + chave,
            timeout=8)
        dados = resposta.json()
        lista = (dados.get("achievementpercentages") or {}).get("achievements") or []
        mapa = {}
        for item in lista:
            nome = item.get("name")
            if not nome:
                continue
            try:
                mapa[nome] = round(float(item.get("percent") or 0), 1)
            except (TypeError, ValueError):
                continue
    except Exception:
        return {}

    with _CACHE_LOCK:
        _CACHE[chave] = (momento, dict(mapa))
    return mapa
