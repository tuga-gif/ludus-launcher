# -*- coding: utf-8 -*-
"""As análises dos jogadores da GOG.

Existe porque a Steam não serve as dela a toda a gente: o `appreviews` responde
com um desvio para a loja a partir de algumas redes — desta, sempre —, e a
aba de análises ficava vazia sem ter culpa nenhuma. A GOG publica as suas num
endereço aberto, sem chave e sem truques, e é essa a segunda fonte.

Duas perguntas, dois serviços:

  * **`catalog.gog.com`** — procurar o jogo pelo nome, porque o Ludus só tem o
    AppID da Steam e a GOG não o conhece.
  * **`reviews.gog.com`** — as análises do produto encontrado.

A correspondência pelo nome é de propósito apertada. Mostrar as análises do
jogo errado é pior do que não mostrar nenhumas: quem lê não tem como desconfiar.
Por isso só se aceita um título que seja o mesmo nome, ou o mesmo nome seguido
de uma edição ("Game of the Year", "Definitive Edition"...).

De quem escreveu sai só o nome de utilizador, que é como a análise aparece na
GOG. Nem a identificação interna, nem o avatar, nem quantos jogos tem.
"""

import json
import re
import threading
import time
import unicodedata

import requests as http_requests

from consola import safe_print

_BUSCA    = "https://catalog.gog.com/v1/catalog"
_ANALISES = "https://reviews.gog.com/v1/products/%s/reviews"
_CABECALHO = {"User-Agent": "Ludus (game launcher)"}

_TTL   = 3600
_cache = {}
_lock  = threading.Lock()

_LIMITE_DO_TEXTO = 4000
_POR_PAGINA      = 20

# O que se admite a seguir ao nome do jogo num título da GOG. Uma "Definitive
# Edition" do mesmo jogo serve; uma "Season 2" é outro jogo.
_EDICOES = re.compile(
    r'^(?:game of the year|goty|definitive|enhanced|complete|collector|collectors|'
    r'deluxe|ultimate|special|anniversary|remastered|redux|gold|platinum|royal|'
    r'director[s]?\s*cut|edition|the\s+)+[\w\s\-]*$', re.I)


def _simples(texto):
    """Sem acentos, sem pontuação e sem espaços a mais."""
    sem = unicodedata.normalize('NFD', str(texto or ''))
    sem = ''.join(c for c in sem if unicodedata.category(c) != 'Mn')
    sem = re.sub(r'[^0-9a-zA-Z]+', ' ', sem).lower().strip()
    return re.sub(r'\s+', ' ', sem)


def _serve(procurado, titulo):
    """Se este título da GOG é mesmo o jogo que se procurou."""
    a, b = _simples(procurado), _simples(titulo)
    if not a or not b:
        return False
    if a == b:
        return True
    if b.startswith(a + ' '):
        return bool(_EDICOES.match(b[len(a) + 1:]))
    return False


def _pedir(url, params):
    for tentativa in range(2):
        try:
            resposta = http_requests.get(url, params=params, timeout=12,
                                         headers=_CABECALHO, allow_redirects=False)
            if resposta.status_code != 200:
                return None
            return resposta.json()
        except Exception as erro:
            if tentativa:
                safe_print('[gog] %s: %s' % (url, erro))
            time.sleep(0.5)
    return None


def produto(nome):
    """O id do jogo na GOG, ou None se lá não estiver (ou não for o mesmo)."""
    dados = _pedir(_BUSCA, {'query': 'like:' + str(nome or ''), 'limit': 10,
                            'locale': 'en-US', 'countryCode': 'PT', 'currencyCode': 'EUR'})
    for p in ((dados or {}).get('products') or []):
        if _serve(nome, p.get('title')):
            return str(p.get('id') or '') or None
    return None


def _quando(iso):
    try:
        from datetime import datetime
        return int(datetime.fromisoformat(str(iso).replace('Z', '+00:00')).timestamp())
    except Exception:
        return 0


def _uma(bruta, lingua):
    conteudo = bruta.get('content') or {}
    texto = str(conteudo.get('description') or '').strip()
    if not texto:
        return None
    codigo = str(conteudo.get('language') or '')
    if lingua == 'portuguese' and not codigo.lower().startswith('pt'):
        return None
    if lingua == 'english' and not codigo.lower().startswith('en'):
        return None
    estrelas = int(((bruta.get('rating') or {}).get('value')) or 0)
    votos = bruta.get('votes') or {}
    quem = bruta.get('reviewer') or {}
    return {
        'id':       str(bruta.get('id') or ''),
        'titulo':   str(conteudo.get('title') or '')[:200],
        'texto':    re.sub(r'\n{3,}', '\n\n', texto)[:_LIMITE_DO_TEXTO],
        'estrelas': estrelas,
        # Três estrelas em cinco não é gostar nem desgostar; conta-se como não.
        'gostou':   estrelas >= 4,
        'quando':   _quando(bruta.get('date')),
        'uteis':    int(votos.get('upvotes') or 0),
        'autor':    str(quem.get('username') or '')[:60],
        'lingua':   codigo,
        'verificado': 'verified_owner' in (bruta.get('labels') or []),
    }


def analises(nome, lingua='all', pagina=1):
    """As análises da GOG para um jogo, pela ordem das mais úteis."""
    vazio = {'ok': False, 'fonte': 'gog', 'analises': [], 'resumo': {}, 'proxima': ''}
    try:
        pagina = max(1, int(pagina))
    except Exception:
        pagina = 1

    chave = (_simples(nome), str(lingua), pagina)
    agora = time.time()
    with _lock:
        guardado = _cache.get(chave)
        if guardado and agora - guardado[0] < _TTL:
            return guardado[1]

    pid = produto(nome)
    if not pid:
        return vazio

    dados = _pedir(_ANALISES % pid, {'limit': _POR_PAGINA, 'page': pagina,
                                     'order': 'desc:votes'})
    if not isinstance(dados, dict):
        return vazio

    saem = []
    for bruta in ((dados.get('_embedded') or {}).get('items') or []):
        if not isinstance(bruta, dict):
            continue
        limpa = _uma(bruta, lingua)
        if limpa:
            saem.append(limpa)

    paginas = int(dados.get('pages') or 1)
    saida = {
        'ok': bool(saem),
        'fonte': 'gog',
        'analises': saem,
        'proxima': str(pagina + 1) if pagina < paginas else '',
        'resumo': {
            'total': int(dados.get('reviewCount') or 0),
            'avaliacoes': int(dados.get('ratingCount') or 0),
            'media': float(dados.get('overallAvgRating') or 0),
        },
    }
    if saida['ok']:
        with _lock:
            _cache[chave] = (agora, saida)
    return saida
