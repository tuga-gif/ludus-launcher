"""Localiza pastas de saves para as cópias locais e para o Cloud Save.

Compara nomes completos normalizados para evitar correspondências por
palavras curtas, como "obs" em "blob_storage". Nomes curtos exigem igualdade;
nos restantes casos, aceita a inclusão de um nome no outro.

A deteção é heurística. Uma pasta escolhida manualmente tem prioridade
quando o jogo guarda os saves num caminho que não corresponde ao seu nome.
"""

import os

# Abaixo disto, "conter" não quer dizer nada: "rust" está dentro de
# "trustdata". Só a igualdade exacta serve para nomes curtos.
_MINIMO_PARA_CONTER = 6

_PONTUACAO = ":,'!?®™-–—_+/\\[]()"


def _achatar(texto):
    """Reduz um nome ao que se pode comparar: minúsculas, sem separadores."""
    limpo = str(texto or "").lower()
    for c in _PONTUACAO + " .":
        limpo = limpo.replace(c, "")
    return limpo


def chave_do_jogo(nome):
    """O nome do jogo reduzido à forma que se compara com nomes de pastas.

    Fica com tudo -- incluindo artigos e números. Tirá-los partia o caso em
    que a pasta se chama `The Witcher 3` e o jogo `The Witcher 3: Wild Hunt`:
    é por o nome da pasta estar contido no do jogo que aquilo casa.
    """
    return _achatar(nome)


def parece_o_jogo(nome_pasta, chave):
    """Se uma pasta é candidata a ser a deste jogo.

    Aceita nos dois sentidos, porque os dois acontecem: a pasta pode ser mais
    específica que o título (`Cyberpunk 2077 Saves`) ou mais curta (`The
    Witcher 3` para "The Witcher 3: Wild Hunt"). O comprimento mínimo é o que
    impede `obs` de casar com `blob_storage`.
    """
    pasta = _achatar(nome_pasta)
    if not pasta or not chave:
        return False
    if pasta == chave:
        return True
    if len(chave) >= _MINIMO_PARA_CONTER and chave in pasta:
        return True
    if len(pasta) >= _MINIMO_PARA_CONTER and pasta in chave:
        return True
    return False


def raizes_de_procura(ambiente=None):
    """As pastas onde os jogos de Windows costumam guardar saves."""
    amb = ambiente if ambiente is not None else os.environ
    casa = amb.get("USERPROFILE") or os.path.expanduser("~")
    appdata = amb.get("APPDATA") or os.path.join(casa, "AppData", "Roaming")
    local = amb.get("LOCALAPPDATA") or os.path.join(casa, "AppData", "Local")
    documentos = os.path.join(casa, "Documents")
    return [
        appdata,
        local,
        os.path.join(casa, "AppData", "LocalLow"),
        documentos,
        os.path.join(documentos, "My Games"),
        # A pasta conhecida do Windows é esta, na raiz do perfil e com espaço.
        # O código antigo procurava em `Documents/SavedGames`, que é outro
        # sítio e que na maior parte das máquinas nem existe.
        os.path.join(casa, "Saved Games"),
    ]


# Pastas que nunca contêm saves e que só dão falsos positivos e demora.
_A_SALTAR = {
    "temp", "tmp", "cache", "caches", "logs", "crashdumps", "d3dscache",
    "packages", "microsoft", "google", "mozilla", "nvidia", "amd", "intel",
    "windows", "windowsapps", "programs", "package cache", "connecteddevicesplatform",
}


def procurar_pastas(nome_do_jogo, raizes=None, cache=None):
    """Pastas candidatas a conter os saves deste jogo, sem repetidos."""
    chave = chave_do_jogo(nome_do_jogo)
    if not chave:
        return []
    def diretorios(pasta):
        if cache is not None and pasta in cache:
            return cache[pasta]
        try:
            with os.scandir(pasta) as entradas:
                resultado = [e for e in entradas if e.is_dir(follow_symlinks=False)
                             and not getattr(e, "is_junction", lambda: False)()]
        except OSError:
            resultado = []
        if cache is not None:
            cache[pasta] = resultado
        return resultado

    achadas = []
    for raiz in (raizes if raizes is not None else raizes_de_procura()):
        if not raiz or not os.path.isdir(raiz):
            continue
        try:
            for entrada in diretorios(raiz):
                if entrada.name.lower() in _A_SALTAR:
                    continue
                if parece_o_jogo(entrada.name, chave):
                    achadas.append(entrada.path)
                    continue
                # Um nível abaixo: muitos jogos guardam em
                # <Editora>/<Jogo>, e o primeiro nível é a editora.
                try:
                    for sub in diretorios(entrada.path):
                        if parece_o_jogo(sub.name, chave):
                            achadas.append(sub.path)
                except (PermissionError, OSError):
                    pass
        except (PermissionError, OSError):
            continue
    return list(dict.fromkeys(achadas))
