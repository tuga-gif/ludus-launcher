

BIBLIOTECA_HTML = r"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>Ludus · Library</title>
<link rel="stylesheet" href="/css/theme.css">
<link rel="stylesheet" href="/css/biblioteca_page.css">
<link rel="stylesheet" href="/css/biblioteca_consolas.css">
<link rel="stylesheet" href="/css/store-ui.css"><link rel="stylesheet" href="/css/consola.css">
<link rel="stylesheet" href="/css/novidades.css">
<link rel="stylesheet" href="/css/localizar_jogo.css">
</head>
<body>
<div id="root">
  <header id="topbar">
    <div id="brand" onclick="goBack()" style="color:var(--sl-fg)">Ludus</div>
    <div class="tb-sep"></div>
    <div id="tb-label">Library</div>
    <button id="upd-replay" type="button" aria-haspopup="dialog" aria-controls="upd-card">What's new in 2.1</button>
    <div id="tb-stats">
      <div class="tb-stat"><div class="tb-stat-val" id="stat-total">—</div><div class="tb-stat-lbl">Games</div></div>
      <div class="tb-sep"></div>
      <div class="tb-stat"><div class="tb-stat-val" id="stat-hours">—</div><div class="tb-stat-lbl">Hours</div></div>
    </div>
  </header>

  <div id="lib-body">

    <aside id="sidebar">
      <!-- As duas metades da biblioteca: o que corre no PC e o que corre no
           emulador. Quem troca é o js/biblioteca_consolas.js. -->
      <div id="lib-vista" role="group" aria-label="Library section">
        <button class="lv-btn active" type="button" data-vista="pc" aria-pressed="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>
          <span>PC games</span><span class="lv-n" id="lv-n-pc"></span>
        </button>
        <button class="lv-btn" type="button" data-vista="consolas" aria-pressed="false">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="7" width="20" height="12" rx="4"/><path d="M7 11v4M5 13h4"/><circle cx="16" cy="12" r="1"/><circle cx="18.5" cy="15" r="1"/></svg>
          <span>Consoles</span><span class="lv-n" id="lv-n-consolas"></span>
        </button>
      </div>
      <div id="sb-search-wrap">
        <svg id="sb-search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <input id="search-box" type="text" placeholder="Search by name" autocomplete="off" oninput="applyFilters()">
      </div>
      <div id="sb-filters">
        <button class="sb-filter active" id="f-all"       onclick="setFilter('all',this)">All</button>
        <button class="sb-filter"        id="f-playing"   onclick="setFilter('playing',this)">Playing</button>
        <button class="sb-filter"        id="f-completed" onclick="setFilter('completed',this)">Completed</button>
        <button class="sb-filter"        id="f-paused"    onclick="setFilter('paused',this)">Paused</button>
        <button class="sb-filter"        id="f-hidden"    onclick="setFilter('hidden',this)">Hidden</button>
      </div>
      <div id="sb-home" class="active" onclick="closeDetail()">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
        Home
      </div>
      <div id="sb-lists-head">
        <span>Lists</span>
        <button id="sb-list-add" onclick="createListFromSidebar()" title="New list">+</button>
      </div>
      <div id="sb-lists"></div>
      <div id="sb-list"></div>
      <button id="sb-import-disco" onclick="document.getElementById('jogos-disco').showModal()">Importar do disco</button>
      <button id="sb-import-steam" onclick="importSteamLibrary(this)" title="Import games installed through Steam and Epic Games">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m0 0l-4-4m4 4l4-4M5 21h14"/></svg>
        Import from Steam and Epic
      </button>
    </aside>

    <section id="main">

      <div id="home-view">
        <div id="loading"><div class="spin"></div><div id="loading-txt">Loading library…</div></div>
        <div id="empty">
          <div id="empty-ico">📚</div>
          <div id="empty-title">Your library is empty</div>
          <div id="empty-sub">You have not added any games yet.<br>Head to the store to start your collection.</div>
          <button id="empty-cta" onclick="go('/catalogue')">Browse the Store</button>
        </div>

        <div class="shelf" id="shelf-recent" style="display:none;">
          <div class="shelf-header">
            <span class="shelf-title">Recently Played</span>
          </div>
          <div id="recent-row"></div>
        </div>

        <div class="shelf" id="shelf-all" style="display:none;">
          <div class="shelf-header">
            <span class="shelf-title">All Games</span>
            <span class="shelf-count" id="shelf-count"></span>
            <label id="lib-sort">
              <span id="lib-sort-lbl">Sort</span>
              <select id="lib-sort-sel" onchange="setLibrarySort(this.value)">
                <option value="name">Name</option>
                <option value="recent">Recently played</option>
                <option value="hours">Most played</option>
                <option value="added">Recently added</option>
                <option value="installed">Installed first</option>
              </select>
            </label>
            <div id="cover-size" role="group" aria-label="Cover size">
              <span id="cover-size-lbl">Covers</span>
              <button class="cs-btn" data-size="s" aria-pressed="true"  onclick="setCoverSize('s')">Small</button>
              <button class="cs-btn" data-size="m" aria-pressed="false" onclick="setCoverSize('m')">Medium</button>
              <button class="cs-btn" data-size="l" aria-pressed="false" onclick="setCoverSize('l')">Large</button>
            </div>
          </div>
          <div id="games-grid" data-size="s"></div>
        </div>

        <!-- Jogos de consola que estão no disco (GameBase e acrescentados à
             mão). Quem a preenche é o js/biblioteca_consolas.js. -->
        <div class="shelf" id="shelf-consolas" style="display:none;">
          <div class="shelf-header">
            <span class="shelf-title">Consoles</span>
            <span class="shelf-count" id="cs-count"></span>
            <div id="cs-sistemas" role="group" aria-label="Console"></div>
            <button id="cs-adicionar" type="button" title="Add console games you already have on this PC">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
              Add games
            </button>
          </div>
          <div id="cs-aviso" role="status" style="display:none;"></div>
          <div id="cs-grid"></div>

          <div id="cs-inicio" style="display:none;">
            <div id="cs-inicio-titulo">No console games yet</div>
            <div id="cs-inicio-texto">Add the game files you already have on this PC, or get one from GameBase. NES, SNES, Game Boy, GBA, N64, DS, PlayStation and Sega games start right here, with nothing to install.</div>
            <div id="cs-inicio-botoes">
              <button class="cs-botao principal" type="button" id="cs-inicio-adicionar">Add games from this PC</button>
              <button class="cs-botao" type="button" onclick="go('/gamebase')">Open GameBase</button>
            </div>
          </div>

          <div id="cs-emuladores">
            <div class="cs-emu-titulo">Emulators</div>
            <div class="cs-emu-linha">
              <div class="cs-emu-nome">Built into Ludus</div>
              <div class="cs-emu-sistemas">NES · SNES · Game Boy · GBA · N64 · DS · PlayStation · Mega Drive</div>
              <div class="cs-emu-estado" id="cs-emu-interno">—</div>
              <button class="cs-botao" type="button" onclick="go('/emulador')">Open</button>
            </div>
            <div id="cs-emu-externos"></div>
          </div>
        </div>
      </div>

      <div id="detail-view">
        <div id="dp-hero">
          <img id="dp-hero-img" src="" alt="">
          <div id="dp-hero-gradient"></div>
          <div id="dp-hero-title-wrap">
            <div id="dp-platform"></div>
            <div id="dp-title">—</div>
            <div id="dp-tags"></div>
          </div>
        </div>

        <div id="dp-actionbar">
          <button id="dp-play-btn" onclick="primaryAction()">
            <svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="5,3 19,12 5,21"/></svg>
            <span id="dp-play-label">Play</span>
          </button>
          <button id="dp-folder-btn" onclick="openGameFolder()" title="Open the game folder" style="display:none">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
            <span>Open folder</span>
          </button>
          <div id="dp-dl-progress" style="display:none;">
            <div class="dp-dl-top">
              <span id="dp-dl-phase">Downloading</span>
              <span id="dp-dl-pct">0%</span>
            </div>
            <div class="dp-dl-track"><div id="dp-dl-fill"></div></div>
            <div class="dp-dl-bot">
              <span id="dp-dl-meta">—</span>
              <button id="dp-dl-cancel" onclick="cancelInstall()">Cancel</button>
            </div>
          </div>
          <div id="dp-more-wrap">
            <button id="dp-more-btn" onclick="toggleMoreMenu(event)" title="More options">
              <svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>
            </button>
            <div id="dp-more-menu">
              <button class="dp-menu-item" id="mi-store" onclick="openGameStore()">View in store</button>
              <button class="dp-menu-item" id="mi-folder" onclick="openGameFolder()">Browse files</button>
              <button class="dp-menu-item" id="mi-locate" onclick="localizarJogo()">Choose game file or folder…</button>
              <button class="dp-menu-item" id="mi-lists" onclick="openListPicker(event)">Add to list…</button>
              <button class="dp-menu-item" id="mi-hide" onclick="toggleHidden()">Hide</button>
              <div class="dp-menu-sep"></div>
              <button class="dp-menu-item danger" id="mi-uninstall" onclick="uninstallGame()">Uninstall</button>
            </div>
          </div>
          <div class="dp-ab-stat dp-ab-editable" onclick="editPlaytime()" title="Carrega para acertar as horas" translate="no">
            <div class="dp-ab-lbl">Tempo de jogo <span class="dp-ab-edit">editar</span></div>
            <div class="dp-ab-val" id="dp-ab-hours">—</div>
          </div>
          <div class="dp-ab-stat" id="dp-ab-ach-box" translate="no">
            <div class="dp-ab-lbl">Conquistas</div>
            <div class="dp-ab-val" id="dp-ab-ach">—</div>
            <div class="dp-ab-achtrack"><div id="dp-ab-achfill"></div></div>
          </div>
          <div id="dp-ab-right">
            <select class="dp-status-select" id="dp-status-sel" onchange="updateStatus(this.value)">
              <option value="playing">Playing</option>
              <option value="completed">Completed</option>
              <option value="paused">Paused</option>
              <option value="wishlist">Wishlist</option>
            </select>
            <button id="dp-close" onclick="closeDetail()" aria-label="Close" title="Close">✕</button>
          </div>
        </div>
        <div id="dp-listpicker"></div>

        <div id="dp-tabsbar">
          <button class="dp-tab active" id="tab-overview" onclick="setTab('overview',this)">Overview</button>
          <button class="dp-tab" id="tab-activity" onclick="setTab('activity',this)">Activity</button>
        </div>

        <div id="dp-body">
          <!-- Visão geral: à esquerda o teu progresso e o jogo; à direita a tua
               avaliação e a ficha. A ficha vem da Steam (/api/game/<id>/info). -->
          <div id="tab-content-overview" translate="no">
            <div class="dp-ov">
              <div class="dp-ov-main">
                <div class="dp-stats-row" id="dp-stats-row"></div>
                <div class="dp-comparar" id="dp-comparar" hidden></div>
                <div class="dp-section-title">Sobre o jogo</div>
                <div class="dp-description" id="dp-description">—</div>
                <div id="dp-shots-wrap" hidden>
                  <div class="dp-section-title">Imagens</div>
                  <div class="dp-shots" id="dp-shots"></div>
                </div>
                <div id="dp-feat-wrap" hidden>
                  <div class="dp-section-title">Funcionalidades</div>
                  <div class="dp-chips" id="dp-feat"></div>
                </div>
                <div id="dp-tags-wrap" hidden>
                  <div class="dp-section-title">Etiquetas dos jogadores</div>
                  <div class="dp-chips" id="dp-utags"></div>
                </div>
              </div>
              <aside class="dp-ov-side">
                <div class="dp-side-card">
                  <div class="dp-section-title">A tua avaliação</div>
                  <div class="dp-stars" id="dp-stars" role="radiogroup" aria-label="A tua avaliação"></div>
                </div>
                <div class="dp-side-card">
                  <div class="dp-section-title">Informação</div>
                  <dl class="dp-ficha" id="dp-info-grid"></dl>
                </div>
              </aside>
            </div>
          </div>
          <div id="tab-content-activity" style="display:none;" translate="no">
            <div class="dp-section-title">Atividade</div>
            <div class="dp-activity-list" id="dp-activity-list"></div>
          </div>
        </div>
      </div>

    </section>
  </div>

  <footer id="statusbar">
    <div id="status-txt">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" style="width:14px;height:14px;opacity:0.4;"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
      Local library
    </div>
    <div id="status-count"></div>
  </footer>
</div>

<div id="play-bar">
  <span class="pb-dot"></span>
  <div class="pb-info">
    <span class="pb-name" id="pb-name">—</span>
    <span class="pb-time" id="pb-time">00:00:00</span>
  </div>
  <button class="pb-stop" onclick="stopPlaying()">Stop</button>
</div>

<div id="achw-notif-container"></div>
<div id="dp-lightbox" hidden onclick="this.hidden=true"><img id="dp-lightbox-img" alt=""></div>
<div id="fo"></div>

<div id="lib-confirm" onclick="if(event.target===this)closeConfirm(false)">
  <div class="lc-card">
    <div class="lc-title" id="lc-title">Confirm</div>
    <div class="lc-text" id="lc-text"></div>
    <div class="lc-actions">
      <button class="lp-btn ghost" id="lc-cancel" onclick="closeConfirm(false)">Cancel</button>
      <button class="lp-btn danger" id="lc-ok" onclick="closeConfirm(true)">Confirm</button>
    </div>
  </div>
</div>

<div id="lib-busy">
  <div class="lb-card"><div class="spin"></div><div class="lb-text"></div></div>
</div>

<div id="lib-prompt" onclick="if(event.target===this)closePrompt(null)">
  <div class="lp-card">
    <div class="lp-title" id="lp-title">Title</div>
    <input class="lp-input" id="lp-input" type="text" autocomplete="off">
    <div class="lp-actions">
      <button class="lp-btn ghost" onclick="closePrompt(null)">Cancel</button>
      <button class="lp-btn primary" onclick="submitPrompt()">Confirm</button>
    </div>
  </div>
</div>

<div id="lib-install" onclick="if(event.target===this)closeInstallModal()">
  <div class="li-card">
    <div class="li-head">
      <div>
        <div class="li-title" id="li-title">Install</div>
        <div class="li-sub" id="li-sub">Choose a source</div>
      </div>
      <button class="li-close" onclick="closeInstallModal()">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    </div>

    <div class="li-method">
      <button class="li-method-btn active" id="lm-sources" onclick="setInstallMethod('sources')">Sources</button>
      <button class="li-method-btn" id="lm-manifest" onclick="setInstallMethod('manifest')">Manifest (Steam Tools)</button>
    </div>

    <div id="li-src-pane">
      <div class="li-body">
        <div class="li-loading" id="li-loading" data-lx-carregar="Searching sources"></div>
        <div id="li-sources" style="display:none;"></div>
        <div class="li-empty" id="li-empty" style="display:none;">No sources found.<br>Enable sources on the <strong>Sources</strong> page.</div>
      </div>
      <div class="li-engine" id="li-engine" style="display:none;">
        <div class="li-engine-head">
          <div>
            <div class="li-engine-lbl">Download engine</div>
            <div class="li-engine-src" id="li-engine-src">—</div>
          </div>
          <button class="li-engine-back" onclick="clearInstallChoice()">Change source</button>
        </div>
        <div class="li-engine-opts" id="li-engine-opts"></div>
        <div class="li-destino">
          <input id="li-dir" aria-label="Pasta de destino" placeholder="Pasta de destino" translate="no">
          <button type="button" class="li-engine-back" onclick="escolherDestino()">Pasta</button>
        </div>
        <button class="li-engine-go" id="li-engine-go" onclick="confirmInstall()">Start download</button>
      </div>
    </div>

    <div id="li-mf-pane" style="display:none;">
      <div class="li-mf-info">The <strong>manifest</strong> adds the game to your Steam library through Steam Tools. Choose how you want to get it.</div>
      <div class="li-mf-opt">
        <div class="li-mf-opt-title">Manual</div>
        <div class="li-mf-opt-desc">Downloads only the files (<strong>.lua</strong>, <strong>.manifest</strong>) to your <strong>Downloads</strong> folder. Leaves Steam untouched.</div>
        <button class="li-mf-btn ghost" id="li-mf-manual" onclick="installManifest('manual')">Download files</button>
      </div>
      <div class="li-mf-opt">
        <div class="li-mf-opt-title">Direct install</div>
        <div class="li-mf-opt-desc">Places the files into Steam Tools (<strong>.lua</strong> → stplug-in, <strong>.manifest</strong> → depotcache) and restarts Steam. Requires Steam installed.</div>
        <button class="li-mf-btn" id="li-mf-direct" onclick="installManifest('direct')">Install into Steam</button>
      </div>
      <div class="li-mf-status" id="li-mf-status"></div>
    </div>
  </div>
</div>


<div id="upd-back" hidden>
  <div id="upd-card" role="dialog" aria-modal="true" aria-labelledby="upd-title">
    <button type="button" id="upd-x" onclick="fecharNovidades()" aria-label="Close">&times;</button>

    <div class="rc-slides" aria-live="polite">

      <!-- 0 · Entrada: o 2.0 roda até ao 2.1 -->
      <section class="rc-slide rc-slide-hero is-on" data-capitulo="Ludus 2.1">
        <div class="rc-palco rc-palco-hero" aria-hidden="true">
          <div class="rc-halo"></div>
          <img class="rc-logo" src="/img/logo_ludus.png" alt="">
          <div class="rc-odo" translate="no">
            <span class="rc-roda"><span>2</span><span>2</span></span><span class="rc-ponto">.</span><span class="rc-roda"><span>0</span><span>1</span></span>
          </div>
          <div class="rc-faiscas"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
        </div>
        <div class="rc-texto">
          <h1 id="upd-title" class="rc-titulo">Welcome to Ludus 2.1</h1>
          <p class="rc-lead">Cloud saves find games automatically. Browse your ROMs, import games from disk and choose where to install them.</p>
          <div class="rc-acoes">
            <button type="button" class="rc-btn rc-btn-forte" data-rc="seguinte">Show me what's new</button>
            <button type="button" class="rc-btn rc-btn-leve" onclick="fecharNovidades()">Skip</button>
          </div>
          <p class="rc-dica">Use the arrow keys to move between chapters.</p>
        </div>
      </section>
      <nav class="rc-palco rc-index" aria-label="Chapters" hidden>
        <div class="rc-brand" translate="no"><img src="/img/logo_ludus.png" alt="">LUDUS 2.1</div>
      </nav>

      <section class="rc-slide rc-chapter" data-capitulo="Cloud Save" hidden>
        <div class="rc-texto">
          <div class="rc-count" translate="no">LUDUS 2.1 &nbsp; / &nbsp; 01 — 07</div>
          <h2 class="rc-titulo">Cloud Save</h2>
          <p class="rc-lead">Ludus looks for Steam saves and games downloaded outside Steam. Check the detected folder or choose your own.</p>
          <ul class="rc-lista">
            <li>Connect GitHub and check the backup date before formatting your PC. You can follow the upload in Cloud Save.</li>
            <li>After reinstalling, reconnect the same account and open the game through Ludus. Automatic recovery needs a recognised, empty folder. If saves already exist, you choose which to keep.</li>
          </ul>
          <div class="rc-acoes"><button type="button" class="rc-btn rc-btn-forte" data-rc="seguinte">Next</button></div>
        </div>
      </section>

      <section class="rc-slide rc-chapter" data-capitulo="Library and drives" hidden>
        <div class="rc-texto">
          <div class="rc-count" translate="no">LUDUS 2.1 &nbsp; / &nbsp; 02 — 07</div>
          <h2 class="rc-titulo">Library and drives</h2>
          <p class="rc-lead">Use Import from disk in the Library to select a folder or an executable. Review the games and add them without moving their files.</p>
          <ul class="rc-lista">
            <li>Choose another HDD or SSD for downloads and installations. Ludus remembers where you installed each game.</li>
            <li>Import installed Epic games and launch them through the Epic Games Launcher.</li>
          </ul>
          <div class="rc-acoes"><button type="button" class="rc-btn rc-btn-forte" data-rc="seguinte">Next</button></div>
        </div>
      </section>

      <section class="rc-slide rc-chapter" data-capitulo="Downloads and connections" hidden>
        <div class="rc-texto">
          <div class="rc-count" translate="no">LUDUS 2.1 &nbsp; / &nbsp; 03 — 07</div>
          <h2 class="rc-titulo">Downloads and connections</h2>
          <p class="rc-lead">Resume a download and Turbo splits the remaining work across connections. Large transfers can use up to 32 connections if the source allows it.</p>
          <ul class="rc-lista">
            <li>Swarm looks for peers again when a transfer stalls. Check active connections and progress even below 1%.</li>
            <li>If a source needs a browser, check the domain before opening it or switch sources.</li>
          </ul>
          <div class="rc-acoes"><button type="button" class="rc-btn rc-btn-forte" data-rc="seguinte">Next</button></div>
        </div>
      </section>

      <section class="rc-slide rc-chapter" data-capitulo="ROMs and emulators" hidden>
        <div class="rc-texto">
          <div class="rc-count" translate="no">LUDUS 2.1 &nbsp; / &nbsp; 04 — 07</div>
          <h2 class="rc-titulo">ROMs and emulators</h2>
          <p class="rc-lead">Browse highlights, search the full catalogue by console or genre, or add ROMs from your PC to a separate collection.</p>
          <ul class="rc-lista">
            <li>Press Play to see missing components. Ludus asks before setting up a supported emulator, then tries to launch the game again.</li>
            <li>For PS2, select a BIOS from your own console. Ludus copies it to PCSX2 and keeps the original.</li>
          </ul>
          <div class="rc-acoes"><button type="button" class="rc-btn rc-btn-forte" data-rc="seguinte">Next</button></div>
        </div>
      </section>

      <section class="rc-slide rc-chapter" data-capitulo="Linux and Steam Deck" hidden>
        <div class="rc-texto">
          <div class="rc-count" translate="no">LUDUS 2.1 &nbsp; / &nbsp; 05 — 07</div>
          <h2 class="rc-titulo">Linux and Steam Deck</h2>
          <p class="rc-lead">Ludus detects Steam installed through Flatpak and additional Steam libraries. Steam games open through Steam.</p>
          <ul class="rc-lista">
            <li>For compatible Windows games outside Steam, install umu-run (Proton) or Wine. Each installation gets its own environment.</li>
            <li>On Steam Deck, use Desktop Mode and allow the AppImage to run. Compatibility varies by game.</li>
          </ul>
          <div class="rc-acoes"><button type="button" class="rc-btn rc-btn-forte" data-rc="seguinte">Next</button></div>
        </div>
      </section>

      <section class="rc-slide rc-chapter" data-capitulo="Profiles and store" hidden>
        <div class="rc-texto">
          <div class="rc-count" translate="no">LUDUS 2.1 &nbsp; / &nbsp; 06 — 07</div>
          <h2 class="rc-titulo">Profiles and store</h2>
          <p class="rc-lead">Return to your last profile with the arrow keys and Enter. Choose one of four pixel art backgrounds, saved on this computer.</p>
          <ul class="rc-lista">
            <li>Your profile now separates play time from time in Ludus and makes your bio and library easier to find.</li>
            <li>Switch featured games with the new store indicators. The Pages button now sits above the bottom bar.</li>
          </ul>
          <div class="rc-acoes"><button type="button" class="rc-btn rc-btn-forte" data-rc="seguinte">Next</button></div>
        </div>
      </section>

      <section class="rc-slide rc-chapter" data-capitulo="A lighter launcher" hidden>
        <div class="rc-texto">
          <div class="rc-count" translate="no">LUDUS 2.1 &nbsp; / &nbsp; 07 — 07</div>
          <h2 class="rc-titulo">A lighter launcher</h2>
          <p class="rc-lead">The library reads the installation list once per refresh. Game cards reuse translations and smaller covers.</p>
          <ul class="rc-lista">
            <li>ROM covers load in batches. The catalogue keeps fewer console indexes in memory.</li>
            <li>When you leave Downloads, status checks pause while transfers continue. Recap animations stop when you close the menu.</li>
          </ul>
          <div class="rc-acoes"><button type="button" class="rc-btn rc-btn-forte" onclick="fecharNovidades()">Let's play</button></div>
        </div>
      </section>
    </div>

    <nav class="rc-rodape" aria-label="Chapters">
      <button type="button" class="rc-nav" data-rc="anterior" aria-label="Previous chapter"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></button>
      <div class="rc-segmentos"></div>
      <button type="button" class="rc-nav" data-rc="seguinte" aria-label="Next chapter"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>
    </nav>
  </div>
</div>

<dialog id="jogos-disco" aria-labelledby="disco-titulo">
  <h2 id="disco-titulo">Importar do disco</h2>
  <p>Escolhe a pasta que contém os jogos ou um executável. Os ficheiros ficam onde estão.</p>
  <div class="disco-opcoes">
    <button type="button" id="disco-pasta">Pasta com jogos</button>
    <button type="button" id="disco-exe">Selecionar .exe</button>
  </div>
  <p id="disco-estado" role="status"></p>
  <div id="disco-lista"></div>
  <div class="disco-opcoes disco-fim">
    <button type="button" id="disco-fechar">Fechar</button>
    <button type="button" id="disco-confirmar" disabled>Importar selecionados</button>
  </div>
</dialog>
<script src="/js/importar_disco.js" defer></script>
<script src="/js/novidades.js" defer></script>

<script src="/js/ludus_img.js" defer></script>
<script src="/js/manifest_estado.js" defer></script>
<script src="/js/localizar_jogo.js" defer></script>
<script src="/js/transferencias.js" defer></script>
<script src="/js/sementes.js" defer></script>
<script src="/js/biblioteca_page.js" defer></script>
<script src="/js/emulador_instalar.js" defer></script>
<script src="/js/biblioteca_consolas.js" defer></script>

</body>
</html>"""
