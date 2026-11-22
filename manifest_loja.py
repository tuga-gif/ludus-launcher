










MANIFEST_LOJA_HTML = r'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Ludus - Steam Forge</title>

<script src="/js/manifest_loja.js" defer></script>

<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&display=swap" rel="stylesheet" media="print" onload="this.media='all'">

<link rel="stylesheet" href="/css/theme.css">
<link rel="stylesheet" href="/css/manifest_loja.css">
</head>
<body>

<div id="topbar">
  <div id="tb-brand" onclick="goHome()" style="color:var(--sl-fg)">Ludus</div>
  <div id="tb-spacer"></div>
  <div id="quota-chip" title="Downloads available today" style="display:flex;">
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="opacity:.8"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
    <div id="quota-chip-body">
      <div id="quota-chip-top">
        <span id="quota-label">— / —</span>
        <span id="quota-plan"></span>
      </div>
      <div id="quota-track"><div id="quota-bar-fill"></div></div>
    </div>
  </div>
  <span id="tb-stats">—</span>
  <div class="tb-search-wrap">
    <svg class="tb-search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
    </svg>
    <input id="tb-search" type="text" placeholder="Search for a game…" autocomplete="off" oninput="syncSearch(this.value)">
  </div>
</div>

<div id="page">

  <div class="section" id="hero-section">
    <div class="section-title" id="hero-section-label">Featured and Recommended</div>
    <div class="steam-hero-block" id="hero-block" onclick="heroAction('detail')">
      <div class="hero-store-switch" onclick="event.stopPropagation()">
        <span class="hero-store-label">Store</span>
        <div class="hero-store-pills">
          <div class="hero-store-pill active">Manifest</div>
          <div class="hero-store-pill" onclick="goCatalogue()">GameLibrary</div>
        </div>
      </div>
      <div class="hero-main-img" id="hero-img"></div>
      <div class="hero-right-panel" id="hero-panel">
        <div class="hero-game-title" id="hero-title">Loading...</div>
        <div class="hero-thumbnails" id="hero-thumbs"></div>
        <div class="hero-price-bar">
          <div class="apple-badge" id="hero-badge">EM DESTAQUE</div>
        </div>
        <div class="hero-btn-row">
          <button class="hero-btn-primary" onclick="event.stopPropagation();heroAction('detail')">View Details</button>
          <button class="hero-btn-secondary" onclick="event.stopPropagation();heroAction('manifest')">⬇ Install Manifest</button>
        </div>
        <div class="hero-indicators" id="hero-dots"></div>
      </div>
    </div>
  </div>

  <div class="section" id="featured-section">
    <div class="section-header">
      <div class="section-title">Featured</div>
      <span class="sec-count" id="count-featured">0 games</span>
    </div>
    <div class="cards-row" id="row-featured">
      <div class="skeleton-card"></div><div class="skeleton-card"></div>
      <div class="skeleton-card"></div><div class="skeleton-card"></div>
      <div class="skeleton-card"></div>
    </div>
  </div>

  <div class="section" id="manifests-section">
    <div class="section-header">
      <div class="section-title">Manifests Steam</div>
      <span class="sec-count" id="count-todos">— games</span>
    </div>
    <div class="section-sub">Search for a game and install the manifest straight into your local Steam account.</div>

    <div class="games-toolbar">
      <div class="toolbar-search-wrap">
        <svg class="toolbar-search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
        </svg>
        <input id="grid-search" type="text" placeholder="Search all games…" autocomplete="off" oninput="syncSearch(this.value)">
      </div>
      <div class="toolbar-divider"></div>
      <div class="layout-toggle">
        <button class="layout-toggle-btn active" id="layout-grid-btn" onclick="setLayout('grid')" title="Grelha">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
        </button>
        <button class="layout-toggle-btn" id="layout-list-btn" onclick="setLayout('list')" title="Lista">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
        </button>
      </div>
    </div>

    <div id="games-grid">
      <div class="grid-loading" id="loading"><div class="spinner"></div>Loading catalogue...</div>
    </div>
  </div>

</div>
<div id="statusbar">
  <span id="status-txt">A iniciar…</span>
  <div id="status-spacer"></div>
  <span id="status-results"></span>
</div>


</body>
</html>'''
