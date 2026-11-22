"""A página de controlos, mostrada uma vez depois de o perfil ser criado.

Só o documento. O comportamento está no `js/controlos_page.js`; o mapa dos
atalhos vem do `atalhos.py`, servido em `/js/atalhos.js` e carregado antes
dele. Esteve escrito à mão nos dois sítios, e é dessa altura que vem o
`tests/test_controlos.py`, que continua a confirmar que nada aqui é inventado.
"""

CONTROLOS_HTML = r'''<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Ludus · Controls</title>
  <link rel="stylesheet" href="/css/theme.css">
  <link rel="stylesheet" href="/css/teclado_3d.css">
  <link rel="stylesheet" href="/css/controlos_page.css"><link rel="stylesheet" href="/css/consola.css">
</head>
<body>

  <main id="root">
    <header class="cabecalho">
      <span class="eyebrow">Profile created</span>
      <h1>These are your controls</h1>
      <p class="subtitulo">Press a lit key to see what it does. Or click it.</p>
    </header>

    <!-- O palco d&aacute; a perspectiva; o mundo &eacute; o que roda. As teclas s&atilde;o
         caixas a s&eacute;rio, cada uma com topo e duas paredes. -->
    <section id="palco" class="palco">
      <div id="mundo" class="mundo">
        <div id="deck" class="deck">
          <div id="teclado" class="teclado" aria-label="Keyboard with the Ludus shortcuts"></div>
        </div>
      </div>
      <p id="dica">
        <span class="dica-tour">Showing the shortcuts &mdash; touch it to take over</span>
        <span class="dica-livre">Drag to rotate &middot; press a lit key</span>
      </p>
    </section>

    <aside id="painel" aria-live="polite">
      <p class="painel-vazio">Press a lit key.</p>
    </aside>

    <section id="rato">
      <h2>With the mouse</h2>
      <p>The catalogue rows scroll sideways &mdash; drag them, or use the wheel over them.</p>
    </section>

    <footer class="rodape">
      <button id="btn-saltar" class="sl-btn">Go to my profile &nbsp;&rarr;</button>
    </footer>
  </main>

  <!-- O mapa vem do atalhos.py, gerado. Tem de vir antes do guiao da
       p&aacute;gina, que o l&ecirc; assim que carrega. -->
  <script src="/js/atalhos.js"></script>
  <script src="/js/teclado_3d.js"></script>
  <script src="/js/atalhos_locais.js"></script>
  <script src="/js/controlos_page.js"></script>
</body>
</html>
'''
