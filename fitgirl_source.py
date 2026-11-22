# -*- coding: utf-8 -*-
"""Pesquisa directa no site da FitGirl, para os jogos que o espelho ainda não tem.

O ficheiro `fitgirl.json` das fontes estava parado em julho de 2026, e o
"Call of Duty: Modern Warfare 4" saiu no site a 19/10/2026. Sem isto, o jogo
não aparecia na FitGirl do Ludus enquanto o espelho não fosse actualizado.

Só se lê o HTML da pesquisa e da página do repack. O magnet que vem de lá
segue pelo fluxo de descarregamento normal do Ludus.
"""
import re
from html.parser import HTMLParser
from urllib.parse import urlencode, urljoin, urlsplit

import requests

import correspondencia_de_nomes as correspondencia
import fontes
import pesquisa_no_site

BASE = 'https://fitgirl-repacks.site'
MAGNETS_POR_ENTRADA = 3
PAGINAS_POR_PESQUISA = 2


def endereco_permitido(url):
    p = urlsplit(url)
    return (p.scheme == 'https' and p.hostname == 'fitgirl-repacks.site'
            and not p.username and not p.password and p.port in (None, 443))


def _ler(session, url):
    return pesquisa_no_site.ler(session, url, endereco_permitido).decode('utf-8', errors='replace')


class _Pagina(HTMLParser):
    """Títulos dos artigos, magnets e data — só do artigo, nunca dos comentários."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.artigos = []        # (endereço, título) de cada h1.entry-title
        self.magnets = []
        self.data = ''
        self._no_titulo = False
        self._ligacao = None
        self._texto = []
        self._nos_comentarios = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        classes = (a.get('class') or '').split()
        if a.get('id') == 'comments' or 'comments-area' in classes:
            self._nos_comentarios = True
        if self._nos_comentarios:
            return
        if tag == 'h1' and 'entry-title' in classes:
            self._no_titulo = True
            self._texto = []
        if tag == 'a':
            href = a.get('href') or ''
            if self._no_titulo:
                self._ligacao = urljoin(BASE, href)
            elif href.startswith('magnet:?') and href not in self.magnets:
                self.magnets.append(href)
        if tag == 'time' and 'entry-date' in classes and not self.data:
            self.data = a.get('datetime') or ''

    def handle_endtag(self, tag):
        if tag == 'h1' and self._no_titulo:
            self._no_titulo = False
            titulo = ''.join(self._texto).strip()
            if titulo:
                self.artigos.append((self._ligacao or '', titulo))
            self._ligacao = None

    def handle_data(self, texto):
        if self._no_titulo:
            self._texto.append(texto)


def ler_pesquisa(html):
    """(endereço, título) de cada resultado que fica no site."""
    pagina = _Pagina()
    pagina.feed(html)
    return [(url, titulo) for url, titulo in dict.fromkeys(pagina.artigos)
            if endereco_permitido(url)]


def ler_repack(html):
    """O que interessa da página de um repack: título, magnets, tamanho, data."""
    pagina = _Pagina()
    pagina.feed(html)
    titulo = pagina.artigos[0][1] if pagina.artigos else ''
    # No artigo vem "Repack Size: <strong>from 56.7 GB</strong>". A mesma
    # frase aparece antes, sem o <strong>, dentro da descrição do <meta>.
    tamanho = re.search(r'Repack Size:\s*<strong>([^<]+)', html)
    return {
        'title': titulo,
        'uris': pagina.magnets[:MAGNETS_POR_ENTRADA],
        'fileSize': fontes.tamanho_legivel(tamanho.group(1)) if tamanho else '',
        'uploadDate': pagina.data,
    }


def pesquisar(nome, ano=None):
    """As entradas do jogo `nome` no site da FitGirl."""
    entradas = []
    with requests.Session() as session:
        for pesquisa in correspondencia.pesquisas_para_o_site(nome):
            resultados = ler_pesquisa(_ler(session, BASE + '/?' + urlencode({'s': pesquisa})))
            paginas = [url for url, titulo in resultados
                       if correspondencia.mesmo_jogo(nome, titulo, ano)]
            for url in paginas[:PAGINAS_POR_PESQUISA]:
                repack = ler_repack(_ler(session, url))
                if repack['uris'] and correspondencia.mesmo_jogo(nome, repack['title'], ano):
                    entradas.append(repack)
            if entradas:
                break
    return entradas


_pesquisa = pesquisa_no_site.PesquisaEmSegundoPlano('FitGirl', lambda nome, ano: pesquisar(nome, ano))


def pesquisar_em_segundo_plano(nome, ano=None):
    """(entradas, ainda_a_procurar); os pedidos repetidos partilham uma thread."""
    return _pesquisa.pedir(nome, ano)
