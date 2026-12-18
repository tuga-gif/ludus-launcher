from discord_convite import com_convite












MANIFEST_DETAILS_HTML = r"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="referrer" content="no-referrer">
<title>Game Details — Ludus Steam Forge</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet" media="print" onload="this.media='all'">
<link rel="stylesheet" href="/css/theme.css">
<link rel="stylesheet" href="/css/manifest_details.css">
<link rel="stylesheet" href="/css/store-ui.css">
</head>
<body>

<div class="hero-bg-blur" id="hero-bg-blur"></div>
<div class="hero-bg" id="hero-bg"></div>

<div id="page-wrap">
  <div class="top-nav">
    <button class="back-btn" onclick="goBack()">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"/></svg>
      Steam Forge
    </button>
    <div style="display:flex;align-items:center;gap:10px;">
      <div id="quota-chip" title="Downloads available today" style="display:flex;align-items:center;gap:8px;padding:6px 12px;border-radius:10px;background:var(--sl-glass-h);border:1px solid var(--sl-line-h);">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="opacity:.8"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
        <div style="display:flex;flex-direction:column;gap:4px;min-width:118px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <span id="quota-label" style="font-size:11px;font-weight:600;letter-spacing:.2px;">— / —</span>
            <span id="quota-plan" style="font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.5px;opacity:.7;"></span>
          </div>
          <div style="height:5px;border-radius:4px;background:rgba(255,255,255,0.12);overflow:hidden;">
            <div id="quota-bar-fill" style="height:100%;width:0%;border-radius:4px;background:var(--accent-blue,#0a84ff);transition:width .35s ease,background .35s ease;"></div>
          </div>
        </div>
      </div>
      <span class="badge-sb" id="badge-sb" title="Manifest available in Ludus">Ludus</span>
      <span class="badge-forge">Steam Forge</span>
      <button class="back-btn no-slide" onclick="window.location.href='/biblioteca'">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
        Biblioteca
      </button>
      <button class="back-btn no-slide" onclick="window.open('__CONVITE_DISCORD__','_blank')">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M20.317 4.369a19.79 19.79 0 0 0-4.885-1.515.07.07 0 0 0-.075.035c-.211.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.075-.035 19.736 19.736 0 0 0-4.885 1.515.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .078-.01c3.927 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .079.009c.12.099.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.076.076 0 0 0-.04.107c.36.698.772 1.363 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.673-3.549-13.66a.06.06 0 0 0-.031-.028zM8.02 15.331c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.211 0 2.176 1.096 2.157 2.419 0 1.334-.955 2.419-2.157 2.419zm7.974 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.211 0 2.176 1.096 2.157 2.419 0 1.334-.946 2.419-2.157 2.419z"/></svg>
        Discord
      </button>
    </div>
  </div>

  <div class="page-content">
    <img id="game-logo-hero" class="game-logo" src="" alt="">
    <div class="hero-title" id="hero-title">A carregar...</div>

    <div id="content-bg">
      <div class="action-bar">
        <div class="action-left">
          <button class="btn-download-forge" id="btn-download-forge" onclick="startInstall()">
            <svg id="btn-dl-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            <span id="btn-dl-label">Download</span>
          </button>
          <button class="btn-add-library" id="btn-direct-install" onclick="startDirectInstall()" title="Instala directamente via Ludus" style="background:var(--sl-accent-soft);color:var(--sl-accent-text);border-color:var(--sl-accent-line);">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="8 17 12 21 16 17"/><line x1="12" y1="12" x2="12" y2="21"/><path d="M20.88 18.09A5 5 0 0 0 18 9h-1.26A8 8 0 1 0 3 16.29"/></svg>
            <span id="btn-direct-label">Direct Install</span>
          </button>
          <button class="btn-add-library" id="btn-steam-folder" onclick="selectSteamFolder()" title="Alterar pasta do Steam (opcional)" style="background:rgba(255,159,10,0.10);color:var(--accent-orange);border-color:rgba(255,159,10,0.25);">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
            <span id="btn-steam-folder-label">Pasta Steam</span>
          </button>
          <button class="btn-add-library" id="btn-add-library" onclick="toggleLibrary()">
            <svg id="btn-add-library-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            <span id="btn-add-library-label">Add to Library</span>
          </button>
        </div>
        <div class="action-right" id="action-stats"></div>
      </div>

      <div id="install-panel">
        <div class="spin"></div>
        <svg id="install-status-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"></svg>
        <div>
          <div id="install-status-text">-</div>
          <div id="install-status-sub"></div>
          <div id="install-source-tag"></div>
        </div>
      </div>

      <div class="layout-grid">
        <div class="col-left">
          <div class="widget">
            <div class="widget-title">About the Game</div>
            <div class="game-desc" id="game-desc">A carregar...</div>
            <button class="desc-toggle" id="desc-toggle" onclick="toggleDesc()">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>
              Ler mais
            </button>
          </div>

          <div class="content-tabs">
            <button class="content-tab active" onclick="switchTab('sobre',this)">Sobre</button>
            <button class="content-tab" id="tab-galeria-btn" style="display:none" onclick="switchTab('galeria',this)">Galeria</button>
            <button class="content-tab" id="tab-req-btn" style="display:none" onclick="switchTab('requisitos',this)">Requisitos</button>
          </div>

          <div class="tab-panel active" id="panel-sobre">
            <div class="sec" id="sec-genres" style="display:none">
              <div class="sec-title">Genres</div>
              <div class="genre-pills" id="genre-pills-main"></div>
            </div>
          </div>

          <div class="widget" style="padding:0;overflow:hidden;" id="sobre-gallery-carousel-widget">
            <div class="sobre-gallery-wrap" id="sobre-gallery-carousel" style="display:none;">
              <div class="sobre-gallery-main-wrap" id="sobre-gallery-main-wrap">
                <img id="sobre-gallery-main" src="" alt="">
                <button class="sobre-gallery-nav prev" onclick="sobreNav(-1)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"/></svg></button>
                <button class="sobre-gallery-nav next" onclick="sobreNav(1)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"/></svg></button>
                <div class="sobre-gallery-counter" id="sobre-counter">1 / 5</div>
              </div>
            </div>
          </div>

          <div class="tab-panel" id="panel-galeria">
            <div class="sec">
              <div class="sec-title">Galeria</div>
              <div class="gallery-main-wrap">
                <img class="gallery-main-img" id="gallery-main" src="" alt="" onclick="openLightbox()">
                <button class="gallery-nav prev" onclick="galleryNav(-1)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"/></svg></button>
                <button class="gallery-nav next" onclick="galleryNav(1)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"/></svg></button>
                <div class="gallery-counter" id="gallery-counter">1 / 1</div>
              </div>
              <div class="gallery-thumbs" id="gallery-thumbs"></div>
            </div>
          </div>

          <div class="tab-panel" id="panel-requisitos">
            <div class="sec">
              <div class="sec-title">Requisitos do Sistema</div>
              <div class="req-tabs">
                <button class="req-tab active" onclick="switchReq('min',this)">Minimum</button>
                <button class="req-tab" id="req-rec-tab" style="display:none" onclick="switchReq('rec',this)">Recomendados</button>
              </div>
              <div class="req-panel active" id="req-panel-min"></div>
              <div class="req-panel" id="req-panel-rec"></div>
            </div>
          </div>
        </div>

        <div class="col-right">
          <div class="widget" style="padding:14px 16px;" id="gallery-thumb-widget" style="display:none">
            <div class="widget-title" style="font-size:13px;margin-bottom:8px;">Galeria</div>
            <div id="sobre-thumbs-row" style="display:flex;flex-direction:column;gap:4px;"></div>
          </div>

          <div class="sb-card" id="sb-availability-card" style="display:none">
            <div class="sb-card-icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--sb-green)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
            </div>
            <div class="sb-card-text">
              <div class="label">Manifest Available</div>
              <div class="sub">Direct install through Ludus</div>
            </div>
          </div>

          <div class="forge-badge-card">
            <div class="forge-badge-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>
            </div>
            <div class="forge-badge-text">
              <div class="forge-badge-label">Steam Forge</div>
              <div class="forge-badge-sub">Install through Steam manifest</div>
            </div>
          </div>

          <div class="info-card">
            <div class="info-card-title">Details</div>
            <div class="info-row"><span class="info-label">Steam ID</span><span class="info-value blue" id="side-id">-</span></div>
            <div class="info-row"><span class="info-label">Desenvolvedor</span><span class="info-value" id="side-dev">-</span></div>
            <div class="info-row"><span class="info-label">Publicadora</span><span class="info-value" id="side-pub">-</span></div>
            <div class="info-row"><span class="info-label">Release</span><span class="info-value" id="side-release">-</span></div>
            <div class="info-row"><span class="info-label">Metacritic</span><span class="info-value green" id="side-meta">-</span></div>
          </div>
        </div>
      </div>
    </div>
  </div>
</div>

<script src="/js/manifest_estado.js" defer></script>
<script src="/js/manifest_details.js" defer></script>
</body>
</html>
"""

MANIFEST_DETAILS_HTML = com_convite(MANIFEST_DETAILS_HTML)

