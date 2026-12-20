CATALOGUE_HTML = r'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>LudusStore</title>

<script src="/js/ludus_img.js" defer></script>
<script src="/js/hls.light.min.js" defer></script>
<script src="/js/store_featured.js" defer></script>
<script src="/js/pesquisa_steam.js" defer></script>
<script src="/js/localizar_jogo.js" defer></script>
<script src="/js/catalogue_page.js" defer></script>
<script src="/js/loja_filas.js" defer></script>
<script src="/js/loja_viva.js" defer></script>

<link rel="preconnect" href="https://cdn.cloudflare.steamstatic.com" crossorigin>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet" media="print" onload="this.media='all'">

<link rel="stylesheet" href="/css/theme.css">
<link rel="stylesheet" href="/css/catalogue_page.css">
<link rel="stylesheet" href="/css/localizar_jogo.css">
<link rel="stylesheet" href="/css/loja_store.css"><link rel="stylesheet" href="/css/loja_viva.css"><link rel="stylesheet" href="/css/gta6_page.css"><link rel="stylesheet" href="/css/consola.css">
</head>
<body class="ls-root">

<!-- TOPBAR -->
<div class="ls-topbar">
  <div class="ls-brand" onclick="goHome()">
    <img class="ls-brand-logo" src="/img/logo_ludus.png" alt="Ludus" onerror="this.outerHTML='<div class=&quot;ls-brand-mark&quot;>L</div>'">
    <span class="ls-brand-name">Ludus<span>Store</span></span>
  </div>
  <div class="ls-topbar-spacer"></div>
  <div class="ls-search">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><path d="m21 21-4.3-4.3"></path></svg>
    <input id="ls-search-input" type="text" placeholder="Search the whole store..." autocomplete="off"
           oninput="onSearch(this.value)">
  </div>
</div>

<!-- PAGE -->
<div class="ls-page" id="ls-page">

  <div class="ls-jumpbar" id="ls-jumpbar">
    <button class="ls-jump" data-alvo="ls-main-hero" onclick="jumpTo('top')">Highlights</button>
    <button class="ls-jump" data-alvo="ls-tempo-section" onclick="jumpTo('ls-tempo-section')">How long do you have?</button>
    <button class="ls-jump" data-alvo="ls-free-section" onclick="jumpTo('ls-free-section')">Free to play</button>
    <button class="ls-jump" data-alvo="ls-new-section" onclick="jumpTo('ls-new-section')">New releases</button>
    <button class="ls-jump" data-alvo="ls-cat-section" onclick="jumpTo('ls-cat-section')">Categories</button>
    <button class="ls-jump" data-alvo="ls-light-section" onclick="jumpTo('ls-light-section')">Award-winning indies</button>
    <button class="ls-jump" data-alvo="ls-grid-anchor" onclick="jumpTo('ls-grid-anchor')">All games</button>
  </div>

  <!-- HERO -->
  <div class="ls-hero" id="ls-main-hero" onclick="mainHeroAction('detail')">
    <div class="ls-hero-bg" id="ls-main-hero-bg"></div>
    <div class="ls-hero-shade"></div>
    <div class="ls-hero-tag">Featured</div>
    <button class="ls-hero-nav" id="ls-pause" type="button" aria-label="Pause slideshow" aria-pressed="false">Ⅱ</button>
    <div class="ls-hero-body">
      <div class="ls-chip-row" id="ls-main-hero-chips"></div>
      <div class="ls-hero-title" id="ls-main-hero-title">Loading…</div>
      <div class="ls-hero-tagline" id="ls-main-hero-tagline"></div>
      <div class="ls-hero-btns">
        <button class="ls-btn-primary" onclick="event.stopPropagation();mainHeroAction('download')">Download now</button>
        <button class="ls-btn-ghost" onclick="event.stopPropagation();mainHeroAction('detail')">View details</button>
      </div>
    </div>
    <div class="ls-hero-dots" id="ls-main-hero-dots" onclick="event.stopPropagation()"></div>
    <button class="ls-hero-nav prev" aria-label="Previous featured" onclick="event.stopPropagation();mainHeroPrev()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m15 18-6-6 6-6"></path></svg></button>
    <button class="ls-hero-nav next" aria-label="Next featured" onclick="event.stopPropagation();mainHeroNext()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m9 18 6-6-6-6"></path></svg></button>
  </div>

  <!-- RECOMMENDED AND FEATURED (Steam style) -->
  <section class="ls-featured" id="ls-featured-section" aria-label="Recommended and featured">
    <div class="ls-sec-head"><h2 class="ls-sec-title">Recommended and featured</h2></div>
    <div class="ls-steam-carousel-wrap">
      <!-- Previous game (left side with low opacity) -->
      <div class="ls-steam-side-peek left" id="ls-rec-side-prev" onclick="recPrev()" title="Previous game">
        <div class="ls-steam-side-bg" id="ls-rec-side-prev-bg"></div>
        <div class="ls-steam-side-shade"></div>
        <div class="ls-steam-side-info" id="ls-rec-side-prev-info"></div>
        <button class="ls-steam-nav prev" aria-label="Previous game" onclick="event.stopPropagation();recPrev()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8"><path d="m15 18-6-6 6-6"></path></svg></button>
      </div>

      <!-- Active game in center -->
      <div class="ls-hero ls-steam-feature" id="ls-hero">
        <button class="ls-feature-media" id="ls-feature-media" onclick="StoreFeatured.togglePreview()" aria-label="Reproduzir trailer" aria-pressed="false">
          <div class="ls-hero-bg" id="ls-hero-bg"></div>
          <video id="ls-hero-video" muted playsinline loop preload="none" aria-hidden="true"></video>
          <span class="ls-media-label">TRAILER &amp; CAPTURAS</span>
          <span class="ls-preview-play" aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></span>
          <span class="ls-preview-hint" id="ls-preview-hint">Loading preview…</span>
        </button>
        <div class="ls-hero-body">
          <div class="ls-feature-eyebrow">A tua próxima descoberta</div>
          <div class="ls-chip-row" id="ls-hero-chips"></div>
          <div class="ls-hero-title" id="ls-hero-title">Loading…</div>
          <div class="ls-hero-tagline" id="ls-hero-tagline"></div>
          <div class="ls-hero-screenshots" id="ls-hero-screenshots"></div>
          <div class="ls-hero-btns">
            <button class="ls-btn-primary" onclick="event.stopPropagation();recAction('download')">Download now</button>
            <button class="ls-btn-ghost" onclick="event.stopPropagation();recAction('detail')">View details</button>
          </div>
        </div>
      </div>

      <!-- Next game (right side with low opacity) -->
      <div class="ls-steam-side-peek right" id="ls-rec-side-next" onclick="recNext()" title="Next game">
        <div class="ls-steam-side-bg" id="ls-rec-side-next-bg"></div>
        <div class="ls-steam-side-shade"></div>
        <div class="ls-steam-side-info" id="ls-rec-side-next-info"></div>
        <button class="ls-steam-nav next" aria-label="Next game" onclick="event.stopPropagation();recNext()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8"><path d="m9 18 6-6-6-6"></path></svg></button>
      </div>
    </div>
    <div class="ls-feature-dots" id="ls-hero-dots"></div>
  </section>

  <!-- VISTOS HÁ POUCO -->
  <div class="ls-section" id="ls-vistos-section" hidden>
    <div class="ls-sec-head">
      <div class="ls-sec-title">Recently viewed</div>
      <div class="ls-spacer"></div>
      <button type="button" class="ls-vistos-limpar" id="ls-vistos-limpar">Clear list</button>
    </div>
    <div class="ls-row-shell">
      <button type="button" class="ls-row-nav" data-row-direction="-1" aria-label="Scroll left" aria-controls="ls-vistos-row" disabled><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button>
      <div class="ls-row" id="ls-vistos-row"></div>
      <button type="button" class="ls-row-nav" data-row-direction="1" aria-label="Scroll right" aria-controls="ls-vistos-row" disabled><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button>
    </div>
  </div>

  <!-- GAMEBASE -->
  <a class="ls-gamebase-banner" id="ls-gamebase-banner" href="/gamebase" lang="pt" aria-labelledby="ls-gamebase-title" aria-describedby="ls-gamebase-description">
    <span class="ls-gamebase-copy">
      <strong id="ls-gamebase-title">Explora o catálogo GameBase</strong>
      <span id="ls-gamebase-description">Redescobre os clássicos e encontra o teu próximo jogo de consola.</span>
    </span>
    <span class="ls-gamebase-art" aria-hidden="true">
      <span class="ls-gamebase-cover ls-gamebase-cover-mario">Super Mario 64</span>
      <span class="ls-gamebase-cover ls-gamebase-cover-zelda">The Legend of Zelda</span>
      <span class="ls-gamebase-cover ls-gamebase-cover-kart">Mario Kart 64</span>
    </span>
    <svg class="ls-gamebase-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 12h16m-6-6 6 6-6 6"/></svg>
  </a>

  <!-- EM DESTAQUE -->
  <div class="ls-section" id="ls-feat-section">
    <div class="ls-sec-head">
      <div class="ls-sec-title">Featured</div>
      <div class="ls-spacer"></div>
      <div class="ls-tabs" id="ls-feat-tabs"></div>
    </div>
    <div class="ls-row-shell">
      <button type="button" class="ls-row-nav" data-row-direction="-1" aria-label="Scroll left" aria-controls="ls-feat-row" disabled><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button>
      <div class="ls-row" id="ls-feat-row"></div>
      <button type="button" class="ls-row-nav" data-row-direction="1" aria-label="Scroll right" aria-controls="ls-feat-row" disabled><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button>
    </div>
  </div>

  <!-- QUANTO TEMPO TENS -->
  <div class="ls-section" id="ls-tempo-section">
    <div class="ls-tempo-cabeca">
      <div class="ls-sec-title">How long do you have?</div>
      <p class="ls-tempo-frase" id="ls-tempo-frase" aria-live="polite"></p>
    </div>
    <div class="ls-tabs" id="ls-tempo-tabs"></div>
    <div class="ls-row-shell">
      <button type="button" class="ls-row-nav" data-row-direction="-1" aria-label="Scroll left" aria-controls="ls-tempo-row" disabled><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button>
      <div class="ls-row" id="ls-tempo-row"></div>
      <button type="button" class="ls-row-nav" data-row-direction="1" aria-label="Scroll right" aria-controls="ls-tempo-row" disabled><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button>
    </div>
  </div>

  <div class="ls-section" id="ls-free-section">
    <div class="ls-sec-head"><div class="ls-sec-title">Free to play</div></div>
    <div class="ls-row-shell">
      <button type="button" class="ls-row-nav" data-row-direction="-1" aria-label="Scroll left" aria-controls="ls-free-row" disabled><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button>
      <div class="ls-row" id="ls-free-row"></div>
      <button type="button" class="ls-row-nav" data-row-direction="1" aria-label="Scroll right" aria-controls="ls-free-row" disabled><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button>
    </div>
  </div>

  <!-- GTA VI: não está no catálogo, tem página própria (gta6_page.py) -->
  <a class="ls-gta6-banner" id="ls-gta6-banner" href="/gta-vi" aria-label="Grand Theft Auto VI">
    <img src="/img/gta6_destaque.jpg" alt="" loading="lazy">
    <span class="ls-gta6-copia">
      <span class="g6-banner-titulo" translate="no"><small>Grand Theft Auto</small><strong>VI</strong></span>
      <span class="ls-gta6-linha">Out on PS5 and Xbox Series X|S. Not on PC yet.</span>
    </span>
    <svg class="ls-gta6-seta" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 12h16m-6-6 6 6-6 6"/></svg>
  </a>

  <!-- EM FOCO -->
  <div class="ls-section" id="ls-showcase-section">
    <div class="ls-sec-head"><div class="ls-sec-title">Spotlight</div></div>
    <div class="ls-showcase" id="ls-showcase"></div>
  </div>

  <!-- NOVOS LANCAMENTOS -->
  <div class="ls-section" id="ls-new-section">
    <div class="ls-sec-head">
      <div class="ls-sec-title">New releases</div>
    </div>
    <div class="ls-row-shell">
      <button type="button" class="ls-row-nav" data-row-direction="-1" aria-label="Scroll left" aria-controls="ls-new-row" disabled><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button>
      <div class="ls-row" id="ls-new-row"></div>
      <button type="button" class="ls-row-nav" data-row-direction="1" aria-label="Scroll right" aria-controls="ls-new-row" disabled><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button>
    </div>
  </div>

  <!-- PALCO: quatro jogos que passam enquanto se desce (js/loja_viva.js) -->
  <section class="ls-palco" id="ls-palco" aria-label="Worth getting to know" hidden><div class="palco-ecra"></div></section>

  <!-- CATEGORIAS -->
  <div class="ls-section" id="ls-cat-section">
    <div class="ls-sec-head"><div class="ls-sec-title">Browse by category</div></div>
    <div class="ls-tilegrid" id="ls-tiles"></div>
  </div>

  <!-- FONTES LEVES -->
  <div class="ls-section" id="ls-light-section">
    <div class="ls-sec-head">
      <div class="ls-sec-title">Award-winning indies</div>
    </div>
    <div class="ls-row-shell">
      <button type="button" class="ls-row-nav" data-row-direction="-1" aria-label="Scroll left" aria-controls="ls-light-row" disabled><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button>
      <div class="ls-row" id="ls-light-row"></div>
      <button type="button" class="ls-row-nav" data-row-direction="1" aria-label="Scroll right" aria-controls="ls-light-row" disabled><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button>
    </div>
  </div>

  <!-- RETRO -->
  <div class="ls-section" id="ls-retro-section">
    <div class="ls-sec-head"><div class="ls-sec-title">Classics &amp; retro</div></div>
    <div class="ls-row-shell">
      <button type="button" class="ls-row-nav" data-row-direction="-1" aria-label="Scroll left" aria-controls="ls-retro-row" disabled><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button>
      <div class="ls-row" id="ls-retro-row"></div>
      <button type="button" class="ls-row-nav" data-row-direction="1" aria-label="Scroll right" aria-controls="ls-retro-row" disabled><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button>
    </div>
  </div>

  <!-- DISCOVER -->
  <div class="ls-section" id="ls-discover-section">
    <div class="ls-sec-head"><div class="ls-sec-title">Discover something new</div></div>
    <div class="ls-discover" id="ls-discover"></div>
  </div>

  <!-- TODOS OS JOGOS -->
  <div class="ls-section" id="ls-grid-anchor" style="scroll-margin-top:70px">
    <div class="ls-sec-head">
      <div class="ls-sec-title">All games</div>
      <span class="ls-sec-note"><span id="ls-grid-count">0</span> results</span>
    </div>
    <div class="ls-tabs" id="ls-grid-tabs"></div>
    <div class="ls-grid" id="ls-grid"></div>
    <div class="ls-grid-fim" id="ls-grid-fim"><button type="button" class="ls-btn-ghost" id="ls-grid-mais" onclick="mostrarMaisJogos()" hidden>Show more games</button></div>
    <div class="ls-empty ls-hidden" id="ls-grid-empty">
      <div class="ls-empty-title">Nothing found</div>
      <div class="ls-empty-sub">Try another search or category.</div>
    </div>
  </div>

</div>

<!-- STATUSBAR -->
<div class="ls-statusbar">
  <span class="ls-status-txt">Ludus Store · <span id="ls-status-total">0</span> games available</span>
  <div class="ls-spacer"></div>
  <span class="ls-status-online" id="status-txt">servers online</span>
  <span class="ls-status-dot"></span>
  <span id="status-results" style="display:none"></span>
</div>


<div id="lightbox" onclick="closeLightbox()">
  <img id="lightbox-img" src="" alt="">
</div>

<!-- elementos legados escondidos (compat. com o motor) -->
<div style="display:none">
  <input id="dl-dir-input" type="text">
  <span id="tb-stats"></span>
  <div id="page-downloads"></div>
  <div id="dl-list"></div>
  <div id="dl-empty"></div>
  <span id="dl-nav-badge"></span>
  <div id="aria2-warning"></div>
</div>

</body>
</html>'''
