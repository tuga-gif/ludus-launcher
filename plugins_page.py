# -*- coding: utf-8 -*-
"""A página dos plugins: instalar, ativar, abrir e apagar, mais a aba de
desenvolvimento. As regras estão no `plugins.py`; o comportamento e a ponte
com o plugin estão no `js/plugins_page.js`.
"""

PLUGINS_HTML = r'''<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Ludus &middot; Plugins</title>
  <link rel="stylesheet" href="/css/theme.css">
  <link rel="stylesheet" href="/css/plugins_page.css">
  <link rel="stylesheet" href="/css/plugins_paineis.css"><link rel="stylesheet" href="/css/consola.css">
</head>
<body>

  <main id="root">
    <header class="cabecalho">
      <span class="eyebrow">Customize</span>
      <h1>Plugins</h1>
      <p class="subtitulo">Features made by the community. A plugin only changes Ludus on this PC, and you can remove it at any time.</p>
    </header>

    <div class="abas" role="tablist">
      <button type="button" role="tab" id="aba-instalados" aria-controls="painel-instalados" aria-selected="true">Installed <span class="aba-conta" id="conta-instalados"></span></button>
      <button type="button" role="tab" id="aba-dev" aria-controls="painel-dev" aria-selected="false">Developer <span class="aba-conta" id="conta-dev"></span></button>
    </div>

    <section id="painel-instalados" class="painel" role="tabpanel" aria-labelledby="aba-instalados">
      <form id="form-instalar" class="linha-form">
        <input id="url-instalar" type="url" required autocomplete="off" spellcheck="false"
               placeholder="https://github.com/user/my-ludus-plugin" aria-label="GitHub link of the plugin">
        <button type="submit" class="sl-btn primary" id="botao-instalar">Install</button>
      </form>
      <p class="nota">Paste the link of a GitHub repository or of a .zip from its releases. Check the permissions before enabling a plugin.</p>
      <div id="lista" class="lista"></div>
      <p id="vazio" class="vazio" hidden>No plugins installed yet.</p>
    </section>

    <section id="painel-dev" class="painel" role="tabpanel" aria-labelledby="aba-dev" hidden>
      <form id="form-dev" class="linha-form">
        <input id="pasta-dev" type="text" required autocomplete="off" spellcheck="false"
               placeholder="C:\Users\you\my-ludus-plugin" aria-label="Plugin folder">
        <button type="submit" class="sl-btn">Load folder</button>
      </form>
      <p class="nota">The folder needs a manifest.json. Files are read straight from it: edit them and press Reload. The guide is in plugin-sdk/README.md.</p>
      <div id="lista-dev" class="lista"></div>
      <p id="vazio-dev" class="vazio" hidden>No folders loaded.</p>
      <div class="registo-topo">
        <h2>Messages</h2>
        <button type="button" class="sl-btn" id="limpar-registo">Clear</button>
      </div>
      <ol id="registo" class="registo" aria-live="polite"></ol>
    </section>

    <section id="palco" class="palco" hidden>
      <div class="palco-topo">
        <strong id="palco-nome"></strong>
        <button type="button" class="sl-btn" id="palco-fechar">Close</button>
      </div>
      <div id="palco-quadro" class="palco-quadro"></div>
    </section>

    <p id="aviso" class="aviso" role="status" hidden></p>
  </main>

  <div id="confirmar" class="modal" hidden>
    <div class="modal-caixa" role="dialog" aria-modal="true" aria-labelledby="conf-titulo">
      <h3 id="conf-titulo"></h3>
      <p id="conf-texto" class="conf-texto"></p>
      <ul id="conf-lista" class="conf-lista"></ul>
      <div class="conf-accoes">
        <button type="button" class="sl-btn" id="conf-nao">Cancel</button>
        <button type="button" class="sl-btn primary" id="conf-sim"></button>
      </div>
    </div>
  </div>

  <script src="/js/plugins_ponte.js"></script>
  <script src="/js/plugins_page.js"></script>
</body>
</html>'''
