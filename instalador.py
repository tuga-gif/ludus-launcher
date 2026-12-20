"""Motor de instalação de GameLibrary do Ludus (FitGirl, DODI, GOG).

Este módulo não sabe nada de Flask nem do resto da app: recebe caminhos,
devolve resultados e avisa do progresso por callback. É assim que se consegue
testá-lo sem levantar o servidor.
"""

import hashlib
import os
import re
import subprocess
import platform
import shutil
import signal
import tempfile
import time
import uuid

TIPO_INNO         = "inno"
TIPO_DESCONHECIDO = "desconhecido"

# Assinatura que todos os instaladores Inno Setup trazem no cabeçalho.
# Confirmada no Setup.exe do GameLibrary DODI de Crimson Desert (Inno Setup 5.5.0).
_ASSINATURA_INNO = b"Inno Setup Setup Data"
_BYTES_A_INSPECCIONAR = 4 * 1024 * 1024

# Extensões dos ficheiros de dados que os jogos do GameLibrary trazem ao lado do setup.
EXTENSOES_DADOS_GAMELIBRARY = (".bin", ".doi", ".arc")

# Tamanho a partir do qual um setup_*.exe é o instalador da GOG e não um stub.
_TAMANHO_MINIMO_SETUP_GOG = 50 * 1024 * 1024

# Executáveis que nunca são o jogo.
_NOMES_A_IGNORAR = (
    "setup", "install", "unins", "uninstall", "redist", "vcredist", "dxsetup",
    "dotnet", "quicksfv", "unarc", "isdone", "fitgirl", "directx", "physx",
    "oalinst", "vc_redist", "crashreport", "updater", "7z", "winrar",
    # O do Unity (`UnityCrashHandler64.exe`) vem em todos os jogos feitos nele e
    # é maior do que o próprio jogo: era ele que o botão Jogar abria.
    "crashhandler", "crashpad", "crashsender", "bugsplat", "ueprereq",
    "prereq", "easyanticheat", "beservice", "battleye", "touchup",
    "notification_helper", "cefprocess", "subprocess", "dxwebsetup",
)

# Pastas com programas que vêm com o jogo mas não são o jogo.
_PASTAS_A_IGNORAR = {
    "_commonredist", "commonredist", "_redist", "redist", "redistributables",
    "directx", "dotnet", "vcredist", "__installer", "easyanticheat", "battleye",
}

# Abrem outra coisa antes do jogo. Só servem se não houver mais nenhum.
_ULTIMO_RECURSO = ("config", "settings", "benchmark", "editor", "server", "language",
                   "tool", "report", "diagnos")

_TAMANHO_MINIMO_EXECUTAVEL = 50 * 1024


def _log(mensagem):
    try:
        print("[INSTALADOR] " + str(mensagem), flush=True)
    except Exception:
        pass


def _so_letras_e_numeros(texto):
    return re.sub(r"[^a-z0-9]", "", (texto or "").lower())


def identificar_instalador(caminho_setup):
    """Devolve TIPO_INNO ou TIPO_DESCONHECIDO para o executável indicado."""
    if not caminho_setup or not os.path.isfile(caminho_setup):
        return TIPO_DESCONHECIDO
    try:
        with open(caminho_setup, "rb") as ficheiro:
            bloco = ficheiro.read(_BYTES_A_INSPECCIONAR)
    except OSError:
        return TIPO_DESCONHECIDO
    if _ASSINATURA_INNO in bloco:
        return TIPO_INNO
    nome = os.path.basename(caminho_setup).lower()
    if nome.startswith("setup_") and nome.endswith(".exe"):
        try:
            if os.path.getsize(caminho_setup) > _TAMANHO_MINIMO_SETUP_GOG:
                return TIPO_INNO
        except OSError:
            pass
    return TIPO_DESCONHECIDO


def detectar_gamelibrary(pasta):
    """Devolve (é_gamelibrary, caminho_do_setup) para uma pasta descarregada."""
    try:
        nomes = os.listdir(pasta)
    except OSError:
        return False, None

    setup = next(
        (os.path.join(pasta, n) for n in nomes if n.lower() == "setup.exe"),
        None,
    )
    tem_dados = any(n.lower().endswith(EXTENSOES_DADOS_GAMELIBRARY) for n in nomes)
    if tem_dados and setup and os.path.isfile(setup):
        return True, setup

    setup_gog = _maior_setup_gog(pasta, nomes)
    if setup_gog:
        return True, setup_gog

    if setup and os.path.isfile(setup):
        return True, setup

    for nome in nomes:
        subpasta = os.path.join(pasta, nome)
        if not os.path.isdir(subpasta):
            continue
        try:
            sub_nomes = os.listdir(subpasta)
        except OSError:
            continue
        sub_setup = next(
            (os.path.join(subpasta, n) for n in sub_nomes if n.lower() == "setup.exe"),
            None,
        )
        if any(n.lower().endswith(EXTENSOES_DADOS_GAMELIBRARY) for n in sub_nomes) and sub_setup:
            return True, sub_setup
        sub_gog = _maior_setup_gog(subpasta, sub_nomes)
        if sub_gog:
            return True, sub_gog

    return False, None


def _maior_setup_gog(pasta, nomes):
    """O maior setup_*.exe da pasta, se for grande o suficiente para ser da GOG."""
    melhor = None
    melhor_tamanho = 0
    for nome in nomes:
        minusculo = nome.lower()
        if not (minusculo.startswith("setup_") and minusculo.endswith(".exe")):
            continue
        caminho = os.path.join(pasta, nome)
        try:
            tamanho = os.path.getsize(caminho)
        except OSError:
            continue
        if tamanho > melhor_tamanho:
            melhor, melhor_tamanho = caminho, tamanho
    if melhor and melhor_tamanho > _TAMANHO_MINIMO_SETUP_GOG:
        return melhor
    return None


def procurar_executaveis(pasta, nome_jogo=None, *, importar=False):
    """Executáveis candidatos a ser o jogo, do mais provável para o menos.

    Numa pasta que ainda é um jogo do GameLibrary por instalar não há executável do jogo —
    há o setup. Devolvê-lo é o que faz o botão "Install / Open" das páginas de
    downloads e do catálogo continuar a abrir o instalador como sempre fez;
    sem este atalho o "setup" cai nos _NOMES_A_IGNORAR e a pasta parece vazia.
    """
    e_gamelibrary, setup_do_gamelibrary = (False, None) if importar else detectar_gamelibrary(pasta)
    if e_gamelibrary and setup_do_gamelibrary:
        return [setup_do_gamelibrary]

    nome_limpo = _so_letras_e_numeros(nome_jogo)
    raiz = pasta
    if nome_limpo and not importar:
        try:
            for entrada in os.scandir(pasta):
                if entrada.is_dir():
                    nome_pasta = _so_letras_e_numeros(entrada.name)
                    if nome_limpo in nome_pasta or nome_pasta in nome_limpo:
                        raiz = entrada.path
                        break
        except OSError:
            pass

    vistos = set()
    encontrados = []
    for procurar_em in ([raiz, pasta] if raiz != pasta else [pasta]):
        for actual, pastas, ficheiros in os.walk(procurar_em):
            pastas[:] = [p for p in pastas if p.lower() not in _PASTAS_A_IGNORAR]
            if importar:
                # Não atravessar junções para outras bibliotecas ou volumes.
                profundidade = actual[len(procurar_em):].count(os.sep)
                pastas[:] = [p for p in pastas if profundidade < 5
                             and not os.path.islink(os.path.join(actual, p))
                             and not getattr(os.path, "isjunction", os.path.islink)(os.path.join(actual, p))]
            for ficheiro in ficheiros:
                minusculo = ficheiro.lower()
                if not minusculo.endswith(".exe"):
                    continue
                if any(ignorar in minusculo for ignorar in _NOMES_A_IGNORAR):
                    continue
                caminho = os.path.join(actual, ficheiro)
                if caminho in vistos:
                    continue
                vistos.add(caminho)
                try:
                    # O executável do Unity é só um arranque e pode ser pequeno:
                    # a pasta `_Data` ao lado diz que é ele.
                    if os.path.getsize(caminho) >= _TAMANHO_MINIMO_EXECUTAVEL \
                            or os.path.isdir(caminho[:-4] + "_Data"):
                        encontrados.append(caminho)
                except OSError:
                    pass

    def ordem(caminho):
        nome = os.path.basename(caminho).lower().replace(".exe", "")
        limpo = _so_letras_e_numeros(nome)
        if nome_limpo and limpo == nome_limpo:
            return (0, nome)
        if any(p in nome for p in _ULTIMO_RECURSO):
            return (5, nome)
        # O Unity põe ao lado de `Jogo.exe` a pasta `Jogo_Data`: é mesmo ele.
        if os.path.isdir(caminho[:-4] + "_Data"):
            return (1, nome)
        if nome_limpo and nome_limpo in limpo:
            return (1, nome)
        if nome_limpo and limpo in nome_limpo and len(limpo) > 3:
            return (2, nome)
        try:
            return (3, -os.path.getsize(caminho))
        except OSError:
            return (4, nome)

    encontrados.sort(key=ordem)
    return encontrados


def ficheiros_de_origem(pasta, caminho_setup=None):
    """Ficheiros do GameLibrary que podem ser apagados depois de instalar.

    Só o setup e os ficheiros de dados que estão ao lado dele — nunca uma
    pasta inteira, nunca nada fora desta pasta.
    """
    origem = []
    setup_real = os.path.realpath(caminho_setup) if caminho_setup else None
    try:
        nomes = os.listdir(pasta)
    except OSError:
        return []
    for nome in nomes:
        caminho = os.path.join(pasta, nome)
        if not os.path.isfile(caminho):
            continue
        if nome.lower().endswith(EXTENSOES_DADOS_GAMELIBRARY):
            origem.append(caminho)
        elif setup_real and os.path.realpath(caminho) == setup_real:
            origem.append(caminho)
    return sorted(origem)


_CAMINHOS_7ZIP = (
    r"C:\Program Files\7-Zip\7z.exe",
    r"C:\Program Files (x86)\7-Zip\7z.exe",
    "7z",
    "7za",
)

# O 7-Zip descarrega-se e a seguir corre-se, por isso só se aceita o ficheiro
# exacto que se conhece, pela impressão digital SHA-256.
#
# Antes verificava-se a assinatura Authenticode, mas o 7-Zip não é assinado:
# nem o 7zr.exe nem os instaladores, nem no site nem no GitHub (verificado a
# 24/10/2026). A verificação recusava sempre, e a descarga automática nunca
# funcionava num PC sem 7-Zip. E o endereço sem versão (7-zip.org/a/7zr.exe)
# muda de conteúdo a cada versão nova, por isso não se pode fixar.
#
# Versão 26.01. Os instaladores têm a mesma impressão digital no site oficial
# e no repositório oficial do autor (github.com/ip7z/7zip), o que confirma que
# são os verdadeiros. O 7zr.exe 26.01 só está no GitHub (o site já serve a
# 26.04). Para mudar de versão: descarregar das duas origens, confirmar que as
# impressões batem certo, e trocar aqui.
_7ZR = (
    ("https://github.com/ip7z/7zip/releases/download/26.01/7zr.exe",
     "abcf64ae1cbafddb5395e4cdd3bdc7e3e0561d54a0c6380e3dd43bdbffe519a2"),
)

_7ZIP_COMPLETO = {
    "x64": ("d64a0468f5b5b0b0fc5b2188450bcd655b70809d97b1c4535f2884635094377d",
            ("https://www.7-zip.org/a/7z2601-x64.exe",
             "https://github.com/ip7z/7zip/releases/download/26.01/7z2601-x64.exe")),
    "x86": ("615976598f800c70827c5a47e68c2b0d2b17d048b9721ba071c8af825d2476bd",
            ("https://www.7-zip.org/a/7z2601.exe",
             "https://github.com/ip7z/7zip/releases/download/26.01/7z2601.exe")),
}


def impressao_confere(dados, sha256_esperado):
    """Se estes bytes são exactamente o ficheiro esperado."""
    return bool(dados) and hashlib.sha256(dados).hexdigest() == sha256_esperado


def pasta_de_ferramentas():
    """Pasta onde a app guarda binários auxiliares (o mesmo sítio do aria2c)."""
    pasta = os.path.join(os.path.expanduser("~"), ".subludus", "bin")
    os.makedirs(pasta, exist_ok=True)
    return pasta


def _e_7zip_utilizavel(caminho):
    try:
        resultado = subprocess.run([caminho, "i"], capture_output=True, timeout=5)
        return resultado.returncode == 0
    except Exception:
        return False


def _descarregar_7zr():
    """Descarrega o 7zr.exe autónomo do site oficial. Devolve o caminho ou None."""
    import urllib.request

    destino = os.path.join(pasta_de_ferramentas(), "7zr.exe")
    if os.path.isfile(destino) and _e_7zip_utilizavel(destino):
        return destino
    for url, sha256 in _7ZR:
        try:
            _log("7-Zip não encontrado — a descarregar de " + url)
            pedido = urllib.request.Request(url, headers={"User-Agent": "Ludus"})
            with urllib.request.urlopen(pedido, timeout=60) as resposta:
                dados = resposta.read()
            # A impressão digital antes de tudo, ainda em memória: o que não
            # for o 7zr.exe conhecido nunca chega ao disco nem é corrido. Uma
            # página de erro HTML ou um binário trocado ficam por aqui.
            if not impressao_confere(dados, sha256):
                _log("O ficheiro descarregado de " + url + " não é o 7zr.exe esperado — descartado.")
                continue
            with open(destino, "wb") as ficheiro:
                ficheiro.write(dados)
            if _e_7zip_utilizavel(destino):
                _log("7zr.exe guardado em " + destino)
                return destino
            _log("O ficheiro descarregado de " + url + " não é um 7-Zip utilizável — descartado.")
            try:
                os.remove(destino)
            except OSError:
                pass
        except Exception as erro:
            _log("Falhou o download do 7zr (" + url + "): " + str(erro))
    _log("Could not get 7-Zip automatically.")
    return None


# O instalador oficial do 7-Zip é um SFX em formato 7z: o 7zr.exe autónomo
# consegue abri-lo e tirar de lá o 7z.exe e o 7z.dll, que juntos suportam
# rar, zip, iso e cab — formatos que o 7zr sozinho não abre.
_NOMES_DO_COMPLETO = ("7z.exe", "7z.dll")


def _descarregar_7zip_completo():
    """Obtém o 7-Zip completo (com RAR). Devolve o caminho do 7z.exe ou None."""
    import urllib.request

    pasta = pasta_de_ferramentas()
    destino = os.path.join(pasta, "7z.exe")
    if _e_7zip_utilizavel(destino):
        return destino

    sete_zip_r = _descarregar_7zr()
    if not sete_zip_r:
        _log("Sem o 7zr para abrir o instalador do 7-Zip completo.")
        return None

    sha256, urls = _7ZIP_COMPLETO["x64" if platform.machine().endswith("64") else "x86"]
    for url in urls:
        instalador_tmp = os.path.join(pasta, "7zip-instalador.exe")
        try:
            _log("A obter o 7-Zip completo de " + url)
            pedido = urllib.request.Request(url, headers={"User-Agent": "Ludus"})
            with urllib.request.urlopen(pedido, timeout=60) as resposta:
                dados = resposta.read()
            # Se não for o instalador conhecido, não se grava nem se extrai.
            if not impressao_confere(dados, sha256):
                _log("O instalador de " + url + " não é o esperado — descartado.")
                continue
            with open(instalador_tmp, "wb") as ficheiro:
                ficheiro.write(dados)
            resultado = subprocess.run(
                [sete_zip_r, "x", instalador_tmp, "-o" + pasta, "-y", *_NOMES_DO_COMPLETO],
                capture_output=True, timeout=120,
            )
            if resultado.returncode == 0 and _e_7zip_utilizavel(destino):
                _log("7-Zip completo pronto em " + destino)
                return destino
            _log("O instalador de " + url + " não deu um 7z.exe utilizável.")
        except Exception as erro:
            _log("Falhou o 7-Zip completo (" + url + "): " + str(erro))
        finally:
            try:
                os.remove(instalador_tmp)
            except OSError:
                pass

    return None


def pode_extrair(caminho_ferramenta, caminho_arquivo):
    """Diz se a ferramenta consegue mesmo abrir este arquivo.

    Em vez de adivinhar pela extensão contra uma tabela de formatos — que se
    mostrou cheia de ruído (bytes de assinatura impressos na própria linha do
    formato, nomes de codecs, hashes; um `7zr.exe` chegava a "aceitar" `.z`
    por causa disto — pergunta-se à ferramenta a sério: corre-se a listagem
    (`l`) sobre o arquivo, com `-y` (assume que sim a tudo) e `-p` (password
    vazia, para nunca ficar à espera de input). Código de saída 0 quer dizer
    que abre; qualquer outra coisa, incluindo o tempo esgotado, quer dizer
    que não.
    """
    if not os.path.isfile(caminho_arquivo):
        return False
    try:
        resultado = subprocess.run(
            [caminho_ferramenta, "l", "-y", "-p", caminho_arquivo],
            capture_output=True, timeout=10,
        )
        return resultado.returncode == 0
    except Exception:
        return False


# Resultado do garantir_7zip() memoizado ao nível do módulo. Sem rede, procurar
# e tentar descarregar gasta ~2 minutos: repetir isso a cada extracção deixava a
# app parada em "extracting" a 0 % vezes sem conta. O negativo é guardado como o
# positivo — é precisamente o caso caro.
_POR_DETERMINAR = object()
_7zip_memoizado = _POR_DETERMINAR


def garantir_7zip():
    """Caminho para um 7-Zip utilizável, obtendo-o se for preciso.

    Por ordem: um 7-Zip completo já instalado no sistema, o 7z.exe que a app
    guardou, o 7-Zip completo descarregado agora, e por fim o 7zr autónomo —
    que só abre 7z/xz/lzma, mas é melhor do que nada.
    """
    global _7zip_memoizado
    if _7zip_memoizado is not _POR_DETERMINAR:
        return _7zip_memoizado
    if platform.system() == "Linux":
        for nome in ("7zz", "7z", "7za"):
            ferramenta = shutil.which(nome)
            if ferramenta and _e_7zip_utilizavel(ferramenta):
                _7zip_memoizado = ferramenta
                return ferramenta
        return None
    try:
        for caminho in _CAMINHOS_7ZIP:
            if _e_7zip_utilizavel(caminho):
                _7zip_memoizado = caminho
                return caminho
        proprio = os.path.join(pasta_de_ferramentas(), "7z.exe")
        if _e_7zip_utilizavel(proprio):
            _7zip_memoizado = proprio
            return proprio
        completo = _descarregar_7zip_completo()
        if completo:
            _7zip_memoizado = completo
            return completo
        _7zip_memoizado = _descarregar_7zr()
        return _7zip_memoizado
    except Exception as erro:
        _log("Erro ao garantir 7-Zip: " + str(erro))
        _7zip_memoizado = None
        return None


# -mmt=on usa todos os núcleos; -bsp1 manda a percentagem para o stdout, que é
# o que permite mostrar progresso real e saber que o processo ainda está vivo.
ARGUMENTOS_EXTRACCAO = ["-y", "-aoa", "-mmt=on", "-bsp1", "-bb0"]

_PERCENTAGEM = re.compile(r"(\d{1,3})%")


def _percentagem_da_linha(linha):
    achado = _PERCENTAGEM.search(linha or "")
    if not achado:
        return None
    valor = int(achado.group(1))
    return valor if 0 <= valor <= 100 else None


def _correr_extraccao(comando, pasta_trabalho, ao_linha, cancelar, minutos_sem_progresso):
    """Corre o 7-Zip e vai entregando as linhas. Devolve (codigo, ultimas_linhas).

    Sem limite de tempo total: um jogo do GameLibrary de 70 GB demora o que tiver de
    demorar. O que se vigia é a ausência de sinal de vida — o 7-Zip com
    -bsp1 escreve progresso continuamente.
    """
    flags = subprocess.CREATE_NO_WINDOW if platform.system() == "Windows" else 0
    processo = subprocess.Popen(
        comando, cwd=pasta_trabalho, stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT, text=True, errors="ignore",
        bufsize=1, creationflags=flags,
    )
    ultimas = []
    ultimo_sinal = time.time()
    try:
        for pedaco in iter(lambda: processo.stdout.readline(), ""):
            for linha in pedaco.replace("\r", "\n").splitlines():
                linha = linha.strip()
                if not linha:
                    continue
                ultimo_sinal = time.time()
                ultimas.append(linha)
                del ultimas[:-20]
                ao_linha(linha)
            if cancelar is not None and cancelar.is_set():
                _matar_arvore(processo.pid)
                processo.wait()
                return 2, ultimas
            if (time.time() - ultimo_sinal) > minutos_sem_progresso * 60:
                _log("Extracção sem sinal de vida há demasiado tempo — a terminar.")
                _matar_arvore(processo.pid)
                processo.wait()
                return 6, ultimas
    finally:
        try:
            processo.stdout.close()
        except Exception:
            pass
    return processo.wait(), ultimas


# ---- inicio da guarda dos caminhos ----
# Pura: recebe o nome de uma entrada do arquivo e diz se ela sai do destino.
# E o que o tests/test_guarda_da_extraccao.py corre, sem 7-Zip nenhum.

def escapa_do_destino(nome):
    """Se esta entrada do arquivo escreve fora da pasta de destino.

    O 7-Zip corre com `x` (manter caminhos) e `-aoa` (sobrescrever tudo), sobre
    arquivos que vem de fontes que nao sao nossas. Quem faz o arquivo decide
    onde e que os ficheiros aterram; uma entrada chamada
    `..\\..\\Windows\\System32\\algo.dll` sai da pasta do jogo.

    O 7-Zip moderno costuma limpar os `..`, e por isso isto nao e a correccao
    de um defeito provado -- e a recusa de depender de um comportamento que
    nao controlamos, num sitio onde o custo de estar errado e escrever
    ficheiros arbitrarios na maquina de quem instalou a app.
    """
    if not nome:
        return False
    limpo = str(nome).replace("\\", "/").strip()
    if not limpo:
        return False
    # Absoluto: `/algo` ou `C:/algo`.
    if limpo.startswith("/"):
        return True
    if len(limpo) >= 2 and limpo[1] == ":":
        return True
    # `..` como componente inteiro. `..coisa` e um nome legitimo.
    return any(parte == ".." for parte in limpo.split("/"))


def entradas_mas(nomes):
    """As entradas que saem do destino, das primeiras para as ultimas."""
    return [n for n in (nomes or []) if escapa_do_destino(n)]
# ---- fim da guarda dos caminhos ----


# ---- inicio da guarda da expansao ----
# O tamanho comprimido nao diz nada sobre o espaco que um arquivo ocupa
# aberto: um zip de zeros comprime a mil para um. Um tecto de 25 MB a entrada
# deixa passar dezenas de gigabytes a sair, e o `extractall` escreve-os todos.
#
# O indice do zip traz o tamanho aberto de cada entrada, por isso somar e
# barato e nao custa ler um byte comprimido.

TECTO_EXPANSAO = 4 * 1024 * 1024 * 1024    # 4 GB abertos
TECTO_ENTRADAS = 60000                      # ficheiros dentro do arquivo


def expansao_aceitavel(arquivo, tecto_bytes=TECTO_EXPANSAO,
                       tecto_entradas=TECTO_ENTRADAS):
    """`(ok, motivo)` -- se este zip cabe no disco depois de aberto.

    Recebe um `zipfile.ZipFile` ja aberto e olha so para o indice.

    O indice e escrito por quem faz o arquivo e pode mentir: declarar 1 KB e
    expandir para 1 GB e possivel. Isto nao substitui medir enquanto se
    escreve -- recusa o que ja se sabe ser demais sem gastar disco nenhum a
    descobri-lo.
    """
    try:
        entradas = arquivo.infolist()
    except Exception as erro:
        return False, "could not read the archive index (%s)" % erro

    if len(entradas) > tecto_entradas:
        return False, ("the archive has %d entries, more than the %d allowed"
                       % (len(entradas), tecto_entradas))

    total = sum(getattr(e, "file_size", 0) or 0 for e in entradas)
    if total > tecto_bytes:
        return False, ("the archive expands to %d MB, more than the %d MB allowed"
                       % (total // (1024 * 1024), tecto_bytes // (1024 * 1024)))

    return True, ""
# ---- fim da guarda da expansao ----


def _listar_entradas(caminho_ferramenta, caminho_arquivo):
    """Os nomes dos ficheiros dentro do arquivo, ou None se nao der para ler.

    `None` e diferente de lista vazia: um arquivo que nao se consegue listar
    nao e um arquivo vazio, e a diferenca decide se se extrai ou nao.
    """
    try:
        resultado = subprocess.run(
            [caminho_ferramenta, "l", "-ba", "-slt", "-y", "-p", caminho_arquivo],
            capture_output=True, text=True, errors="ignore", timeout=120,
        )
    except Exception:
        return None
    if resultado.returncode != 0:
        return None
    listing = resultado.stdout or ""
    # Link entries may make later members escape even with innocuous names.
    for line in listing.splitlines():
        if line.startswith(("Symbolic Link = ", "Hard Link = ", "Reparse = ")) and line.partition(" = ")[2].strip():
            return None
        if line.startswith("Mode = ") and line.partition(" = ")[2].strip().startswith('l'):
            return None
    nomes = []
    for linha in listing.splitlines():
        if linha.startswith("Path = "):
            nomes.append(linha[7:].strip())
    return nomes


def arquivo_seguro(caminho_ferramenta, caminho_arquivo, destino=None):
    """`(ok, motivo)` -- se este arquivo pode ser extraido sem sair do destino.

    Nao conseguir listar **nao** deixa passar. Um arquivo que o 7-Zip nao le e
    um arquivo que nao se sabe o que contem, e extrair a mesma era usar a
    incerteza como autorizacao.
    """
    nomes = _listar_entradas(caminho_ferramenta, caminho_arquivo)
    if nomes is None:
        return False, "could not read what is inside the archive"
    maus = entradas_mas(nomes)
    if maus:
        return False, ("the archive tries to write outside the destination folder: "
                       + maus[0])
    if destino is not None:
        from safe_files import archive_target
        try:
            for name in nomes: archive_target(destino, name)
        except (ValueError, OSError):
            return False, "unsafe destination or link in extraction path"
    return True, ""


def extrair_arquivo(caminho_arquivo, destino, ferramenta, ao_progredir=None,
                    cancelar=None, minutos_sem_progresso=15):
    """Extrai um arquivo com o 7-Zip, com progresso real e sem limite de tempo."""
    extensao = os.path.splitext(caminho_arquivo)[1].lstrip(".").lower()
    if not ferramenta:
        return {"ok": False, "percentagem": 0,
                "mensagem": "No 7-Zip available to extract this file."}
    if not pode_extrair(ferramenta, caminho_arquivo):
        return {"ok": False, "percentagem": 0,
                "mensagem": "The available 7-Zip does not open . files." + extensao + "."}

    # Antes de extrair, olhar para dentro. O 7-Zip corre com `-aoa`
    # (sobrescrever tudo) e é o conteúdo do arquivo que decide onde os
    # ficheiros aterram — e o arquivo vem de uma fonte que não é nossa.
    seguro, porque = arquivo_seguro(ferramenta, caminho_arquivo, destino)
    if not seguro:
        _log("Extracção recusada: " + porque)
        return {"ok": False, "percentagem": 0,
                "mensagem": "This file was refused for safety — "
                            + porque + "."}

    ultima = {"percentagem": 0}

    def ao_linha(linha):
        # Guarda monótona: só avisa quando a percentagem sobe. Além de
        # eliminar repetições, isto protege contra o progresso andar para
        # trás caso alguma linha antiga volte a passar por aqui.
        valor = _percentagem_da_linha(linha)
        if valor is None or valor <= ultima["percentagem"]:
            return
        ultima["percentagem"] = valor
        if ao_progredir:
            try:
                ao_progredir(valor)
            except Exception as erro:
                _log("Falhou o aviso de progresso da extracção: " + str(erro))

    comando = [ferramenta, "x", caminho_arquivo, "-o" + destino] + ARGUMENTOS_EXTRACCAO
    _log("A extrair " + os.path.basename(caminho_arquivo))
    try:
        codigo, ultimas = _correr_extraccao(
            comando, destino, ao_linha, cancelar, minutos_sem_progresso)
    except Exception as erro:
        return {"ok": False, "percentagem": ultima["percentagem"],
                "mensagem": "Could not run 7-Zip: " + str(erro)}

    if codigo == 0:
        return {"ok": True, "percentagem": 100, "mensagem": "Extraction finished."}
    if codigo == 2:
        return {"ok": False, "percentagem": ultima["percentagem"],
                "mensagem": "Extraction cancelled."}
    if codigo == 6:
        return {"ok": False, "percentagem": ultima["percentagem"],
                "mensagem": "The extraction stopped responding and was killed."}
    detalhe = ultimas[-1] if ultimas else ""
    return {"ok": False, "percentagem": ultima["percentagem"],
            "mensagem": "The extraction failed (code " + str(codigo) + "). " + detalhe}


_MENSAGENS_CODIGO_SAIDA = {
    0: "install finished",
    1: "the installer could not start",
    2: "install cancelled",
    3: "internal installer error",
    4: "internal installer error",
    5: "install cancelled",
    6: "the installer was killed",
    7: "the installer refused to continue",
    8: "the installer asked to restart the computer",
}


def mensagem_codigo_saida(codigo):
    """O codigo de saida do Inno Setup em palavras, para se mostrar."""
    if codigo in _MENSAGENS_CODIGO_SAIDA:
        return _MENSAGENS_CODIGO_SAIDA[codigo]
    return "the installer ended with an error (code " + str(codigo) + ")"


def percentagem(bytes_instalados, total_estimado):
    """Percentagem aproximada da instalação, ou None se não houver estimativa.

    O GameLibrary está comprimido, portanto o total instalado costuma passar a
    estimativa. Nesse caso fica em 99 % — os 100 % só chegam quando o
    instalador termina de facto.
    """
    if not total_estimado or total_estimado <= 0:
        return None
    if bytes_instalados <= 0:
        return 0
    return min(int(bytes_instalados / total_estimado * 100), 99)


def _pastas_de_sistema():
    """Pastas onde nem elas nem nada lá dentro pode receber uma instalação."""
    pastas = set()
    if platform.system() == "Linux":
        pastas.update(("/etc", "/usr", "/sys", "/proc", "/dev", "/boot", "/root", "/var/lib"))
    for variavel in ("SystemRoot", "ProgramFiles", "ProgramFiles(x86)", "ProgramData"):
        valor = os.environ.get(variavel)
        if valor:
            pastas.add(os.path.normcase(os.path.realpath(valor)))
    return pastas


def _pastas_pessoais():
    """Pastas que não servem de destino, mas cujas subpastas servem.

    A pasta por omissão da app é <Transferências>/Ludus Games/<jogo>, por isso
    só se recusa a pasta em si — não o que está dentro dela.
    """
    pessoal = os.path.realpath(os.path.expanduser("~"))
    pastas = {pessoal}
    for nome in ("Downloads", "Transferências", "Desktop", "Ambiente de Trabalho",
                 "Documents", "Documentos", "Pictures", "Imagens", "Music", "Música",
                 "Videos", "Vídeos", "AppData"):
        pastas.add(os.path.join(pessoal, nome))
    return {os.path.normcase(p) for p in pastas}


def pasta_de_download_aceitavel(pasta):
    """Se uma pasta pedida pela página pode receber um download. (ok, motivo)

    Mais solto do que o `validar_destino`: a própria pasta Transferências serve.
    Mas o caminho vem do pedido, e um download pode trazer um .exe -- largado
    na pasta de Arranque do Windows (dentro do AppData, ou do ProgramData para
    todos) corria no próximo arranque do PC. Por isso ficam de fora a raiz de
    um disco, as pastas de sistema e tudo o que esteja dentro do AppData.
    """
    if not pasta or not str(pasta).strip():
        return False, "Pick a folder for the download."
    caminho = os.path.normcase(os.path.realpath(os.path.abspath(str(pasta))))
    _unidade, resto = os.path.splitdrive(caminho)
    if not resto.strip("\\/"):
        return False, "You cannot download to the root of a drive — pick a folder."
    appdata = os.path.normcase(os.path.realpath(os.path.join(os.path.expanduser("~"), "AppData")))
    for proibida in _pastas_de_sistema() | {appdata}:
        if caminho == proibida or caminho.startswith(proibida + os.sep):
            return False, "That is a system folder — pick another one."
    return True, ""


def validar_destino(destino, bytes_necessarios=0):
    """Diz se a pasta pode receber a instalação. Devolve (ok, motivo)."""
    if not destino or not str(destino).strip():
        return False, "Pick a folder to install the game into."

    caminho = os.path.normcase(os.path.realpath(os.path.abspath(destino)))
    _unidade, resto = os.path.splitdrive(caminho)
    if not resto.strip("\\/"):
        return False, "You cannot install to the root of a drive — pick a folder."

    for sistema in _pastas_de_sistema():
        if caminho == sistema or caminho.startswith(sistema + os.sep):
            return False, "That is a system folder — pick another one."

    if caminho in _pastas_pessoais():
        return False, "Pick a subfolder instead — that one is a folder of your profile."

    existente = destino
    while existente and not os.path.isdir(existente):
        pai = os.path.dirname(existente)
        if pai == existente:
            break
        existente = pai
    if not existente or not os.path.isdir(existente):
        return False, "That folder does not exist and cannot be created."
    if platform.system() == "Linux" and not os.access(existente, os.W_OK | os.X_OK):
        return False, "Sem permissão para instalar nessa pasta. Escolha uma pasta gravável."

    if bytes_necessarios:
        try:
            livre = shutil.disk_usage(existente).free
        except OSError:
            livre = 0
        if livre < bytes_necessarios:
            faltam = (bytes_necessarios - livre) / (1024 ** 3)
            return False, "Not enough space — about %.1f GB short." % faltam

    return True, ""


ARGUMENTOS_INNO = ["/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/SP-"]

_INTERVALO_AMOSTRAGEM = 2
_MINUTOS_SEM_PROGRESSO_PARA_AVISAR = 5

_ERRO_ELEVACAO = 740  # ERROR_ELEVATION_REQUIRED

_WAIT_OBJECT_0 = 0x00000000
_WAIT_TIMEOUT  = 0x00000102
_STILL_ACTIVE  = 259

# Sentinela: não foi possível confirmar o código de saída real do instalador.
# Nunca deve ser 0 — 0 significa "sucesso" para quem lê o resultado.
_CODIGO_INDETERMINADO = -1

# Prefixos conhecidos das linhas (em inglês) do log do Inno Setup, traduzidos
# para uma frase curta para mostrar ao utilizador.
_PREFIXOS_FASE_INNO = (
    ("Log opened", "starting the installer…"),
    ("Windows version", "preparing the installer…"),
    ("Extracting temporary file", "preparing temporary files…"),
    ("-- File entry --", "copying the game files…"),
    ("Dest filename:", "copying the game files…"),
    ("-- Registry entry --", "setting up the system…"),
    ("-- Run entry --", "finishing the install…"),
    ("Created uninstall", "preparing the uninstaller…"),
    ("Log closed", "install finished"),
)


class _Processo:
    """Processo normal, arrancado sem elevação."""

    def __init__(self, popen):
        self._popen = popen
        self.pid = popen.pid

    def vivo(self):
        return self._popen.poll() is None

    def codigo_saida(self):
        if self._popen.returncode is None:
            _log("codigo_saida() chamado antes do processo terminar — a devolver sentinela.")
            return _CODIGO_INDETERMINADO
        return self._popen.returncode

    def matar(self):
        if platform.system() == "Linux":
            try:
                os.killpg(self.pid, signal.SIGTERM)
                self._popen.wait(timeout=5)
                return True
            except (OSError, subprocess.TimeoutExpired):
                return False
        return _matar_arvore(self.pid)

    def fechar(self):
        """O Popen não expõe um handle de sistema separado a fechar."""
        pass


class _ProcessoElevado:
    """Processo arrancado com pedido de administrador (UAC)."""

    def __init__(self, handle, pid):
        self._handle = handle
        self.pid = pid
        self._estado_indeterminado = False

    def vivo(self):
        resultado = _esperar_handle(self._handle, 0)
        if resultado == _WAIT_TIMEOUT:
            return True
        if resultado == _WAIT_OBJECT_0:
            return False
        # Qualquer outro valor (WAIT_FAILED incluído) significa que não
        # conseguimos confirmar o estado real — nunca o lemos como sucesso.
        self._estado_indeterminado = True
        _log("WaitForSingleObject devolveu um resultado inesperado (0x%X) — não "
             "consigo confirmar se o instalador terminou." % (resultado & 0xFFFFFFFF))
        return False

    def codigo_saida(self):
        if self._estado_indeterminado:
            return _CODIGO_INDETERMINADO
        codigo = _codigo_saida_handle(self._handle)
        if codigo is None:
            _log("GetExitCodeProcess failed — the install result cannot be confirmed.")
            return _CODIGO_INDETERMINADO
        if codigo == _STILL_ACTIVE:
            _log("The installer reports itself as running even though the handle said it had ended.")
            return _CODIGO_INDETERMINADO
        return codigo

    def matar(self):
        if self._handle and _terminar_handle(self._handle):
            return True
        return _matar_arvore(self.pid)

    def fechar(self):
        if self._handle:
            _fechar_handle(self._handle)
            self._handle = None


def _matar_arvore(pid):
    """Tenta terminar o processo (e filhos) por PID. Devolve se conseguiu."""
    if platform.system() != "Windows" or not pid:
        return False
    try:
        resultado = subprocess.run(["taskkill", "/PID", str(pid), "/T", "/F"],
                       capture_output=True, timeout=15)
    except Exception as erro:
        _log("Falhou o taskkill: " + str(erro))
        return False
    if resultado.returncode != 0:
        detalhe = (resultado.stderr or b"").decode("utf-8", "ignore").strip()
        _log("O taskkill não conseguiu terminar o processo (código %s)%s" % (
            resultado.returncode, ": " + detalhe if detalhe else ""))
        return False
    return True


def _esperar_handle(handle, tempo_ms=0):
    """Pergunta ao Windows se o processo do handle já terminou.

    Devolve WAIT_OBJECT_0 (terminou), WAIT_TIMEOUT (ainda vivo) ou outro valor
    (p.ex. WAIT_FAILED) que nunca deve ser lido como "terminou com sucesso".
    """
    import ctypes

    kernel32 = ctypes.windll.kernel32
    kernel32.WaitForSingleObject.restype = ctypes.c_uint32
    kernel32.WaitForSingleObject.argtypes = [ctypes.c_void_p, ctypes.c_uint32]
    return kernel32.WaitForSingleObject(handle, tempo_ms)


def _codigo_saida_handle(handle):
    """Lê o código de saída real do handle. Devolve None se a chamada falhar."""
    import ctypes

    kernel32 = ctypes.windll.kernel32
    kernel32.GetExitCodeProcess.restype = ctypes.c_int
    kernel32.GetExitCodeProcess.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_ulong)]
    codigo = ctypes.c_ulong()
    if not kernel32.GetExitCodeProcess(handle, ctypes.byref(codigo)):
        return None
    return int(codigo.value)


def _terminar_handle(handle):
    """Pede ao Windows para terminar o processo directamente pelo handle."""
    import ctypes

    try:
        return bool(ctypes.windll.kernel32.TerminateProcess(handle, 1))
    except Exception as erro:
        _log("Falhou o TerminateProcess: " + str(erro))
        return False


def _fechar_handle(handle):
    import ctypes

    try:
        ctypes.windll.kernel32.CloseHandle(handle)
    except Exception as erro:
        _log("Falhou o CloseHandle: " + str(erro))


def _arrancar_elevado(caminho_setup, argumentos_texto, pasta_trabalho):
    """Arranca o setup com pedido de administrador e devolve _ProcessoElevado."""
    import ctypes
    from ctypes import wintypes

    message = ("Este instalador externo pede acesso de administrador ao computador.\n"
               "Origem local: " + os.path.abspath(caminho_setup) + "\n"
               "Só continue se confiar na fonte do download. Deseja continuar?")
    # Yes/No, warning icon, default No. Cancelling must never launch the process.
    if ctypes.windll.user32.MessageBoxW(None, message, "Ludus — permissões do instalador", 0x134) != 6:
        raise OSError("Elevação cancelada pelo utilizador")

    SEE_MASK_NOCLOSEPROCESS = 0x00000040
    SEE_MASK_NOASYNC        = 0x00000100

    class SHELLEXECUTEINFOW(ctypes.Structure):
        _fields_ = [
            ("cbSize", wintypes.DWORD),
            ("fMask", ctypes.c_ulong),
            ("hwnd", wintypes.HWND),
            ("lpVerb", wintypes.LPCWSTR),
            ("lpFile", wintypes.LPCWSTR),
            ("lpParameters", wintypes.LPCWSTR),
            ("lpDirectory", wintypes.LPCWSTR),
            ("nShow", ctypes.c_int),
            ("hInstApp", wintypes.HINSTANCE),
            ("lpIDList", ctypes.c_void_p),
            ("lpClass", wintypes.LPCWSTR),
            ("hkeyClass", wintypes.HKEY),
            ("dwHotKey", wintypes.DWORD),
            ("hIcon", wintypes.HANDLE),
            ("hProcess", wintypes.HANDLE),
        ]

    info = SHELLEXECUTEINFOW()
    info.cbSize       = ctypes.sizeof(info)
    info.fMask        = SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NOASYNC
    info.lpVerb       = "runas"
    info.lpFile       = caminho_setup
    info.lpParameters = argumentos_texto
    info.lpDirectory  = pasta_trabalho
    info.nShow        = 1

    if not ctypes.windll.shell32.ShellExecuteExW(ctypes.byref(info)):
        raise OSError("o pedido de administrador foi recusado")
    pid = ctypes.windll.kernel32.GetProcessId(info.hProcess)
    return _ProcessoElevado(info.hProcess, pid)


def caminho_wine(caminho):
    return "Z:" + os.path.abspath(caminho).replace("/", "\\")


def _arrancar_processo(argumentos, caminho_setup, pasta_trabalho):
    """Arranca o instalador, pedindo elevação só se o Windows a exigir."""
    if platform.system() == "Linux":
        import arranque_jogos
        destino = next(a[5:] for a in argumentos if a.startswith("/DIR="))
        comando, ambiente = arranque_jogos.comando_linux(caminho_setup, destino)
        if identificar_instalador(caminho_setup) == TIPO_INNO:
            for arg in argumentos[1:]:
                chave, sep, caminho = arg.partition("=")
                comando.append(chave + sep + caminho_wine(caminho)
                               if chave in ("/DIR", "/LOG") else arg)
        return _Processo(subprocess.Popen(
            comando, cwd=pasta_trabalho, env=ambiente, start_new_session=True,
            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
    try:
        popen = subprocess.Popen(argumentos, cwd=pasta_trabalho)
        return _Processo(popen)
    except OSError as erro:
        if getattr(erro, "winerror", None) != _ERRO_ELEVACAO:
            raise
    _log("O instalador exige administrador — a pedir elevação.")
    argumentos_texto = subprocess.list2cmdline(argumentos[1:])
    return _arrancar_elevado(caminho_setup, argumentos_texto, pasta_trabalho)


def _ultima_linha_log(caminho_log):
    """Última linha com conteúdo do log do Inno, para mostrar a fase actual."""
    try:
        with open(caminho_log, "r", encoding="utf-8", errors="ignore") as ficheiro:
            linhas = [linha.strip() for linha in ficheiro.readlines() if linha.strip()]
        return linhas[-1] if linhas else ""
    except OSError:
        return ""


def _espaco_livre(pasta):
    try:
        return shutil.disk_usage(pasta).free
    except OSError:
        return 0


def _fase_do_ecra(linha_log):
    """A ultima linha do log do Inno na frase curta que o ecra mostra."""
    if not linha_log:
        return "installing…"
    for prefixo, frase in _PREFIXOS_FASE_INNO:
        if linha_log.startswith(prefixo):
            return frase
    return "installing…"


def instalar(caminho_setup, destino, nome_jogo="", origem_bytes=0,
             ao_actualizar=None, cancelar=None, intervalo=_INTERVALO_AMOSTRAGEM):
    """Corre o instalador em silencioso e acompanha-o até ao fim.

    Devolve {ok, codigo, mensagem, destino, executaveis, cancelado}.
    """
    os.makedirs(destino, exist_ok=True)
    caminho_log = os.path.join(
        tempfile.gettempdir(), "ludus_install_" + uuid.uuid4().hex[:8] + ".log"
    )
    argumentos = [caminho_setup] + ARGUMENTOS_INNO + [
        "/DIR=" + destino,
        "/LOG=" + caminho_log,
    ]
    _log("A instalar: " + caminho_setup + " → " + destino)

    def avisar(fase, bytes_instalados):
        if not ao_actualizar:
            return
        try:
            ao_actualizar({
                "fase": fase,
                "percentagem": percentagem(bytes_instalados, origem_bytes),
                "bytes": bytes_instalados,
            })
        except Exception as erro:
            _log("Falhou o aviso de progresso: " + str(erro))

    try:
        processo = _arrancar_processo(argumentos, caminho_setup, os.path.dirname(caminho_setup))
    except Exception as erro:
        mensagem = "Could not start the installer: " + str(erro)
        _log(mensagem)
        avisar(mensagem, 0)
        return {"ok": False, "codigo": -1, "mensagem": mensagem,
                "destino": destino, "executaveis": [], "cancelado": False}

    try:
        livre_inicial     = _espaco_livre(destino)
        instalados        = 0
        maximo_visto      = 0
        ultima_mudanca    = time.time()
        cancelado         = False
        morto_com_sucesso = True

        avisar("preparing the install…", 0)
        while processo.vivo():
            if cancelar is not None and cancelar.is_set():
                _log("Install cancelled by the user.")
                morto_com_sucesso = processo.matar()
                if not morto_com_sucesso:
                    _log("I could not confirm the installer finished — it may "
                         "continuar a escrever no destino.")
                cancelado = True
                break

            instalados = max(0, livre_inicial - _espaco_livre(destino))
            if instalados > maximo_visto:
                maximo_visto   = instalados
                ultima_mudanca = time.time()

            fase = _fase_do_ecra(_ultima_linha_log(caminho_log))
            parado_ha = (time.time() - ultima_mudanca) / 60
            if parado_ha >= _MINUTOS_SEM_PROGRESSO_PARA_AVISAR:
                fase = ("sem progresso há %d minutos — o instalador pode estar a "
                        "descomprimir" % int(parado_ha))
            avisar(fase, maximo_visto)

            if intervalo:
                time.sleep(intervalo)

        if cancelado:
            if not morto_com_sucesso:
                mensagem = ("I asked it to cancel but could not confirm the "
                            "instalador terminou — pode continuar a escrever no "
                            "destino. Verifica o Gestor de Tarefas antes de mexer "
                            "na pasta.")
                _log(mensagem)
                return {"ok": False, "codigo": 2, "mensagem": mensagem,
                        "destino": destino, "executaveis": [], "cancelado": False}
            return {"ok": False, "codigo": 2, "mensagem": "Install cancelled.",
                    "destino": destino, "executaveis": [], "cancelado": True}

        codigo      = processo.codigo_saida()
        executaveis = procurar_executaveis(destino, nome_jogo)

        if codigo != 0:
            mensagem = mensagem_codigo_saida(codigo).capitalize() + "."
            if platform.system() == "Linux":
                mensagem = (f"O instalador saiu com código {codigo}. Verifique a compatibilidade "
                            "com Proton ou Wine e o espaço disponível no disco.")
            _log(mensagem)
            return {"ok": False, "codigo": codigo, "mensagem": mensagem,
                    "destino": destino, "executaveis": executaveis, "cancelado": False}

        if not executaveis:
            mensagem = ("The install finished but I did not find the game in the "
                        "folder. Open the folder to see what ended up there.")
            _log(mensagem)
            return {"ok": False, "codigo": 0, "mensagem": mensagem,
                    "destino": destino, "executaveis": [], "cancelado": False}

        avisar("instalação concluída", maximo_visto)
        _log("Install finished: " + executaveis[0])
        return {"ok": True, "codigo": 0, "mensagem": "Install finished.",
                "destino": destino, "executaveis": executaveis, "cancelado": False}
    finally:
        processo.fechar()


def abrir_instalador_manual(caminho_setup):
    """Abre o wizard do instalador para o utilizador o seguir à mão."""
    try:
        if platform.system() == "Windows":
            import ctypes

            resultado = ctypes.windll.shell32.ShellExecuteW(
                None, "open", caminho_setup, None,
                os.path.dirname(caminho_setup) or None, 1
            )
            if resultado <= 32:
                subprocess.Popen([caminho_setup], cwd=os.path.dirname(caminho_setup))
        elif platform.system() == "Linux":
            import arranque_jogos
            arranque_jogos.abrir(caminho_setup)
        else:
            subprocess.Popen([caminho_setup])
        return True
    except Exception as erro:
        _log("Could not open the installer: " + str(erro))
        return False
