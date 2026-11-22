

GAMEBASE_GAMES_HTML = r'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Ludus · GameBase</title>

<script src="/js/ludus_img.js" defer></script>
<script src="/js/pesquisa_steam.js" defer></script>
<script src="/js/gamebase_store.js" defer></script>
<script src="/js/loja_filas.js" defer></script>

<link rel="preconnect" href="https://raw.githubusercontent.com" crossorigin>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet" media="print" onload="this.media='all'">

<link rel="stylesheet" href="/css/theme.css">
<link rel="stylesheet" href="/css/catalogue_page.css">
<link rel="stylesheet" href="/css/loja_store.css">
<link rel="stylesheet" href="/css/gamebase_store.css"><link rel="stylesheet" href="/css/consola.css">
</head>
<body class="ls-root">

<!-- TOPBAR -->
<div class="ls-topbar">
  <div class="ls-brand" onclick="goHome()">
    <img class="ls-brand-logo" src="/img/logo_ludus.png" alt="Ludus" onerror="this.outerHTML='<div class=&quot;ls-brand-mark&quot;>L</div>'">
    <span class="ls-brand-name">Ludus<span>GameBase</span></span>
  </div>
  <div class="ls-nav">
    <div class="ls-navpill" onclick="window.location.href='/catalogue'">Store</div>
    <div class="ls-navpill active">GameBase</div>
    <div class="ls-navpill" onclick="window.location.href='/biblioteca'">Library</div>
    <div class="ls-navpill" onclick="window.location.href='/downloads'">Download</div>
  </div>
  <div class="ls-topbar-spacer"></div>
  <div class="ls-search">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><path d="m21 21-4.3-4.3"></path></svg>
    <input id="ls-search-input" type="text" placeholder="Search GameBase..." autocomplete="off"
           oninput="onSearch(this.value)">
  </div>
</div>

<!-- PAGE -->
<div class="ls-page" id="ls-page">

  <div class="ls-jumpbar" id="ls-jumpbar">
    <button class="ls-jump" onclick="jumpTo('top')">Highlights</button>
    <button class="ls-jump" onclick="jumpTo('rs-consoles')">Consoles</button>
    <button class="ls-jump" onclick="jumpTo('rs-shelves')">By console</button>
    <button class="ls-jump" onclick="jumpTo('rs-grid-anchor')">All games</button>
  </div>

  <!-- HERO -->
  <div class="ls-hero" id="rs-hero" onclick="heroAction()">
    <div class="ls-hero-bg" id="rs-hero-bg"></div>
    <div class="ls-hero-shade"></div>
    <!-- As capas do GameBase são em retrato e pequenas: esticadas a toda a
         largura ficavam pixelizadas. O fundo é a capa desfocada e a capa em si
         fica à direita, nítida, com as dos jogos seguintes por trás. -->
    <div class="rs-hero-pilha" id="rs-hero-pilha" aria-hidden="true"></div>
    <div class="ls-hero-tag">GameBase</div>
    <div class="ls-hero-body">
      <div class="ls-chip-row" id="rs-hero-chips" translate="no"></div>
      <div class="ls-hero-title" id="rs-hero-title" translate="no">Loading…</div>
      <div class="ls-hero-tagline" id="rs-hero-tagline" translate="no">Clássicos de 11 consolas, prontos a jogar no Ludus.</div>
      <div class="ls-hero-btns">
        <button class="ls-btn-primary" translate="no" onclick="event.stopPropagation();heroAction()">Ver o jogo</button>
        <button class="ls-btn-ghost" onclick="event.stopPropagation();jumpTo('rs-grid-anchor')">Browse catalogue</button>
      </div>
    </div>
    <div class="ls-hero-dots" id="rs-hero-dots"></div>
    <div class="ls-hero-nav prev" onclick="event.stopPropagation();heroPrev()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m15 18-6-6 6-6"></path></svg></div>
    <div class="ls-hero-nav next" onclick="event.stopPropagation();heroNext()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m9 18 6-6-6-6"></path></svg></div>
  </div>

  <!-- DESTAQUES -->
  <div class="ls-section" id="rs-feat-section">
    <div class="ls-sec-head">
      <div class="ls-sec-title">Essential classics</div>
      <div class="ls-spacer"></div>
      <div class="ls-tabs" id="rs-feat-tabs"></div>
    </div>
    <div class="ls-row-shell">
      <button type="button" class="ls-row-nav" data-row-direction="-1" aria-label="Scroll left" aria-controls="rs-feat-row" disabled><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button>
      <div class="ls-row" id="rs-feat-row"></div>
      <button type="button" class="ls-row-nav" data-row-direction="1" aria-label="Scroll right" aria-controls="rs-feat-row" disabled><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button>
    </div>
  </div>

  <!-- CONSOLAS -->
  <div class="ls-section" id="rs-consoles">
    <div class="ls-sec-title">Pick a console</div>
    <div class="rs-tilegrid" id="rs-tiles"></div>
  </div>

  <!-- PRATELEIRAS POR CONSOLA -->
  <div id="rs-shelves"></div>

  <!-- GRELHA -->
  <div class="ls-section" id="rs-grid-anchor">
    <div class="ls-sec-head">
      <div class="ls-sec-title" id="rs-grid-title">All games</div>
      <span class="rs-count"><span id="rs-grid-count">0</span> resultados</span>
      <div class="ls-spacer"></div>
      <div class="ls-tabs" id="rs-plat-tabs"></div>
    </div>
    <div class="ls-tabs rs-tabs-wrap" id="rs-genre-tabs"></div>
    <div class="rs-grid" id="rs-grid"></div>
    <div class="rs-empty ls-hidden" id="rs-grid-empty">
      <div class="rs-empty-title">No games found</div>
      <div class="rs-empty-sub">Try another search or pick a different console.</div>
    </div>
    <div id="rs-more-wrap"></div>
  </div>

  <div class="rs-foot" id="rs-foot">GameBase · Libretro catalogue · downloads via aria2c</div>
</div>

<!-- MODAL DE DOWNLOAD -->
<div class="rs-modal" id="rs-modal" onclick="if(event.target===this)closeRomModal()">
  <div class="rs-modal-card">
    <div class="rs-modal-head">
      <div class="rs-modal-cover" id="rs-modal-cover"></div>
      <div class="rs-modal-headinfo">
        <div class="rs-modal-plat" id="rs-modal-plat"></div>
        <div class="rs-modal-title" id="rs-modal-title"></div>
        <div class="rs-modal-genres" id="rs-modal-genres"></div>
      </div>
      <button class="rs-modal-x" onclick="closeRomModal()" title="Close">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    </div>
    <div class="rs-modal-body">
      <div class="rs-field">
        <div class="rs-field-lbl">Save to</div>
        <div class="rs-field-row">
          <input class="rs-input" id="rs-savedir" readonly>
          <button class="rs-btn ghost" onclick="chooseSaveDir()">Mudar</button>
        </div>
      </div>
      <div class="rs-field">
        <div class="rs-field-lbl">Connection</div>
        <div class="rs-speed">
          <button class="rs-speed-opt active" data-speed="fast" onclick="pickSpeed('fast',this)">
            <span class="rs-speed-name">Fast</span>
            <span class="rs-speed-desc">Direct link, no waiting</span>
          </button>
          <button class="rs-speed-opt" data-speed="slow" onclick="pickSpeed('slow',this)">
            <span class="rs-speed-name">Alternative</span>
            <span class="rs-speed-desc">Use this if the fast one fails</span>
          </button>
        </div>
      </div>
      <div class="rs-status" id="rs-status"></div>
      <div class="rs-prog" id="rs-prog">
        <div class="rs-prog-top"><span id="rs-prog-phase">A preparar…</span><span id="rs-prog-pct">0%</span></div>
        <div class="rs-prog-track"><div id="rs-prog-fill"></div></div>
        <div class="rs-prog-bot"><span id="rs-prog-meta">—</span></div>
      </div>
    </div>
    <div class="rs-modal-foot">
      <button class="rs-btn ghost" onclick="closeRomModal()">Close</button>
      <button class="rs-btn ghost" onclick="openRomDetails()" title="Open the full page">Details</button>
      <button class="rs-btn primary" id="rs-go" onclick="startRomDownload()">Download</button>
    </div>
  </div>
</div>

<div id="fo"></div>
</body>
</html>'''
