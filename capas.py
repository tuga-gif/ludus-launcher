"""Cache local das capas dos jogos.

As capas vinham da internet uma a uma, e cada primeira vez custava entre 600
e 900 ms — por vezes mais de dois segundos quando o CDN não tinha o ficheiro
com o nome esperado. Aqui guarda-se uma miniatura WebP em disco: a partir daí
a capa é servida em poucos milissegundos e funciona sem ligação.
"""

import hashlib
import io
import os
import threading
import time

# Import centralized cache path
from caminhos import CACHE_FOLDER
PASTA_CACHE = os.path.join(CACHE_FOLDER, "capas")

LIMITE_BYTES = 500 * 1024 * 1024

# Preservar detalhe em ecrãs de alta densidade, sem ampliar o original.
FORMAS = {
    "portrait":  (600, 900),
    "landscape": (1232, 706),
    # Os cartões da Loja, que têm até uns 350 px de largura. A de 600x900
    # ocupava mais do dobro da memória por capa para se ver exactamente igual.
    "cartao":    (400, 600),
}

QUALIDADE = 90


def _log(mensagem):
    try:
        print("[CAPAS] " + str(mensagem), flush=True)
    except Exception:
        pass


def caminho_em_cache(appid, forma):
    """Onde fica guardada a miniatura deste jogo.

    O nome vem de um resumo do identificador, e não do identificador em si:
    assim um appid inesperado (com barras, por exemplo) nunca escreve fora da
    pasta de cache.
    """
    chave = str(appid) + "|" + str(forma) + "|hq2"
    resumo = hashlib.sha1(chave.encode("utf-8")).hexdigest()
    return os.path.join(PASTA_CACHE, resumo[:2], resumo + ".webp")


def miniatura(dados_originais, forma):
    """Converte a imagem para WebP no tamanho da forma. None se não for imagem.

    O WebP suporta transparência, por isso não se inventa nenhum fundo: uma
    imagem com canal alfa mantém-se em RGBA e os pixéis transparentes
    continuam transparentes; só as imagens opacas é que passam a RGB.
    """
    largura_maxima, altura_maxima = FORMAS.get(forma, FORMAS["portrait"])
    try:
        from PIL import Image
        with Image.open(io.BytesIO(dados_originais)) as imagem:
            tem_transparencia = imagem.mode in ("RGBA", "LA") or (
                imagem.mode == "P" and "transparency" in imagem.info
            )
            imagem = imagem.convert("RGBA") if tem_transparencia else imagem.convert("RGB")
            if imagem.width > largura_maxima or imagem.height > altura_maxima:
                imagem.thumbnail((largura_maxima, altura_maxima), Image.LANCZOS)
            destino = io.BytesIO()
            imagem.save(destino, format="WEBP", quality=QUALIDADE, method=4)
            return destino.getvalue()
    except Exception as erro:
        _log("Não deu para fazer a miniatura: " + str(erro))
        return None


def guardar(appid, forma, dados_originais):
    """Grava a miniatura desta capa e devolve-a."""
    pequena = miniatura(dados_originais, forma)
    if not pequena:
        return None
    caminho = caminho_em_cache(appid, forma)
    temporario = caminho + ".tmp"
    try:
        os.makedirs(os.path.dirname(caminho), exist_ok=True)
        with open(temporario, "wb") as ficheiro:
            ficheiro.write(pequena)
        os.replace(temporario, caminho)
        return pequena
    except OSError as erro:
        _log("Não deu para guardar a capa: " + str(erro))
        try:
            os.remove(temporario)
        except OSError:
            pass
        return None


def ler(appid, forma):
    """A miniatura guardada, ou None. Marca a capa como usada agora."""
    caminho = caminho_em_cache(appid, forma)
    try:
        with open(caminho, "rb") as ficheiro:
            dados = ficheiro.read()
    except OSError:
        if forma != "cartao":
            return None
        # A capa grande já cá está: a do cartão sai dela, sem ir à internet.
        grande = ler(appid, "portrait")
        return guardar(appid, forma, grande) if grande else None
    try:
        agora = time.time()
        os.utime(caminho, (agora, agora))
    except OSError:
        pass
    return dados or None


def _ficheiros_por_uso():
    """Todas as capas guardadas, da menos usada para a mais usada."""
    encontrados = []
    for pasta, _subpastas, ficheiros in os.walk(PASTA_CACHE):
        for nome in ficheiros:
            if not nome.endswith(".webp"):
                continue
            caminho = os.path.join(pasta, nome)
            try:
                estado = os.stat(caminho)
            except OSError:
                continue
            encontrados.append((estado.st_atime, estado.st_size, caminho))
    encontrados.sort()
    return encontrados


def _tmp_orfaos():
    """Ficheiros ".tmp" deixados para trás por uma escrita que falhou.

    Não contam para o limite de 500 MB em _ficheiros_por_uso (não acabam em
    ".webp"), por isso sem esta limpeza acumulavam para sempre.
    """
    encontrados = []
    for pasta, _subpastas, ficheiros in os.walk(PASTA_CACHE):
        for nome in ficheiros:
            if not nome.endswith(".webp.tmp"):
                continue
            caminho = os.path.join(pasta, nome)
            try:
                tamanho = os.path.getsize(caminho)
            except OSError:
                continue
            encontrados.append((tamanho, caminho))
    return encontrados


def arrumar_cache(limite=LIMITE_BYTES):
    """Apaga as capas menos usadas até o cache caber no limite.

    Devolve os bytes libertados. Quando passa o limite, desce até 70% dele,
    para não estar a apagar a cada capa nova. Aproveita sempre para limpar
    ".tmp" órfãos, estejam ou não o cache dentro do limite.
    """
    libertados = 0
    for tamanho, caminho in _tmp_orfaos():
        try:
            os.remove(caminho)
            libertados += tamanho
        except OSError:
            continue

    ficheiros = _ficheiros_por_uso()
    total = sum(tamanho for _atime, tamanho, _caminho in ficheiros)
    if total > limite:
        alvo = int(limite * 0.7)
        libertados_agora = 0
        for _atime, tamanho, caminho in ficheiros:
            if total - libertados_agora <= alvo:
                break
            try:
                os.remove(caminho)
                libertados_agora += tamanho
            except OSError:
                continue
        libertados += libertados_agora

    if libertados:
        _log("Cache de capas arrumado: " + str(libertados // (1024 * 1024)) + " MB libertados")
    return libertados


# ── Aquecimento em segundo plano ────────────────────────────────────────────
# Pedir uma capa e esperar 600-900 ms por ela (por vezes mais de 2 s) torna a
# primeira passagem pela loja lenta. Em vez disso, a lista de jogos visíveis é
# despachada para um pequeno grupo de trabalhadores que vão descarregando as
# capas em segundo plano; quem pediu o aquecimento não fica bloqueado.

TRABALHADORES = 6

# arrumar_cache() percorre a pasta toda (dois os.walk). Chamá-la a cada capa
# guardada era barato com o cache quase vazio, mas com o cache perto do
# limite de 500 MB (dezenas de milhares de miniaturas pequenas) um só pedido
# de aquecimento com muitos jogos tornava-se um passeio pela pasta inteira
# por item. Em vez disso conta-se as gravações e só se arruma de N em N.
INTERVALO_ARRUMOS = 20

_fila = []
_em_curso = set()

# As capas que não se conseguiram arranjar, e quando. Sem isto, cada visita à
# loja voltava a pô-las na fila, o aquecer respondia "a caminho" e o browser
# repetia o pedido nove vezes por capa (medido: seis jogos antigos da Valve,
# 54 pedidos em dez segundos a dar 404). Durante este tempo dizem-se logo
# "sem capa"; depois tenta-se outra vez, porque a Steam pode passar a tê-la.
VALIDADE_SEM_CAPA = 6 * 3600
_sem_capa = {}
_estado = threading.Lock()
_ha_trabalho = threading.Condition(_estado)
_trabalhadores_criados = False
_guardadas_desde_ultimo_arrumo = 0


def _talvez_arrumar():
    """Arruma o cache só de INTERVALO_ARRUMOS em INTERVALO_ARRUMOS gravações."""
    global _guardadas_desde_ultimo_arrumo
    with _estado:
        _guardadas_desde_ultimo_arrumo += 1
        deve_arrumar = _guardadas_desde_ultimo_arrumo >= INTERVALO_ARRUMOS
        if deve_arrumar:
            _guardadas_desde_ultimo_arrumo = 0
    if deve_arrumar:
        arrumar_cache()


def _trabalhar():
    while True:
        with _ha_trabalho:
            while not _fila:
                _ha_trabalho.wait()
            appid, forma, buscar = _fila.pop(0)
        try:
            dados = buscar(appid, forma)
            if dados:
                guardar(appid, forma, dados)
                _talvez_arrumar()
            else:
                # Só um "não tenho" da Steam conta. Uma falha de rede chega
                # aqui como excepção e não fica lembrada.
                with _estado:
                    _sem_capa[(appid, forma)] = time.time()
        except Exception as erro:
            _log("Falhou aquecer " + str(appid) + ": " + str(erro))
        finally:
            with _estado:
                _em_curso.discard((appid, forma))


def _garantir_trabalhadores():
    global _trabalhadores_criados
    # A verificação e a marcação têm de ser atómicas: o Flask corre com
    # threaded=True, e dois pedidos a /api/capas/aquecer no arranque frio
    # (sem o cadeado) liam ambos _trabalhadores_criados == False antes de
    # qualquer um o marcar True, e cada um arrancava os 6 trabalhadores —
    # 12 threads em vez de 6.
    with _estado:
        if _trabalhadores_criados:
            return
        _trabalhadores_criados = True
    for _numero in range(TRABALHADORES):
        threading.Thread(target=_trabalhar, daemon=True).start()


def aquecer(pedidos, buscar_imagem):
    """Garante que estas capas ficam em disco, sem bloquear quem chama."""
    _garantir_trabalhadores()
    em_cache = []
    a_caminho = []
    em_curso = []
    sem_capa = []
    agora = time.time()
    with _ha_trabalho:
        for appid, forma in pedidos:
            appid = str(appid)
            if os.path.isfile(caminho_em_cache(appid, forma)) or (
                    forma == "cartao"
                    and os.path.isfile(caminho_em_cache(appid, "portrait"))):
                em_cache.append(appid)
                continue
            falhou = _sem_capa.get((appid, forma))
            if falhou and agora - falhou < VALIDADE_SEM_CAPA:
                sem_capa.append(appid)
                continue
            if (appid, forma) in _em_curso:
                em_curso.append(appid)
                continue
            _em_curso.add((appid, forma))
            _fila.append((appid, forma, buscar_imagem))
            a_caminho.append(appid)
        _ha_trabalho.notify_all()
    return {"em_cache": em_cache, "a_caminho": a_caminho, "em_curso": em_curso,
            "sem_capa": sem_capa}


def esperar_aquecimento(segundos=10):
    """Espera que a fila esvazie. Existe para os testes serem determinísticos."""
    limite = time.time() + segundos
    while time.time() < limite:
        with _estado:
            if not _fila and not _em_curso:
                return True
        time.sleep(0.02)
    return False
