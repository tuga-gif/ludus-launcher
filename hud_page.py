# -*- coding: utf-8 -*-
"""Documento do HUD apresentado sobre o jogo.

A visibilidade é controlada por overlay_hud.py; os dados vêm de /api/hud
e são apresentados por js/hud_page.js. O fundo deve permanecer transparente
e a janela não deve receber foco. O botão de fechar oculta apenas o cartão.
"""

HUD_HTML = r'''<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Ludus &middot; HUD</title>
  <link rel="stylesheet" href="/css/theme.css">
  <link rel="stylesheet" href="/css/hud_page.css">
</head>
<body data-sl-sem-ui>

  <!-- Come&ccedil;a escondido. O HUD nunca deve ser a primeira coisa que
       aparece por cima de um jogo: espera pela primeira resposta da API e s&oacute;
       se mostra se houver mesmo alguma coisa a dizer. -->
  <div id="cartao" class="cartao" hidden>
    <div class="topo">
      <span class="etiqueta" id="etiqueta"></span>

      <!-- O bot&atilde;o que dispensa isto.
           &Eacute; o &uacute;nico s&iacute;tio da janela que agarra o rato: por
           omiss&atilde;o os cliques atravessam-na toda e v&atilde;o parar ao
           jogo. O `js/hud_page.js` liga e desliga essa passagem ao entrar e ao
           sair daqui. -->
      <button type="button" id="fechar" class="fechar"
              title="Dismiss (comes back on the next download)"
              aria-label="Dismiss">
        <svg width="11" height="11" viewBox="0 0 12 12" fill="none"
             stroke="currentColor" stroke-width="1.7" stroke-linecap="round"
             aria-hidden="true"><line x1="2" y1="2" x2="10" y2="10"/><line x1="10" y1="2" x2="2" y2="10"/></svg>
      </button>
    </div>

    <div class="jogo" id="jogo"></div>

    <div class="barra"><div id="barra-cheia"></div></div>

    <div class="fundo">
      <span id="detalhe"></span>
      <span id="percentagem" class="percentagem"></span>
    </div>
  </div>

  <!-- Os FPS da janela da frente (a extens&atilde;o &laquo;FPS Counter&raquo;).
       No canto superior esquerdo: o cart&atilde;o dos downloads est&aacute; no
       direito e as conquistas em baixo. N&atilde;o agarra o rato. -->
  <div id="fps" class="fps" hidden></div>

  <!-- As conquistas.
       No canto de BAIXO, e o cart&atilde;o dos downloads no de cima: s&atilde;o
       duas coisas que podem aparecer ao mesmo tempo e nenhuma pode tapar a
       outra. &Eacute; tamb&eacute;m o canto onde a Steam p&otilde;e a dela.

       N&atilde;o agarra o rato em momento nenhum -- n&atilde;o h&aacute; nada
       aqui para carregar, e a Steam tamb&eacute;m n&atilde;o tem. O aviso sai
       sozinho ao fim de alguns segundos. -->
  <div id="conquistas" class="conquistas"></div>

  <!-- O m&oacute;dulo dos sons, com os sons de interface desligados.
       Ver a nota no `js/hud_page.js`. -->
  <script src="/js/sons.js" data-sons-sem-interface></script>
  <script src="/js/hud_page.js"></script>
</body>
</html>'''
