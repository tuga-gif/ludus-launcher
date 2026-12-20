"""O modo TV: um Ludus à parte, para o sofá, o televisor e um comando da PS5.

Só a moldura. Os ecrãs são construídos pelo `js/tv_page.js`, em cima do
`js/tv_dados.js` (o servidor), do `js/tv_foco.js` (andar de um sítio para o
outro) e do `js/tv_comando.js` (ler o comando). Cada cena grande tem o seu
ficheiro: a página de um jogo (`js/tv_jogo.js`), as transferências e obter um
jogo (`js/tv_transferencias.js`), o perfil e os emuladores (`js/tv_paginas.js`),
o comando e o teste dele (`js/tv_teste_comando.js`, com o modelo 3D no
`js/tv_comando3d.js`). O caminho de volta, nas outras páginas, é o
`js/tv_atalho.js`.

O `#tv-lancar` é o que se vê enquanto um jogo abre: a capa dele, depois o
ecrã preto com a marca, e no canto o que o comando vai fazer lá dentro.

O `#tv-arranque` é a entrada: a marca, o aviso e o «carrega para entrar». As
fases estão no `js/tv_page.js` (`arranqueFase`), e só aparecem à primeira vez
que se abre o modo TV em cada sessão.

O `__ludusController` a verdadeiro trava a extensão «Console Controllers»
nesta página: ela move o foco por conta própria, e com as duas a ouvir o mesmo
comando cada toque andava dois passos.
"""

TV_HTML = r'''<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Ludus · TV mode</title>
  <link rel="stylesheet" href="/css/theme.css">
  <link rel="stylesheet" href="/css/tv_page.css">
  <script>window.__ludusController = true; window.__ludusArranque = "__LUDUS_ARRANQUE__";</script>
</head>
<body>

  <div id="tv-fundo" aria-hidden="true">
    <img class="tv-arte" alt="">
    <img class="tv-arte" alt="">
    <div id="tv-veu"></div>
  </div>

  <main id="tv-ecras"></main>
  <footer id="tv-dicas" aria-label="Controls"></footer>

  <div id="tv-centro" role="dialog" aria-modal="true" aria-label="Pages" hidden>
    <div id="tv-centro-cartao" hidden></div>
    <div id="tv-centro-barra" data-grupo="linha" data-lembra></div>
  </div>

  <div id="tv-painel" role="dialog" aria-modal="true" aria-labelledby="tv-painel-titulo" hidden>
    <div id="tv-painel-caixa">
      <h2 id="tv-painel-titulo" translate="no"></h2>
      <p id="tv-painel-texto" translate="no"></p>
      <div id="tv-painel-lista" data-grupo="coluna"></div>
    </div>
  </div>

  <div id="tv-visor" role="dialog" aria-modal="true" aria-label="Images" hidden>
    <img alt=""><span translate="no"></span>
  </div>

  <div id="tv-sessao" role="dialog" aria-modal="true" aria-labelledby="tv-sessao-nome" hidden>
    <div id="tv-sessao-estado" role="status"></div>
    <h1 id="tv-sessao-nome" translate="no"></h1>
    <p id="tv-sessao-tempo" translate="no"></p>
    <div id="tv-sessao-botoes" data-grupo="linha"></div>
  </div>

  <div id="tv-descanso" aria-hidden="true" hidden>
    <img alt="">
    <div id="tv-descanso-legenda"><div class="tv-descanso-cima" translate="no"><img class="tv-descanso-marca" src="/img/logo_ludus.png" alt=""><span>Ludus</span></div><b translate="no"></b><small class="tv-descanso-data"></small><div class="tv-descanso-jogo"><em>From your library</em><span translate="no"></span></div></div>
  </div>

  <div id="tv-arranque" data-fase="logo" hidden>
    <div id="tv-arranque-fundo" aria-hidden="true"><i></i><i></i><i></i></div>
    <div id="tv-arranque-marca"><img src="/img/logo_ludus.png" alt="Ludus"></div>
    <div id="tv-arranque-aviso">
      <div id="tv-arranque-comando" aria-hidden="true">
        <svg viewBox="0 0 200 132" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
          <path class="corpo" pathLength="1" d="M60 18H140C162 18 176 30 182 50L194 94C199 112 188 125 174 125C164 125 157 119 151 109L142 95H58L49 109C43 119 36 125 26 125C12 125 1 112 6 94L18 50C24 30 38 18 60 18Z"/>
        </svg>
      </div>
      <div id="tv-arranque-texto">
        <p id="tv-arranque-sobre">Before you play</p>
        <h2>Best played with a controller</h2>
        <p>For the best experience, use a controller. Any common one works, by USB or Bluetooth.</p>
        <ul id="tv-arranque-familias" translate="no">
          <li data-familia="playstation">PlayStation 5 · DualSense</li>
          <li data-familia="playstation">PlayStation 4 · DualShock 4</li>
          <li data-familia="xbox">Xbox</li>
          <li data-familia="nintendo">Switch Pro</li>
        </ul>
        <p id="tv-arranque-estado" role="status" data-estado="nenhum"><i></i><span>Got a controller? Press any of its buttons.</span></p>
      </div>
    </div>
    <div id="tv-arranque-rodape">
      <p id="tv-arranque-lei">Ludus is only the interface. You add the sources yourself, so you are responsible for what you download and for following the law where you live.</p>
      <p id="tv-arranque-pressione"><span>Press any button or key</span></p>
    </div>
  </div>

  <div id="tv-lancar" data-fase="jogo" role="status" hidden>
    <div id="tv-lancar-jogo"><img alt=""><strong id="tv-lancar-nome" translate="no"></strong></div>
    <div id="tv-lancar-marca">
      <img src="/img/logo_ludus.png" alt="Ludus">
      <p>Loading the game</p>
    </div>
  </div>

  <div id="tv-aviso" role="status" hidden></div>

  <script src="/js/ludus_img.js"></script>
  <script src="/js/tv_comando.js"></script>
  <script src="/js/tv_foco.js"></script>
  <script src="/js/tv_dados.js"></script>
  <script src="/js/emulador_instalar.js"></script>
  <script src="/js/tv_page.js"></script>
  <script src="/js/tv_jogo.js"></script>
  <script src="/js/tv_transferencias.js"></script>
  <script src="/js/tv_paginas.js"></script>
  <script src="/js/tv_gta6.js"></script>
  <script src="/js/tv_comunidade.js"></script>
  <script src="/js/tv_gamebase.js"></script>
  <script src="/js/tv_comando3d.js"></script>
  <script src="/js/tv_teste_comando.js"></script>
</body>
</html>
'''
