# -*- coding: utf-8 -*-
"""O Recap do ano, em ecrã inteiro.

Só o documento. As contas estão no `recap.py`, os dados vêm da `/api/recap`,
e o desenho e as animações estão no `js/recap_page.js` e no
`css/recap_page.css`.
"""

RECAP_HTML = r'''<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Ludus &middot; Recap</title>
  <link rel="stylesheet" href="/css/theme.css">
  <link rel="stylesheet" href="/css/recap_page.css"><link rel="stylesheet" href="/css/consola.css">
</head>
<body>
  <main id="recap" class="recap" data-no-translate translate="no" aria-roledescription="story" data-som="nao">
    <div class="fundo" id="fundo" aria-hidden="true"></div>
    <div class="fundo-capa" id="fundo-capa" aria-hidden="true"></div>
    <canvas class="confetes" id="confetes" aria-hidden="true"></canvas>
    <div class="recap-topo">
      <ol id="progresso" class="progresso" aria-hidden="true"></ol>
      <button type="button" id="som" class="recap-icone" aria-pressed="true" aria-label="Sound">
        <svg class="com-som" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>
        <svg class="sem-som" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M17 9.5l5 5M22 9.5l-5 5"/></svg>
      </button>
      <button type="button" id="fechar" class="recap-icone" aria-label="Close" data-som="voltar">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
      </button>
    </div>

    <div class="palco" id="palco">
      <div class="ano-caixa" id="ano-caixa"><div class="ano" id="ano" aria-hidden="true"></div></div>
      <div class="dica" id="dica" role="tooltip" hidden></div>
      <figure class="capa-grande" id="capa-grande" aria-hidden="true"></figure>
      <section class="texto" id="texto" aria-live="polite"></section>
    </div>

    <div class="recap-baixo">
      <button type="button" id="anterior" class="recap-icone" aria-label="Previous">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>
      </button>
      <span id="contador" class="contador" aria-hidden="true"></span>
      <button type="button" id="seguinte" class="recap-icone" aria-label="Next">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>
      </button>
    </div>
    <div class="porta" id="porta" hidden>
      <div class="porta-grade" id="porta-grade" aria-hidden="true"></div>
      <p class="porta-rotulo" id="porta-rotulo"></p>
      <p class="porta-titulo" id="porta-titulo"></p>
      <button type="button" class="porta-botao" id="porta-botao"></button>
      <p class="porta-nota" id="porta-nota"></p>
    </div>
  </main>

  <script src="/js/ludus_img.js"></script>
  <script src="/js/recap_sons.js"></script>
  <script src="/js/recap_page.js"></script>
</body>
</html>'''
