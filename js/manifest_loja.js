(function(){
  var DEFAULTS={
    bgColor:'#08090c',grainIntensity:0,ambientLight:true,surfaceOpacity:3,
    borderRadius:12,fontBody:'Inter',fontDisplay:'Space Grotesk',fontScale:100,
    fontSmoothing:true,animations:true,animSpeed:400,sfxEnabled:true,
    // Estavam os quatro a false, e so nesta pagina e na loja dos
    // manifests. Nao era uma escolha: era uma lista de omissoes
    // copiada de um sitio onde o som ainda nao existia.
    sfxVolume:35,hoverSfx:true,pressSfx:true,keyboardSfx:true,
    loadingMusic:false,musicVolume:35,appVersion:'v5',appName:'Ludus',
    compactMode:false,storeLayout:'grid',showPrices:true,showMetacritic:true,
    showScreenshots:true,cacheTTL:3600,steamLang:'english'
  };
  var raw;try{raw=localStorage.getItem('sl_settings');}catch(e){raw=null;}
  var S=raw?Object.assign({},DEFAULTS,JSON.parse(raw)):Object.assign({},DEFAULTS);
  window.SL=S;
  var r=document.documentElement;
  r.style.setProperty('--sl-bg',S.bgColor);
  r.style.setProperty('--sl-radius',S.borderRadius+'px');
  r.style.setProperty('--sl-surface','rgba(255,255,255,'+(S.surfaceOpacity/100)+')');
  r.style.setProperty('--sl-anim-speed',S.animSpeed+'ms');
  r.style.setProperty('--sl-font-scale',(S.fontScale/100));
})();

'use strict';

const IMG_OVERRIDES = {};
function _getImgOverride(appId) { return IMG_OVERRIDES[String(appId)] || null; }
window.IMG_OVERRIDES = IMG_OVERRIDES;

const _coverSearchCache = (() => {
  try {
    const raw = sessionStorage.getItem('sl_cover_cache');
    return raw ? JSON.parse(raw) : {};
  } catch(e) { return {}; }
})();
function _saveCoverCache(id, url) {
  _coverSearchCache[id] = url;
  try { sessionStorage.setItem('sl_cover_cache', JSON.stringify(_coverSearchCache)); } catch(e) {}
}
const _coverSearchPending = new Set();

function _steamCoverUrls(id) {
  return [
    `/api/img?appid=${id}&type=library_600x900`,
    `/api/img?appid=${id}&type=capsule_616x353`,
    `/api/img?appid=${id}&type=header`,
  ];
}

function _applyCoverUrl(coverWrap, url) {
  if (!coverWrap || !coverWrap.isConnected) return;
  coverWrap.style.backgroundImage = `url('${url}')`;
  coverWrap.style.backgroundSize  = 'cover';
  coverWrap.style.backgroundPosition = 'center';
  coverWrap.dataset.coverSource = 'found';
}

function _searchCoverFallback(id, name, coverWrap) {
  const sid = String(id);
  if (_coverSearchCache.hasOwnProperty(sid)) {
    const url = _coverSearchCache[sid];
    if (url) _applyCoverUrl(coverWrap, url);
    return;
  }
  const coverUrl = `/api/cover-search/${id}?name=${encodeURIComponent(name||'')}`;
  _saveCoverCache(sid, coverUrl);
  _applyCoverUrl(coverWrap, coverUrl);
}

function _cardImgFallback(id, name) {
  const label = encodeURIComponent((name||'').slice(0,28).replace(/[<>&'"]/g,''));
  const h = Math.abs(Array.from(String(id)).reduce((a,c)=>a*31+c.charCodeAt(0),0)) % 360;
  const c1e = encodeURIComponent(`hsl(${215 + (h % 30)},34%,15%)`);
  const c2e = encodeURIComponent(`hsl(${218 + (h % 20)},30%,9%)`);
  return `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='460' height='215'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0' stop-color='${c1e}'/%3E%3Cstop offset='1' stop-color='${c2e}'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='460' height='215' fill='url(%23g)'/%3E%3Ctext x='50%25' y='46%25' dominant-baseline='middle' text-anchor='middle' fill='rgba(255,255,255,0.18)' font-size='13' font-family='Inter,sans-serif' font-weight='600'%3E${label}%3C/text%3E%3Ctext x='50%25' y='62%25' dominant-baseline='middle' text-anchor='middle' fill='rgba(255,255,255,0.07)' font-size='10' font-family='Inter,sans-serif'%3EIMAGEM INDISPON%C3%8DVEL%3C/text%3E%3C/svg%3E`;
}

function _loadCardCover(coverWrap, id, name, urls) {
  const ph = _cardImgFallback(id, name);
  const sid = String(id);
  if (_coverSearchCache.hasOwnProperty(sid) && _coverSearchCache[sid]) {
    _applyCoverUrl(coverWrap, _coverSearchCache[sid]);
    return;
  }
  const allUrls = [...urls];
  let idx = 0;
  function tryNext() {
    if (idx >= allUrls.length) {
      coverWrap.style.backgroundImage = `url('${ph}')`;
      coverWrap.style.backgroundSize = 'cover';
      coverWrap.style.backgroundPosition = 'center';
      if (!_getImgOverride(id)) _searchCoverFallback(id, name, coverWrap);
      return;
    }
    const src = allUrls[idx++];
    const img = new Image();
    img.onload = () => {
      coverWrap.style.backgroundImage = `url('${src}')`;
      coverWrap.style.backgroundSize = 'cover';
      coverWrap.style.backgroundPosition = 'center';
      _saveCoverCache(sid, src);
    };
    img.onerror = tryNext;
    img.src = src;
  }
  tryNext();
}

function _loadCoverForCard(card) {
  const id = card.dataset.coverId;
  const name = card.dataset.coverName || '';
  const coverWrap = card.querySelector('.cover-wrap');
  if (!coverWrap) return;
  const _override = _getImgOverride(id);
  const urls = _override
    ? [_override.normal, ..._steamCoverUrls(id)]
    : _steamCoverUrls(id);
  _loadCardCover(coverWrap, id, name, urls);
}

let _coverObserver;
function _getCoverObserver() {
  if (_coverObserver !== undefined) return _coverObserver;
  if (!('IntersectionObserver' in window)) { _coverObserver = null; return null; }
  _coverObserver = new IntersectionObserver(entries => {
    entries.forEach(en => {
      if (!en.isIntersecting) return;
      _coverObserver.unobserve(en.target);
      _loadCoverForCard(en.target);
    });
  }, { root: document.getElementById('page'), rootMargin: '600px 400px', threshold: 0 });
  return _coverObserver;
}

function _initCardCovers(target) {
  const cards = Array.isArray(target) ? target : target.querySelectorAll('[data-cover-id]');
  const obs = _getCoverObserver();
  cards.forEach(card => {
    if (card.dataset.coverLoaded) return;
    card.dataset.coverLoaded = '1';
    if (obs) obs.observe(card);
    else _loadCoverForCard(card);
  });
}

let ALL_GAMES = [];
let searchQuery = '';
let currentLayout = 'grid';
let _searchDebounce = null;
let _renderGen = 0;
const MAX_CARDS = 120;

let heroGames = [];
let heroIdx = 0;
let heroTimer = null;
let currentGame = null;
let _heroGen = 0;
const _heroSsCache = {};

function esc(s) {
  return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

function setStatus(txt) {
  const el = document.getElementById('status-txt');
  if (el) el.textContent = txt;
}

function renderMessage(kind, text) {
  const grid = document.getElementById('games-grid');
  if (!grid) return;
  if (kind === 'loading') {
    grid.innerHTML = `<div class="grid-loading"><div class="spinner"></div>${esc(text || 'Loading catalogue...')}</div>`;
  } else if (kind === 'empty') {
    grid.innerHTML = `<div class="grid-empty">
      <div class="grid-empty-title">No games found</div>
      <div class="grid-empty-sub">Tenta outro termo de pesquisa.</div>
    </div>`;
  } else if (kind === 'error') {
    grid.innerHTML = `<div class="grid-empty">
      <div class="grid-empty-title">Could not load</div>
      <div class="grid-empty-sub">${esc(text || '')}</div>
      <button class="grid-error-btn" onclick="loadGames()">Try again</button>
    </div>`;
  }
}

const GAMES_CACHE_KEY = 'sl_games_cache_v1';
function _readGamesCache() {
  try {
    const raw = sessionStorage.getItem(GAMES_CACHE_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    return Array.isArray(d.games) && d.games.length ? d.games : null;
  } catch(e) { return null; }
}
function _writeGamesCache(games) {
  try { sessionStorage.setItem(GAMES_CACHE_KEY, JSON.stringify({ t: Date.now(), games })); }
  catch(e) {}
}
function _sameCatalogue(a, b) {
  return a && b && a.length === b.length &&
    (!a.length || (a[0].id === b[0].id && a[a.length-1].id === b[b.length-1].id));
}

function _applyGames(games) {
  // Os jogos da Epic não têm manifest do Steam: aqui só podiam falhar.
  ALL_GAMES = games.filter(g => g.store !== 'epic');
  document.getElementById('tb-stats').textContent = ALL_GAMES.length + ' games';
  setStatus('Ready');
  _loadHighlights(ALL_GAMES);
  render();
}

// Estado do manifest de cada jogo já verificado (/api/manifest/availability).
// Os destaques eram os primeiros jogos do catálogo -- lançamentos recentes que
// quase nunca têm manifest ainda --, por isso a loja abria a recomendar jogos
// que davam erro ao instalar.
const MANIFEST_STATE = {};
const HIGHLIGHT_POOL = 40;
const _STATE_ORDER = { disponivel: 0, desconhecido: 1, so_chaves: 2 };
let _highlightGen = 0;

function _markUnavailableCards(cards) {
  (cards || document.querySelectorAll('[data-cover-id]')).forEach(card => {
    if (MANIFEST_STATE[card.dataset.coverId] !== 'indisponivel') return;
    if (card.classList.contains('no-manifest')) return;
    card.classList.add('no-manifest');
    card.title = 'No manifest available for this game yet';
    const idEl = card.querySelector('.card-id');
    if (idEl) idEl.textContent += ' · No manifest';
  });
}

async function _loadHighlights(games) {
  const myGen = ++_highlightGen;
  const pool = games.slice(0, HIGHLIGHT_POOL);
  try {
    const resp = await fetch('/api/manifest/availability', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: pool.map(g => g.id) }),
    });
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    Object.assign(MANIFEST_STATE, (await resp.json()).games || {});
  } catch (e) {
    // Sem resposta não se esconde nada: fica como era.
    if (myGen === _highlightGen) { initHero(games); renderFeatured(games); }
    return;
  }
  if (myGen !== _highlightGen) return;
  const rank = g => _STATE_ORDER[MANIFEST_STATE[String(g.id)]];
  const withManifest = pool.filter(g => rank(g) !== undefined)
                           .sort((a, b) => rank(a) - rank(b));
  ['hero-section', 'featured-section'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('no-highlights', !withManifest.length);
  });
  if (withManifest.length) { initHero(withManifest); renderFeatured(withManifest); }
  _markUnavailableCards();
}

async function loadGames() {
  const cached = _readGamesCache();
  if (cached) _applyGames(cached);
  else { setStatus('Loading catalogue…'); renderMessage('loading'); }
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);
    const resp = await fetch('/api/games', { signal: controller.signal });
    clearTimeout(timeoutId);
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    const data = await resp.json();
    const fresh = Array.isArray(data) ? data : (data.games || []);
    _writeGamesCache(fresh);
    if (!_sameCatalogue(cached, fresh)) _applyGames(fresh);
  } catch(e) {
    if (cached) { setStatus('Offline — showing the cached catalogue'); return; }
    const msg = (e.name === 'AbortError')
      ? 'The server timed out. Check that the backend is running.'
      : (e.message || e);
    setStatus('Failed to load the catalogue');
    renderMessage('error', msg);
  }
}

function initHero(games) {
  heroGames = [...games].slice(0, 8);
  if (!heroGames.length) return;
  heroIdx = 0;
  renderHeroDots();
  showHeroSlide(0);
  if (heroTimer) clearInterval(heroTimer);
  heroTimer = setInterval(() => showHeroSlide((heroIdx + 1) % Math.max(heroGames.length, 1)), 7000);
}

function renderHeroDots() {
  const d = document.getElementById('hero-dots');
  if (!d) return;
  d.innerHTML = heroGames.map((_,i) => `<div class="h-dot${i===0?' active':''}" data-arg0="${esc(i)}" onclick="event.stopPropagation();showHeroSlide(Number(this.dataset.arg0))"></div>`).join('');
}

function showHeroSlide(i) {
  heroIdx = i;
  const g = heroGames[i];
  if (!g) return;
  currentGame = g;

  const myGen = ++_heroGen;

  const imgEl = document.getElementById('hero-img');
  const panelEl = document.getElementById('hero-panel');
  if (!imgEl || !panelEl) return;

  imgEl.classList.add('fading');
  panelEl.classList.add('fading');

  setTimeout(() => {
    if (myGen !== _heroGen) return;

    const _override = _getImgOverride(g.id);
    const heroUrls = [
      _override && _override.header,
      `/api/img?appid=${g.id}&type=capsule_616x353`,
      `/api/img?appid=${g.id}&type=header`,
      `/api/cover-search/${g.id}?shape=landscape`,
    ].filter(Boolean);
    let hi = 0;
    function tryHeroImg() {
      if (myGen !== _heroGen) return;
      if (hi >= heroUrls.length) {
        const h = Math.abs(Array.from(String(g.id)).reduce((a,c)=>a*31+c.charCodeAt(0),0)) % 360;
        imgEl.style.backgroundImage = `linear-gradient(135deg, hsl(${215 + (h % 30)},34%,15%), hsl(${218 + (h % 20)},30%,9%))`;
        return;
      }
      const probe = new Image();
      probe.onload = () => { if (myGen === _heroGen) imgEl.style.backgroundImage = `url('${probe.src}')`; };
      probe.onerror = () => { hi++; tryHeroImg(); };
      probe.src = heroUrls[hi++];
    }
    tryHeroImg();

    const titleEl = document.getElementById('hero-title');
    const badgeEl = document.getElementById('hero-badge');
    const thumbsDiv = document.getElementById('hero-thumbs');

    if (titleEl) titleEl.textContent = g.name;
    if (badgeEl) badgeEl.textContent = (g.genres||[]).slice(0,2).join(' · ') || 'EM DESTAQUE';

    if (thumbsDiv) {
      const fallback = `/api/img?appid=${g.id}&type=capsule_616x353`;
      thumbsDiv.innerHTML = [0,1,2,3].map(() => `<div class="hero-thumb" style="background-image:url('${esc(fallback)}')"></div>`).join('');
      loadHeroScreenshots(g.id, myGen, thumbsDiv);
    }

    document.querySelectorAll('.h-dot').forEach((dot,j) => dot.classList.toggle('active', j===i));
    imgEl.classList.remove('fading');
    panelEl.classList.remove('fading');
  }, 400);
}

async function loadHeroScreenshots(appId, gen, thumbsDiv) {
  if (_heroSsCache[appId]) { if (gen === _heroGen) applyHeroThumbs(thumbsDiv, _heroSsCache[appId], appId, gen); return; }

  let shots = null;

  try {
    const r = await fetch('/api/game/' + appId + '/details');
    if (r.ok) {
      const d = await r.json();
      if (d.screenshots && d.screenshots.length) shots = d.screenshots.slice(0,4);
    }
  } catch(e) {}

  if (!shots) {
    try {
      const r = await fetch(`https://store.steampowered.com/api/appdetails?appids=${appId}&filters=screenshots`, {cache:'force-cache'});
      if (r.ok) {
        const d = await r.json();
        const data = d[String(appId)];
        if (data && data.success && data.data && data.data.screenshots && data.data.screenshots.length) {
          shots = data.data.screenshots.slice(0,4).map(s => s.path_full || s.path_thumbnail);
        }
      }
    } catch(e) {}
  }

  if (!shots || !shots.length) {
    const fallback = `/api/img?appid=${appId}&type=capsule_616x353`;
    shots = [fallback, fallback, fallback, fallback];
  }

  _heroSsCache[appId] = shots;
  if (gen === _heroGen) applyHeroThumbs(thumbsDiv, shots, appId, gen);
}

function applyHeroThumbs(thumbsDiv, shots, appId, gen) {
  const fallback = `/api/img?appid=${appId}&type=capsule_616x353`;
  const ph = _cardImgFallback(appId, '');
  const divs = thumbsDiv.querySelectorAll('.hero-thumb');
  shots.forEach((src, i) => {
    if (!divs[i]) return;
    const img = new Image();
    img.onload = () => { if (gen === _heroGen && divs[i]) divs[i].style.backgroundImage = `url('${src}')`; };
    img.onerror = () => {
      if (gen === _heroGen && divs[i]) divs[i].style.backgroundImage = `url('${fallback}'), url('${ph}')`;
    };
    img.src = src;
  });
}

function heroAction(action) {
  if (!currentGame) return;
  goDetails(currentGame.id);
}

function featCardHTML(g) {
  const genre = (g.genres && g.genres[0]) ? g.genres[0] : '';
  return `
    <div class="feat-card" data-cover-id="${g.id}" data-cover-name="${esc(g.name)}" data-arg0="${esc(g.id)}" onclick="goDetails(this.dataset.arg0)">
      <div class="cover-wrap">
        ${genre ? `<span class="card-genre-badge">${esc(genre)}</span>` : ''}
      </div>
      <div class="card-body">
        <div class="card-title" translate="no" title="${esc(g.name)}">${esc(g.name)}</div>
        <div class="card-id">ID ${g.id}</div>
      </div>
    </div>`;
}

function renderFeatured(list) {
  const games = (list || []).slice(0, 9);
  const el = document.getElementById('row-featured');
  const cnt = document.getElementById('count-featured');
  if (cnt) cnt.textContent = games.length + ' games';
  if (!el) return;
  el.innerHTML = games.map(g => featCardHTML(g)).join('');
  _initCardCovers(el);
}

function gameCardHTML(g, i) {
  const genre = (g.genres && g.genres[0]) ? g.genres[0] : '';
  return `
    <div class="game-card" data-cover-id="${g.id}" data-cover-name="${esc(g.name)}" data-arg0="${esc(g.id)}" onclick="goDetails(this.dataset.arg0)" style="animation-delay:${Math.min(i*18,400)}ms">
      <div class="cover-wrap">
        ${genre ? `<span class="card-genre-badge">${esc(genre)}</span>` : ''}
      </div>
      <div class="card-body">
        <div class="card-title" translate="no" title="${esc(g.name)}">${esc(g.name)}</div>
        <div class="card-id">ID ${g.id}</div>
      </div>
    </div>`;
}

function render() {
  try {
    let list = ALL_GAMES;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(g =>
        (g.name||'').toLowerCase().includes(q) ||
        (g.genres||[]).some(gn => (gn||'').toLowerCase().includes(q)) ||
        String(g.id||'').includes(q)
      );
    }

    const grid = document.getElementById('games-grid');
    document.getElementById('count-todos').textContent = list.length + ' games';
    const resultsEl = document.getElementById('status-results');
    if (resultsEl) resultsEl.textContent = list.length + ' games';
    grid.classList.toggle('layout-list', currentLayout === 'list');

    if (!list.length) {
      renderMessage('empty');
      return;
    }

    const show  = list.slice(0, MAX_CARDS);
    const extra = list.length - show.length;
    const myGen = ++_renderGen;
    const CHUNK = 60;
    grid.innerHTML = '';
    let offset = 0;

    const raf = window.requestAnimationFrame || function(cb){ return setTimeout(cb, 0); };

    function next() {
      try {
        if (myGen !== _renderGen) return;
        const slice = show.slice(offset, offset + CHUNK);
        if (!slice.length) {
          if (extra > 0) {
            const note = document.createElement('div');
            note.style.cssText = 'grid-column:1/-1;text-align:center;padding:16px 0;font-size:12px;color:var(--text-3);letter-spacing:1.5px;text-transform:uppercase';
            note.textContent = '+' + extra + ' jogos \u2014 usa a pesquisa para filtrar';
            grid.appendChild(note);
          }
          return;
        }
        const frag = document.createDocumentFragment();
        const added = [];
        slice.forEach((g, idx) => {
          const div = document.createElement('div');
          div.innerHTML = gameCardHTML(g, offset + idx).trim();
          if (div.firstElementChild) { added.push(div.firstElementChild); frag.appendChild(div.firstElementChild); }
        });
        grid.appendChild(frag);
        _initCardCovers(added);
        _markUnavailableCards(added);
        offset += CHUNK;
        if (offset < show.length) raf(next);
      } catch (errInner) {
        console.error('[render/next] erro:', errInner);
        renderMessage('error', errInner.message || errInner);
      }
    }
    next();
  } catch (err) {
    console.error('[render] erro:', err);
    renderMessage('error', err.message || err);
  }
}

function setLayout(mode) {
  currentLayout = mode;
  document.getElementById('layout-grid-btn').classList.toggle('active', mode === 'grid');
  document.getElementById('layout-list-btn').classList.toggle('active', mode === 'list');
  render();
}

function toggleHighlightSections(isSearching) {
  const hero = document.getElementById('hero-section');
  const featured = document.getElementById('featured-section');
  if (hero) hero.classList.toggle('search-hidden', isSearching);
  if (featured) featured.classList.toggle('search-hidden', isSearching);
}

function syncSearch(val) {
  searchQuery = val;
  document.getElementById('tb-search').value = val;
  document.getElementById('grid-search').value = val;
  toggleHighlightSections(!!val.trim());
  clearTimeout(_searchDebounce);
  _searchDebounce = setTimeout(render, 120);
}

function goDetails(gameId) {
  window.location.href = '/manifest_details?id=' + encodeURIComponent(gameId);
}

function goHome() { window.location.href = '/'; }
function goCatalogue() { window.location.href = '/catalogue'; }

function initToolbarSticky() {
  const tb = document.querySelector('.games-toolbar');
  if (!tb) return;

  const sentinel = document.createElement('div');
  sentinel.style.cssText = 'position:relative;height:1px;margin-bottom:-1px;pointer-events:none;';
  tb.parentNode.insertBefore(sentinel, tb);

  const root = document.getElementById('page');
  if (!root) return;

  const obs = new IntersectionObserver(
    ([entry]) => { tb.classList.toggle('stuck', !entry.isIntersecting); },
    { root, threshold: 0, rootMargin: '-13px 0px 0px 0px' }
  );
  obs.observe(sentinel);
}

function _getProfileId() {
  try { return localStorage.getItem('selectedProfileId') || ''; } catch(_) { return ''; }
}

let _quotaCountdownTimer = null;
function _startQuotaCountdown(nextSlotAtISO) {
  if (_quotaCountdownTimer) clearInterval(_quotaCountdownTimer);
  const label = document.getElementById('quota-label');
  const fill  = document.getElementById('quota-bar-fill');
  if (!nextSlotAtISO) return;
  const target = new Date(nextSlotAtISO).getTime();
  function tick() {
    const diff = Math.max(0, target - Date.now());
    if (diff === 0) {
      clearInterval(_quotaCountdownTimer);
      _quotaCountdownTimer = null;
      updateQuotaBar();
      return;
    }
    const h = Math.floor(diff / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    const s = Math.floor((diff % 60000) / 1000);
    const hms = (h > 0 ? h + 'h ' : '') + String(m).padStart(2,'0') + 'm ' + String(s).padStart(2,'0') + 's';
    if (label) label.textContent = 'Slot em: ' + hms;
    if (fill)  fill.style.background = '#ff5f56';
  }
  tick();
  _quotaCountdownTimer = setInterval(tick, 1000);
}

function _renderQuotaBar(q) {
  const chip  = document.getElementById('quota-chip');
  const label = document.getElementById('quota-label');
  const plan  = document.getElementById('quota-plan');
  const fill  = document.getElementById('quota-bar-fill');
  if (!chip || !q || typeof q.remaining !== 'number') { if (chip) chip.style.display='none'; return; }
  const used      = q.used || 0;
  const limit     = q.limit || 1;
  const remaining = q.remaining;
  const pct = Math.max(0, Math.min(100, Math.round((used / limit) * 100)));
  if (plan) plan.textContent = (q.plan === 'premium') ? 'Premium' : 'Free';
  fill.style.width = pct + '%';
  const ratio = remaining / limit;
  fill.style.background = remaining <= 0 ? '#ff5f56' : (ratio <= 0.25 ? '#ff9f0a' : 'var(--accent-blue,#0A60D6)');
  chip.style.display = 'flex';
  if (remaining <= 0 && q.nextSlotAt) {
    _startQuotaCountdown(q.nextSlotAt);
  } else {
    if (_quotaCountdownTimer) { clearInterval(_quotaCountdownTimer); _quotaCountdownTimer = null; }
    if (label) label.textContent = remaining + ' / ' + limit;
  }
}
async function updateQuotaBar() {
  const pid = _getProfileId();
  try {
    const r = await fetch('/api/manifest/download-quota?profileId=' + encodeURIComponent(pid));
    const q = await r.json();
    if (q && q.ok) _renderQuotaBar(q);
    else _renderQuotaBar({ ok:true, plan:'free', limit:15, used:0, remaining:15 });
  } catch(_) {
    const chip = document.getElementById('quota-chip');
    if (chip) chip.style.display = 'none';
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const S = window.SL || {};
  document.body.style.webkitFontSmoothing = S.fontSmoothing !== false ? 'antialiased' : 'auto';
  initToolbarSticky();
  loadGames();
  updateQuotaBar();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (heroTimer) { clearInterval(heroTimer); heroTimer = null; }
  } else {
    if (!heroTimer && heroGames.length) {
      heroTimer = setInterval(() => showHeroSlide((heroIdx + 1) % Math.max(heroGames.length, 1)), 7000);
    }
    updateQuotaBar();
  }
});
