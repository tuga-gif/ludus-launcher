"""Se o GTA VI, que só saiu nas consolas, já chegou ao PC pelo Steam.

A Rockstar não anunciou data para o PC. Quem pede o aviso no Ludus fica a
saber no dia em que a página dele aparecer no Steam, e não antes: a pesquisa
da loja é a única fonte, e só conta um nome que seja mesmo o jogo. O «Grand
Theft Auto V» e a «Vice City» também começam por «vi»; não se confundem.

Pergunta-se ao Steam no máximo de seis em seis horas. Sem rede, volta-se a
tentar dez minutos depois, e entretanto a resposta é «não se sabe».
"""

import re
import threading
import time

NOME = "Grand Theft Auto VI"
_E_ELE = re.compile(r"^(?:grand theft auto|gta) vi(?: |$)")
DE_NOVO = 6 * 3600
DEPOIS_DE_FALHAR = 600


def simples(nome):
    """Minúsculas, sem símbolos: «Grand Theft Auto VI™» → «grand theft auto vi»."""
    return " ".join(re.sub(r"[^0-9a-z]+", " ", str(nome or "").lower()).split())


def achar(itens):
    """O appid do GTA VI numa resposta da pesquisa do Steam, ou None."""
    for item in itens or []:
        appid = str((item or {}).get("id") or "")
        if appid.isdigit() and _E_ELE.match(simples(item.get("name"))):
            return appid
    return None


class Vigia:
    """Guarda a última resposta, para não perguntar ao Steam a cada visita."""

    def __init__(self, buscar, relogio=time.time):
        self._buscar = buscar
        self._relogio = relogio
        self._trinco = threading.Lock()
        self._resposta = None
        self._quando = None

    def estado(self):
        agora = self._relogio()
        with self._trinco:
            if self._quando is not None and agora < self._quando:
                return dict(self._resposta)
        try:
            resposta = {"pc": achar(self._buscar(NOME)), "checked": True}
            espera = DE_NOVO
        except Exception:
            resposta = {"pc": None, "checked": False}
            espera = DEPOIS_DE_FALHAR
        with self._trinco:
            self._resposta, self._quando = resposta, agora + espera
        return dict(resposta)
