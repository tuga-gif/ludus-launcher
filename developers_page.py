





DEVELOPERS_HTML = r'''<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Ludus · Devs</title>
  <link rel="stylesheet" href="/css/theme.css">
  <link rel="stylesheet" href="/css/developers_page.css">
  <link rel="stylesheet" href="/css/store-ui.css">
</head>
<body>
  <div id="amb"></div>

  <div id="root">

    <div id="topbar">
      <div id="brand" style="color:var(--sl-fg)">Ludus</div>
      <div class="tb-sep"></div>
      <div id="tb-label">Docs</div>
      <div class="tb-spacer"></div>
      <div id="tb-tag">DEV GUIDE</div>
      <div style="width:var(--sp-s)"></div>
    </div>

    <div id="main">

      <div id="carousel-wrap">
        <div id="carousel-title">Documentation · Select a topic</div>

        <div id="carousel-stage">
          <div class="car-nav" id="car-prev" onclick="navigate(-1)">&#8592;</div>
          <div class="car-nav" id="car-next" onclick="navigate(1)">&#8594;</div>
        </div>

        <div id="carousel-dots">
        </div>

        <div id="keyboard-hint">
          <span class="key">&#8592;</span>
          <span class="key">&#8594;</span>
          <span>use the keyboard arrows to navigate</span>
        </div>

      </div>

      <div id="content-panel">
        <div id="content-inner">

          <div id="content-image">
            <div class="img-placeholder">
              <div class="img-placeholder-grid"></div>
            </div>
            <div id="img-overlay"></div>
          </div>

          <div id="content-text">
            <div id="ct-index">001 · SOURCES</div>
            <div id="ct-title">I want to add<br>my source</div>
            <div id="ct-divider"></div>
            <div id="ct-body">Adding a new source to Ludus is simple. Just register the source in the configuration file and follow the steps below.</div>
            <div id="ct-steps"></div>
          </div>

        </div>

        <div id="content-bar">
          <div id="cb-label">Ludus · Dev Docs</div>
          <div class="cb-spacer"></div>
          <div id="cb-count">01 / 06</div>
        </div>
      </div>

    </div>
  </div>

  <script src="/js/developers_page.js" defer></script>
</body>
</html>'''

