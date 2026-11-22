# -*- coding: utf-8 -*-
"""O que o HUD mostra por cima do jogo — e, sobretudo, quando não mostra nada.

Um painel que aparece por cima de um jogo tem uma regra que os outros ecrãs da
app não têm: **o silêncio é o estado normal**. Quem está a jogar não pediu para
ver isto. Cada vez que ele aparece sem ter nada de novo para dizer, gasta um
bocado da paciência de quem lá está — e a seguir é desligado para sempre.

Por isso as decisões todas de aparecer/não aparecer vivem aqui, em funções
puras, longe do Electron e do DOM. É o que o `tests/test_overlay_hud.py` corre.

## O caso que justifica o HUD existir

O Ludus tem um serviço, o `auto_pausar_downloads`, que **pausa os downloads
quando abres um jogo** para lhes largar a internet e o disco. É um bom serviço.
Mas visto de dentro do jogo é indistinguível de uma avaria: puseste 80 GB a
transferir, foste jogar, voltas duas horas depois e está tudo no mesmo sítio.

Essa é a frase que o HUD existe para dizer. O progresso a andar é o extra.
"""

# Um download que ainda está a mexer.
EM_CURSO = ("downloading", "starting")

# ---- inicio das regras do hud ----
# Puras: recebem a lista de downloads e o estado do jogo, e devolvem o que se
# desenha. Sem rede, sem ficheiros, sem DOM.


def _interessa(dl):
    """Se este download merece uma linha no HUD.

    O que já acabou não interessa: a pessoa está a jogar, e «terminou há uma
    hora» não é notícia. O que falhou também não vai para aqui — um erro quer
    ser lido com calma, e não por cima de um jogo em movimento.
    """
    if not isinstance(dl, dict):
        return False
    if (dl.get("installState") or "") == "running":
        return True
    return (dl.get("status") or "") in EM_CURSO + ("paused",)


def _ordem(dl, auto_pausados):
    """Qual dos downloads é o que se mostra, quando há mais do que um.

    Primeiro o que está mesmo a andar, depois o que está a instalar, depois o
    que o serviço pausou (a frase que explica porquê), e só no fim o que a
    pessoa pausou de propósito — esse ela já sabe porque é que está parado.
    """
    estado = (dl.get("status") or "")
    if estado in EM_CURSO:
        return 0
    if (dl.get("installState") or "") == "running":
        return 1
    if str(dl.get("id")) in set(auto_pausados or ()):
        return 2
    return 3


def estado_de(dl, auto_pausados=()):
    """A palavra que descreve este download, do ponto de vista de quem joga."""
    if (dl.get("status") or "") in EM_CURSO:
        return "a-descarregar"
    if (dl.get("installState") or "") == "running":
        return "a-instalar"
    if str(dl.get("id")) in set(auto_pausados or ()):
        # A distinção que interessa: parado por nossa causa, não por avaria.
        return "pausado-para-jogar"
    return "pausado"


def percentagem_de(dl):
    """0–100, arredondado. O que vem de fora nem sempre é um número."""
    if (dl.get("installState") or "") == "running":
        bruto = dl.get("installPercent")
    else:
        bruto = dl.get("percent")
    try:
        n = float(bruto)
    except (TypeError, ValueError):
        return 0
    if n != n:                      # NaN: toda a comparação com ele dá falso,
        return 0                    # e passava pelo intervalo sem ser visto.
    return int(max(0, min(100, round(n))))


def chave(downloads):
    """A identidade deste conjunto de downloads.

    Serve para o botão de fechar. Sem isto, «fechar» teria de ser uma de duas
    coisas más: ou some só até ao próximo ciclo do relógio -- e volta sozinho
    daí a segundos, o que é pior do que não ter botão -- ou some para sempre,
    e a pessoa fica sem forma de perceber porque é que nunca mais o viu.

    Com isto, fechar cala **estes** downloads. Quando começar outro, a chave
    muda e o HUD volta. É o comportamento que uma pessoa espera de um «x»:
    dispensa o que está à frente, não a funcionalidade toda.
    """
    ids = sorted(str(d.get("id") or "") for d in (downloads or [])
                 if _interessa(d))
    return "|".join(ids)


def resumir(downloads, a_jogar, auto_pausados=()):
    """O que o HUD desenha, ou `None` para não desenhar nada.

    `None` em dois casos, e os dois querem dizer «não estorves»: não há jogo
    aberto (sem jogo por baixo, isto é uma janela flutuante sem razão -- a app
    está ali, com um ecrã de downloads inteiro), ou não há nada a transferir.
    """
    if not a_jogar:
        return None
    lista = [d for d in (downloads or []) if _interessa(d)]
    if not lista:
        return None

    lista.sort(key=lambda d: _ordem(d, auto_pausados))
    principal = lista[0]
    return {
        "chave":        chave(downloads),
        "estado":       estado_de(principal, auto_pausados),
        "jogo":         (principal.get("game") or "").strip() or "Download",
        "percentagem":  percentagem_de(principal),
        "velocidade":   (principal.get("speed") or "").strip(),
        "eta":          (principal.get("eta") or "").strip(),
        # Quantos ficam por trás deste. Um «+2» evita a pergunta «e os
        # outros?» sem gastar altura a listá-los por cima de um jogo.
        "outros":       len(lista) - 1,
    }


def deve_aparecer(resumo, dispensada=""):
    """Se a janela se mostra agora.

    Uma chave dispensada só cala a si própria: assim que o conjunto de
    downloads mudar, esta comparação deixa de bater e o HUD volta.
    """
    if not resumo:
        return False
    return resumo.get("chave") != (dispensada or "")


# ── As conquistas ────────────────────────────────────────────────────────
#
# Um download é uma coisa em curso: o cartão fica enquanto durar, e some
# quando acabar. Uma conquista é o contrário — é um instante, já aconteceu, e
# não há nada que se possa dizer sobre ela daí a cinco minutos que valha estar
# por cima de um jogo.
#
# Daí a diferença nesta função: não se pergunta «há alguma?», pergunta-se
# «houve alguma nos últimos segundos?». O tempo entra por argumento, e não se
# lê aqui dentro, para isto continuar a ser uma função pura que um teste
# consegue correr num instante escolhido por ele.
#
# Isto também é o que impede a repetição. O HUD volta a perguntar a cada dois
# segundos, e a lista do servidor não é esvaziada por ninguém: se a janela
# fosse «tudo o que lá está», a mesma conquista aparecia seis vezes. É a
# janela de tempo, mais a chave que o cliente já viu, que fazem cada uma
# aparecer uma vez só.

# Doze segundos: chega para se ler três linhas e virar a atenção de volta ao
# jogo. A Steam fica-se por pouco mais.
SEGUNDOS_DA_CONQUISTA = 12.0

# Um jogo pode desbloquear cinco de uma vez, no fim de um capítulo. Cinco
# cartões por cima de um jogo é uma parede; mostram-se os primeiros e o resto
# fica para a página de conquistas.
MAXIMO_DE_CONQUISTAS = 3


def chave_da_conquista(conquista):
    """A identidade de um desbloqueio, para o cliente não o mostrar duas vezes.

    Leva o instante: o mesmo jogo pode dar a mesma conquista outra vez depois
    de alguém apagar o registo, e aí é notícia outra vez.
    """
    if not isinstance(conquista, dict):
        return ""
    return "%s@%s@%d" % (
        conquista.get("id") or conquista.get("name") or "?",
        conquista.get("gameId") or conquista.get("game_id") or "?",
        int(conquista.get("unlocked_at") or 0),
    )


def conquistas_a_mostrar(recentes, agora, dispensadas=()):
    """Quais dos desbloqueios recentes se desenham agora.

    Devolve os mais antigos primeiro: quem os mostra empilha-os por ordem de
    chegada, que é a ordem por que aconteceram.
    """
    dispensadas = set(dispensadas or ())
    prontas = []
    for conquista in (recentes or []):
        if not isinstance(conquista, dict):
            continue
        quando = conquista.get("unlocked_at")
        if not isinstance(quando, (int, float)):
            continue
        idade = agora - quando
        # O futuro também se recusa. Um relógio trocado ou uma conquista
        # antiga relida do disco davam um cartão preso no ecrã.
        if idade < 0 or idade > SEGUNDOS_DA_CONQUISTA:
            continue
        chave = chave_da_conquista(conquista)
        if not chave or chave in dispensadas:
            continue
        prontas.append((quando, {
            "chave":       chave,
            "nome":        (conquista.get("name") or conquista.get("id") or "").strip()
                           or "Achievement",
            "jogo":        (conquista.get("gameName")
                            or conquista.get("game_name") or "").strip(),
            "icone":       (conquista.get("icon") or "").strip(),
            "raridade":    (conquista.get("raridade") or "").strip(),
            "percentagem": conquista.get("percentagem"),
        }))
    prontas.sort(key=lambda par: par[0])
    return [item for _quando, item in prontas[:MAXIMO_DE_CONQUISTAS]]
# ---- fim das regras do hud ----
