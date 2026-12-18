"""Motor de manifests do Ludus.

Descobre, avalia e instala os ficheiros que fazem um jogo aparecer no Steam —
os `.manifest` para o `depotcache` e os `.lua`/`.vdf` para o `stplug-in`, o
mesmo que o Steam Tools faz quando se lhe arrasta uma pasta ManifestHub.

Este módulo não sabe nada de Flask: recebe AppIDs, devolve resultados e avisa do
progresso por callback. É assim que se consegue testá-lo sem levantar o servidor
e sem ir à rede.
"""

import io
import json
import os
import platform
import re
import shutil
import threading
import time
import zipfile
from concurrent.futures import (ThreadPoolExecutor, as_completed,
                                TimeoutError as TempoEsgotado)

import requests

# Uma chave de desencriptação num .lua do Steam Tools aparece sempre como o
# terceiro argumento do addappid, entre aspas. Sem ela o jogo instala e não abre.
_CHAVE_NO_LUA = re.compile(r'addappid\(\s*\d+\s*,\s*\d+\s*,\s*"')

_LIXO = {"readme.md", "license", ".gitkeep", ".gitattributes", ".gitignore",
         ".ds_store", "thumbs.db"}

# Import centralized cache path
from caminhos import CACHE_FOLDER
PASTA_CACHE = os.path.join(CACHE_FOLDER, "manifests")

# Vinte e quatro horas: um manifest não muda de hora a hora, e reaproveitá-lo
# poupa a procura toda e uma entrada na quota do utilizador.
VALIDADE_CACHE = 24 * 3600

# Em 23/10/2026 só estes nove repositórios ainda existiam. Os outros dezassete
# que estavam nesta lista (ikun0014, tympanicblock, nicklvsa, XinSheng-py,
# BlueAmulet, Oneafter909, SteamDB-Backup, ylxdzsw, Acked-Ctrl, vaporeon-dev,
# auctumnus, Orionss2, littlewhitecloud, qiuguohua, xioxin, kov4l3nko e
# liushuyu) davam 404 ao próprio repositório: cada procura gastava pedidos
# neles e a mensagem de erro contava-os como fontes.
REPOS = [
    ("WoodenTiger000",     "SteamManifestHub"),
    ("WARDEN-DEV",         "Steam_ManifestHub"),
    ("TheSecondComing001", "SteamManifestHub"),
    ("SSMGAlt",            "ManifestHub2"),
    ("kimycai",            "ManifestHub.2025.7.24"),
    ("Auiowu",             "ManifestHub"),
    # Acrescentados a 24/10/2026, testados com 190 jogos. O dc190 e o
    # ooiiuur/ManifestHubSharing são os mais actualizados: têm Forza Horizon
    # 6, Crimson Desert e Resident Evil Requiem, que nenhum dos de cima tem.
    # Os dois últimos são cópias inteiras do SSMGAlt/ManifestHub2, para o dia
    # em que esse desaparecer como os outros dezassete desapareceram.
    #
    # Saíram SteamAutoCracks/ManifestHub, ManifestHub/ManifestHub e
    # wsxsdyx/ManifestHub1: os repositórios existem, mas não tinham nenhum dos
    # 190 jogos testados, e cada procura gastava pedidos neles.
    ("dc190",              "ManifestHub"),
    ("ooiiuur",            "ManifestHubSharing"),
    ("steamtools-games",   "ManifestHub3"),
    ("ooiiuur",            "ManifestHub"),
]

# Doze segundos chegam para os repositórios que têm o jogo responderem. Passado
# esse tempo decide-se com o que houver: esperar pelos 404 dos outros não
# melhora a escolha, só faz o utilizador esperar.
JANELA_GITHUB = 12
# A sondagem por HEAD responde em menos de um segundo por repositório, e não
# traz corpo nenhum. Cinco segundos chegam para todos; quem não responder a
# tempo fica de fora desta procura.
JANELA_SONDAGEM = 5
MAXIMO_CANDIDATOS = 3

_UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
       "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36")

_sessao = None
_sessao_tranca = threading.Lock()


def avaliar(zip_bytes):
    """Diz o que um ZIP de manifest traz lá dentro, para se poder comparar."""
    depots = set()
    manifest_id_maximo = 0
    tem_chave = False
    ficheiros = []

    try:
        with zipfile.ZipFile(io.BytesIO(zip_bytes)) as arquivo:
            for membro in arquivo.infolist():
                if membro.filename.endswith("/") or "__MACOSX" in membro.filename:
                    continue
                nome = os.path.basename(membro.filename)
                if not nome or nome.lower() in _LIXO:
                    continue
                ficheiros.append(nome)
                minusculas = nome.lower()

                if minusculas.endswith(".manifest"):
                    partes = os.path.splitext(nome)[0].split("_")
                    if len(partes) == 2 and partes[0].isdigit():
                        depots.add(partes[0])
                        if partes[1].isdigit():
                            manifest_id_maximo = max(manifest_id_maximo, int(partes[1]))
                elif minusculas == "key.vdf":
                    tem_chave = True
                elif minusculas.endswith("depotkeys.json"):
                    tem_chave = True
                elif minusculas.endswith(".lua"):
                    try:
                        texto = arquivo.read(membro).decode("utf-8", "replace")
                    except Exception:
                        texto = ""
                    if _CHAVE_NO_LUA.search(texto):
                        tem_chave = True
    except (zipfile.BadZipFile, OSError, ValueError):
        return {"valido": False, "depots": 0, "tem_chave": False,
                "manifest_id_maximo": 0, "ficheiros": [], "tamanho": len(zip_bytes)}

    return {
        "valido":             bool(ficheiros),
        "depots":             len(depots),
        "tem_chave":          tem_chave,
        "manifest_id_maximo": manifest_id_maximo,
        "ficheiros":          ficheiros,
        "tamanho":            len(zip_bytes),
    }


def utilizavel(pontuacao):
    """Diz se um manifest consegue mesmo pôr o jogo a instalar no Steam.

    Um .lua só com `addappid(id)` faz o jogo aparecer na biblioteca, mas sem
    pelo menos um .manifest (depot) ou a chave de desencriptação o Steam não
    tem o que descarregar: fica o jogo na lista e nada para instalar. É esse o
    pacote que não serve, por mais que o ZIP seja legível.
    """
    if not pontuacao or not pontuacao.get("valido"):
        return False
    return (pontuacao.get("depots") or 0) > 0 or bool(pontuacao.get("tem_chave"))


def escolher(candidatos):
    """Devolve o melhor candidato, ou None se nenhum servir.

    A ordem é: ter chave de desencriptação, cobrir mais depots, trazer o
    manifest mais recente e, em último critério, ser maior. Ficar pelo primeiro
    que responde — o que se fazia antes — premiava o repositório mais rápido,
    que não tem nada a ver com o que tem o melhor ficheiro.
    """
    validos = [c for c in candidatos if utilizavel(c.get("pontuacao"))]
    if not validos:
        return None

    def _ordem(candidato):
        pontuacao = candidato["pontuacao"]
        return (1 if pontuacao["tem_chave"] else 0,
                pontuacao["depots"],
                pontuacao["manifest_id_maximo"],
                pontuacao["tamanho"])

    return max(validos, key=_ordem)


def caminho_zip(app_id):
    return os.path.join(PASTA_CACHE, str(app_id) + ".zip")


def _caminho_ficha(app_id):
    return os.path.join(PASTA_CACHE, str(app_id) + ".json")


def ler_cache(app_id):
    """Devolve o candidato guardado, se ainda estiver dentro da validade."""
    zip_guardado = caminho_zip(app_id)
    try:
        idade = time.time() - os.path.getmtime(zip_guardado)
        if idade > VALIDADE_CACHE:
            return None
        with open(zip_guardado, "rb") as ficheiro:
            dados = ficheiro.read()
        with open(_caminho_ficha(app_id), encoding="utf-8") as ficheiro:
            ficha = json.load(ficheiro)
    except (OSError, ValueError):
        return None
    if not dados:
        return None
    pontuacao = ficha.get("pontuacao") or avaliar(dados)
    # Uma cache de antes desta verificação pode guardar um pacote que faz o
    # jogo aparecer mas não instalar. Descarta-se, para procurar um que sirva.
    if not utilizavel(pontuacao):
        return None
    # As chaves soltas iam num _depotkeys.json, que o Steam Tools não lê. Um
    # pacote desses em cache volta a ser montado, agora com o .lua.
    if ficha.get("fonte") == "depotkeys" and not any(
            nome.lower().endswith(".lua") for nome in pontuacao.get("ficheiros", [])):
        return None
    return {"zip": dados,
            "fonte": ficha.get("fonte", "cache"),
            "pontuacao": pontuacao}


def guardar_cache(app_id, zip_bytes, fonte, pontuacao):
    """Guarda o ZIP e a ficha do que ele traz. Devolve o caminho do ZIP."""
    os.makedirs(PASTA_CACHE, exist_ok=True)
    zip_guardado = caminho_zip(app_id)
    temporario = zip_guardado + ".tmp"
    with open(temporario, "wb") as ficheiro:
        ficheiro.write(zip_bytes)
    os.replace(temporario, zip_guardado)

    ficha = {"fonte": fonte, "pontuacao": pontuacao, "guardado": int(time.time())}
    temporario = _caminho_ficha(app_id) + ".tmp"
    with open(temporario, "w", encoding="utf-8") as ficheiro:
        json.dump(ficha, ficheiro, ensure_ascii=False)
    os.replace(temporario, _caminho_ficha(app_id))
    return zip_guardado


def encontrar_steam():
    """Devolve a pasta raiz do Steam ou None.

    A pasta escolhida pelo utilizador (se existir) ganha à detecção automática.
    Nunca inventa um C:\\Program Files se o Steam não estiver lá.
    """
    try:
        import bettersteamtools
        return bettersteamtools.pasta_steam()
    except Exception:
        pass
    return None


def pastas_do_steam(steam=None):
    """Devolve (depotcache, stplug-in), criando-as se preciso, ou (None, None).
    Também garante a existência de config/stplug-in para o BetterSteamTools.
    """
    steam = steam or encontrar_steam()
    if not steam:
        return None, None
    from safe_files import archive_target
    try:
        depotcache = archive_target(steam, "depotcache")
        stplug = archive_target(steam, "stplug-in")
        config_stplug = archive_target(steam, "config/stplug-in")
        os.makedirs(depotcache, exist_ok=True)
        os.makedirs(stplug, exist_ok=True)
        os.makedirs(config_stplug, exist_ok=True)
    except (OSError, ValueError):
        return None, None
    return depotcache, stplug



def _obter_sessao():
    global _sessao
    with _sessao_tranca:
        if _sessao is None:
            _sessao = requests.Session()
            _sessao.headers.update({"User-Agent": _UA})
        return _sessao


def _avisar(ao_progredir, fonte, feitos, total):
    if not ao_progredir:
        return
    try:
        ao_progredir(fonte, feitos, total)
    except Exception:
        pass


def _descarregar(url, timeout=45):
    """Descarrega um URL e devolve os bytes, ou None."""
    try:
        resposta = _obter_sessao().get(url, timeout=timeout, stream=True)
        if resposta.status_code != 200:
            return None
        dados = b"".join(pedaco for pedaco in resposta.iter_content(131072) if pedaco)
    except Exception:
        return None
    return dados if len(dados) > 512 else None


def _url_do_repo(dono, repo, app_id):
    return ("https://github.com/" + dono + "/" + repo +
            "/archive/refs/heads/" + app_id + ".zip")


def _tem_o_jogo(dono, repo, app_id, timeout=12):
    """HEAD ao arquivo: diz se este repositório tem o ramo deste AppID.

    O GitHub não aceita pedidos `Range` nestes arquivos -- devolve o ZIP
    inteiro na mesma -- por isso não há forma de espreitar o conteúdo sem o
    descarregar. Mas um HEAD responde 200 ou 404 em menos de um segundo e sem
    corpo nenhum, e é isso que evita puxar megabytes de repositórios que nem
    sequer têm o jogo.

    Devolve True (tem), False (404) ou None (não se conseguiu perguntar). A
    diferença entre os dois últimos é o que impede marcar um jogo como "sem
    manifest" só porque a rede falhou.
    """
    try:
        resposta = _obter_sessao().head(_url_do_repo(dono, repo, app_id),
                                        timeout=timeout, allow_redirects=True)
    except Exception:
        return None
    if resposta.status_code == 200:
        return True
    if resposta.status_code == 404:
        return False
    return None


# Memória de quem serviu cada jogo e de quem costuma servir bem. Poupa a volta
# aos repositórios todos quando já se sabe quem tem o ficheiro.
_FICHEIRO_MEMORIA = os.path.join(PASTA_CACHE, "_fontes.json")
_memoria = None
_memoria_tranca = threading.Lock()


def _ler_memoria():
    global _memoria
    with _memoria_tranca:
        if _memoria is None:
            try:
                with open(_FICHEIRO_MEMORIA, encoding="utf-8") as ficheiro:
                    _memoria = json.load(ficheiro)
            except (OSError, ValueError):
                _memoria = {}
            if not isinstance(_memoria, dict):
                _memoria = {}
            _memoria.setdefault("por_jogo", {})
            _memoria.setdefault("acertos", {})
        return _memoria


def _guardar_memoria():
    memoria = _ler_memoria()
    try:
        os.makedirs(PASTA_CACHE, exist_ok=True)
        temporario = _FICHEIRO_MEMORIA + ".tmp"
        with open(temporario, "w", encoding="utf-8") as ficheiro:
            json.dump(memoria, ficheiro, ensure_ascii=False)
        os.replace(temporario, _FICHEIRO_MEMORIA)
    except OSError:
        pass


def _registar_acerto(app_id, fonte):
    """Guarda quem serviu este jogo, para ser o primeiro da próxima vez."""
    memoria = _ler_memoria()
    with _memoria_tranca:
        memoria["por_jogo"][str(app_id)] = fonte
        memoria["acertos"][fonte] = int(memoria["acertos"].get(fonte, 0)) + 1
    _guardar_memoria()


def _ordem_dos_repos(app_id):
    """Os repositórios por ordem de probabilidade: o que serviu este jogo
    primeiro, depois os que mais vezes acertaram, depois os restantes."""
    memoria = _ler_memoria()
    preferido = memoria["por_jogo"].get(str(app_id))
    acertos = memoria["acertos"]

    def _peso(par):
        nome = par[0] + "/" + par[1]
        return (0 if nome == preferido else 1, -int(acertos.get(nome, 0)))

    return sorted(REPOS, key=_peso)


def _quem_tem_por_chegada(app_id, ao_progredir=None, resumo=None):
    """Os repositórios que têm o jogo, um a um, à medida que respondem.

    Esperar por todos antes de devolver deixava o mais lento decidir quando
    começava o download. Aqui o primeiro que diz "tenho" sai logo, e o
    download começa enquanto os outros ainda respondem.

    Se se passar `resumo` (um dict), fica lá `sem_resposta`: quantos não
    responderam a tempo, para não se dizer "não existe" por falta de rede.
    """
    ordem = _ordem_dos_repos(app_id)
    _avisar(ao_progredir, "a procurar quem tem o jogo", 0, len(ordem))
    executor = ThreadPoolExecutor(max_workers=min(16, len(ordem)))
    try:
        sondas = {executor.submit(_tem_o_jogo, dono, repo, app_id): (dono, repo)
                  for dono, repo in ordem}
        feitos = respondidos = 0
        try:
            for sonda in as_completed(sondas, timeout=JANELA_SONDAGEM):
                feitos += 1
                _avisar(ao_progredir, "a procurar quem tem o jogo", feitos, len(sondas))
                try:
                    tem = sonda.result()
                except Exception:
                    tem = None
                if tem is not None:
                    respondidos += 1
                if resumo is not None:
                    resumo["sem_resposta"] = len(sondas) - respondidos
                if tem:
                    yield sondas[sonda]
        except TempoEsgotado:
            pass
    finally:
        executor.shutdown(wait=False, cancel_futures=True)


def _fontes_github(app_id, ao_progredir=None):
    """Descarrega os candidatos dos repositórios.

    Não pára no primeiro que responde: recolhe até MAXIMO_CANDIDATOS para o
    escolher() poder comparar, a não ser que um venha completo (chave e
    depots) -- aí procurar mais não melhora nada.
    """
    # Atalho: se já se sabe quem serviu este jogo, vai-se lá directo. Poupa a
    # sondagem inteira, que é o que sobra do tempo depois da primeira vez.
    preferido = _ler_memoria()["por_jogo"].get(str(app_id))
    if preferido and "/" in preferido:
        dono, repo = preferido.split("/", 1)
        if (dono, repo) in REPOS:
            _avisar(ao_progredir, preferido, 0, 1)
            dados = _descarregar(_url_do_repo(dono, repo, app_id))
            if dados:
                pontuacao = avaliar(dados)
                if utilizavel(pontuacao) and pontuacao["tem_chave"] and pontuacao["depots"] > 0:
                    return [{"zip": dados, "fonte": preferido,
                             "fileUrl": _url_do_repo(dono, repo, app_id),
                             "pontuacao": pontuacao}]

    # As chaves de depot são o último recurso, mas a primeira vez que se
    # precisam custa uns segundos. Começam a vir já, ao mesmo tempo que a
    # sondagem, em vez de só depois de todos dizerem que não têm o jogo.
    if _depotkeys is None:
        threading.Thread(target=_carregar_depotkeys, name="depotkeys", daemon=True).start()

    # Pergunta-se a todos quem tem o jogo, por HEAD -- barato e em paralelo --
    # e descarrega-se de quem disser que sim, pela ordem em que respondem.
    # Antes arrancavam-se os downloads completos todos de uma vez e
    # cancelava-se o resto, mas um `cancel()` só trava o que ainda não
    # começou: puxavam-se megabytes de todos para ficar com um só.
    candidatos = []
    tentados = 0
    for dono, repo in _quem_tem_por_chegada(app_id, ao_progredir):
        if tentados >= MAXIMO_CANDIDATOS:
            break
        tentados += 1
        fonte = dono + "/" + repo
        _avisar(ao_progredir, fonte, len(candidatos), MAXIMO_CANDIDATOS)
        dados = _descarregar(_url_do_repo(dono, repo, app_id))
        if not dados:
            continue
        pontuacao = avaliar(dados)
        if not utilizavel(pontuacao):
            continue
        candidatos.append({
            "zip": dados,
            "fonte": fonte,
            "fileUrl": _url_do_repo(dono, repo, app_id),
            "pontuacao": pontuacao,
        })
        if pontuacao["tem_chave"] and pontuacao["depots"] > 0:
            break  # Completo: procurar mais não melhora o que já se tem.
    return candidatos


# Um cadeado por jogo. A janela começa a procurar o manifest quando se abre
# (`preparar`), e um clique a meio dessa procura esperava pela rede outra vez
# do princípio. Com o cadeado, o clique espera pela procura que já vai a
# meio e encontra o resultado na cache.
_trancas_por_jogo = {}
_trancas_por_jogo_tranca = threading.Lock()


def _tranca_do_jogo(app_id):
    with _trancas_por_jogo_tranca:
        return _trancas_por_jogo.setdefault(app_id, threading.Lock())


def preparar(app_id):
    """Procura o manifest em segundo plano, para o clique o encontrar pronto.

    Não espera, não instala e não conta para a quota. Se já houver uma
    procura deste jogo a correr, não começa outra.
    """
    app_id = str(app_id or "").strip()
    if not app_id.isdigit() or ler_cache(app_id):
        return False
    if _tranca_do_jogo(app_id).locked():
        return False
    threading.Thread(target=procurar, args=(app_id,), name="manifest-" + app_id,
                     daemon=True).start()
    return True


def procurar(app_id, ao_progredir=None, forcar=False):
    """Encontra o melhor manifest para um AppID.

    Ordem: cache local, bucket do Ludus no Supabase, repositórios do GitHub e,
    em último recurso, as chaves de depot soltas.
    """
    app_id = str(app_id or "").strip()
    if not app_id.isdigit():
        return {"ok": False, "erro": "Invalid AppID: " + (app_id or "(empty)")}
    with _tranca_do_jogo(app_id):
        return _procurar(app_id, ao_progredir, forcar)


def _procurar(app_id, ao_progredir, forcar):
    if not forcar:
        guardado = ler_cache(app_id)
        if guardado:
            _avisar(ao_progredir, "cache", 1, 1)
            return {"ok": True, "fileUrl": "", **guardado}

    # Cada etapa anuncia-se antes de começar, com 0 feitos: sem isto o painel
    # ficava em branco até um repositório responder, que pode demorar os doze
    # segundos todos da janela.
    _avisar(ao_progredir, "supabase", 0, 1)
    candidato = _fonte_supabase(app_id)

    if not candidato:
        _avisar(ao_progredir, "repositórios GitHub", 0, len(REPOS))
        candidato = escolher(_fontes_github(app_id, ao_progredir))

    if not candidato:
        _avisar(ao_progredir, "chaves de depot", 0, 1)
        candidato = _fonte_depotkeys(app_id)

    if not candidato:
        return {"ok": False,
                "erro": ("Manifest não encontrado para o AppID " + app_id +
                         " em nenhuma das " + str(len(REPOS) + 2) + " fontes.")}

    try:
        guardar_cache(app_id, candidato["zip"], candidato["fonte"],
                      candidato["pontuacao"])
    except OSError:
        pass
    # Quem serviu este jogo passa a ser o primeiro a ser perguntado da próxima.
    if "/" in candidato.get("fonte", ""):
        _registar_acerto(app_id, candidato["fonte"])
    return {"ok": True, "fileUrl": candidato.get("fileUrl", ""), **candidato}


# ── Disponibilidade: saber antes de o utilizador carregar no botão ──
# A procura completa descarrega o ZIP. Para dizer só "há ou não há" chega a
# sondagem por HEAD -- e é isso que permite marcar os jogos sem manifest antes
# de o utilizador esperar os segundos todos da procura para ler um erro.
DISPONIVEL = "disponivel"      # há manifest com depots
SO_CHAVES = "so_chaves"        # só chaves de depot, sem ficheiros .manifest
INDISPONIVEL = "indisponivel"  # nenhuma fonte tem o jogo
DESCONHECIDO = "desconhecido"  # a rede não deixou saber; não se esconde nada

# Um jogo que aparece num repositório costuma lá ficar; um que não está pode
# chegar a qualquer altura, por isso a resposta negativa dura menos.
_VALIDADE_DISPONIVEL = 24 * 3600
_VALIDADE_INDISPONIVEL = 6 * 3600
_disponibilidade = None
_disponibilidade_tranca = threading.Lock()


def _ficheiro_disponibilidade():
    return os.path.join(PASTA_CACHE, "_disponibilidade.json")


def _ler_disponibilidade():
    global _disponibilidade
    with _disponibilidade_tranca:
        if _disponibilidade is None:
            try:
                with open(_ficheiro_disponibilidade(), encoding="utf-8") as ficheiro:
                    _disponibilidade = json.load(ficheiro)
            except (OSError, ValueError):
                _disponibilidade = {}
            if not isinstance(_disponibilidade, dict):
                _disponibilidade = {}
        return _disponibilidade


def _guardar_disponibilidade(app_id, estado):
    memoria = _ler_disponibilidade()
    with _disponibilidade_tranca:
        memoria[app_id] = {"estado": estado, "quando": int(time.time())}
        copia = dict(memoria)
    try:
        os.makedirs(PASTA_CACHE, exist_ok=True)
        temporario = _ficheiro_disponibilidade() + ".tmp"
        with open(temporario, "w", encoding="utf-8") as ficheiro:
            json.dump(copia, ficheiro)
        os.replace(temporario, _ficheiro_disponibilidade())
    except OSError:
        pass


def _disponibilidade_guardada(app_id):
    entrada = _ler_disponibilidade().get(app_id)
    if not isinstance(entrada, dict):
        return None
    estado = entrada.get("estado")
    validade = (_VALIDADE_INDISPONIVEL if estado == INDISPONIVEL
                else _VALIDADE_DISPONIVEL)
    if time.time() - int(entrada.get("quando") or 0) > validade:
        return None
    return estado


def disponibilidade(app_id, forcar=False):
    """Diz se há manifest para este AppID, sem descarregar nada.

    Devolve um dos estados DISPONIVEL, SO_CHAVES, INDISPONIVEL ou DESCONHECIDO.
    """
    app_id = str(app_id or "").strip()
    if not app_id.isdigit():
        return INDISPONIVEL

    guardado = ler_cache(app_id)
    if guardado:
        return DISPONIVEL if guardado["pontuacao"].get("depots") else SO_CHAVES
    if not forcar:
        guardado = _disponibilidade_guardada(app_id)
        if guardado:
            return guardado

    if _bucket_configurado() and procurar_no_bucket(app_id):
        estado = DISPONIVEL
    else:
        # Basta o primeiro que diga que tem: esperar pelos outros todos (até
        # 5 s) só atrasava a etiqueta "Manifest" da página do jogo.
        resumo = {"sem_resposta": len(REPOS)}
        tem = any(True for _ in _quem_tem_por_chegada(app_id, resumo=resumo))
        sem_resposta = resumo["sem_resposta"]
        if tem:
            estado = DISPONIVEL
        elif _chaves_do_jogo(app_id):
            estado = SO_CHAVES
        elif sem_resposta:
            # Nenhum tem o jogo, mas houve quem não respondesse: não se pode
            # dizer que não existe.
            return DESCONHECIDO
        else:
            estado = INDISPONIVEL

    _guardar_disponibilidade(app_id, estado)
    return estado


def disponibilidade_de_varios(app_ids, maximo=40):
    """A disponibilidade de vários AppIDs de uma vez, em paralelo."""
    unicos = []
    for app_id in app_ids or []:
        texto = str(app_id).strip()
        if texto and texto not in unicos:
            unicos.append(texto)
    unicos = unicos[:maximo]
    if not unicos:
        return {}
    with ThreadPoolExecutor(max_workers=min(4, len(unicos))) as executor:
        return dict(zip(unicos, executor.map(disponibilidade, unicos)))


# ── Bucket curado do Ludus ─────────────────────────────────────
# Para ligar o bucket: cria o projecto, deixa o bucket de leitura
# pública, e dá estas duas variáveis de ambiente. Com a chave `anon`, nunca com
# a `service_role` — listar e descarregar manifests não precisa de privilégio
# nenhum.
_VARIAVEL_URL = "LUDUS_MANIFEST_BUCKET_URL"
_VARIAVEL_CHAVE = "LUDUS_MANIFEST_BUCKET_KEY"
_SB_BUCKET = "manifest%20ludus"


def _bucket_url():
    return os.environ.get(_VARIAVEL_URL, "").strip().rstrip("/")


def _bucket_chave():
    return os.environ.get(_VARIAVEL_CHAVE, "").strip()


def _bucket_configurado():
    return bool(_bucket_url() and _bucket_chave())
_SB_VALIDADE = 1800

_bucket_cache = []
_bucket_data = 0.0
_bucket_tranca = threading.Lock()

# Ficheiros do bucket cujo nome não traz o AppID. Sem isto ficavam invisíveis
# para a procura por AppID.
_NOME_PARA_APPID = {
    "pragmata": "3357650",
    "black_flag": "3751950", "blackflag": "3751950",
    "ac_black_flag": "3751950", "acblackflag": "3751950",
    "black_flag_resynced": "3751950",
    "assassins_creed_black_flag": "3751950",
    "007": "3768760", "first_light": "3768760", "firstlight": "3768760",
    "007firstlight": "3768760", "007_first_light": "3768760",
    "crimson_desert": "3321460", "crimsondesert": "3321460",
    "lego_batman": "2215200", "legobatman": "2215200", "lego": "2215200",
    "forza_horizon_6": "2483190", "forzahorizon6": "2483190", "forza": "2483190",
    "resident_evil_requiem": "3764200", "residentevilrequiem": "3764200",
    "re_requiem": "3764200", "rerequiem": "3764200", "residentevil": "3764200",
}


def _sb_cabecalhos():
    chave = _bucket_chave()
    return {"apikey": chave,
            "Authorization": "Bearer " + chave,
            "Content-Type": "application/json"}


_avisou_do_bucket = False


def _avisar_bucket_desligado():
    """Diz uma vez que o bucket não está ligado, em vez de falhar calado."""
    global _avisou_do_bucket
    if not _avisou_do_bucket:
        _avisou_do_bucket = True
        print("[MANIFESTS] Bucket curado desligado: falta o " + _VARIAVEL_URL +
              " e o " + _VARIAVEL_CHAVE + ". As outras fontes continuam a servir.")


def listar_bucket(forcar=False):
    """Lista os manifests curados do Ludus. Guardado meia hora em memória."""
    global _bucket_cache, _bucket_data
    if not _bucket_configurado():
        _avisar_bucket_desligado()
        return []
    with _bucket_tranca:
        if not forcar and _bucket_cache and (time.time() - _bucket_data) < _SB_VALIDADE:
            return list(_bucket_cache)

    ficheiros = []
    try:
        sessao = _obter_sessao()
        salto, pagina_maxima = 0, 1000
        while True:
            resposta = sessao.post(
                _bucket_url() + "/storage/v1/object/list/" + _SB_BUCKET,
                headers=_sb_cabecalhos(),
                json={"prefix": "", "limit": pagina_maxima, "offset": salto},
                timeout=20)
            resposta.raise_for_status()
            pagina = resposta.json()
            if not isinstance(pagina, list):
                break
            for objecto in pagina:
                nome = objecto.get("name", "")
                if not nome or nome.endswith("/"):
                    continue
                numero = re.search(r"(\d{5,10})", nome)
                ficheiros.append({
                    "name": nome,
                    "size": (objecto.get("metadata") or {}).get("size", 0),
                    "url": (_bucket_url() + "/storage/v1/object/public/" +
                            _SB_BUCKET + "/" + nome),
                    "steamId": numero.group(1) if numero else _appid_pelo_nome(nome),
                })
            if len(pagina) < pagina_maxima:
                break
            salto += pagina_maxima
    except Exception:
        return list(_bucket_cache)

    with _bucket_tranca:
        _bucket_cache = ficheiros
        _bucket_data = time.time()
    return list(ficheiros)


def _appid_pelo_nome(nome):
    """Infere o AppID pelo nome do ficheiro, para os que não o trazem."""
    base = os.path.splitext(os.path.basename(nome))[0].lower()
    com_tracos = re.sub(r"[^a-z0-9]", "_", base)
    sem_nada = re.sub(r"[^a-z0-9]", "", base)
    for chave, app_id in _NOME_PARA_APPID.items():
        if chave in com_tracos or chave in sem_nada:
            return app_id
    return ""


def procurar_no_bucket(app_id):
    """Devolve a entrada do bucket para este AppID, ou None."""
    app_id = str(app_id).strip()
    for ficheiro in listar_bucket():
        if ficheiro["steamId"] == app_id:
            return ficheiro
    for ficheiro in listar_bucket(forcar=True):
        if ficheiro["steamId"] == app_id:
            return ficheiro
    return None


def _fonte_supabase(app_id, ao_progredir=None):
    """Candidato vindo do bucket curado do Ludus, se lá estiver."""
    entrada = procurar_no_bucket(app_id)
    if not entrada:
        return None
    _avisar(ao_progredir, "supabase", 1, 1)
    dados = _descarregar(entrada["url"], timeout=120)
    if not dados:
        return None
    pontuacao = avaliar(dados)
    if not utilizavel(pontuacao):
        return None
    return {"zip": dados, "fonte": "supabase", "fileUrl": entrada["url"],
            "pontuacao": pontuacao}


# ── Último recurso: chaves de depot soltas ─────────────────────
_CACHE_DEPOTKEYS = "_depotkeys.json"
_VALIDADE_DEPOTKEYS = 48 * 3600
_depotkeys = None
_depotkeys_tranca = threading.Lock()


def _carregar_depotkeys():
    """Junta os depotkeys.json de todos os repositórios. Só na primeira vez.

    Era isto que o ryuu_downloader.py fazia logo no import — e por isso cada
    procura de manifest começava por descarregar vinte e seis ficheiros antes
    de fazer o que quer que fosse.
    """
    global _depotkeys
    with _depotkeys_tranca:
        if _depotkeys is not None:
            return _depotkeys

        ficheiro_cache = os.path.join(PASTA_CACHE, _CACHE_DEPOTKEYS)
        try:
            if (time.time() - os.path.getmtime(ficheiro_cache)) < _VALIDADE_DEPOTKEYS:
                with open(ficheiro_cache, encoding="utf-8") as aberto:
                    _depotkeys = json.load(aberto)
                    return _depotkeys
        except (OSError, ValueError):
            pass

        # O mesmo depotkeys.json de 16 MB está copiado em quase todos os
        # repositórios. Descarregá-lo de cada um eram mais de 100 MB para
        # ficar com dois ficheiros diferentes; pergunta-se o tamanho primeiro
        # e descarrega-se uma cópia de cada.
        with ThreadPoolExecutor(max_workers=len(REPOS)) as executor:
            enderecos = [e for e in executor.map(_endereco_dos_depotkeys, REPOS) if e]
            um_por_tamanho = list({tamanho: url for url, tamanho in reversed(enderecos)}.values())
            juntos = {}
            for resultado in executor.map(_ler_depotkeys, um_por_tamanho):
                juntos.update(resultado)
        _depotkeys = juntos

        try:
            os.makedirs(PASTA_CACHE, exist_ok=True)
            with open(ficheiro_cache, "w", encoding="utf-8") as aberto:
                json.dump(juntos, aberto)
        except OSError:
            pass
        return _depotkeys


def _endereco_dos_depotkeys(dono_e_repo):
    """(endereço, tamanho) do depotkeys.json deste repositório, ou None."""
    dono, repo = dono_e_repo
    for ramo in ("main", "master"):
        url = ("https://raw.githubusercontent.com/" + dono + "/" + repo + "/" +
               ramo + "/depotkeys.json")
        try:
            resposta = _obter_sessao().head(url, timeout=10)
        except Exception:
            continue
        if resposta.status_code == 200:
            try:
                tamanho = int(resposta.headers.get("Content-Length") or 0)
            except ValueError:
                tamanho = 0
            # Sem tamanho não se sabe se é repetido: fica como único.
            return url, tamanho or url
    return None


def _ler_depotkeys(url):
    dados = _descarregar(url, timeout=30)
    if not dados:
        return {}
    try:
        lido = json.loads(dados.decode("utf-8", "replace"))
    except ValueError:
        return {}
    return lido if isinstance(lido, dict) else {}


_CHAVE_HEX = re.compile(r"^[0-9a-fA-F]{32,128}$")


def _chaves_do_jogo(app_id):
    """As chaves de depot conhecidas para este AppID, só as que têm valor.

    O Steam reserva os IDs em blocos de dez: o AppID acaba em 0 e os depots
    base do jogo são os nove números seguintes. A janela antiga (do AppID-10
    ao AppID+1000) apanhava os depots de dezenas de outros jogos -- em 80 jogos
    do topo do catálogo, 65 "tinham chaves", quase todas de jogos alheios, e o
    Ludus instalava-as como se fossem as certas.

    Os depotkeys.json trazem também muitas entradas com a chave vazia: essas
    não desencriptam nada e não contam.
    """
    numero = int(app_id)
    return {
        depot: chave
        for depot, chave in (_carregar_depotkeys() or {}).items()
        if depot.isdigit() and int(depot) >= numero and int(depot) // 10 == numero // 10
        and isinstance(chave, str) and _CHAVE_HEX.match(chave)
    }


def _lua_das_chaves(app_id, chaves):
    """O .lua que o Steam Tools lê: o jogo e uma linha por depot com a chave."""
    linhas = ["addappid(" + str(app_id) + ")"]
    for depot in sorted(chaves, key=int):
        linhas.append("addappid(" + depot + ', 1, "' + chaves[depot] + '")')
    return "\n".join(linhas) + "\n"


def _fonte_depotkeys(app_id, ao_progredir=None):
    """Último recurso: monta um ZIP com as chaves de depot deste jogo.

    Não traz os .manifest, só as chaves. Antes punha-as num `_depotkeys.json`
    solto no stplug-in -- um ficheiro que o Steam Tools não lê, por isso o jogo
    "instalava" e nunca aparecia. Agora vai num .lua, que é o que ele lê.
    """
    _avisar(ao_progredir, "depotkeys", 1, 1)
    chaves = _chaves_do_jogo(app_id)
    if not chaves:
        return None

    memoria = io.BytesIO()
    with zipfile.ZipFile(memoria, "w", zipfile.ZIP_DEFLATED) as arquivo:
        arquivo.writestr(app_id + ".lua", _lua_das_chaves(app_id, chaves))
    dados = memoria.getvalue()
    return {"zip": dados, "fonte": "depotkeys", "fileUrl": "",
            "pontuacao": avaliar(dados)}


# ── Instalação nas pastas do Steam ─────────────────────────────
PASTA_BACKUP = os.path.join(os.path.expanduser("~"), ".subludus", "manifests", "backup")

# As mesmas regras que o Steam Tools segue quando se lhe arrasta uma pasta
# ManifestHub. Um ficheiro sem extensão e com nome numérico é o JSON de
# configuração do AppID.
_EXTENSOES_DEPOTCACHE = {".manifest", ".depot"}
_EXTENSOES_STPLUG = {".lua", ".vdf", ".json", ".st", ".si", ".txt", ".cfg"}


def instalar(zip_bytes, app_id, steam_path=None):
    """Instala um ZIP de manifest nas pastas do Steam, com rede de segurança.

    Antes de substituir seja o que for, guarda o que lá estava. Se a instalação
    rebentar a meio, desfaz-se — o Steam nunca fica com metade de um manifest,
    que é a maneira mais rápida de o jogo deixar de abrir.
    
    Args:
        zip_bytes: Bytes do arquivo ZIP do manifest
        app_id: ID do jogo/AppID
        steam_path: Caminho opcional para a pasta do Steam (sobrepõe a deteção automática)
    """
    if not re.fullmatch(r"[1-9][0-9]{0,11}", str(app_id)):
        return {"ok": False, "erro": "AppID inválido."}
    # Se não for fornecido steam_path, usar a deteção automática
    if not steam_path:
        steam_path = encontrar_steam()
    
    depotcache, stplug = pastas_do_steam(steam_path)
    if not depotcache or not stplug:
        return {"ok": False,
                "erro": "Steam not found. Install Steam and try again."}

    pasta_backup = os.path.join(PASTA_BACKUP, str(app_id),
                                time.strftime("%Y%m%d-%H%M%S"))
    contas = {"lua": 0, "manifest": 0, "outros": 0}
    registo = []
    escritos = []

    try:
        with zipfile.ZipFile(io.BytesIO(zip_bytes)) as arquivo:
            from safe_files import zip_plan, archive_target
            from lua_metadata import validate_lua
            zip_plan(arquivo, stplug)
            # Check the complete package before writing any Steam content.
            for entry in arquivo.infolist():
                if entry.filename.lower().endswith(".lua"):
                    validate_lua(arquivo.read(entry))
            for membro in arquivo.infolist():
                if membro.filename.endswith("/") or "__MACOSX" in membro.filename:
                    continue
                nome = os.path.basename(membro.filename)
                if not nome or nome.lower() in _LIXO:
                    continue

                extensao = os.path.splitext(nome)[1].lower()
                sem_extensao = os.path.splitext(nome)[0]

                if extensao in _EXTENSOES_DEPOTCACHE:
                    pasta, conta = depotcache, "manifest"
                elif extensao in _EXTENSOES_STPLUG or (not extensao and sem_extensao.isdigit()):
                    pasta, conta = stplug, "lua"
                else:
                    continue  # Never install executable/unknown archive entries.

                destino = archive_target(pasta, nome)
                _guardar_copia(destino, pasta_backup)
                temporario = archive_target(pasta, nome + ".tmp")
                with arquivo.open(membro) as origem, open(temporario, "wb") as saida:
                    shutil.copyfileobj(origem, saida)
                os.replace(temporario, destino)
                escritos.append(destino)

                # Se for script/config de desbloqueio, espelha também em config/stplug-in para o BetterSteamTools
                if pasta == stplug and steam_path:
                    config_stplug = os.path.join(steam_path, "config", "stplug-in")
                    os.makedirs(config_stplug, exist_ok=True)
                    destino_bst = archive_target(config_stplug, nome)
                    try:
                        shutil.copy2(destino, destino_bst)
                    except Exception:
                        pass

                contas[conta] += 1
                registo.append(nome + " → " + os.path.basename(pasta))
    except Exception as erro:
        _desfazer(escritos, pasta_backup)
        return {"ok": False,
                "erro": "The install failed halfway and was undone. "
                        "Steam was left as it was. (" + str(erro) + ")"}

    if not any(contas.values()):
        return {"ok": False,
                "erro": "The ZIP had no installable files in it "
                        "(.manifest, .lua or .vdf)."}

    # A sincronização com o BetterSteamTools corre aqui e só aqui. A rota
    # corria-a outra vez e o JS pedia uma terceira: meio segundo cada uma, a
    # olhar para os processos do Windows, para chegar ao mesmo resultado.
    try:
        import bettersteamtools
        actual = encontrar_steam()
        if not actual or not os.path.samefile(actual, steam_path):
            sincronizacao = {"ok": False, "error": "Confirma a pasta ativa da Steam."}
        else:
            sincronizacao = bettersteamtools.get_gestor_bst().sincronizar_manifest(app_id)
    except Exception:
        sincronizacao = {"ok": False, "error": "Não foi possível confirmar a sincronização."}

    return {"ok": True, "lua": contas["lua"], "manifest": contas["manifest"],
            "outros": contas["outros"], "log": registo, "backup": pasta_backup,
            "bst": sincronizacao}


def _guardar_copia(destino, pasta_backup):
    """Copia para o backup o ficheiro que vai ser substituído."""
    if not os.path.isfile(destino):
        return
    pasta = os.path.join(pasta_backup, os.path.basename(os.path.dirname(destino)))
    os.makedirs(pasta, exist_ok=True)
    shutil.copy2(destino, os.path.join(pasta, os.path.basename(destino)))


def _desfazer(escritos, pasta_backup):
    """Repõe o backup e apaga o que foi escrito de novo."""
    for destino in escritos:
        copia = os.path.join(pasta_backup,
                             os.path.basename(os.path.dirname(destino)),
                             os.path.basename(destino))
        try:
            if os.path.isfile(copia):
                shutil.copy2(copia, destino)
            else:
                os.remove(destino)
        except OSError:
            pass


def reverter(app_id, steam_path=None):
    """Repõe o backup mais recente deste AppID. Devolve quantos ficheiros repôs."""
    depotcache, stplug = pastas_do_steam(steam_path)
    if not depotcache or not stplug:
        return {"ok": False, "repostos": 0, "erro": "Steam not found."}

    raiz = os.path.join(PASTA_BACKUP, str(app_id))
    try:
        copias = sorted(os.listdir(raiz))
    except OSError:
        copias = []
    if not copias:
        return {"ok": False, "repostos": 0,
                "erro": "There is no backup for AppID "
                        + str(app_id) + "."}

    pasta = os.path.join(raiz, copias[-1])
    destinos = {os.path.basename(depotcache): depotcache,
                os.path.basename(stplug): stplug}
    repostos = 0
    for nome_pasta, destino in destinos.items():
        origem = os.path.join(pasta, nome_pasta)
        if not os.path.isdir(origem):
            continue
        for nome in os.listdir(origem):
            try:
                shutil.copy2(os.path.join(origem, nome), os.path.join(destino, nome))
                repostos += 1
            except OSError:
                pass
    return {"ok": repostos > 0, "repostos": repostos}
