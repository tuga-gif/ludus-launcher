# -*- coding: utf-8 -*-
"""Lê as conquistas guardadas pelo cliente Steam em appcache/stats.

Os ficheiros UserGameStats e UserGameStatsSchema usam KeyValues binário.
O par (stat, bit) liga cada conquista à data em que foi desbloqueada.
A leitura funciona sem chave da Web API e sem ligação à rede.

Com várias contas, usa a mais recente em loginusers.vdf. Se não conseguir
ler esse ficheiro, escolhe o estado do jogo com a data de alteração mais
recente. Nunca soma conquistas de contas diferentes.
"""

import os
import re
import struct
import threading

# Um SteamID64 menos esta constante dá o número de conta que aparece no nome
# dos ficheiros (o "SteamID3"). É o valor que a Valve usa desde sempre.
_BASE_STEAMID64 = 76561197960265728

_FIM_DE_OBJECTO = 0x08

_PASTAS_HABITUAIS = (
    r"C:\Program Files (x86)\Steam",
    r"C:\Program Files\Steam",
)


# ---- inicio do leitor de KeyValues binario ----
def ler_kv(dados, pos=0):
    u"""O KeyValues binário da Valve, como dicionários aninhados.

    Devolve `(arvore, posicao_seguinte)`. Levanta `ValueError` num tipo que
    não conheça — o que é melhor do que devolver meia árvore e deixar quem
    chama a decidir sobre dados truncados.
    """
    saida = {}
    tamanho = len(dados)
    while pos < tamanho:
        tipo = dados[pos]
        pos += 1
        if tipo == _FIM_DE_OBJECTO:
            return saida, pos
        fim = dados.find(b"\x00", pos)
        if fim < 0:
            raise ValueError("nome de chave sem fim em %d" % pos)
        chave = dados[pos:fim].decode("utf-8", "replace")
        pos = fim + 1

        if tipo == 0x00:                      # objecto
            saida[chave], pos = ler_kv(dados, pos)
        elif tipo == 0x01:                    # string
            fim = dados.find(b"\x00", pos)
            if fim < 0:
                raise ValueError("string sem fim em %d" % pos)
            saida[chave] = dados[pos:fim].decode("utf-8", "replace")
            pos = fim + 1
        elif tipo in (0x02, 0x04, 0x06):      # int32, ponteiro, cor
            saida[chave] = struct.unpack_from("<i", dados, pos)[0]
            pos += 4
        elif tipo == 0x03:                    # float32
            saida[chave] = struct.unpack_from("<f", dados, pos)[0]
            pos += 4
        elif tipo == 0x05:                    # string larga
            fim = dados.find(b"\x00\x00", pos)
            if fim < 0:
                raise ValueError("string larga sem fim em %d" % pos)
            saida[chave] = dados[pos:fim].decode("utf-16-le", "replace")
            pos = fim + 2
        elif tipo == 0x07:                    # uint64
            saida[chave] = struct.unpack_from("<Q", dados, pos)[0]
            pos += 8
        else:
            raise ValueError("tipo %r desconhecido em %d" % (tipo, pos - 1))
    return saida, pos
# ---- fim do leitor de KeyValues binario ----


def pasta_do_steam():
    u"""Onde o Steam está instalado, ou `None` se não estiver.

    O registo primeiro, porque muita gente o instala fora do `Program Files`.
    O `HKCU` é o que o próprio cliente escreve ao arrancar; o `HKLM` fica do
    instalador.
    """
    candidatos = []
    try:
        import winreg
        for raiz, caminho, valor in (
            (winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam", "SteamPath"),
            (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\WOW6432Node\Valve\Steam", "InstallPath"),
            (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\Valve\Steam", "InstallPath"),
        ):
            try:
                with winreg.OpenKey(raiz, caminho) as chave:
                    lido = winreg.QueryValueEx(chave, valor)[0]
                if lido:
                    candidatos.append(os.path.normpath(str(lido)))
            except OSError:
                pass
    except ImportError:
        pass                            # fora do Windows não há registo

    candidatos.extend(_PASTAS_HABITUAIS)

    for pasta in candidatos:
        if os.path.isdir(os.path.join(pasta, "appcache", "stats")):
            return pasta
    # Pode estar instalado sem nunca ter guardado estatísticas de nada.
    for pasta in candidatos:
        if os.path.isdir(pasta):
            return pasta
    return None


def _contas_por_entrada(pasta):
    u"""Os números de conta do `loginusers.vdf`, da mais recente para a mais antiga.

    O ficheiro é VDF de texto e só se precisa de duas coisas dele — o
    SteamID64 de cada bloco e o `Timestamp` —, por isso lê-se com duas
    expressões regulares em vez de se escrever um leitor de VDF.
    """
    caminho = os.path.join(pasta, "config", "loginusers.vdf")
    try:
        with open(caminho, encoding="utf-8", errors="replace") as f:
            texto = f.read()
    except OSError:
        return []

    contas = []
    for bloco in re.finditer(
            r'"(7656\d{13})"\s*\{(.*?)\}', texto, re.S):
        steamid64, corpo = bloco.group(1), bloco.group(2)
        recente = re.search(r'"MostRecent"\s*"(\d+)"', corpo)
        instante = re.search(r'"Timestamp"\s*"(\d+)"', corpo)
        contas.append((
            1 if (recente and recente.group(1) == "1") else 0,
            int(instante.group(1)) if instante else 0,
            int(steamid64) - _BASE_STEAMID64,
        ))
    contas.sort(reverse=True)
    return [str(c[2]) for c in contas]


def caminhos_de_estado(appid, pasta=None):
    u"""Os ficheiros de estado deste jogo, do mais provável para o menos.

    Uma lista e não um só: quem chama precisa de todos para vigiar as datas de
    modificação, mesmo escolhendo depois apenas o primeiro para ler.
    """
    if pasta is None:
        pasta = pasta_do_steam()
    if not pasta:
        return []
    stats = os.path.join(pasta, "appcache", "stats")
    if not os.path.isdir(stats):
        return []

    sufixo = "_%s.bin" % str(appid)
    existentes = {}
    try:
        for nome in os.listdir(stats):
            if nome.startswith("UserGameStats_") and nome.endswith(sufixo):
                conta = nome[len("UserGameStats_"):-len(sufixo)]
                if conta.isdigit():
                    existentes[conta] = os.path.join(stats, nome)
    except OSError:
        return []
    if not existentes:
        return []

    ordem = [c for c in _contas_por_entrada(pasta) if c in existentes]
    # As que o `loginusers.vdf` não mencionou vão a seguir, a mais fresca à
    # frente: sem o ficheiro de entradas, a data de modificação é a melhor
    # aproximação de "é esta a conta que anda a jogar".
    sobrantes = sorted((c for c in existentes if c not in ordem),
                       key=lambda c: os.path.getmtime(existentes[c]),
                       reverse=True)
    return [existentes[c] for c in ordem + sobrantes]


def caminho_do_esquema(appid, pasta=None):
    if pasta is None:
        pasta = pasta_do_steam()
    if not pasta:
        return None
    caminho = os.path.join(pasta, "appcache", "stats",
                           "UserGameStatsSchema_%s.bin" % str(appid))
    return caminho if os.path.isfile(caminho) else None


_ICONES = "https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/apps/%s/%s"


def _na_lingua(valores, linguas):
    if not isinstance(valores, dict):
        return str(valores or "")
    for lingua in linguas:
        if valores.get(lingua):
            return str(valores[lingua])
    return str(next((v for v in valores.values() if v), ""))


def esquema(appid, pasta=None, linguas=("portuguese", "brazilian", "english")):
    u"""O esquema completo de um jogo, tal como o cliente Steam o guardou.

    Lista no formato da Web API (`name`, `displayName`, `description`,
    `icon`, `icongray`, `hidden`), para quem já sabe ler esse. Tem o nome
    verdadeiro de cada conquista na língua pedida, a descrição e o ícone --
    tudo o que o esquema «sem chave» não conseguia (dava `Expl01` em vez de
    `Scavenger`, e nenhum ícone). Vazia se o Steam não tiver este jogo.
    """
    if pasta is None:
        pasta = pasta_do_steam()
    caminho = caminho_do_esquema(appid, pasta) if pasta else None
    if not caminho:
        return []
    try:
        with open(caminho, "rb") as f:
            arvore, _ = ler_kv(f.read())
    except (OSError, ValueError, struct.error):
        return []
    saida = []
    for raiz in arvore.values():
        if not isinstance(raiz, dict) or not isinstance(raiz.get("stats"), dict):
            continue
        for corpo in raiz["stats"].values():
            bits = corpo.get("bits") if isinstance(corpo, dict) else None
            if not isinstance(bits, dict):
                continue
            for info in bits.values():
                if not isinstance(info, dict) or not info.get("name"):
                    continue
                mostra = info.get("display") if isinstance(info.get("display"), dict) else {}
                icone, cinza = str(mostra.get("icon") or ""), str(mostra.get("icon_gray") or "")
                saida.append({
                    "name":        str(info["name"]),
                    "displayName": _na_lingua(mostra.get("name"), linguas) or str(info["name"]),
                    "description": _na_lingua(mostra.get("desc"), linguas),
                    "icon":        _ICONES % (appid, icone) if icone else "",
                    "icongray":    _ICONES % (appid, cinza) if cinza else "",
                    "hidden":      str(mostra.get("hidden") or "0") == "1",
                })
    return saida


# O esquema de um jogo tem 15 idiomas por conquista e chega a 780 KB. Medido:
# 7,4 ms a analisar cada um, 415 ms pelos 56 desta máquina. Numa passagem pela
# biblioteca inteira isso repete-se por jogo, e o ficheiro nunca muda entre
# duas leituras -- por isso guarda-se o resultado, com a data de modificação a
# servir de validade.
_ESQUEMAS = {}
_ESQUEMAS_TRANCA = threading.Lock()


def _nomes_por_bit(caminho):
    u"""`{(stat, bit): nome_de_api}` a partir de um ficheiro de esquema."""
    try:
        assinatura = (os.path.getmtime(caminho), os.path.getsize(caminho))
    except OSError:
        return {}
    with _ESQUEMAS_TRANCA:
        guardado = _ESQUEMAS.get(caminho)
    if guardado and guardado[0] == assinatura:
        return guardado[1]

    try:
        with open(caminho, "rb") as f:
            arvore, _ = ler_kv(f.read())
    except (OSError, ValueError, struct.error):
        return {}

    nomes = {}
    # A raiz tem uma chave só, que é o appid.
    for raiz in arvore.values():
        if not isinstance(raiz, dict):
            continue
        stats = raiz.get("stats")
        if not isinstance(stats, dict):
            continue
        for stat, corpo in stats.items():
            if not isinstance(corpo, dict):
                continue
            bits = corpo.get("bits")
            if not isinstance(bits, dict):
                continue
            for bit, info in bits.items():
                if isinstance(info, dict) and info.get("name"):
                    nomes[(str(stat), str(bit))] = str(info["name"])

    with _ESQUEMAS_TRANCA:
        _ESQUEMAS[caminho] = (assinatura, nomes)
    return nomes


def _tempos_por_bit(caminho):
    u"""`{(stat, bit): instante}` a partir de um ficheiro de estado."""
    try:
        with open(caminho, "rb") as f:
            arvore, _ = ler_kv(f.read())
    except (OSError, ValueError, struct.error):
        return {}

    tempos = {}
    cache = arvore.get("cache")
    if not isinstance(cache, dict):
        return {}
    for stat, corpo in cache.items():
        if not isinstance(corpo, dict):
            continue
        quando = corpo.get("AchievementTimes")
        if not isinstance(quando, dict):
            continue
        for bit, instante in quando.items():
            if isinstance(instante, (int, float)):
                # O int32 vem assinado; uma data depois de 2038 aparecia
                # negativa. Não acontece hoje, mas custa uma linha.
                tempos[(str(stat), str(bit))] = int(instante) & 0xFFFFFFFF
    return tempos


def conquistas(appid, pasta=None):
    u"""As conquistas que a Steam tem por desbloqueadas: `{nome: instante}`.

    Dicionário vazio quando não há Steam, não há este jogo, ou não há nada
    desbloqueado — quem chama não tem de distinguir os três casos, porque a
    resposta é a mesma: não há nada a acrescentar ao que já sabe.
    """
    if pasta is None:
        pasta = pasta_do_steam()
    if not pasta:
        return {}

    esquema = caminho_do_esquema(appid, pasta)
    nomes = _nomes_por_bit(esquema) if esquema else {}
    if not nomes:
        # Sem esquema não se sabe que conquista é o bit 7. Devolver
        # `stat1/bit7` para a interface mostrar era pior do que não devolver
        # nada: aparecia uma conquista que não existe com um nome que não é
        # de ninguém.
        return {}

    for caminho in caminhos_de_estado(appid, pasta):
        tempos = _tempos_por_bit(caminho)
        if not tempos:
            continue
        saida = {}
        for par, instante in tempos.items():
            nome = nomes.get(par)
            if nome:
                saida[nome] = instante
        if saida:
            return saida
    return {}
