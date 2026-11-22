





FONTES_HTML = r'''<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Ludus — Sources</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap" rel="stylesheet" media="print" onload="this.media='all'">
<link rel="stylesheet" href="/css/theme.css">
<link rel="stylesheet" href="/css/fontes_page.css">
<link rel="stylesheet" href="/css/store-ui.css"><link rel="stylesheet" href="/css/consola.css">

<script src="/js/fontes_page.js" defer></script>
</head>
<body>


  

  <div id="page">
    <div id="topbar">
      <button id="back-btn" onclick="go('/menu')">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M19 12H5"/><polyline points="12 19 5 12 12 5"/></svg>
        Menu
      </button>
      <div class="t-div"></div>
      <div id="brand" style="color:var(--sl-fg)">Ludus</div>
      <div class="t-div"></div>
      <div class="t-tab">Sources</div>
      <div class="t-spacer"></div>
      <div id="t-clock"></div>
    </div>

    <div id="main">

      <div id="src-head">
        <div class="src-heading-row">
          <h1 id="src-title">Sources</h1>
          <a id="find-sources-btn" href="https://luduslauncher.store/sources" target="_blank" rel="noopener noreferrer">
            <span>Find sources</span>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M7 7h10v10"/></svg>
          </a>
        </div>
        <p id="src-sub">As listas onde o Ludus procura downloads · <b id="count-active">0</b> ligadas de <b id="count-loja">0</b></p>
        <div id="src-tally" aria-hidden="true"></div>
      </div>

      <div id="custom-add-row">
        <input id="custom-url-input" type="text"
          placeholder="Paste a source .json URL"
          autocomplete="off" spellcheck="false">
        <button id="custom-add-btn">Adicionar</button>
      </div>

      <div id="src-grid"></div>
      <div id="src-empty" style="display:none;">You have no sources yet. Ludus does not include any: paste the .json URL of a source you trust above to add the first one.</div>

    </div>
  </div>

  <div id="fo"></div>
  <div id="toast"></div>

  
</body>
</html>'''






import urllib.parse as _ul
import requests as _http_req


BT_TRACKERS = ",".join([
    "udp://tracker.opentrackr.org:1337/announce",
    "udp://open.stealth.si:80/announce",
    "udp://tracker.openbittorrent.com:6969/announce",
    "udp://tracker.torrent.eu.org:451/announce",
    "udp://open.demonii.com:1337/announce",
    "udp://exodus.desync.com:6969/announce",
    "udp://tracker.moeking.me:6969/announce",
    "udp://tracker.dler.org:6969/announce",
    "udp://tracker.tiny-vps.com:6969/announce",
    "udp://tracker.leech.ie:1337/announce",
    "udp://tracker.cyberia.is:6969/announce",
    "udp://explodie.org:6969/announce",
    "udp://movies.zsw.ca:6969/announce",
    "udp://tracker-udp.gbitt.info:80/announce",
    "udp://tracker.auctor.tv:6969/announce",
    "udp://tracker.bittor.pw:1337/announce",
    "udp://retracker01-msk-virt.corbina.net:80/announce",
    "https://tracker.gbitt.info/announce",
    "https://tracker1.520.jp/announce",
    "https://tracker.tamersunion.org:443/announce",
    "https://tr.ready4.icu/announce",
    "wss://tracker.openwebtorrent.com",
    "wss://tracker.btorrent.xyz",
])

_TRACKER_LIST = [t.strip() for t in BT_TRACKERS.split(',') if t.strip()]


_UNSUPPORTED_HOSTS = {
    'mediafire.com',
    'mega.nz', 'mega.co.nz',
    '1fichier.com',
    'uploaded.net', 'ul.to',
    'rapidgator.net',
    'nitroflare.com',
    'filefox.cc',
    'ddownload.com',
    'katfile.com',
    'fileland.me',
    'turbobit.net',
    'hitfile.net',
    'fileboom.me',
    'filejoker.net',
    'datanodes.to',
    'clicknupload.co',
    'drop.download',
    'hexupload.net',
    'vikingfile.com',
    'racaty.fun',
    'racaty.net',
    'multiup.io',
    'multiup.us',
    'send.cm',
}

