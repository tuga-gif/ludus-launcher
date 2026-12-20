"""Os motores de download, e qual deles serve para cada link.

## Porque e que sao quatro e nao tres

Havia tres nomes -- Turbo, Relay, Swarm -- e um deles nao dizia a verdade.

Para links directos ha mesmo dois motores a escolha, e os dois correm: o Turbo
(codigo nosso, em Python) e o Relay (um aria2c lancado so para aquele link).

Para magnets so aparecia o Swarm, e o Swarm anuncia-se como libtorrent. So que
o `app.py` nunca lhe chamou: quando o libtorrent nao esta instalado -- e nao
esta, por exemplo, em Python 3.14, onde nao ha versao dele -- o download ia
calado para o daemon do aria2. O botao dizia uma coisa e corria outra, e quem
escolhesse nao tinha como saber.

Sao dois motores diferentes a serio, com feitios diferentes, e por isso passam
a ser dois botoes:

* **Swarm** -- libtorrent, dentro do proprio processo.
* **Ancora** -- o daemon do aria2. Chama-se assim pelo que tem de proprio: a
  sessao dele fica gravada em disco (`--save-session`), portanto fechar o Ludus
  a meio de um download nao perde nada -- reabre e continua de onde ia.

Um motor que nao esta disponivel continua a aparecer na lista, apagado e com o
motivo. Esconde-lo dava outra vez uma escolha com uma opcao so, e sem se
perceber porque.
"""

from . import batedor, instalar_libtorrent, turbo, relay, swarm, fluxo, torrent_externo
from urllib.parse import urlparse

# O motor que nao e um motor de transporte: descarrega pelo mais rapido para o
# link e, no fim, instala o jogo sozinho. Ver `pick` e `_instalar_se_pedido` no
# backend.
PRONTO = "pronto"

# O que cada motor diz de si, e porque sao duas frases e nao uma.
#
# Escolher o motor e a unica decisao tecnica que o Ludus pede a quem descarrega
# um jogo, e ela tem duas perguntas dentro: **o que e que isto faz** e **quando
# e que isto e a escolha certa**. A segunda e a que decide o clique, e era a
# que faltava -- «Top speed» diz que e rapido e nao diz em que caso, o que
# obriga quem le a experimentar para saber.
#
# O `tagline` responde a primeira, o `quando` a segunda, e o painel mostra as
# duas em linhas separadas.
_META = [
    {
        "id": "fluxo", "name": "Fluxo", "kind": "http",
        "tagline": "Descarrega numa única ligação, sem dividir o ficheiro.",
        "quando": "Para alojamentos que limitam ligações paralelas. Se a ligação falhar, recomeça a transferência.",
    },
    {
        "id": "turbo",
        "name": "Turbo",
        "tagline": "Parte o ficheiro em pedaços e puxa-os todos ao mesmo tempo, "
                   "por várias ligações ao servidor.",
        "quando": "A escolha normal para links directos. Se o servidor recusar "
                  "tantas ligações, reduz sozinho em vez de parar.",
        "kind": "http",
    },
    {
        "id": "relay",
        "name": "Relay",
        "tagline": "Entrega o link a um aria2 lançado só para ele, que volta a "
                   "pegar sozinho quando a ligação se perde.",
        "quando": "Para servidores lentos ou que cortam a meio: anda menos, "
                  "mas não deita fora o que já trouxe.",
        "kind": "http",
    },
    {
        "id": "swarm",
        "name": "Swarm",
        "tagline": "Fala BitTorrent pelo libtorrent: "
                   "uTP, DHT e centenas de pares ao mesmo tempo.",
        "quando": "A escolha normal para magnets. É o mais rápido: liga-se a "
                  "todos os pares que encontrar, não só aos primeiros.",
        "kind": "magnet",
    },
    {
        "id": "batedor",
        "name": "Batedor",
        "tagline": "Pergunta aos trackers quantas sementes existem antes de "
                   "começar, prioriza quem respondeu e mantém os restantes como alternativas.",
        "quando": "Para magnets fracos ou antigos: mede os trackers antes de "
                  "começar e continua a procurar pares pela rede DHT.",
        "kind": "magnet",
    },
    {
        "id": "ancora",
        "name": "Âncora",
        "tagline": "Entrega o magnet ao aria2, que vai gravando a sessão em disco.",
        "quando": "Para descargas de muitas horas: fechar o Ludus a meio não "
                  "perde nada — reabre e continua de onde ia.",
        "kind": "magnet",
    },
    {
        "id": PRONTO,
        "name": "Pronto a jogar",
        "tagline": "Descarrega pelo motor mais rápido para este link e, no fim, "
                   "extrai e instala o jogo sozinho.",
        "quando": "Para não teres de fazer nada: demora mais porque inclui a "
                  "instalação (FitGirl, DODI…), mas acaba com o jogo pronto a abrir.",
        # Serve os dois tipos de link: o transporte e o recomendado de cada um.
        "kind": "",
    },
]

_MODULES = {"turbo": turbo, "relay": relay, "swarm": swarm, "fluxo": fluxo}


def libtorrent_disponivel():
    """Se o Swarm tem com que trabalhar.

    Fica numa funcao, e nao numa constante, para o `catalog` poder ser testado
    a fingir que o libtorrent existe -- e para a resposta acompanhar a maquina
    onde a app esta a correr, que nem sempre e a que a empacotou.
    """
    return bool(getattr(swarm, "AVAILABLE", False)) or torrent_externo.disponivel()


def _indisponivel(ext_id):
    """O motivo por que este motor nao da, ou None se der.

    Um botao apagado sem explicacao e uma porta fechada sem aviso: quem la
    chega fica sem saber se e da maquina dele, se e do link, ou se aquilo
    nunca funcionou.
    """
    if ext_id == "swarm" and not libtorrent_disponivel():
        return "precisa do libtorrent, que não está instalado nesta máquina"
    if ext_id in ("relay", "ancora", "batedor") and not relay._find_aria2c():
        return "precisa do aria2, que não foi encontrado nesta máquina"
    return None


def link_kind(uri):
    if isinstance(uri, str) and uri.startswith("magnet:"):
        return "magnet"
    return "http"


BROWSER_DOMAINS = frozenset({
    "1fichier.com", "vikingfile.com", "vik1ngfile.site", "multiup.io",
    "multiup.us", "racaty.fun", "racaty.net", "send.cm",
})


def browser_only(uri):
    try:
        host = (urlparse(uri or "").hostname or "").lower().rstrip(".")
    except ValueError:
        return True
    # O Datanodes tem um resolvedor legado, mas uma página de espera não
    # é um ficheiro. A pesquisa e a escolha do motor têm de concordar.
    return any(host == d or host.endswith("." + d)
               for d in BROWSER_DOMAINS | {"datanodes.to"})


def recommendation(uri):
    """Heurística pelo protocolo e alojamento; não afirma medir velocidade."""
    if link_kind(uri) == "magnet":
        if libtorrent_disponivel():
            return "swarm", "Link BitTorrent: o Swarm está disponível nesta máquina."
        if relay._find_aria2c():
            return "batedor", "Link BitTorrent: o Batedor procura trackers antes de iniciar a descarga."
        # Nada os está a instalar: vêm com o instalador do Ludus. Se faltam, a
        # cópia está incompleta, e dizê-lo é o que leva a resolver.
        return None, ("Faltam o motor de torrents e o aria2 nesta cópia do Ludus, por isso "
                      "não dá para descarregar magnets. Reinstala o Ludus para os repor.")
    if browser_only(uri):
        return None, "Este link abre no navegador. Escolhe outra fonte para transferir pelo Ludus."
    host = (urlparse(uri or "").hostname or "").lower()
    matches = lambda domains: any(host == d or host.endswith("." + d) for d in domains)
    if matches(("gofile.io", "pixeldrain.com", "pixeldra.in", "qiwi.gg")):
        return "turbo", ("Este alojamento pode limitar ligações simultâneas; o Turbo "
                         "começa com várias e reduz sozinho se forem recusadas.")
    if matches(("mediafire.com", "buzzheavier.com", "bzzhr.co", "flashbang.sh")) and relay._find_aria2c():
        return "relay", "Para este alojamento, o Relay permite retomar a transferência após interrupções."
    return "turbo", "Link HTTP: o Turbo permite ligações paralelas quando o servidor as suporta."


def recommended(uri):
    """Swarm ou Batedor para magnets; Relay ou Turbo conforme o alojamento."""
    return recommendation(uri)[0]


def pick(method, uri):
    """O motor que vai correr, a partir do que foi escolhido.

    A escolha nos magnets passou a contar. Antes devolvia-se sempre "swarm",
    portanto os dois botoes novos davam os dois no mesmo sitio -- que e a
    maneira mais rapida de tornar uma escolha uma decoracao.
    """
    kind = link_kind(uri)
    method = (method or "").strip().lower()
    if method == PRONTO:
        # O "Pronto a jogar" nao tem transporte proprio: corre no mais rapido
        # que houver para o link, e quem chama marca o download para instalar.
        return recommended(uri) or ("turbo" if kind == "http" else "ancora")
    if kind == "magnet":
        if method in ("swarm", "ancora", "batedor"):
            return method
        return recommended(uri)
    if method in ("turbo", "relay", "fluxo"):
        return method
    return recommended(uri) or "turbo"


def module(method):
    return _MODULES.get(method)


def catalog(uri=None):
    rec, explanation = recommendation(uri) if uri else ("turbo", "")
    kind = link_kind(uri) if uri else None
    out = []
    for m in _META:
        item = dict(m)
        motivo = _indisponivel(m["id"])
        if uri and rec is None and (link_kind(uri) == "http" or m["id"] == PRONTO):
            motivo = explanation
        item["recommendationReason"] = explanation if m["id"] == rec else ""
        serve_para_o_link = kind is None or not m["kind"] or m["kind"] == kind
        item["recommended"] = (m["id"] == rec)
        item["available"] = serve_para_o_link and not motivo
        # O motivo so acompanha os que servem para este link. Dizer "precisa
        # do libtorrent" ao lado do Turbo num link directo era responder a uma
        # pergunta que ninguem fez.
        item["reason"] = motivo if (serve_para_o_link and motivo) else ""

        # O que falta para isto passar a dar. Sem estes dois campos, o painel
        # so podia dizer "precisa do libtorrent" e deixar a pessoa a adivinhar
        # se ha maneira de o obter -- e ha, na maioria das maquinas.
        item["instalavel"] = False
        item["instalarMotivo"] = ""
        if m["id"] == "swarm" and item["reason"]:
            pode, porque = instalar_libtorrent.pode_instalar()
            item["instalavel"] = bool(pode)
            item["instalarMotivo"] = "" if pode else porque

        # Se vale a pena ocupar espaco no painel de download.
        #
        # Ali esta-se a comecar um download, e o que la aparece tem de ser
        # accionavel: ou serve, ou da para o por a servir com um clique. Um
        # motor que nao corre nesta maquina e que nao ha maneira de instalar
        # daqui nao e uma escolha -- e um paragrafo sobre versoes de Python no
        # meio de uma caixa de download.
        #
        # O `catalog` continua a devolve-lo, com o motivo, para quem quiser
        # listar os motores todos. Quem so quer oferecer uma escolha filtra
        # por aqui.
        item["oferecer"] = bool(item["available"] or item["instalavel"])

        out.append(item)
    return out
