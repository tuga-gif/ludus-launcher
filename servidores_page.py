# -*- coding: utf-8 -*-
"""Página HTML das correções Online-Fix."""

HTML = """<!DOCTYPE html>
<html lang="pt">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Ludus · Correções</title>
    <link rel="stylesheet" href="/css/theme.css">
    <link rel="stylesheet" href="/css/servidores_page.css"><link rel="stylesheet" href="/css/consola.css">
</head>
<body>
    <main class="srv-pagina">
        <header class="cabecalho">
            <span class="eyebrow">Multiplayer</span>
            <h1>Correções <span class="srv-badge-teste">Em testes</span></h1>
            <p class="subtitulo">Aplica e gere correções multiplayer diretamente na pasta dos teus jogos instalados.</p>
            <p class="srv-aviso-teste">Este sistema está em fase de testes: podem ocorrer instabilidades ou comportamentos inesperados.</p>
        </header>

        <div class="srv-container">
            <aside class="srv-lista-container">
                <h2 class="srv-rotulo">Todos os jogos</h2>
                <label class="srv-pesquisa-label">Pesquisar jogos <input id="srv-pesquisa" type="search" placeholder="Nome do jogo" /></label>
                <p id="srv-contagem" role="status">A carregar catálogo…</p>
                <div id="lista" class="srv-lista"></div>
                <nav class="srv-paginacao" aria-label="Páginas de jogos"><button id="srv-anterior" class="sl-btn" disabled>Anterior</button><button id="srv-seguinte" class="sl-btn" disabled>Seguinte</button></nav>
            </aside>

            <section id="painel" class="srv-painel" hidden>
                <header class="srv-heroi">
                    <div class="srv-heroi-fundo" aria-hidden="true">
                        <span id="p-inicial" class="srv-heroi-inicial"></span>
                        <img id="p-capa" class="srv-heroi-capa" alt="">
                    </div>
                    <div class="srv-heroi-conteudo">
                        <div class="srv-heroi-info">
                            <h2 id="p-nome"></h2>
                            <div class="srv-heroi-linha">
                                <span id="p-fase" class="srv-fase"></span>
                                <span id="p-tamanho" class="srv-tamanho"></span>
                            </div>
                        </div>
                        <div class="srv-painel-controlo">
                            <button id="bt-principal" class="sl-btn lg primary" type="button"></button>
                        </div>
                    </div>
                </header>

                <div id="progresso" class="srv-progresso" hidden>
                    <div class="srv-progresso-barra indefinida">
                        <div id="progresso-cheio" class="srv-progresso-cheio"></div>
                    </div>
                    <p id="progresso-texto" class="srv-progresso-texto"></p>
                </div>

                <div id="p-erro" class="srv-erro" role="alert" hidden></div>

            </section>
        </div>
    </main>

    <script src="/js/ludus_img.js"></script>
    <script src="/js/servidores_page.js"></script>
</body>
</html>
"""
