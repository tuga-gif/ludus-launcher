DOWNLOADS_HTML = r'''<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Ludus · Downloads</title>
  <link rel="stylesheet" href="/css/theme.css">
  <link rel="stylesheet" href="/css/downloads_page.css">
  <link rel="stylesheet" href="/css/store-ui.css"><link rel="stylesheet" href="/css/consola.css">
</head>
<body>

  <div id="root">
    <div class="page-head">
      <div class="head-left">
        <span class="eyebrow">Downloads</span>
        <h1>Downloads</h1>
        <p class="subtitle" id="subtitle">Loading downloads…</p>
      </div>
      <div class="pasta-downloads" id="pasta-downloads" hidden>
        <div><span>Games are saved in</span><strong id="pasta-caminho" translate="no"></strong></div>
        <button type="button" id="pasta-mudar">Change folder</button>
      </div>
    </div>

    <div class="dl-feedback" id="dl-feedback" role="status" aria-live="polite" hidden></div>
    <div class="dl-list" id="dl-list"></div>

    <div class="empty" id="empty" style="display:none;">
      <div class="empty-icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
      </div>
      <div class="empty-title">No downloads in progress</div>
      <div class="empty-sub">When you start a download from a game page, it shows up here so you can follow the progress.</div>
      <button class="back-btn" onclick="goInicio()">Browse games</button>
    </div>
  </div>



  <script src="/js/transferencias.js" defer></script>
  <script src="/js/downloads_page.js" defer></script>
</body>
</html>
'''
