"""Supplement missing Xatab catalogue entries with a bounded, cached site search.

Only page HTML and small torrent metadata are requested. Game files are never
downloaded here. The magnet goes through the launcher's existing download flow.
"""
import hashlib
from html.parser import HTMLParser
from urllib.parse import urlencode, urljoin, urlsplit

import requests

import correspondencia_de_nomes as correspondencia
import fontes
import pesquisa_no_site

BASE = 'https://m.byxatab.com'
MAX_BYTES = pesquisa_no_site.TAMANHO_MAXIMO


def allowed_url(url):
    p = urlsplit(url)
    return (p.scheme == 'https' and p.hostname in ('m.byxatab.com', 'byxatab.com')
            and not p.username and not p.password and p.port in (None, 443))


def _read(session, url, referer=None):
    return pesquisa_no_site.ler(session, url, allowed_url, referer)


class _Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.cards, self.downloads, self.heading = [], [], []
        self.card = None
        self.in_heading = False
        self.poster = False
        self.title = ''

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        classes = a.get('class', '').split()
        if tag == 'h1':
            self.in_heading = True
        if 'page__poster' in classes:
            self.poster = True
        if tag == 'a':
            href = urljoin(BASE, a.get('href', ''))
            if allowed_url(href):
                if 'release2' in classes and urlsplit(href).path.startswith('/games/'):
                    self.card = [href, '']
                if 'download-torrent' in classes:
                    self.downloads.append(href)
        if tag == 'img':
            if self.card is not None:
                self.card[1] = a.get('alt', '')
            if self.poster:
                self.title = a.get('alt', '')
                self.poster = False

    def handle_endtag(self, tag):
        if tag == 'h1':
            self.in_heading = False
        if tag == 'a' and self.card is not None:
            self.cards.append(tuple(self.card))
            self.card = None

    def handle_data(self, text):
        if self.in_heading:
            self.heading.append(text)


def parse_search(html):
    page = _Page()
    page.feed(html)
    return list(dict.fromkeys(page.cards))


def parse_page(html):
    page = _Page()
    page.feed(html)
    return page.title or ''.join(page.heading).strip(), list(dict.fromkeys(page.downloads))


def torrent_to_magnet(raw):
    """Hash the original bencoded info slice, not a reserialized dictionary."""
    if not raw.startswith(b'd') or len(raw) > MAX_BYTES:
        raise ValueError('Invalid torrent metadata')
    info_span = None
    nodes = 0

    def decode(pos, depth=0):
        nonlocal info_span, nodes
        nodes += 1
        if depth > 48 or pos >= len(raw) or nodes > 100000:
            raise ValueError('Invalid torrent structure')
        token = raw[pos:pos+1]
        if token == b'i':
            end = raw.index(b'e', pos)
            return int(raw[pos+1:end]), end + 1
        if token in (b'd', b'l'):
            result = {} if token == b'd' else []
            pos += 1
            while raw[pos:pos+1] != b'e':
                if token == b'd':
                    key, pos = decode(pos, depth + 1)
                    if not isinstance(key, bytes) or key in result:
                        raise ValueError('Invalid torrent dictionary')
                    start = pos
                    value, pos = decode(pos, depth + 1)
                    result[key] = value
                    if depth == 0 and key == b'info':
                        info_span = (start, pos)
                else:
                    value, pos = decode(pos, depth + 1)
                    result.append(value)
            return result, pos + 1
        end = raw.index(b':', pos)
        length = int(raw[pos:end])
        start = end + 1
        if length < 0 or start + length > len(raw):
            raise ValueError('Truncated torrent')
        return raw[start:start+length], start + length

    try:
        data, end = decode(0)
        info = data.get(b'info')
        if end != len(raw) or not isinstance(info, dict) or info_span is None:
            raise ValueError('Missing torrent info')
        name = info.get(b'name.utf-8') or info[b'name']
        if not isinstance(name, bytes) or not isinstance(info.get(b'pieces'), bytes):
            raise ValueError('Unsupported torrent metadata')
        size = sum(f[b'length'] for f in info[b'files']) if b'files' in info else info[b'length']
        if not isinstance(size, int) or size < 0:
            raise ValueError('Invalid torrent size')
        digest = hashlib.sha1(raw[info_span[0]:info_span[1]]).hexdigest()
        pairs = [('xt', 'urn:btih:' + digest), ('dn', name.decode('utf-8', errors='replace'))]
        trackers = [data.get(b'announce')]
        for tier in data.get(b'announce-list', []):
            trackers.extend(tier if isinstance(tier, list) else [tier])
        seen = set()
        for tracker in trackers:
            if not isinstance(tracker, bytes):
                continue
            text = tracker.decode('utf-8', errors='replace')
            if text.startswith(('https://', 'http://', 'udp://')) and text not in seen:
                seen.add(text)
                pairs.append(('tr', text))
                if len(seen) >= 16:
                    break
        return 'magnet:?' + urlencode(pairs, safe=':'), size
    except (KeyError, TypeError, IndexError, OverflowError) as error:
        raise ValueError('Invalid torrent metadata') from error


def search(nome, ano=None):
    """As entradas do jogo `nome` no site da Xatab, prontas para a pesquisa.

    Só se abre a página de um resultado cujo título seja o jogo (ver
    `correspondencia_de_nomes.mesmo_jogo`): a pesquisa do site devolve a
    série inteira, e "Call of Duty 4: Modern Warfare" (2007) tem as mesmas
    palavras que "Call of Duty: Modern Warfare 4" (2026).
    """
    rows = []
    with requests.Session() as session:
        for pesquisa in correspondencia.pesquisas_para_o_site(nome):
            url = BASE + '/index.php?' + urlencode(
                {'do': 'search', 'subaction': 'search', 'story': pesquisa})
            cards = parse_search(_read(session, url).decode('utf-8', errors='replace'))
            candidates = [page for page, title in cards
                          if correspondencia.mesmo_jogo(nome, title, ano)][:3]
            for page_url in candidates:
                html = _read(session, page_url).decode('utf-8', errors='replace')
                title, downloads = parse_page(html)
                if not correspondencia.mesmo_jogo(nome, title, ano):
                    continue
                for download in downloads[:2]:
                    magnet, size = torrent_to_magnet(_read(session, download, referer=page_url))
                    rows.append({'title': title, 'uris': [magnet],
                                 'fileSize': fontes.tamanho_legivel(size)})
            if rows:
                break
    return rows


_pesquisa = pesquisa_no_site.PesquisaEmSegundoPlano('Xatab', lambda nome, ano: search(nome, ano))


def search_async(nome, ano=None):
    """(entradas, ainda_a_procurar); os pedidos repetidos partilham uma thread."""
    return _pesquisa.pedir(nome, ano)
