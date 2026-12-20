# -*- coding: utf-8 -*-
"""Consulta trackers antes de iniciar um torrent.

Recolhe o número de sementes através de scrape HTTP ou UDP e usa os
resultados para ordenar os trackers. Uma consulta sem resposta não basta
para concluir que o torrent está indisponível.
"""

import base64
import os
import random
import re
import socket
import struct
import threading
import time

# ---- inicio das regras do batedor ----
# Puras: constroem e lêem pacotes, e escolhem trackers. É o que o
# tests/test_batedor.py corre sem tocar na rede.

# O número mágico do pedido de ligação. Está fixado no BEP 15 e é igual para
# toda a gente: é assim que o tracker sabe que isto é um cliente de BitTorrent
# e não um pacote perdido.
MAGICO = 0x41727101980

ACCAO_LIGAR = 0
ACCAO_ANUNCIAR = 1
ACCAO_SCRAPE = 2
ACCAO_ERRO = 3


def info_hash_de(magnet):
    """Os 20 bytes do info-hash de um magnet, ou `None`.

    Vem em duas escritas e as duas aparecem por aí: quarenta caracteres de
    hexadecimal, ou trinta e dois de base32. Ler só a primeira dava um batedor
    que se calava em silêncio nos magnets da segunda — e calar-se em silêncio
    é como isto se torna um motor que nunca ninguém percebe porque não ajuda.
    """
    achado = re.search(r"xt=urn:btih:([a-zA-Z0-9]+)", magnet or "")
    if not achado:
        return None
    bruto = achado.group(1)
    try:
        if len(bruto) == 40:
            return bytes.fromhex(bruto)
        if len(bruto) == 32:
            return base64.b32decode(bruto.upper())
    except (ValueError, TypeError):
        return None
    return None


def nova_transacao():
    return random.getrandbits(31)


def pacote_de_ligacao(transacao):
    """Pedido de ligação: magico, acção 0, e o nosso número de transacção."""
    return struct.pack(">QII", MAGICO, ACCAO_LIGAR, transacao)


def ler_ligacao(dados, transacao):
    """O `connection_id` que o tracker deu, ou `None` se a resposta não presta.

    A transacção é conferida de propósito: em UDP não há ligação a separar
    conversas, e sem isto qualquer pacote que aparecesse na porta passava por
    resposta nossa.
    """
    if not dados or len(dados) < 16:
        return None
    accao, devolvida, ligacao = struct.unpack(">IIQ", dados[:16])
    if accao != ACCAO_LIGAR or devolvida != transacao:
        return None
    return ligacao


def pacote_de_scrape(ligacao, transacao, info_hash):
    """O pedido de contagem (BEP 48, acção 2).

    **É esta a chamada certa para o que o Batedor faz, e não o anúncio.**

    A primeira versão disto anunciava-se. Um anúncio diz ao tracker «estou aqui
    e quero este torrent», e ele passa a contar-nos: por isso um info-hash
    inventado, que ninguém no mundo tem, respondia com um par. Esse par éramos
    nós. E como a regra de «está morto» exige zero sementes **e** zero pares,
    ela nunca mais dispararia — o motor tinha uma funcionalidade que não podia
    acontecer, e a medição vinha sempre com um a mais.

    O scrape só pergunta. Não entra no enxame, não é contado, e ainda tem a
    vantagem de não deixar por lá um par que nunca se vai ligar a ninguém.
    """
    return struct.pack(">QII20s", ligacao, ACCAO_SCRAPE, transacao, info_hash)


def ler_scrape(dados, transacao):
    """`{seeders, completos, leechers}` de um scrape, ou `None`."""
    if not dados or len(dados) < 20:
        return None
    accao, devolvida = struct.unpack(">II", dados[:8])
    if accao != ACCAO_SCRAPE or devolvida != transacao:
        return None
    seeders, completos, leechers = struct.unpack(">III", dados[8:20])
    return {"seeders": seeders, "completos": completos, "leechers": leechers}


def pacote_de_anuncio(ligacao, transacao, info_hash, id_do_par, porta=6881):
    """O anúncio. Já não é o que o Batedor usa — ver `pacote_de_scrape`.

    Fica porque o scrape não é obrigatório: há trackers que só respondem a
    anúncios, e para esses isto é o recurso. `left` vai a -1 por ser o que os
    clientes usam quando ainda não têm os metadados e não sabem o tamanho.
    """
    return struct.pack(
        ">QII20s20sQQQIIIiH",
        ligacao, ACCAO_ANUNCIAR, transacao,
        info_hash, id_do_par,
        0,                    # descarregado
        0xFFFFFFFFFFFFFFFF,   # em falta: desconhecido
        0,                    # enviado
        0,                    # evento: nenhum
        0,                    # ip: que ele use o de onde vem o pacote
        random.getrandbits(31),
        -1,                   # quantos pares se querem: os que houver
        porta)


def ler_anuncio(dados, transacao):
    """`{intervalo, leechers, seeders}`, ou `None`."""
    if not dados or len(dados) < 20:
        return None
    accao, devolvida, intervalo, leechers, seeders = struct.unpack(
        ">IIIII", dados[:20])
    if accao != ACCAO_ANUNCIAR or devolvida != transacao:
        return None
    return {"intervalo": intervalo, "leechers": leechers, "seeders": seeders}


def _porta_de(url):
    resto = url.split("//", 1)[-1]
    servidor = resto.split("/", 1)[0]
    if ":" in servidor:
        anfitriao, porta = servidor.rsplit(":", 1)
        try:
            return anfitriao, int(porta)
        except ValueError:
            return anfitriao, 80
    return servidor, 80


def endereco_de(url):
    """`(anfitriao, porta)` de um tracker `udp://`, ou `None`.

    Só UDP. O anúncio por HTTP existe e daria para fazer, mas é outro
    protocolo — e a esmagadora maioria dos trackers públicos que ainda
    respondem são UDP. Fazer metade bem vale mais do que os dois mal.
    """
    if not url or not url.lower().startswith("udp://"):
        return None
    anfitriao, porta = _porta_de(url)
    if not anfitriao:
        return None
    return anfitriao, porta


def resumo(resultados):
    """O que se mostra a quem está à espera.

    `sementes` é o **máximo** entre os trackers, e não a soma. Trackers
    diferentes vêem em grande parte os mesmos peers, portanto somá-los dava um
    número inflacionado — «412 sementes» num torrent que tem trinta. O máximo é
    conservador e não mente.
    """
    vivos = {t: r for t, r in (resultados or {}).items() if r}
    if not vivos:
        return {"trackersVivos": 0, "trackersTentados": len(resultados or {}),
                "sementes": 0, "pares": 0, "sabemos": False}
    return {
        "trackersVivos": len(vivos),
        "trackersTentados": len(resultados or {}),
        "sementes": max(r["seeders"] for r in vivos.values()),
        "pares": max(r["leechers"] for r in vivos.values()),
        "sabemos": True,
    }


def melhores(resultados, quantos=12):
    """Os trackers a usar, do que tem mais sementes para o que tem menos.

    Só os que responderam. O aria2 percorre a lista de announce por ordem e
    gasta tempo em cada um; enchê-la com trackers que não respondem é fazê-lo
    esperar por gente que não está lá.
    """
    vivos = [(r["seeders"], t) for t, r in (resultados or {}).items() if r]
    vivos.sort(key=lambda par: (-par[0], par[1]))
    return [t for _s, t in vivos[:max(1, int(quantos))]]


def nao_medidos(trackers):
    """Os que o batedor não consegue sondar — hoje, os que não são `udp://`.

    Não medir não é o mesmo que estar morto, e a diferença aqui é tudo. Este
    motor existe precisamente para deixar de descartar trackers por
    adivinhação; descartar os que nem sequer foram perguntados seria repetir o
    erro com outra roupa.
    """
    return [t for t in (trackers or []) if not endereco_de(t)]


def lista_final(todos, resultados, quantos=12):
    """Os trackers que vão para o download.

    Primeiro os que responderam, do que tem mais sementes para o que tem
    menos. A seguir, os que não deu para perguntar — os `http://` e os
    `https://`, que falam outro protocolo.

    Ficam depois e não à frente porque o aria2 percorre a lista por ordem e
    espera em cada um: quem já se sabe que está lá vai primeiro, e quem não se
    sabe vai atrás. Mas vai.
    """
    vivos = melhores(resultados, quantos)
    ja = {t.lower() for t in vivos}
    # A timeout is not proof that a tracker has no peers. Keep every original
    # announce URI as a fallback, including UDP and authenticated trackers.
    return vivos + [t for t in (todos or []) if t.lower() not in ja]



def trackers_do_magnet(magnet):
    """Os `tr=` que o próprio magnet traz.

    Entram na sondagem junto com os nossos: quem publicou o torrent costuma
    saber melhor do que uma lista genérica onde é que ele está anunciado.
    """
    from urllib.parse import unquote
    return [unquote(p[3:]) for p in (magnet or "").split("&") if p.startswith("tr=")]


def magnet_com(magnet, trackers):
    """O mesmo magnet, com esta lista de trackers no lugar da que tinha.

    Substitui em vez de acrescentar. Acrescentar deixava lá os que não
    responderam, e o aria2 percorre a lista por ordem e espera em cada um —
    ou seja, o trabalho do batedor era desfeito pelos trackers que ele tinha
    acabado de descartar.
    """
    from urllib.parse import quote
    if "?" not in (magnet or ""):
        return magnet
    base, resto = magnet.split("?", 1)
    outros = [p for p in resto.split("&") if p and not p.startswith("tr=")]
    novos = ["tr=" + quote(t, safe="") for t in (trackers or [])]
    return base + "?" + "&".join(outros + novos)


def esta_morto(resumo_do_enxame):
    """Se não vale a pena sequer tentar.

    Só se diz que está morto quando **se sabe**: trackers que responderam, e a
    dizer todos que não há ninguém. Se nenhum respondeu, não se sabe nada — o
    torrent pode estar vivo e só acessível por DHT, e recusar aí era recusar um
    download que ia funcionar.
    """
    if not resumo_do_enxame or not resumo_do_enxame.get("sabemos"):
        return False
    return (resumo_do_enxame.get("sementes", 0) == 0
            and resumo_do_enxame.get("pares", 0) == 0)
# ---- fim das regras do batedor ----


def _id_do_par():
    """Um identificador com a marca do Ludus, como qualquer cliente tem."""
    return b"-LD0001-" + os.urandom(12)


def sondar(url, info_hash, tempo_limite=3.0, id_do_par=None):
    """Pergunta a um tracker. `{seeders, leechers}` ou `None`.

    Nunca levanta excepção. Isto corre contra dezenas de servidores públicos ao
    mesmo tempo, e mais de metade deles vai estar em baixo, com o DNS podre ou
    a ignorar o pacote — isso é o funcionamento normal, não um erro.
    """
    destino = endereco_de(url)
    if not destino or not info_hash:
        return None
    id_do_par = id_do_par or _id_do_par()
    meia = tempo_limite / 2.0
    ligacao_sock = None
    try:
        ligacao_sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        ligacao_sock.settimeout(meia)

        transacao = nova_transacao()
        ligacao_sock.sendto(pacote_de_ligacao(transacao), destino)
        ligacao = ler_ligacao(ligacao_sock.recv(64), transacao)
        if ligacao is None:
            return None

        # Primeiro o scrape, que pergunta sem entrar no enxame.
        transacao = nova_transacao()
        ligacao_sock.settimeout(meia)
        ligacao_sock.sendto(
            pacote_de_scrape(ligacao, transacao, info_hash), destino)
        contagem = ler_scrape(ligacao_sock.recv(1024), transacao)
        if contagem is not None:
            return {"seeders": contagem["seeders"],
                    "leechers": contagem["leechers"],
                    "intervalo": 0}

        # Ha trackers que nao suportam scrape. Para esses fica o anuncio --
        # com o custo de sermos contados como par, que e o que o `esta_morto`
        # tem de aguentar.
        transacao = nova_transacao()
        ligacao_sock.settimeout(meia)
        ligacao_sock.sendto(
            pacote_de_anuncio(ligacao, transacao, info_hash, id_do_par), destino)
        return ler_anuncio(ligacao_sock.recv(2048), transacao)
    except Exception:
        return None
    finally:
        if ligacao_sock is not None:
            try:
                ligacao_sock.close()
            except Exception:
                pass


def sondar_todos(trackers, info_hash, tempo_limite=3.0, tecto=40):
    """Pergunta a todos ao mesmo tempo. `{tracker: resultado ou None}`.

    Um fio por tracker, e não uma piscina: são dezenas de esperas de rede, cada
    uma parada à espera de um pacote que na maioria dos casos não vem. O tempo
    total é o do mais lento, e não a soma — que é a diferença entre três
    segundos e um minuto.
    """
    alvos = [t for t in (trackers or []) if endereco_de(t)][:tecto]
    resultados = {t: None for t in alvos}
    trinco = threading.Lock()
    id_do_par = _id_do_par()

    def perguntar(url):
        r = sondar(url, info_hash, tempo_limite, id_do_par)
        with trinco:
            resultados[url] = r

    fios = [threading.Thread(target=perguntar, args=(t,), daemon=True)
            for t in alvos]
    for f in fios:
        f.start()
    # Uma folga por cima do limite de cada sonda: sem ela, um fio que acorde
    # tarde era dado como perdido a meio do trabalho.
    deadline = time.monotonic() + max(0, tempo_limite) + 0.25
    for f in fios:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            break
        f.join(timeout=remaining)
    with trinco:
        return dict(resultados)


# Quantos torrents cabem num só pedido de contagem (BEP 15).
HASHES_POR_PEDIDO = 70


def _contar_num_tracker(url, hashes, tempo_limite):
    """`{hash: (sementes, pares)}` do que este tracker disser, ou `{}`."""
    destino = endereco_de(url)
    if not destino:
        return {}
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as ponta:
            ponta.settimeout(tempo_limite / 2.0)
            transacao = nova_transacao()
            ponta.sendto(pacote_de_ligacao(transacao), destino)
            ligacao = ler_ligacao(ponta.recv(64), transacao)
            if ligacao is None:
                return {}
            transacao = nova_transacao()
            ponta.sendto(struct.pack(">QII", ligacao, ACCAO_SCRAPE, transacao)
                         + b"".join(hashes), destino)
            dados = ponta.recv(8 + 12 * len(hashes))
        accao, devolvida = struct.unpack(">II", dados[:8])
        if accao != ACCAO_SCRAPE or devolvida != transacao:
            return {}
        contagens = {}
        for i, h in enumerate(hashes):
            bloco = dados[8 + 12 * i:20 + 12 * i]
            if len(bloco) == 12:
                sementes, _completos, pares = struct.unpack(">III", bloco)
                contagens[h] = (sementes, pares)
        return contagens
    except Exception:
        return {}


def contar_sementes(trackers, hashes, tempo_limite=2.5, tecto=12):
    """Quantas sementes tem cada torrent: `{hash: sementes ou None}`.

    Só pergunta (scrape): não entra no enxame nem é contado nele. `None` quer
    dizer que nenhum tracker conhece o torrent -- pode estar vivo na DHT --, e
    não é o mesmo que zero sementes.
    """
    hashes = list(dict.fromkeys(h for h in hashes if h))[:HASHES_POR_PEDIDO]
    alvos = [t for t in trackers if endereco_de(t)][:tecto]
    respostas = []
    fios = [threading.Thread(daemon=True, target=lambda u=u: respostas.append(
        _contar_num_tracker(u, hashes, tempo_limite))) for u in alvos]
    for f in fios:
        f.start()
    fim = time.monotonic() + tempo_limite + 0.25
    for f in fios:
        f.join(max(0, fim - time.monotonic()))
    saida = {}
    for h in hashes:
        vistas = [r[h] for r in list(respostas) if h in r]
        # Um tracker que nunca ouviu falar do torrent responde 0 e 0; só conta
        # como «sem sementes» se algum o conhecer (tiver pares).
        melhor = max((s for s, _p in vistas), default=0)
        conhecido = any(s or p for s, p in vistas)
        saida[h] = melhor if conhecido else None
    return saida
