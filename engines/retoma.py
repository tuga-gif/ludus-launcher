"""Estado de retoma dos downloads do Ludus.

Guarda ao lado de cada ficheiro um `<ficheiro>.ludus` com os intervalos já
escritos, para um download interrompido continuar de onde ficou — mude o motor
a meio ou feche-se a app. Este módulo não sabe nada de rede nem de Flask:
recebe caminhos e dicionários, para poder ser testado sem levantar nada.
"""

import json
import os
import time

VERSAO = 1
_SUFIXO = ".ludus"


def caminho(destino):
    """Caminho do sidecar de um ficheiro de download."""
    return destino + _SUFIXO


def novo(url, total, sonda=None):
    """Estado inicial de um download, ainda sem segmentos."""
    sonda = sonda or {}
    return {
        "versao":       VERSAO,
        "url":          url,
        "total":        int(total or 0),
        "etag":         sonda.get("etag", "") or "",
        "lastModified": sonda.get("lastModified", "") or "",
        "segmentos":    [],
        "actualizado":  0,
    }


def ler(destino):
    """Lê o sidecar. Devolve None se não existir ou não for de confiança."""
    try:
        with open(caminho(destino), encoding="utf-8") as ficheiro:
            estado = json.load(ficheiro)
    except (OSError, ValueError):
        return None
    if not isinstance(estado, dict) or estado.get("versao") != VERSAO:
        return None
    if not isinstance(estado.get("segmentos"), list):
        return None
    return estado


def guardar(destino, estado):
    """Grava o sidecar de forma atómica.

    Um `open(..., "w")` trunca antes de escrever: se a app fechasse a meio — o
    próprio cenário que este ficheiro existe para resolver — ficava um JSON
    partido e perdia-se a retoma toda.
    """
    estado["actualizado"] = int(time.time())
    alvo = caminho(destino)
    temporario = alvo + ".tmp"
    try:
        os.makedirs(os.path.dirname(alvo) or ".", exist_ok=True)
        with open(temporario, "w", encoding="utf-8") as ficheiro:
            json.dump(estado, ficheiro)
            ficheiro.flush()
            os.fsync(ficheiro.fileno())
        os.replace(temporario, alvo)
    except OSError:
        pass


def apagar(destino):
    """Remove o sidecar e o temporário, se lá estiverem."""
    for ficheiro in (caminho(destino), caminho(destino) + ".tmp"):
        try:
            os.remove(ficheiro)
        except OSError:
            pass


def serve_para(estado, sonda):
    """Diz se o que está em disco continua a servir para o ficheiro no servidor.

    Colar metades de duas versões diferentes do mesmo GameLibrary dá um ficheiro
    corrompido que só se descobre na extracção, meia hora depois. Por isso, ao
    mínimo sinal de que o ficheiro mudou, a retoma é recusada.
    """
    if not estado or not sonda:
        return False
    total = int(estado.get("total") or 0)
    if total <= 0 or int(sonda.get("total") or 0) != total:
        return False

    etag_antes = (estado.get("etag") or "").strip()
    etag_agora = (sonda.get("etag") or "").strip()
    if etag_antes or etag_agora:
        return etag_antes == etag_agora

    modificado_antes = (estado.get("lastModified") or "").strip()
    modificado_agora = (sonda.get("lastModified") or "").strip()
    if modificado_antes or modificado_agora:
        return modificado_antes == modificado_agora

    # O servidor não dá ETag nem Last-Modified: o tamanho é o único sinal que há.
    return True


def prefixo_contiguo(estado):
    """Bytes escritos sem buracos, a contar do início do ficheiro."""
    if not estado:
        return 0
    segmentos = sorted(estado.get("segmentos") or [], key=lambda s: s[0])
    fim = 0
    for inicio, _fim_segmento, escritos in segmentos:
        if inicio > fim:
            break
        fim = max(fim, inicio + escritos)
    return fim


def intervalos_por_fazer(estado):
    """Devolve [(inicio, fim), ...] do que ainda falta descarregar."""
    if not estado:
        return []
    por_fazer = []
    for inicio, fim, escritos in estado.get("segmentos") or []:
        posicao = inicio + escritos
        if posicao <= fim:
            por_fazer.append((posicao, fim))
    return por_fazer


def preparar_para_aria2(destino, estado=None):
    """Deixa o ficheiro no formato que o aria2 sabe retomar. Devolve os bytes salvos.

    O aria2 continua um download HTTP a partir do tamanho do ficheiro, por isso
    tudo o que esteja escrito depois do primeiro buraco tem de desaparecer — e
    o ficheiro pré-alocado pelo Turbo (do tamanho total, cheio de zeros) seria
    dado como completo.

    Se já existe um `.aria2` ao lado, não se toca em nada: esse ficheiro de
    controlo diz ao aria2 exactamente que pedaços tem, e cortar partia-o.
    """
    if not os.path.isfile(destino):
        return 0
    if os.path.exists(destino + ".aria2"):
        return _tamanho(destino)

    estado = estado if estado is not None else ler(destino)
    guardados = prefixo_contiguo(estado)
    try:
        with open(destino, "r+b") as ficheiro:
            ficheiro.truncate(guardados)
    except OSError:
        return 0
    apagar(destino)
    return guardados


def _tamanho(ficheiro):
    try:
        return os.path.getsize(ficheiro)
    except OSError:
        return 0
