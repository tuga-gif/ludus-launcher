from discord_convite import com_convite

DETAILS_GAME_HTML = r"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="referrer" content="no-referrer">
<title>Game Details — Ludus</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet" media="print" onload="this.media='all'">
<link rel="stylesheet" href="/css/theme.css">
<link rel="stylesheet" href="/css/details_game.css">
<link rel="stylesheet" href="/css/localizar_jogo.css">
<link rel="stylesheet" href="/css/store-ui.css"><link rel="stylesheet" href="/css/consola.css">
</head>
<body>



<div class="hero-dl-overlay" id="hero-dl-overlay" onclick="toggleDrawer()"></div>

<div id="dl-drawer">
  <div class="dl-modal-header">
    <div class="dl-modal-title-wrap">
      <div class="dl-modal-title" id="hero-dl-overlay-title">Download</div>
      <div class="dl-modal-sub" id="hero-dl-overlay-sub">Sources available</div>
    </div>
    <button class="dl-modal-close" onclick="toggleDrawer()">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
    </button>
  </div>
  <div class="dl-drawer-inner" id="dl-drawer-inner">
    <div class="dl-sources-col" id="dl-gamelibrary-pane">
      <div class="dl-col-header">
        <span class="dl-col-title dl-col-title-fontes">Sources available</span><span class="dl-col-title dl-col-title-motor">Download engine</span>
        <span class="dl-count-pill zero" id="dl-count">0</span>
        <button class="dl-refresh-sources" id="dl-refresh-sources" type="button" onclick="refreshDownloadSources()">Atualizar fontes</button>
      </div>
      <div class="dl-sources-scroll" id="dl-sources-scroll">
        <div class="dl-loading" id="dl-loading" data-lx-carregar="Searching sources"></div>
        <div id="dl-sources-list" style="display:none"></div>
        <div class="dl-stale-note" id="dl-stale-note" role="status" style="display:none"></div>
        <div class="dl-empty" id="dl-empty" style="display:none">Este jogo não consta dos catálogos carregados.<br>Atualiza as fontes ou verifica as fontes ativas na página <strong>Sources</strong>. Um jogo no site da fonte pode ainda não estar no respetivo catálogo.</div>
      </div>

      <div class="dl-engine-panel" id="dl-engine-panel">
        <div class="dl-engine-panel-head">
          <div class="dl-engine-panel-titles">
            <div class="dl-engine-panel-src" id="dl-engine-src">—</div>
            <div class="dl-engine-panel-why" id="dl-engine-why" hidden></div>
          </div>
          <button class="dl-engine-back" onclick="clearVersionChoice()">Trocar fonte</button>
        </div>
        <div class="dl-engine-opts" id="dl-engine-opts"></div>
        <button class="dl-engine-go" id="dl-engine-go" onclick="confirmDownload()">Start download</button>
      </div>
      <div style="padding:10px 16px 16px;border-top:1px solid rgba(255,255,255,0.07);display:flex;gap:8px;flex-shrink:0;">
        <input class="dl-dir-input" id="dl-dir-input" type="text" placeholder="Pasta de destino (opcional)" style="flex:1;padding:8px 12px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);border-radius:8px;color:var(--text-2);font-family:var(--font);font-size:11px;outline:none;transition:border-color .15s;">
        <button onclick="chooseDir()" style="padding:8px 14px;border-radius:8px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.1);color:var(--text-muted);font-size:11px;font-weight:600;cursor:pointer;white-space:nowrap;">Folder</button>
      </div>
    </div>
    <div id="dl-manifest-pane">
      <div class="dl-col-header dl-mf-header">
        <span class="dl-col-title">Manifest (Steam Tools)</span>
      </div>
      <div class="dl-mf-info">
        O <strong>manifest</strong> adds the game to your Steam library through Steam Tools. Choose how you want to get it.
      </div>
      <div class="dl-mf-opt">
        <div class="dl-mf-opt-head">
          <span class="dl-mf-opt-title">Manual</span>
        </div>
        <div class="dl-mf-opt-desc">
          Downloads just the files (<strong>.lua</strong>, <strong>.manifest</strong>) to your folder <strong>Downloads</strong>. It does not touch Steam.
        </div>
        <button class="dl-mf-btn ghost" id="dl-mf-btn-manual" onclick="downloadManifest('manual')">Download files</button>
      </div>
      <div class="dl-mf-opt">
        <div class="dl-mf-opt-head">
          <span class="dl-mf-opt-title">Direct install</span>
        </div>
        <div class="dl-mf-opt-desc">
          Coloca os ficheiros via BetterSteamTools (<strong>.lua</strong> → stplug-in,
          <strong>.manifest</strong> → depotcache) e coloca o jogo na Steam sem necessidade de reiniciar.
          Requer o Steam instalado.
        </div>
        <button class="dl-mf-btn" id="dl-mf-btn-direct" onclick="downloadManifest('direct')">Colocar na Steam (BetterSteamTools)</button>
      </div>
      <div class="dl-mf-loading" id="dl-mf-loading" data-lx-carregar="A preparar o manifest"></div>
      <div class="dl-mf-status" id="dl-mf-status"></div>
      <button class="dl-mf-btn ghost dl-mf-voltar" id="dl-mf-voltar" type="button" onclick="manifestVoltar()">Voltar</button>
    </div>
    <div class="dl-active-col" style="display:none">
      <div class="dl-active-section" id="dl-active-section">
        <div class="dl-active-empty" id="dl-active-empty">
          <div class="dl-active-empty-title">No downloads</div>
          <div class="dl-active-empty-sub">Pick a source<br>to start.</div>
        </div>
        <div id="active-dl-list" style="display:none;overflow-y:auto;flex:1;"></div>
      </div>
    </div>
  </div>
</div>

<div id="download-config-modal" class="download-config-modal" style="display:none">
  <div class="download-config-overlay" onclick="toggleDownloadConfig()"></div>
  <div class="download-config-content">
    <div class="download-config-header">
      <div class="download-config-title">Download Settings</div>
      <button class="download-config-close" onclick="toggleDownloadConfig()">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    </div>
    <div class="download-config-body">
      <div class="config-section">
        <div class="config-section-title">Default Download Directory</div>
        <div class="config-section-desc">Set the default folder where games will be downloaded</div>
        <div class="config-dir-row">
          <input class="config-dir-input" id="dl-config-dir" type="text" placeholder="Leave empty for system default">
          <button class="config-dir-btn" onclick="chooseDefaultDir()">Browse</button>
        </div>
      </div>
      <div class="config-section">
        <div class="config-section-title">Download Speed Limit</div>
        <div class="config-section-desc">Limit maximum download speed (0 = unlimited)</div>
        <div class="config-speed-row">
          <input class="config-speed-input" id="dl-config-speed" type="number" min="0" placeholder="0" value="0">
          <select class="config-speed-unit" id="dl-config-speed-unit">
            <option value="MB/s">MB/s</option>
            <option value="KB/s">KB/s</option>
          </select>
        </div>
      </div>
    </div>
    <div class="download-config-footer">
      <button class="config-btn config-btn-cancel" onclick="toggleDownloadConfig()">Cancel</button>
      <button class="config-btn config-btn-save" onclick="saveDownloadConfig()">Save Settings</button>
    </div>
  </div>
</div>

<div id="page-wrap">

  <div class="hero-bg-blur" id="hero-bg-blur"></div>
  <div class="hero-bg" id="hero-bg"></div>

  <div id="dl-hero-monitor">
    <canvas id="dl-hero-canvas"></canvas>
    <div class="dl-hero-info">
      <div class="dl-hero-title" id="dl-hero-title">A transferir</div>
      <div class="dl-hero-game" id="dl-hero-game">—</div>
      <div class="dl-hero-progress-wrap">
        <div class="dl-hero-progress-bar" id="dl-hero-bar" style="width:0%"></div>
      </div>
      <div class="dl-hero-meta">
        <div class="dl-hero-stat">
          <div class="dl-hero-stat-label">Progresso</div>
          <div class="dl-hero-stat-value" id="dl-hero-pct">0%</div>
        </div>
        <div class="dl-hero-sep"></div>
        <div class="dl-hero-stat">
          <div class="dl-hero-stat-label">Velocidade</div>
          <div class="dl-hero-stat-value blue" id="dl-hero-speed">—</div>
        </div>
        <div class="dl-hero-sep"></div>
        <div class="dl-hero-stat">
          <div class="dl-hero-stat-label">Tempo restante</div>
          <div class="dl-hero-stat-value" id="dl-hero-eta">—</div>
        </div>
        <div class="dl-hero-sep"></div>
        <div class="dl-hero-stat">
          <div class="dl-hero-stat-label">Downloads</div>
          <div class="dl-hero-stat-value" id="dl-hero-count">—</div>
        </div>
      </div>
      <div class="dl-hero-controls" id="dl-hero-controls">
        <button class="dl-hero-ctrl-btn pause" id="dl-hero-pause-btn" onclick="heroCtrlPause()">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>
          Pausar
        </button>
        <button class="dl-hero-ctrl-btn cancel" onclick="heroCtrlCancel()">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          Cancelar
        </button>
      </div>
      <div id="dl-hero-remove-wrap">
        <div class="dl-hero-cancelled-label">Download cancelado</div>
        <button class="dl-hero-ctrl-btn remove" onclick="heroCtrlRemove()">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
          Remover
        </button>
      </div>
      <div class="dl-hero-netmon-stats">
        <div class="dl-hero-netmon-stat">
          <div class="dl-hero-netmon-label">
            <svg class="dl-hero-netmon-icon" viewBox="0 0 14 14"><rect x="0" y="8" width="3" height="6" rx="1"/><rect x="5.5" y="4" width="3" height="10" rx="1"/><rect x="11" y="1" width="3" height="13" rx="1"/></svg>
            Rede
          </div>
          <div class="dl-hero-netmon-value" id="dl-hero-net">0 bps</div>
        </div>
        <div class="dl-hero-sep"></div>
        <div class="dl-hero-netmon-stat">
          <div class="dl-hero-netmon-label">
            <svg class="dl-hero-netmon-icon" viewBox="0 0 14 14"><rect x="0" y="8" width="3" height="6" rx="1"/><rect x="5.5" y="4" width="3" height="10" rx="1"/><rect x="11" y="1" width="3" height="13" rx="1"/></svg>
            Pico
          </div>
          <div class="dl-hero-netmon-value" id="dl-hero-peak">0 bps</div>
        </div>
        <div class="dl-hero-sep"></div>
        <div class="dl-hero-netmon-stat">
          <div class="dl-hero-netmon-label">
            <svg class="dl-hero-netmon-icon dl-hero-netmon-icon-line" viewBox="0 0 16 12"><path d="M0 6 L6 6 L8 2 L10 10 L16 6" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
            Disco
          </div>
          <div class="dl-hero-netmon-value" id="dl-hero-disk">0 bps</div>
        </div>
      </div>
    </div>
  </div>

  <div class="top-nav" id="top-nav"><div class="top-nav-fixa">
    <button class="back-btn" onclick="goBack()">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"/></svg>
      Catalogue
    </button>
    <div style="display:flex; align-items:center; gap:8px;">
      <span class="badge-sources-nav" id="badge-sources" style="display:none"></span>
      <button class="back-btn" onclick="window.location.href='/biblioteca'" title="Go to Library">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
        Biblioteca
      </button>
      <button class="back-btn" onclick="window.location.href='/downloads'" title="Ver todos os downloads">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
        Downloads
      </button>
      <button class="back-btn discord-btn" onclick="window.open('__CONVITE_DISCORD__','_blank')" title="Entrar no Discord">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M20.317 4.369a19.79 19.79 0 0 0-4.885-1.515.07.07 0 0 0-.075.035c-.211.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.075-.035 19.736 19.736 0 0 0-4.885 1.515.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .078-.01c3.927 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .079.009c.12.099.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.076.076 0 0 0-.04.107c.36.698.772 1.363 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.673-3.549-13.66a.06.06 0 0 0-.031-.028zM8.02 15.331c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.211 0 2.176 1.096 2.157 2.419 0 1.334-.955 2.419-2.157 2.419zm7.974 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.211 0 2.176 1.096 2.157 2.419 0 1.334-.946 2.419-2.157 2.419z"/></svg>
        Discord
      </button>
    </div>
  </div></div>

  <div class="page-content">

    <img id="game-logo-hero" class="game-logo" src="" alt="">
    <div class="hero-genre" id="hero-genre" style="display:none"></div>
    <div class="hero-title" id="hero-title">—</div>
    <div class="hero-meta" id="hero-meta" style="display:none"></div>
    <div class="estado-jogo" id="estado-jogo" hidden><span class="estado-icone" aria-hidden="true"></span><span class="estado-texto"><strong id="estado-titulo"></strong><span id="estado-detalhe"></span></span><span class="estado-accoes"><button type="button" id="estado-jogar" onclick="jogarEste()" hidden>Play</button><button type="button" id="estado-localizar" onclick="localizarEste()">I already have this game</button></span></div>

    <div id="content-bg">

    <div class="action-bar">
      <div class="action-left">
        <button class="btn-download-hero" id="btn-download-hero" onclick="toggleDrawer()">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          Download
          <span class="dl-count-badge zero" id="dl-count-badge">0</span>
          <span class="dl-count-badge dl-manifest-badge" id="dl-manifest-badge" style="display:none">Manifest</span>
        </button>
        <button class="btn-options" id="btn-download-config" onclick="toggleDownloadConfig()" title="Download Settings">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
        </button>
        <button class="btn-add-library" id="btn-add-library" onclick="toggleLibrary()">
          <svg id="btn-add-library-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          <span id="btn-add-library-label">Add to Library</span>
        </button>
      </div>
      <div class="action-right" id="action-stats" translate="no">
      </div>
    </div>

    <div class="layout-grid">

      <div class="col-left pagina-continua">

        <div class="widget" style="padding:0;overflow:hidden;" id="sobre-gallery-carousel-widget">
          <div class="sobre-gallery-wrap" id="sobre-gallery-carousel" style="display:none;">
            <div class="sobre-gallery-main-wrap" id="sobre-gallery-main-wrap">
              <video id="sobre-gallery-video" controls preload="metadata" playsinline muted style="display:none;" onerror="trailerSourceFailed()"></video>
              <div id="sobre-trailer-cover" style="display:none;" onclick="sobrePlayTrailer()"><button class="strailer-play" aria-label="Reproduzir trailer"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8.5 5.5v13l10.5-6.5z"/></svg></button><div class="strailer-marca" aria-hidden="true"><span class="strailer-logo"></span><span class="strailer-txt">Trailer</span></div></div>
              <img id="sobre-gallery-main" src="" alt="" onclick="openLightbox()">
              <button class="sobre-gallery-nav prev" onclick="sobreNav(-1)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"/></svg></button>
              <button class="sobre-gallery-nav next" onclick="sobreNav(1)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"/></svg></button>
              <div class="sobre-gallery-counter" id="sobre-counter">1 / 5</div>
            </div>
          </div>
        </div>

        <nav class="content-tabs" id="content-tabs" aria-label="Sections">
          <button class="content-tab active" data-sec="sobre" onclick="switchTab('sobre',this)">About</button>
          <button class="content-tab" id="tab-reviews" data-sec="reviews" onclick="switchTab('reviews',this)">Reviews</button>
          <button class="content-tab" id="tab-req" data-sec="requisitos" style="display:none" onclick="switchTab('requisitos',this)">Requisitos</button>
          <button class="content-tab" id="tab-ach" data-sec="conquistas" style="display:none" onclick="switchTab('conquistas',this)">Achievements</button>
          <button class="content-tab" id="tab-sim" data-sec="semelhantes" style="display:none" onclick="switchTab('semelhantes',this)">Semelhantes</button>
          <button class="content-tab" id="tab-galeria" data-sec="galeria" style="display:none" onclick="switchTab('galeria',this)">Galeria</button>
          <button class="content-tab" data-sec="saves" onclick="switchTab('saves',this)">Saves & Achievements</button>
        </nav>

        <div class="tab-panel active" id="panel-sobre">

          <div class="widget">
            <div class="widget-title">About the Game</div>
            <div class="game-desc" id="game-desc" translate="no">Loading…</div>
            <button class="desc-toggle" id="desc-toggle" onclick="toggleDesc()">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>
              Ler mais
            </button>
          </div>

          <div class="widget" id="sec-features" style="display:none" translate="no">
            <div class="widget-title">Funcionalidades</div>
            <div class="features-list" id="features-list"></div>
          </div>

          <div class="widget" id="sec-tags" style="display:none" translate="no">
            <div class="widget-title" id="sec-tags-title">Tags Steam</div>
            <div class="steam-tags" id="steam-tags"></div>
          </div>

        </div>

        <div class="tab-panel" id="panel-reviews">
          <div class="widget rv-widget">
            <div class="widget-title">Reviews</div>
            <div class="rv-resumos" id="rv-resumos">
              <div class="rv-cartao" id="sec-reviews" style="display:none" translate="no">
                <div class="rv-cartao-tit">Steam players</div>
                <div class="reviews-block" id="reviews-block"></div>
              </div>
              <div class="rv-cartao rv-critico" id="rv-metacritic" style="display:none" translate="no"></div>
              <div class="rv-cartao rv-critico" id="rv-opencritic" style="display:none" translate="no"></div>
            </div>
            <div class="rv-carregar" id="rv-carregar">Loading reviews…</div>
            <section class="rv-critica" id="rv-critica" hidden>
              <div class="rv-sub">What critics said</div>
              <div class="rv-chips" id="rv-chips" translate="no"></div>
              <div class="rv-paragrafos" id="rv-paragrafos" translate="no"></div>
              <div class="rv-fonte" id="rv-fonte"></div>
            </section>
            <section class="rv-jogadores" id="rv-jogadores" hidden>
              <div class="rv-top">
                <div class="rv-sub">What players said</div>
                <div class="rv-linguas" id="rv-linguas">
                  <button class="rv-lingua active" onclick="carregarAnalises('all',this)">All languages</button>
                  <button class="rv-lingua" onclick="carregarAnalises('portuguese',this)">Português</button>
                  <button class="rv-lingua" onclick="carregarAnalises('english',this)">English</button>
                </div>
              </div>
              <div class="rv-resumo" id="rv-resumo"></div>
              <div class="rv-lista" id="rv-lista"></div>
              <div class="rv-nota" id="rv-nota"></div>
              <button class="rv-mais" id="rv-mais" style="display:none" onclick="maisAnalises()">Show more</button>
            </section>
            <div class="rv-links" id="rv-links"></div>
          </div>
        </div>

        <div class="tab-panel" id="panel-requisitos">
          <div class="sec"><div class="sec-title">Requisitos do Sistema</div>
          <div class="req-tabs">
            <button class="req-tab active" onclick="switchReq('min',this)">Minimum</button>
            <button class="req-tab" id="req-rec-tab" onclick="switchReq('rec',this)" style="display:none">Recomendados</button>
          </div>
          <div class="req-panel active" id="req-panel-min"></div>
          <div class="req-panel" id="req-panel-rec"></div></div>
        </div>

        <div class="tab-panel" id="panel-conquistas">
          <div class="sec"><div class="sec-title">Achievements</div>
          <div class="ach-grid" id="ach-grid"></div>
          <div class="ach-more" id="ach-more"></div></div>
        </div>

        <div class="tab-panel" id="panel-semelhantes">
          <div class="sec"><div class="sec-title">Similar Games</div>
          <div class="similar-row" id="similar-row"></div></div>
        </div>

        <div class="tab-panel" id="panel-galeria">
          <div class="sec"><div class="sec-title">Galeria</div>
          <div class="gallery-main-wrap">
            <img class="gallery-main-img" id="gallery-main" src="" alt="" onclick="openLightbox()" onerror="this.style.display='none'">
            <button class="gallery-nav prev" onclick="galleryNav(-1)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"/></svg></button>
            <button class="gallery-nav next" onclick="galleryNav(1)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"/></svg></button>
            <div class="gallery-counter" id="gallery-counter">1 / 5</div>
          </div>
          <div class="gallery-thumbs" id="gallery-thumbs"></div></div>
        </div>

        <div class="tab-panel" id="panel-saves">

          <div class="sv-section">
            <div class="sv-section-title" style="display:flex;align-items:center;justify-content:space-between;">
              <span>Achievements</span>
              <div style="display:flex;gap:6px;align-items:center;">
                <button class="sv-btn" style="padding:5px 12px;font-size:11px" onclick="achScan()" title="Pesquisa ficheiros CODEX/GOLDBERG/RLD/EMPRESS…">🔍 Scan</button>
                <button class="sv-btn" style="padding:5px 12px;font-size:11px" onclick="achImport()" title="Import achievements from emulators into the local record">⬆ Importar</button>
              </div>
            </div>

            <div class="ach-progress-wrap" id="ach-progress-wrap" style="display:none">
              <div class="ach-progress-head">
                <span class="lbl">Progresso</span>
                <span class="val" id="ach-progress-val">0 / 0 (0%)</span>
              </div>
              <div class="ach-progress-track">
                <div class="ach-progress-fill" id="ach-progress-fill"></div>
              </div>
            </div>

            <div class="sv-progress" id="sv-ach-progress">A carregar conquistas…</div>

            <div id="sv-steam-row" class="sv-steam-row" style="display:none">
              <div class="sv-key-status" id="sv-key-status"></div>
              <input class="ach-add-input" id="sv-steam-uid" placeholder="Steam User ID (opcional)" style="max-width:200px">
            </div>

            <div class="ach-ludus-grid" id="ach-ludus-grid">
              <div class="sv-no-backups">A carregar conquistas…</div>
            </div>

            <div class="ach-add-row" style="margin-top:14px">
              <input class="ach-add-input" id="ach-new-name" placeholder="Nova conquista (manual)…">
              <input class="ach-add-input" id="ach-new-desc" placeholder="Description (optional)">
              <button class="sv-btn green" onclick="svAddAchievement()">+ Adicionar</button>
            </div>
          </div>

          <div class="sv-section">
            <div class="sv-section-title">Backups de Saves</div>
            <div class="sv-detect-row">
              <select class="sv-folder-select" id="sv-folder-select">
                <option value="">A detectar pastas de save…</option>
              </select>
              <button class="sv-btn" onclick="svRefreshFolders()">↺ Detectar</button>
              <button class="sv-btn green" onclick="svBackup()">Fazer Backup</button>
            </div>
            <div class="sv-progress" id="sv-save-progress"></div>
            <div class="sv-backup-list" id="sv-backup-list">
              <div class="sv-no-backups">No saved backups.</div>
            </div>
          </div>

        </div>

      </div>

      <div class="col-right">

        <div class="widget">
          <div class="widget-title">Details</div>
          <div id="quick-info-widget" translate="no">
          </div>
          <div id="metacritic-score" style="display:none">
            <div class="metacritic-badge">
              <span class="mc-label">Metacritic</span>
              <span class="mc-score">—</span>
            </div>
          </div>
          <button style="margin-top:4px;display:flex;align-items:center;gap:7px;padding:9px 12px;border-radius:var(--radius-sm);background:transparent;border:1px solid var(--border);color:var(--text-muted);font-size:11px;font-weight:500;cursor:pointer;transition:all .18s;width:100%;font-family:var(--font);" id="steam-btn-side" onclick="openSteam()" onmouseover="this.style.color='var(--accent-blue)';this.style.background='var(--violet-dim)';this.style.borderColor='var(--border-v)'" onmouseout="this.style.color='';this.style.background='';this.style.borderColor=''">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
            Ver na Steam
          </button>
          <button class="side-link-btn" id="site-btn-side" type="button" style="display:none">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
            Site oficial
          </button>
        </div>

        <div class="widget" id="ach-widget" style="display:none">
          <div class="widget-title">
            Conquistas Recentes
            <span onclick="switchTab('conquistas',document.querySelector('#tab-ach'))">See all</span>
          </div>
          <div class="ach-preview-wrap">
            <div class="ach-progress-circle" id="ach-circle">
              <div class="ach-progress-inner" id="ach-pct-inner">—</div>
            </div>
            <div class="ach-icons-preview" id="ach-icons-preview"></div>
          </div>
        </div>

        <div class="widget" style="padding:14px 16px;" id="gallery-thumb-widget">
          <div class="widget-title" style="margin-bottom:10px;">
            Galeria
            <span onclick="switchTab('galeria',document.getElementById('tab-galeria'))">See all</span>
          </div>
          <div id="sobre-thumbs-row" style="display:flex;flex-direction:column;gap:4px;"></div>
        </div>

      </div>
    </div>
    </div>  </div>
</div>

<div id="lightbox" onclick="closeLightbox()">
  <button class="lb-close" onclick="closeLightbox()">
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
  </button>
  <img id="lightbox-img" src="" alt="">
</div>

<script src="/js/hls.light.min.js" defer></script>
<script src="/js/manifest_estado.js" defer></script>
<script src="/js/localizar_jogo.js" defer></script>
<script src="/js/transferencias.js" defer></script>
<script src="/js/sementes.js" defer></script>
<script src="/js/details_game.js" defer></script>

<div id="achw-notif-container"></div>

</body>
</html>
"""

DETAILS_GAME_HTML = com_convite(DETAILS_GAME_HTML)

