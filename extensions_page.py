EXTENSIONS_HTML = r"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>Ludus · Extensions</title>
<link rel="stylesheet" href="/css/theme.css">
<link rel="stylesheet" href="/css/extensions_page.css">
<link rel="stylesheet" href="/css/store-ui.css"><link rel="stylesheet" href="/css/consola.css">
</head>
<body>
<div id="root">
  <header id="topbar">
    <div id="brand" onclick="location.href='/biblioteca'" style="color:var(--sl-fg)">Ludus</div>
    <div class="tb-sep"></div>
    <div id="tb-label">Extensions</div>
  </header>

  <main id="ext-main">
    <div id="ext-hero">
      <div class="ext-hero-eyebrow">Ludus Extensions</div>
      <h1 class="ext-hero-title">Personaliza o teu Ludus</h1>
      <p class="ext-hero-sub">Adiciona coleções de jogos e funcionalidades ao Ludus. Escolhe as extensões que queres usar.</p>
      <a class="ext-hero-link" href="/assets-publicos">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
        Community assets
      </a>
    </div>

    <div id="ext-grid"></div>
  </main>

  <section id="ext-browse" style="display:none;">
    <div id="ext-browse-head">
      <button id="ext-browse-back" onclick="closeBrowse()">
        <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" style="width:12px;height:12px;"><line x1="15" y1="9" x2="3" y2="9"/><polyline points="8,4 3,9 8,14"/></svg>
        Extensions
      </button>
      <div id="ext-browse-title">—</div>
      <div id="ext-browse-count"></div>
    </div>
    <div id="ext-browse-search">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
      <input id="ext-search-input" type="text" placeholder="Search games..." autocomplete="off" oninput="filterGames()">
    </div>
    <div id="ext-browse-grid"></div>
  </section>
</div>

<div id="age-gate" onclick="if(event.target===this)closeAgeGate()">
  <div class="ag-card">
    <div class="ag-tag">18+</div>
    <h2>Age confirmation</h2>
    <p>This extension unlocks games with adult content. To continue, confirm that you are <strong>18 years old or over</strong> and that you agree to view this kind of content.</p>
    <label class="ag-check"><input type="checkbox" id="ag-agree"> I am 18 or older and agree to view adult content.</label>
    <div class="ag-actions">
      <button class="ag-btn ghost" onclick="closeAgeGate()">Cancel</button>
      <button class="ag-btn primary" id="ag-confirm" onclick="confirmAge()" disabled>Confirm and install</button>
    </div>
  </div>
</div>

<div id="fps-config" onclick="if(event.target===this)closeFpsConfig()">
  <div class="ag-card">
    <div class="ag-tag fps">FPS</div>
    <h2>FPS over your games</h2>
    <p id="fc-texto"></p>
    <p class="fc-erro" id="fc-erro" hidden></p>
    <div class="ag-actions">
      <button class="ag-btn ghost" onclick="closeFpsConfig()">Close</button>
      <button class="ag-btn primary" id="fc-acao" onclick="configurarFps()">Set up</button>
    </div>
  </div>
</div>

<div id="fo"></div>
<script src="/js/extensions_page.js" defer></script>
</body>
</html>"""
