




CONQUISTAS_HTML = r"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>Ludus · Achievements</title>
<link rel="stylesheet" href="/css/theme.css">
<link rel="stylesheet" href="/css/conquistas_page.css">
<link rel="stylesheet" href="/css/store-ui.css">
</head>
<body>
<div id="amb"></div>

<div id="root">
  <header id="topbar">
    <div id="brand" onclick="go('/inicio')" style="color:var(--sl-fg)">Ludus</div>
    <div class="tb-sep"></div>
    <div id="tb-label">Achievements</div>
  </header>

  <div id="main">
    <section class="ach-overview" aria-labelledby="ach-title">
      <div class="ach-overview-copy">
        <h1 id="ach-title">Achievements</h1>
        <p>Track your progress across games.</p>
      </div>
    <div id="tb-stats" aria-label="Achievement statistics">
      <div class="tb-stat"><div class="tb-stat-val" id="stat-total-ach">—</div><div class="tb-stat-lbl">Unlocked</div></div>
      <div class="tb-sep"></div>
      <div class="tb-stat"><div class="tb-stat-val" id="stat-total-games">—</div><div class="tb-stat-lbl">Games</div></div>
      <div class="tb-sep"></div>
      <div class="tb-stat"><div class="tb-stat-val" id="stat-perfect">—</div><div class="tb-stat-lbl">Perfect</div></div>
    </div>
    </section>

    <!-- A vitrina.
         O que faz um trof&eacute;u valer alguma coisa &eacute; saber que quase
         ningu&eacute;m o tem, e a p&aacute;gina j&aacute; tem esse n&uacute;mero
         de cada conquista. Aqui p&otilde;e-se o melhor que a pessoa tem, de
         todos os jogos juntos, em vez de o deixar enterrado a tr&ecirc;s
         cliques de dist&acirc;ncia.

         Come&ccedil;a escondida: sem raridade conhecida n&atilde;o h&aacute;
         vitrina, e uma faixa vazia no topo &eacute; pior do que nenhuma. -->
    <section id="vitrina" hidden>
      <div id="vitrina-topo">
        <div class="section-eyebrow">Rarest trophies</div>
        <div id="vitrina-nota"></div>
      </div>
      <div id="vitrina-fila"></div>
    </section>

    <div id="filter-bar">
      <div class="section-header" style="flex:none;margin-bottom:0;margin-right:8px;">
        <div class="section-eyebrow">Library</div>
      </div>
      <input id="search-box" type="search" aria-label="Search for a game" placeholder="Search for a game…" oninput="filterGames()">
      <button class="sort-btn active" id="sort-pct" onclick="setSort('pct')">Progress</button>
      <button class="sort-btn" id="sort-recent" onclick="setSort('recent')">Recent</button>
      <button class="sort-btn" id="sort-az" onclick="setSort('az')">A-Z</button>

      <!-- Os jogos escondidos.
           O bot&atilde;o s&oacute; aparece quando h&aacute; algum: um
           "0 hidden" permanente &eacute; um bot&atilde;o que nunca faz nada. -->
      <div id="ocultos-caixa">
        <button id="ocultos-btn" hidden onclick="toggleOcultos()" aria-expanded="false">
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M3 3l14 14"/><path d="M8.2 4.3A7.6 7.6 0 0 1 10 4.2c4 0 6.7 3.4 6.7 5.8 0 .8-.3 1.7-.9 2.6"/><path d="M13.6 13.9a7.4 7.4 0 0 1-3.6.9c-4 0-6.7-3.4-6.7-5.8 0-1.3.8-2.9 2.2-4.1"/></svg>
          <span id="ocultos-conta">0</span> hidden
        </button>
        <div id="ocultos-painel" hidden>
          <div id="ocultos-painel-topo">
            <span>Hidden games</span>
            <button id="ocultos-tudo" onclick="mostrarTodos()">Show all</button>
          </div>
          <div id="ocultos-lista"></div>
        </div>
      </div>
    </div>

    <div id="loading"><div class="spin"></div><div id="loading-txt">Loading achievements…</div></div>
    <div id="empty"><div id="empty-title">No achievements</div>
      <div id="empty-sub">Play a game and they show up here<br>as soon as you unlock one.</div></div>
    <div id="games-grid"></div>
  </div>

  <footer id="statusbar">
    <div id="status-txt"><span id="status-dot"></span>Watcher ativo</div>
    <div id="status-emu"></div>
  </footer>
</div>

<div id="detail-panel">
  <div id="dp-topbar">
    <button id="dp-close" onclick="closeDetail()" aria-label="Close" title="Close">✕</button>
    <div id="dp-game-name">—</div>
    <div id="dp-prog-summary">
      <div id="dp-prog-text">
        <div id="dp-prog-txt">0 / 0</div>
        <div id="dp-prog-label">Achievements</div>
      </div>
      <div id="dp-prog-ring"><div id="dp-prog-ring-inner"><span id="dp-prog-pct">0%</span></div></div>
    </div>
  </div>
  <div id="dp-filter">
    <button class="dp-filter-btn active" onclick="setDpFilter('all',this)">All</button>
    <button class="dp-filter-btn" onclick="setDpFilter('unlocked',this)">Desbloqueadas</button>
    <button class="dp-filter-btn" onclick="setDpFilter('locked',this)">Por Desbloquear</button>
  </div>
  <div id="dp-list"></div>
</div>

<div id="notif-container"></div>
<div id="fo"></div>

<script src="/js/conquistas_page.js" defer></script>
</body>
</html>"""
