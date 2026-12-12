"""O que o Steam está a transferir, e o espaço que há para isso.

O modo TV instala jogos pelo Steam e mostra-os ao lado das transferências do
Ludus. O Steam não tem uma API local para isto: o estado de cada jogo está no
`appmanifest_<appid>.acf` da biblioteca onde ele vai ficar, e é só daí que se
lê. Nada aqui escreve nos ficheiros dele.

O Steam grava o manifesto de tempos a tempos, e não a cada segundo. A
percentagem anda aos saltos, e velocidade não há: inventá-la a partir desses
saltos dava números sem sentido.
"""

import glob
import os
import re
import shutil

# StateFlags do manifesto (são bits, e vêm vários ao mesmo tempo).
INSTALADO = 0x4
EM_PAUSA = 0x200
# «Steamworks Common Redistributables»: vem com os jogos e não é um.
_NAO_SAO_JOGOS = {"228980"}


def _campo(texto, nome):
    m = re.search(r'"%s"\s*"([^"]*)"' % nome, texto, re.I)
    return m.group(1) if m else ""


def _numero(texto, nome):
    valor = _campo(texto, nome)
    return int(valor) if valor.isdigit() else 0


def do_manifesto(texto, steam_aberto):
    """Uma transferência com a forma das do Ludus, ou None se não há nada a descer."""
    appid, total, feitos = _campo(texto, "appid"), _numero(texto, "BytesToDownload"), _numero(texto, "BytesDownloaded")
    estado = _numero(texto, "StateFlags")
    if not appid.isdigit() or appid in _NAO_SAO_JOGOS:
        return None
    # Instalado e sem nada por descer; ou um manifesto sem trabalho nenhum.
    if total <= feitos and (estado & INSTALADO or not total):
        return None
    a_andar = steam_aberto and not estado & EM_PAUSA
    return {
        "id": "steam-" + appid, "steamId": appid, "game": _campo(texto, "name") or appid, "via": "steam",
        "status": "downloading" if a_andar else "paused",
        "percent": min(100, feitos * 100 // total) if total else 0,
        "doneBytes": min(feitos, total), "totalBytes": total,
        "update": bool(estado & INSTALADO),
    }


def em_curso(pastas, steam_aberto):
    """As transferências do Steam em todas as bibliotecas (`…/steamapps`)."""
    saem = {}
    for pasta in pastas:
        for caminho in glob.glob(os.path.join(glob.escape(pasta), "appmanifest_*.acf")):
            try:
                with open(caminho, encoding="utf-8", errors="ignore") as f:
                    d = do_manifesto(f.read(200_000), steam_aberto)
            except OSError:
                continue
            if d:
                saem[d["id"]] = d
    return sorted(saem.values(), key=lambda d: d["game"].lower())


def espaco(pastas):
    """Quanto há livre em cada disco. `pastas` é uma lista de (para, caminho)."""
    discos = {}
    for para, caminho in pastas:
        # A pasta pode ainda não existir: sobe-se até uma que exista.
        while caminho and not os.path.isdir(caminho) and os.path.dirname(caminho) != caminho:
            caminho = os.path.dirname(caminho)
        try:
            uso = shutil.disk_usage(caminho)
        except (OSError, TypeError, ValueError):
            continue
        nome = os.path.splitdrive(os.path.abspath(caminho))[0] or "/"
        d = discos.setdefault(nome, {"name": nome, "free": uso.free, "total": uso.total, "for": []})
        if para not in d["for"]:
            d["for"].append(para)
    return list(discos.values())
