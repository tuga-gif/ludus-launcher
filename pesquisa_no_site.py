# -*- coding: utf-8 -*-
"""O que as pesquisas directas nos sites das fontes têm em comum.

Os ficheiros das fontes são espelhos, e um espelho atrasa-se: o de outubro de
2026 tinha a última entrada em julho, e um jogo que saiu depois não estava em
nenhuma fonte. Para esses casos, o Ludus pesquisa no próprio site da fonte
(`xatab_source.py`, `fitgirl_source.py`).

Aqui fica o que as duas partilham:

  * `ler` — um GET que só segue redireccionamentos dentro do site e que
    desiste se a resposta passar de um tamanho máximo. Só se lê HTML e
    metadados de torrent, nunca os ficheiros do jogo.
  * `PesquisaEmSegundoPlano` — a pesquisa corre numa thread, e os pedidos
    repetidos da janela (que pergunta de dois em dois segundos enquanto há
    fontes a carregar) partilham a mesma thread e o mesmo resultado.
"""
import threading
import time
from collections import OrderedDict
from urllib.parse import urljoin

import requests

import correspondencia_de_nomes as correspondencia

TAMANHO_MAXIMO = 4 * 1024 * 1024


def ler(session, url, permitido, referer=None, tamanho_maximo=TAMANHO_MAXIMO):
    """O corpo da resposta, em bytes. `permitido(url)` decide até onde se vai."""
    for _ in range(4):
        if not permitido(url):
            raise ValueError('Redireccionamento para fora do site da fonte')
        headers = {'User-Agent': 'Mozilla/5.0', 'Accept-Encoding': 'gzip, deflate'}
        if referer:
            headers['Referer'] = referer
        with session.get(url, headers=headers, timeout=(5, 10), stream=True,
                         allow_redirects=False) as response:
            if response.is_redirect:
                url = urljoin(url, response.headers['Location'])
                continue
            response.raise_for_status()
            partes, tamanho = [], 0
            for parte in response.iter_content(65536):
                tamanho += len(parte)
                if tamanho > tamanho_maximo:
                    raise ValueError('Resposta maior do que o limite de metadados')
                partes.append(parte)
            return b''.join(partes)
    raise ValueError('Redireccionamentos a mais')


class PesquisaEmSegundoPlano:
    """Uma pesquisa por jogo de cada vez, com o resultado guardado uns minutos.

    `pesquisar(nome, ano)` é a função que vai ao site e devolve as entradas.
    """

    def __init__(self, nome_da_fonte, pesquisar, em_simultaneo=2, guardados=100):
        self.nome_da_fonte = nome_da_fonte
        self.pesquisar = pesquisar
        self.guardados = guardados
        self.cache = OrderedDict()
        self.em_curso = set()
        self.cadeado = threading.Lock()
        self.vagas = threading.BoundedSemaphore(em_simultaneo)

    def pedir(self, nome, ano=None):
        """(entradas, ainda_a_procurar). Nunca espera pela rede."""
        chave = (correspondencia.normalizar(nome, e_titulo=False)[:150], ano)
        if not chave[0]:
            return [], False
        with self.cadeado:
            guardado = self.cache.get(chave)
            if guardado and time.monotonic() < guardado[0]:
                self.cache.move_to_end(chave)
                return list(guardado[1]), False
            if chave in self.em_curso:
                return [], True
            if not self.vagas.acquire(blocking=False):
                return [], True
            self.em_curso.add(chave)

        def correr():
            entradas, validade = [], 60
            try:
                entradas = self.pesquisar(nome, ano)
                validade = 900 if entradas else 300
            except (requests.RequestException, ValueError) as erro:
                from consola import safe_print
                safe_print('[' + self.nome_da_fonte + '] Pesquisa directa indisponível: '
                           + type(erro).__name__)
            finally:
                with self.cadeado:
                    self.cache[chave] = (time.monotonic() + validade, entradas)
                    self.cache.move_to_end(chave)
                    while len(self.cache) > self.guardados:
                        self.cache.popitem(last=False)
                    self.em_curso.discard(chave)
                self.vagas.release()

        threading.Thread(target=correr, name='pesquisa-' + self.nome_da_fonte.lower(),
                         daemon=True).start()
        return [], True
