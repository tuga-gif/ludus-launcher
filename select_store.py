SELECT_STORE_HTML = r'''<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Ludus — Store</title>
  <link rel="stylesheet" href="/css/theme.css">
  <link rel="stylesheet" href="/css/select_store.css">
  <link rel="stylesheet" href="/css/store-ui.css">
</head>
<body>

<div id="root">

  <div class="hero">
    <span class="hero-label" style="color:var(--sl-fg)">Ludus</span>
    <h1 class="hero-title">Choose your store</h1>
    <p class="hero-sub">Select the source you want to download your games from.</p>
  </div>

  <div class="stores-grid">

    <div class="store-card" onclick="goStore('steam')">
      <span class="store-badge">Steam</span>

      <div class="store-icon-wrap">
        <svg viewBox="0 0 24 24" fill="currentColor">
          <path d="M11.979 0C5.678 0 .511 4.86.022 11.037l6.432 2.658c.545-.371 1.203-.59 1.912-.59.063 0 .125.004.188.006l2.861-4.142V8.91c0-2.495 2.028-4.524 4.524-4.524 2.494 0 4.524 2.031 4.524 4.527s-2.03 4.525-4.524 4.525h-.105l-4.076 2.911c0 .052.004.105.004.159 0 1.875-1.515 3.396-3.39 3.396-1.635 0-3.016-1.173-3.331-2.727L.436 15.27C1.862 20.307 6.486 24 11.979 24c6.627 0 11.999-5.373 11.999-12S18.606 0 11.979 0zM7.54 18.21l-1.473-.61c.262.543.714.999 1.314 1.25 1.297.539 2.793-.076 3.332-1.375.263-.63.264-1.319.005-1.949s-.75-1.121-1.377-1.383c-.624-.26-1.29-.249-1.878-.03l1.523.63c.956.4 1.409 1.5 1.009 2.455-.397.957-1.497 1.41-2.454 1.012H7.54zm11.415-9.303c0-1.662-1.353-3.015-3.015-3.015-1.665 0-3.015 1.353-3.015 3.015 0 1.665 1.35 3.015 3.015 3.015 1.663 0 3.015-1.35 3.015-3.015zm-5.273.005c0-1.252 1.013-2.266 2.265-2.266 1.249 0 2.266 1.014 2.266 2.266 0 1.251-1.017 2.265-2.266 2.265-1.252 0-2.265-1.014-2.265-2.265z"/>
        </svg>
      </div>

      <p class="store-name">Steam Tools</p>
      <p class="store-desc">Access Steam games with integrated unlock tools, compatible with the official library.</p>

      <div class="store-features">
        <span class="store-feature">Official Steam library</span>
        <span class="store-feature">Automatic updates</span>
        <span class="store-feature">Unlock tools integrated</span>
      </div>

      <button class="store-btn">
        Enter store
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M5 12h14M12 5l7 7-7 7"/>
        </svg>
      </button>
    </div>

    <div class="stores-divider"><span>or</span></div>

    <div class="store-card" onclick="goStore('gamelibrary')">
      <span class="store-badge">GameLibrary</span>

      <div class="store-icon-wrap">
        <svg viewBox="0 0 100 100" fill="currentColor">
          <g transform="rotate(-25, 50, 60)">
            <rect x="48" y="12" width="4" height="46" rx="2"/>
            <rect x="30" y="20" width="40" height="3.5" rx="1.5"/>
            <path d="M50 24 Q34 32 33 46 L50 46 Z" opacity="0.85"/>
            <path d="M50 24 Q66 32 65 46 L50 46 Z" opacity="0.85"/>
            <path d="M50 8 L45 14 L55 14 Z"/>
            <path d="M52 12 L52 8 L62 10 L52 12 Z" opacity="0.9"/>
          </g>
          <g transform="rotate(-18, 50, 70)">
            <rect x="18" y="54" width="60" height="5" rx="2.5"/>
            <path d="M20 59 Q18 65 22 72 L76 72 Q80 65 78 59 Z"/>
            <path d="M24 72 Q50 82 74 72" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
            <circle cx="35" cy="66" r="4"/>
            <circle cx="35" cy="66" r="2" fill="#0a0a0a"/>
            <circle cx="58" cy="66" r="4"/>
            <circle cx="58" cy="66" r="2" fill="#0a0a0a"/>
            <rect x="65" y="60" width="14" height="4" rx="2" transform="rotate(8, 65, 62)"/>
          </g>
          <path d="M3 80 Q13 74 23 80 Q33 86 43 80 Q53 74 63 80 Q73 86 83 80 Q91 74 97 80" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" fill="none"/>
          <path d="M0 90 Q10 85 20 90 Q30 95 40 90 Q50 85 60 90 Q70 95 80 90 Q90 85 100 90" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" fill="none" opacity="0.5"/>
          <circle cx="72" cy="76" r="2.5" fill="none" stroke="currentColor" stroke-width="1.5"/>
          <circle cx="78" cy="70" r="1.8" fill="none" stroke="currentColor" stroke-width="1.5"/>
          <circle cx="68" cy="70" r="1.2" fill="none" stroke="currentColor" stroke-width="1.2"/>
          <g transform="rotate(-25, 50, 60)" opacity="0.75">
            <circle cx="50" cy="36" r="3.5" fill="#0a0a0a"/>
            <circle cx="48.2" cy="35.2" r="0.9" fill="currentColor"/>
            <circle cx="51.8" cy="35.2" r="0.9" fill="currentColor"/>
            <path d="M47.5 38 Q50 39.5 52.5 38" stroke="currentColor" stroke-width="0.9" fill="none" stroke-linecap="round"/>
          </g>
        </svg>
      </div>

      <p class="store-name">GameLibrary</p>
      <p class="store-desc">Compressed games ready to install, reduced file sizes with no quality loss.</p>

      <div class="store-features">
        <span class="store-feature">Reduced download size</span>
        <span class="store-feature">Ready to install</span>
        <span class="store-feature">Saves disk space</span>
      </div>

      <button class="store-btn">
        Enter store
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M5 12h14M12 5l7 7-7 7"/>
        </svg>
      </button>
    </div>

  </div>

  <div class="warning-banner">
    <svg class="warning-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
      <line x1="12" y1="9" x2="12" y2="13"/>
      <line x1="12" y1="17" x2="12.01" y2="17"/>
    </svg>
    <p class="warning-text">
      <strong>Cover images may not load correctly.</strong>
      Some game covers might appear as placeholders due to missing images in the database or a slow internet connection. This does not affect downloading or gameplay.
    </p>
  </div>

</div>

<div id="fade-overlay"></div>

<script src="/js/select_store.js" defer></script>
</body>
</html>
'''
