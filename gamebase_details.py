# -*- coding: utf-8 -*-
"""A página de um jogo do GameBase.

Desenho da Loja: um destaque com a capa e as cores dela por trás, o resumo do
jogo e uma ficha (ano, produtora, editora, géneros, modos, onde abre). O botão
principal muda conforme o jogo já está ou não na biblioteca: «Adicionar à
biblioteca» descarrega-o para a pasta do GameBase, que é a pasta que a página
do emulador lê, e a partir daí passa a «Jogar».

A ficha vem de `/api/gamebase/ficha` (ver `gamebase_ficha.py`). O jogo chega
pelo parâmetro `game` do endereço, como o catálogo sempre o mandou.
"""

GAMEBASE_DETAILS_HTML = r'''<!DOCTYPE html>
<html lang="pt">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>Ludus · GameBase</title>
<link rel="stylesheet" href="/css/theme.css">
<link rel="stylesheet" href="/css/gamebase_detalhes.css">
</head>
<body>
<!-- Só os nomes e as descrições levam translate="no" (como na página do emulador). -->
<div id="gd-root">
  <header id="gd-top">
    <button id="gd-marca" type="button">Ludus</button>
    <button id="gd-rotulo" type="button">GameBase</button>
  </header>

  <main id="gd-corpo">
    <section id="gd-heroi">
      <div id="gd-fundo" aria-hidden="true"></div>
      <div id="gd-sombra" aria-hidden="true"></div>
      <div id="gd-destaque">
        <div id="gd-capa"><span class="gd-capa-vazia"><span id="gd-capa-consola"></span><span id="gd-capa-nome" translate="no"></span></span></div>
        <div id="gd-info">
          <div id="gd-etiquetas"></div>
          <h1 id="gd-titulo">A carregar…</h1>
          <div id="gd-meta"></div>
          <div id="gd-accoes"></div>
          <div id="gd-estado" role="status" aria-live="polite">
            <div id="gd-estado-txt"></div>
            <div id="gd-barra" hidden><div id="gd-barra-fill"></div></div>
          </div>
        </div>
      </div>
    </section>

    <div id="gd-conteudo">
      <section class="gd-seccao" id="gd-sobre">
        <h2 class="gd-sec-titulo">Sobre o jogo</h2>
        <div id="gd-resumo"><span class="gd-esqueleto"></span><span class="gd-esqueleto"></span><span class="gd-esqueleto curto"></span></div>
        <button class="gd-ligacao" type="button" id="gd-wikipedia" hidden>Ler mais na Wikipedia</button>
      </section>

      <aside class="gd-seccao" id="gd-ficha-caixa">
        <h2 class="gd-sec-titulo">Informação</h2>
        <dl id="gd-ficha"></dl>
      </aside>
    </div>

    <section class="gd-seccao" id="gd-opcoes-caixa">
      <details id="gd-opcoes">
        <summary>Opções de download</summary>
        <div class="gd-opcao">
          <span class="gd-opcao-nome">Servidor</span>
          <div class="gd-pilulas" role="radiogroup" aria-label="Servidor">
            <button type="button" class="gd-pilula activa" data-speed="fast" role="radio" aria-checked="true">Romspedia</button>
            <button type="button" class="gd-pilula" data-speed="slow" role="radio" aria-checked="false">Espelho</button>
          </div>
        </div>
        <div class="gd-opcao">
          <span class="gd-opcao-nome">Pasta</span>
          <span id="gd-pasta" translate="no">—</span>
          <button class="gd-botao pequeno" type="button" id="gd-mudar-pasta">Mudar</button>
        </div>
        <p class="gd-opcao-nota">Os jogos ficam na pasta do GameBase, numa subpasta por consola. É essa pasta que a biblioteca e o emulador do Ludus leem.</p>
      </details>
    </section>
  </main>
</div>

<div id="gd-dialogo" hidden>
  <div id="gd-cartao" role="dialog" aria-modal="true" aria-labelledby="gd-dialogo-titulo">
    <h2 id="gd-dialogo-titulo"></h2>
    <p id="gd-dialogo-texto"></p>
    <p id="gd-dialogo-erro" hidden></p>
    <div id="gd-dialogo-botoes"></div>
  </div>
</div>

<div id="fo"></div>
<script src="/js/emulador_instalar.js" defer></script>
<script src="/js/gamebase_detalhes.js" defer></script>
</body>
</html>'''
