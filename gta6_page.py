"""A página do GTA VI na loja normal.

Não está no catálogo nem no Steam: saiu nas consolas e a Rockstar não deu data
para o PC. A página diz isso, mostra os dois trailers oficiais e deixa pedir o
aviso, que é o mesmo do modo TV (`js/tv_gta6.js`). O comportamento está no
`js/gta6_page.js`; o servidor só responde em `/api/gta6`.
"""

GTA6_HTML = r'''<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Ludus · Grand Theft Auto VI</title>
  <link rel="stylesheet" href="/css/theme.css">
  <link rel="stylesheet" href="/css/gta6_page.css"><link rel="stylesheet" href="/css/consola.css">
  <script src="/js/gta6_page.js" defer></script>
</head>
<body class="g6-corpo">
  <main class="g6">
    <a class="g6-voltar" href="/catalogue">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 12H4m6-6-6 6 6 6"/></svg>
      <span>Store</span>
    </a>

    <section class="g6-topo">
      <img class="g6-arte" src="/img/gta6_destaque.jpg" alt="">
      <div class="g6-texto">
        <h1 class="g6-titulo" aria-label="Grand Theft Auto VI" translate="no"><small>Grand Theft Auto</small><strong>VI</strong></h1>
        <p class="g6-estado" id="g6-estado" translate="no">PS5 · Xbox Series X|S</p>
        <dl class="g6-factos">
          <div><dt>Studio</dt><dd translate="no">Rockstar Games</dd></div>
          <div><dt>On consoles since</dt><dd id="g6-data" translate="no">19/11/2026</dd></div>
          <div><dt>On PC</dt><dd id="g6-pc">No date announced</dd></div>
        </dl>
        <p class="g6-descricao">Rockstar Games takes the series back to Vice City, in the sunny state of Leonida, with Lucia and Jason at the centre of the story.</p>
        <div class="g6-botoes">
          <button class="g6-botao principal" id="g6-steam" type="button" hidden>Install with Steam</button>
          <button class="g6-botao principal" id="g6-aviso" type="button" aria-pressed="false">Notify me when it comes to PC</button>
          <a class="g6-botao" href="https://www.rockstargames.com/VI" target="_blank" rel="noopener">Rockstar Games site</a>
        </div>
        <div class="g6-descargas">
          <div class="g6-via-ludus">
            <p class="g6-descargas-titulo">Download</p>
            <p class="g6-terceiros-avis">Search the Ludus sources for repacks and other releases, or pick a third-party site below.</p>
            <button class="g6-botao principal" id="g6-procurar" type="button">Find downloads in Ludus sources</button>
            <div class="g6-versoes" id="g6-versoes" hidden></div>
            <p class="g6-nota" id="g6-versoes-nota" role="status"></p>
            <div class="g6-separador"></div>
            <p class="g6-descargas-subtitulo">Third-party sites</p>
            <p class="g6-terceiros-avis">These links go to sites we do not control or endorse. Download and install at your own risk.</p>
            <div class="g6-botoes">
              <button class="g6-botao" type="button" data-site="steamunlocked" data-url="https://steamunlocked.org/grand-theft-auto-vi-free-download/">SteamUnlocked</button>
              <button class="g6-botao" type="button" data-site="fitgirl" data-url="https://fitgirl-repacks.site/grand-theft-auto-6-xbox-recompile/">FitGirl Repacks</button>
            </div>
          </div>
        </div>
        <p class="g6-nota" id="g6-nota" role="status"></p>
      </div>
    </section>

    <!-- Modal de confirmação para links de terceiros -->
    <div class="g6-modal" id="g6-modal-terceiros" hidden aria-hidden="true" role="dialog" aria-labelledby="g6-modal-terceiros-titulo">
      <div class="g6-modal-backdrop"></div>
      <div class="g6-modal-content">
        <h2 id="g6-modal-terceiros-titulo">Choose download method</h2>
        <p class="g6-modal-text">Do you want to download through Ludus or open the third-party site?</p>
        <div class="g6-modal-botoes">
          <button class="g6-botao principal" id="g6-modal-ludus" type="button">Download with Ludus</button>
          <button class="g6-botao" id="g6-modal-site" type="button">Open site</button>
          <button class="g6-botao" id="g6-modal-cancelar" type="button">Cancel</button>
        </div>
      </div>
    </div>

    <!-- Modal de seleção de motores -->
    <div class="g6-modal" id="g6-modal-motores" hidden aria-hidden="true" role="dialog" aria-labelledby="g6-modal-motores-titulo">
      <div class="g6-modal-backdrop"></div>
      <div class="g6-modal-content g6-modal-content-largo">
        <h2 id="g6-modal-motores-titulo">Transfer engine</h2>
        <p class="g6-modal-sub" id="g6-modal-motores-sub"></p>
        <div class="g6-motores-lista" id="g6-motores-lista"></div>
        <div class="g6-modal-rodape">
          <input class="g6-modal-input" id="g6-modal-pasta" type="text" placeholder="Destination folder (optional)">
          <button class="g6-botao g6-modal-pasta-btn" id="g6-modal-pasta-btn" type="button">Folder</button>
          <button class="g6-botao principal" id="g6-modal-iniciar" type="button">Start transfer</button>
          <button class="g6-botao" id="g6-modal-fechar" type="button">Cancel</button>
        </div>
      </div>
    </div>
        </div>
        <p class="g6-nota" id="g6-nota" role="status"></p>
      </div>
    </section>

    <section class="g6-trailers" aria-labelledby="g6-trailers-titulo">
      <h2 id="g6-trailers-titulo">Trailers</h2>
      <div class="g6-grelha">
        <figure>
          <iframe src="https://www.youtube-nocookie.com/embed/VQRLujxTm3c?rel=0" title="Grand Theft Auto VI · Trailer 2" loading="lazy"
                  allow="encrypted-media; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>
          <figcaption translate="no">Trailer 2</figcaption>
        </figure>
        <figure>
          <iframe src="https://www.youtube-nocookie.com/embed/QdBZY2fkU-0?rel=0" title="Grand Theft Auto VI · Trailer 1" loading="lazy"
                  allow="encrypted-media; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>
          <figcaption translate="no">Trailer 1</figcaption>
        </figure>
      </div>
    </section>
  </main>
</body>
</html>'''
