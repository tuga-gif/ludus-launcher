"""Pesquisa e download de fixes publicados pelo Online-Fix."""
import os
import re
import tempfile
import zipfile
from urllib.parse import urlencode, urljoin, urlsplit, unquote

import requests
from bs4 import BeautifulSoup

BASE = "https://online-fix.me"
MAX_ZIP = 256 * 1024 * 1024


class ErroFix(Exception):
    pass


def _url(url):
    p = urlsplit(url)
    if (p.scheme != "https" or p.hostname not in
            ("online-fix.me", "uploads.online-fix.me") or p.username or p.password
            or p.port not in (None, 443, 2053)):
        raise ErroFix("O site devolveu um endereço de download não suportado.")
    return url


def _get(sessao, url):
    from enderecos import url_publica
    for _ in range(5):
        _url(url)
        if not url_publica(url)[0]:
            raise ErroFix("Não foi possível validar o endereço do site.")
        r = sessao.get(url, timeout=(10, 30), stream=True, allow_redirects=False)
        if r.status_code in (301, 302, 303, 307, 308):
            seguinte = urljoin(url, r.headers.get("Location", ""))
            r.close()
            url = seguinte
            continue
        if r.status_code != 200:
            codigo = r.status_code
            r.close()
            raise ErroFix("O Online-Fix devolveu HTTP %s. Não foi possível obter a correção." % codigo)
        return r
    raise ErroFix("Demasiados redirecionamentos no site de correções.")


def _html(sessao, url):
    with _get(sessao, url) as r:
        dados = bytearray()
        for bloco in r.iter_content(65536):
            dados.extend(bloco)
            if len(dados) > 4 * 1024 * 1024:
                raise ErroFix("A resposta do site excedeu o tamanho esperado.")
        return BeautifulSoup(bytes(dados), "html.parser")


def _titulo(texto):
    texto = re.sub(r"(?:по сети|online)$", "", texto.strip(), flags=re.I)
    return re.sub(r"[^a-z0-9]", "", texto.lower())


def _pagina(sessao, jid, nome):
    pesquisa = BASE + "/index.php?" + urlencode({"do": "search", "subaction": "search", "story": nome})
    soup = _html(sessao, pesquisa)
    candidatos = []
    for a in soup.select("a[href]"):
        url = urljoin(BASE, a["href"])
        if (urlsplit(url).hostname == "online-fix.me" and "/games/" in url
                and _titulo(a.get_text(" ", strip=True)) == _titulo(nome)):
            if url not in candidatos:
                candidatos.append(url)
    for url in candidatos[:5]:
        pagina = _html(sessao, url)
        # Confirmar o AppID na página do próprio jogo, não apenas o título.
        conteudo = pagina.select_one(".full-story, .fullstory, .full-text, article") or pagina
        for a in conteudo.select("a[href]"):
            destino = urlsplit(a["href"])
            if destino.hostname == "store.steampowered.com" and re.match(
                    r"^/app/" + re.escape(str(jid)) + r"(?:/|$)", destino.path):
                return conteudo
    raise ErroFix("Não foi encontrada uma correção confirmada para esta edição de " + nome + ".")


def _arquivo(sessao, pagina):
    # Só seguir a secção de correção, nunca torrents ou o jogo completo.
    pastas = []
    for a in pagina.select("a[href]"):
        u = a["href"]
        if urlsplit(u).hostname == "uploads.online-fix.me" and urlsplit(u).path.startswith("/uploads/"):
            pastas.append(u)
    for pasta in dict.fromkeys(pastas):
        soup = _html(sessao, pasta)
        reparacoes = [urljoin(pasta, a["href"]) for a in soup.select("a[href]")
                      if unquote(a["href"]).strip("/").lower() == "fix repair"]
        for reparacao in reparacoes:
            lista = _html(sessao, reparacao)
            arquivos = [urljoin(reparacao, a["href"]) for a in lista.select("a[href]")
                        if unquote(a["href"]).lower().endswith(".zip")]
            if len(arquivos) == 1:
                return _url(arquivos[0])
            if len(arquivos) > 1:
                raise ErroFix("Existem várias versões do fix. É necessário escolher a versão compatível com o jogo.")
            raise ErroFix("O site disponibiliza o fix num formato que a instalação automática ainda não suporta (RAR/7z).")
    raise ErroFix("A página não disponibilizou um download direto do fix. Pode exigir autenticação no site.")


def descarregar(jid, nome, destino):
    if not str(jid).isdigit():
        raise ErroFix("Não foi possível confirmar o AppID deste jogo.")
    with requests.Session() as sessao:
        sessao.headers["User-Agent"] = "Mozilla/5.0 Ludus"
        pagina = _pagina(sessao, jid, nome)
        url = _arquivo(sessao, pagina)
        os.makedirs(destino, exist_ok=True)
        fd, temporario = tempfile.mkstemp(prefix="fix-", suffix=".part", dir=destino)
        try:
            with os.fdopen(fd, "wb") as f, _get(sessao, url) as r:
                tamanho = 0
                for bloco in r.iter_content(65536):
                    tamanho += len(bloco)
                    if tamanho > MAX_ZIP:
                        raise ErroFix("O fix excede o limite de 256 MB.")
                    f.write(bloco)
            if not zipfile.is_zipfile(temporario):
                raise ErroFix("O download não é um ZIP válido. O site pode exigir autenticação.")
            with zipfile.ZipFile(temporario) as z:
                from safe_files import zip_plan
                with tempfile.TemporaryDirectory() as verificar:
                    zip_plan(z, verificar, strip_prefix=True)
                z.setpassword(b"online-fix.me")
                if z.testzip() is not None:
                    raise ErroFix("O arquivo de correção está danificado.")
            final = os.path.join(destino, str(jid) + "_online_fix.zip")
            os.replace(temporario, final)
            return final
        finally:
            if os.path.exists(temporario):
                os.unlink(temporario)
