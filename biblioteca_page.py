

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


<!-- ── Novidades da 2.1 ────────────────────────────────────────────────────
     Um tour pelas novidades, um capítulo por ecrã: à esquerda um palco com
     uma demonstração em que se pode mexer, à direita o texto. Aparece uma vez
     por computador (a marca vive no localStorage, não na conta). Quem o
     conduz é o js/novidades.js; os textos são traduzidos pelo catálogo, como
     o resto da página, por isso cada frase tem de existir lá tal e qual. -->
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

      <!-- 1 · Chamadas de voz -->
      <section class="rc-slide" data-capitulo="Voice calls" hidden>
        <div class="rc-palco rc-palco-voz">
          <div class="rc-voz-grelha">
            <button type="button" class="rc-voz-pessoa" data-nome="Rita" style="--cor:#e0607e"><span class="rc-av" translate="no">R</span><span class="rc-voz-nome" translate="no">Rita</span></button>
            <button type="button" class="rc-voz-pessoa" data-nome="Tiago" style="--cor:#4f8df5"><span class="rc-av" translate="no">T</span><span class="rc-voz-nome" translate="no">Tiago</span></button>
            <button type="button" class="rc-voz-pessoa" data-nome="Inês" style="--cor:#f2a93b"><span class="rc-av" translate="no">I</span><span class="rc-voz-nome" translate="no">Inês</span></button>
            <button type="button" class="rc-voz-pessoa rc-voz-eu" data-nome="eu" style="--cor:#37d67a"><span class="rc-av" data-i18n-html="recap.you">You</span><span class="rc-voz-nome" data-i18n-html="recap.you">You</span><span class="rc-voz-mudo" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 3l18 18M9 9v3a3 3 0 0 0 5.1 2.1M15 9.3V5a3 3 0 0 0-5.9-.7M19 11a7 7 0 0 1-1.1 3.7M5 11a7 7 0 0 0 11.3 5.5M12 18v3"/></svg></span></button>
            <div class="rc-voz-ecra" aria-hidden="true"><span>Your screen</span></div>
          </div>
          <div class="rc-voz-barra">
            <button type="button" class="rc-voz-ctl" data-rc="mic" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg><span>Mute</span></button>
            <button type="button" class="rc-voz-ctl" data-rc="ecra" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg><span>Share screen</span></button>
          </div>
          <p class="rc-palco-dica">Click someone to hear them talk</p>
        </div>
        <div class="rc-texto">
          <h2 class="rc-titulo">Voice calls</h2>
          <p class="rc-lead">Talk while you play, right inside the Community.</p>
          <ul class="rc-lista">
            <li>Public calls anyone can join, or private ones with an 8-character code</li>
            <li>Share a screen or a window, with your PC's sound</li>
            <li>Up to 8 people, with voice going straight from player to player</li>
          </ul>
          <a class="rc-link" href="/comunidade">Open the Community</a>
        </div>
      </section>

      <!-- 2 · Amigos e notificações -->
      <section class="rc-slide" data-capitulo="Friends and notifications" hidden>
        <div class="rc-palco rc-palco-amigos">
          <div class="rc-sino-linha">
            <div class="rc-amigo">
              <span class="rc-av" style="--cor:#e0607e" translate="no">R</span>
              <span class="rc-amigo-txt"><b translate="no">Rita</b><small><i class="rc-online"></i><span>Playing now</span></small></span>
              <button type="button" class="rc-btn-mini" data-rc="pedido">Add friend</button>
            </div>
            <div class="rc-sino" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0"/></svg>
              <span class="rc-sino-n" hidden translate="no">0</span>
            </div>
          </div>
          <ol class="rc-notifs" aria-live="polite"></ol>
          <p class="rc-palco-dica">Send Rita a friend request</p>
        </div>
        <div class="rc-texto">
          <h2 class="rc-titulo">Friends and notifications</h2>
          <p class="rc-lead">See who is online and what they are playing, and never miss a reply.</p>
          <ul class="rc-lista">
            <li>Send, accept or decline friend requests</li>
            <li>A Friends tab in the feed, with only your friends' posts</li>
            <li>Comment on any post and get told about likes, comments and call invites</li>
          </ul>
          <a class="rc-link" href="/comunidade">Open the Community</a>
        </div>
      </section>

      <!-- 3 · Rankings com níveis -->
      <section class="rc-slide" data-capitulo="Rankings with levels" hidden>
        <div class="rc-palco rc-palco-rank">
          <div class="rc-podio" aria-hidden="true">
            <div class="rc-degrau rc-prata"><span class="rc-av" translate="no">T</span><i translate="no">2</i></div>
            <div class="rc-degrau rc-ouro"><span class="rc-av" translate="no">R</span><i translate="no">1</i></div>
            <div class="rc-degrau rc-bronze"><span class="rc-av" translate="no">I</span><i translate="no">3</i></div>
          </div>
          <div class="rc-nivel">
            <div class="rc-nivel-topo"><span class="rc-nivel-n"><span>Level</span> <b translate="no">1</b></span><span class="rc-nivel-falta"><b translate="no">100</b> <span>points to the next level</span></span></div>
            <div class="rc-nivel-barra"><i></i></div>
            <div class="rc-subiu" aria-live="polite"></div>
          </div>
          <div class="rc-raras">
            <button type="button" class="rc-rara" data-pontos="50" style="--cor:#f0c14b"><span>Legendary</span><b translate="no">+50</b></button>
            <button type="button" class="rc-rara" data-pontos="25" style="--cor:#b57bff"><span>Very rare</span><b translate="no">+25</b></button>
            <button type="button" class="rc-rara" data-pontos="12" style="--cor:#4f8df5"><span>Rare</span><b translate="no">+12</b></button>
            <button type="button" class="rc-rara" data-pontos="5" style="--cor:#37d67a"><span>Uncommon</span><b translate="no">+5</b></button>
            <button type="button" class="rc-rara" data-pontos="2" style="--cor:#9aa0aa"><span>Common</span><b translate="no">+2</b></button>
          </div>
          <p class="rc-palco-dica">Unlock achievements to level up</p>
        </div>
        <div class="rc-texto">
          <h2 class="rc-titulo">Rankings with levels</h2>
          <p class="rc-lead">Every achievement now counts. The rarer it is, the faster you level up.</p>
          <ul class="rc-lista">
            <li>A podium for the top three, in gold, silver and bronze</li>
            <li>Your own position is always shown, even outside the top 20</li>
            <li>Rankings for play time, time in Ludus and achievements</li>
          </ul>
          <a class="rc-link" href="/comunidade">See the rankings</a>
        </div>
      </section>

      <!-- 4 · Modo TV -->
      <section class="rc-slide" data-capitulo="TV mode" hidden>
        <div class="rc-palco rc-palco-tv">
          <div class="rc-tv">
            <div class="rc-tv-ecra" data-modo="comunidade">
              <div class="rc-tv-comunidade">
                <div class="rc-tv-cab"><span translate="no">LUDUS</span><span>Community</span></div>
                <div class="rc-tv-tiles">
                  <div class="rc-tv-tile is-foco"><b>Feed</b></div>
                  <div class="rc-tv-tile"><b>Rankings</b></div>
                  <div class="rc-tv-tile"><b>Playing now</b></div>
                </div>
              </div>
              <div class="rc-tv-descanso">
                <div class="rc-tv-arte"></div>
                <div class="rc-tv-hora"><b translate="no">--:--</b><span translate="no"></span></div>
              </div>
            </div>
          </div>
          <div class="rc-tv-modos" role="group" aria-label="TV mode">
            <button type="button" class="rc-btn-mini is-on" data-tv="comunidade" aria-pressed="true">Community</button>
            <button type="button" class="rc-btn-mini" data-tv="descanso" aria-pressed="false">Screen saver</button>
          </div>
        </div>
        <div class="rc-texto">
          <h2 class="rc-titulo">TV mode goes social</h2>
          <p class="rc-lead">The Community comes to the TV, and the screen saver shows off your games.</p>
          <ul class="rc-lista">
            <li>Feed, likes, rankings and Playing now, all with the controller</li>
            <li>After 30 seconds idle, your games fill the screen, with the time</li>
            <li>A new backlight on the TV start screen, lighter on the processor</li>
          </ul>
          <a class="rc-link" href="/tv">Open TV mode</a>
        </div>
      </section>

      <!-- 5 · Biblioteca e downloads -->
      <section class="rc-slide" data-capitulo="Library and downloads" hidden>
        <div class="rc-palco rc-palco-lib">
          <button type="button" class="rc-btn-mini rc-importar" data-rc="importar">Import from Steam and Epic</button>
          <ul class="rc-lib-lista" aria-live="polite"></ul>
          <div class="rc-motores">
            <span class="rc-motor"><i></i><b translate="no">libtorrent</b><span>Ready</span></span>
            <span class="rc-motor"><i></i><b translate="no">aria2</b><span>Ready</span></span>
          </div>
        </div>
        <div class="rc-texto">
          <h2 class="rc-titulo">Library and downloads</h2>
          <p class="rc-lead">Your Epic games join the library, and downloads remember where you got them.</p>
          <ul class="rc-lista">
            <li>Importing from Steam and Epic now brings your installed Epic games, covers included</li>
            <li>The source you used last time comes first, marked Last one you used</li>
            <li>libtorrent and aria2 now come installed with Ludus</li>
          </ul>
        </div>
      </section>

      <!-- 6 · Línguas -->
      <section class="rc-slide" data-capitulo="Six languages" hidden>
        <div class="rc-palco rc-palco-lingua">
          <div class="rc-ola" translate="no" aria-live="polite">Olá!</div>
          <div class="rc-linguas" translate="no">
            <button type="button" class="rc-btn-mini is-on" data-ola="Olá!">Português</button>
            <button type="button" class="rc-btn-mini" data-ola="Hello!">English</button>
            <button type="button" class="rc-btn-mini" data-ola="Oi, tudo bem?">Português (Brasil)</button>
            <button type="button" class="rc-btn-mini" data-ola="¡Hola!">Español</button>
            <button type="button" class="rc-btn-mini" data-ola="Bonjour !">Français</button>
            <button type="button" class="rc-btn-mini" data-ola="Привет!">Русский</button>
          </div>
        </div>
        <div class="rc-texto">
          <h2 class="rc-titulo">Six languages</h2>
          <p class="rc-lead">Ludus now also speaks Brazilian Portuguese, Spanish, French and Russian.</p>
          <ul class="rc-lista">
            <li>Choose yours in Settings or in the TV mode settings</li>
            <li>Each language only loads for whoever picks it, so Ludus stays light</li>
          </ul>
        </div>
      </section>

      <!-- 7 · Fim -->
      <section class="rc-slide rc-slide-fim" data-capitulo="All set" hidden>
        <div class="rc-palco rc-palco-fim">
          <ul class="rc-checklist"></ul>
        </div>
        <div class="rc-texto">
          <h2 class="rc-titulo">You're all set</h2>
          <p class="rc-lead">That's Ludus 2.1. Thanks for playing with us.</p>
          <div class="rc-acoes">
            <button type="button" class="rc-btn rc-btn-forte" onclick="fecharNovidades()">Let's play</button>
          </div>
          <p class="rc-assin">— Equipa Ludus</p>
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
