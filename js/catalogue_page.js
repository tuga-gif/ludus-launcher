(function(){
  var DEFAULTS={
    bgColor:'#08090c',grainIntensity:0,ambientLight:true,surfaceOpacity:3,
    borderRadius:12,fontBody:'Inter',fontDisplay:'Space Grotesk',fontScale:100,
    fontSmoothing:true,animations:true,animSpeed:400,sfxEnabled:false,
    sfxVolume:35,hoverSfx:false,pressSfx:false,keyboardSfx:false,
    loadingMusic:false,musicVolume:35,appVersion:'v5',appName:'Ludus',
    compactMode:false,storeLayout:'grid',showPrices:true,showMetacritic:true,
    showScreenshots:true,cacheTTL:3600,steamLang:'english'
  };
  var raw;try{raw=localStorage.getItem('sl_settings');}catch(e){raw=null;}
  var S=Object.assign({},DEFAULTS);
  try{ if(raw) Object.assign(S,JSON.parse(raw)); }catch(e){}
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

function _getImgOverride(appId) {
  return IMG_OVERRIDES[String(appId)] || null;
}

window.IMG_OVERRIDES = IMG_OVERRIDES;

const AWARD_WINNERS = ['1145360','504230','367520','413150','391540','268910','753640','653530','304430','736260','646570','1794680','1868140','2231450','2379780','257850','683320','219150','239030','105600','588650','250900','460950','424840','253230','322330'];
const NEW_RELEASES  = ['4080220','3357650','3751950','2483190','3764200','3768760','2215200','3321460','1962700','2406770','4435490','2622380','3241660','1030300','3159330','2358720'];
const HERO_GAMES = ['1091500','1245620','1174180','271590','1086940','1551360'];
// «Em destaque»: jogos conhecidos, escolhidos à mão. O catálogo não traz
// popularidade e começa pelas novidades da Steam, que estão cheias de jogos
// de fanservice obscuros -- era isso que a prateleira mostrava.
const FEATURED_GAMES = ['1091500','1245620','1086940','2358720','1903340','271590','1174180','1593500',
  '292030','2050650','553850','1145360','413150','367520','1030300','2379780','1623730','990080',
  '2246340','2622380','1817070','1888930','2215430','1659040','2183900','105600','1868140','1794680',
  '504230','268910','588650','646570','391540','1313140','1966720','3164500','3527290','892970',
  '1326470','1172620','1462040','1222140','1551360','1426210','728880','477160','2231450','1150690',
  '1290000','837470','1135690','1455840','753640','739630','289070','1364780'];
const REC_FEATURED_GAMES = ['1593500','292030','1817070','2050650','990080','1888930','2215430','2358720'];

// Aproveitar o índice da loja e os jogos que passaram os filtros do catálogo.
function escolherMontra(ids, limite, excluir = []) {
  const vistos = new Set(excluir.map(g => String(g.id)));
  const lista = [];
  for (const g of _byIds(ids.concat(FEATURED_GAMES))) {
    if (vistos.has(String(g.id))) continue;
    vistos.add(String(g.id));
    lista.push(g);
    if (lista.length === limite) break;
  }
  return lista;
}

let montraPausada = false;
function podeRodar(el) {
  if (!el || document.hidden || montraPausada || el.matches(':hover, :focus-within')) return false;
  if (document.documentElement.dataset.motion === 'off') return false;
  if (document.documentElement.dataset.motion !== 'on' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
  const rect = el.getBoundingClientRect();
  return rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight;
}

// O jogo da caixa grande do Spotlight, escolhido à mão (ver tests/test_jogo_do_spotlight.py).
const SPOTLIGHT = '1145360';
let allGames = [], filteredGames = [], sourcesData = [];
let currentGame = null;
let heroGames = [], heroIdx = 0, heroTimer = null;
let mainHeroGames = [], mainHeroIdx = 0, mainHeroTimer = null, currentMainHeroGame = null;
let recGames = [], recIdx = 0, recTimer = null, currentRecGame = null;
let currentLayout = 'grid', currentFilter = 'all';
let featGenre = 'All', gridGenre = 'All', _topGenres = [], _rndIdx = 0;

/* ── Voltar ao sítio de onde se saiu ──────────────────────────────────────
 *
 * Espreitar um jogo recarrega a loja inteira (o `openDetail` faz
 * `location.replace`), e ela voltava sempre ao cimo. Quem tinha descido até ao
 * «Surpreende-me» tinha de descer tudo outra vez a cada jogo que abria -- e o
 * sorteio mudava pelo caminho, portanto nem era o mesmo jogo que lá estava.
 *
 * Guarda-se a altura e o sorteio ao sair, e repõem-se à chegada. O sítio é
 * lido uma vez só: entrar na loja de propósito começa no cimo, como deve. */
const _SITIO_DA_LOJA = 'sl_loja_sitio';
let _sitioDeVolta = null;
try {
  _sitioDeVolta = JSON.parse(sessionStorage.getItem(_SITIO_DA_LOJA) || 'null');
  sessionStorage.removeItem(_SITIO_DA_LOJA);
} catch (e) {}
if (_sitioDeVolta && Number.isInteger(_sitioDeVolta.rnd)) _rndIdx = _sitioDeVolta.rnd;
// A grelha tem de voltar com o tamanho que tinha, ou o sítio já não existe.
let _naGrelha = (_sitioDeVolta && Number(_sitioDeVolta.n)) || 0;

/* Quem rola não é a janela: é o `#ls-page`. Guardar o `window.scrollY` dava
 * sempre zero. */
function _rolo() { return document.getElementById('ls-page'); }

window.addEventListener('pagehide', function () {
  const rolo = _rolo();
  if (!rolo) return;
  try {
    sessionStorage.setItem(_SITIO_DA_LOJA, JSON.stringify({
      y: Math.round(rolo.scrollTop || 0), rnd: _rndIdx, n: _naGrelha,
    }));
  } catch (e) {}
});

/* As capas chegam depois da grelha e a página vai crescendo: insiste-se até lá
 * chegar, em vez de saltar uma vez para um sítio que ainda não existe. Se a
 * pessoa mexer na roda pelo meio, o sítio passa a ser dela. */
function _voltarAoSitio() {
  const alvo = _sitioDeVolta && _sitioDeVolta.y, rolo = _rolo();
  _sitioDeVolta = null;
  if (!alvo || !rolo) return;
  let tentativas = 0, desistir = false;
  const mexeu = () => { desistir = true; };
  window.addEventListener('wheel', mexeu, { passive: true, once: true });
  (function por() {
    if (desistir || tentativas++ > 20) { window.removeEventListener('wheel', mexeu); return; }
    rolo.scrollTop = alvo;
    if (Math.abs((rolo.scrollTop || 0) - alvo) > 2) { setTimeout(por, 100); return; }
    window.removeEventListener('wheel', mexeu);
  })();
}
let activeSourceFilter = null;
let _renderGen = 0;
let _onRenderDone = null;

let _cardSourceCache = {};
let _srcBatchTimer = null;
let _srcBatchPending = {};

const _SRC_CACHE_KEY = 'sl_src_cache_v2';
const _SRC_CACHE_TTL = 6 * 3600 * 1000;
const _SRC_CHUNK       = 24;
const _SRC_CONCURRENCY = 3;
let _srcSaveTimer = null;

function _srcSig() { return getActiveSources().slice().sort().join(','); }

function _loadSrcCache() {
  try {
    const o = JSON.parse(localStorage.getItem(_SRC_CACHE_KEY) || 'null');
    if (o && o.sig === _srcSig() && (Date.now() - o.ts) < _SRC_CACHE_TTL && o.data) {
      _cardSourceCache = o.data;
    }
  } catch(e) {}
}
function _saveSrcCache() {
  clearTimeout(_srcSaveTimer);
  _srcSaveTimer = setTimeout(() => {
    try { localStorage.setItem(_SRC_CACHE_KEY, JSON.stringify({ sig: _srcSig(), ts: Date.now(), data: _cardSourceCache })); } catch(e) {}
  }, 400);
}

function _queueSourceBatch(games) {
  games.forEach(g => { if (!_cardSourceCache.hasOwnProperty(String(g.id))) _srcBatchPending[String(g.id)] = g.name; });
  clearTimeout(_srcBatchTimer);
  _srcBatchTimer = setTimeout(_flushSourceBatch, 60);
}

async function _flushSourceBatch() {
  const activeIds = getActiveSources();
  if (!activeIds.length) return;
  const entries = Object.entries(_srcBatchPending);
  if (!entries.length) return;
  _srcBatchPending = {};

  const chunks = [];
  for (let i = 0; i < entries.length; i += _SRC_CHUNK) chunks.push(entries.slice(i, i + _SRC_CHUNK));

  let ci = 0;
  async function worker() {
    while (ci < chunks.length) {
      const chunk = chunks[ci++];
      const games = chunk.map(([id, name]) => ({ id: Number(id), name }));
      try {
        const r = await api('/api/search-versions-bulk', {
          method: 'POST', _silent: true,
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({ games, activeSources: activeIds })
        });
        const results = r.results || {};
        chunk.forEach(([id]) => {
          const sources = results[id];
          _cardSourceCache[id] = (sources && sources.length) ? sources : null;
          document.querySelectorAll(`[data-cover-id="${id}"]`).forEach(_applySourceBadge);
        });
        _saveSrcCache();
      } catch(e) {
      }
    }
  }

  const workers = [];
  for (let w = 0; w < Math.min(_SRC_CONCURRENCY, chunks.length); w++) workers.push(worker());
  await Promise.all(workers);
}

function _applySourceBadge(card) {
  const id = String(card.dataset.coverId);
  const names = _cardSourceCache[id];
  const el = card.querySelector('.ls-cardbadge-src');
  if (!el) return;
  if (names && names.length) {
    el.textContent = names.length === 1 ? '1 fonte' : (names.length + ' fontes');
    el.classList.add('on');
  } else {
    el.classList.remove('on');
  }
}

function _loadVisibleSources(gameList) {
  if (!getActiveSources().length) return;
  const seen = new Set();
  const games = [];
  document.querySelectorAll('[data-cover-id]').forEach(card => {
    const id = card.dataset.coverId;
    if (!id || seen.has(id)) return;
    seen.add(id);
    if (!_cardSourceCache.hasOwnProperty(id)) {
      games.push({ id: Number(id), name: card.dataset.coverName || '' });
    }
  });
  if (!games.length) {
    if (!document.querySelector('[data-cover-id]')) _onRenderDone = () => _loadVisibleSources(gameList);
    return;
  }
  _queueSourceBatch(games);
}

let downloadDir = '', selectedExes = {};
let dropTimeout = null, filterTimer = null;
let _dlPollTimer = null;
const _dlState = {};
// Quantos jogos a grelha mostra de cada vez, e até onde cresce sozinha a
// descer. Daí em diante há um botão: sem isso nunca se chegava ao fim.
const MAX_CARDS = 60;
const GRELHA_SOZINHA_ATE = 480;

function esc(s) {
  return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}
function escA(s) { return esc(s); }
function escU(s) { return encodeURIComponent(s||''); }
const setStatus = msg => { const el = document.getElementById('status-txt'); if(el) el.textContent = msg; };

async function api(path, opts) {
  opts = opts || {}; opts.headers = opts.headers || {};

  const timeoutMs = (opts._silent) ? 10000 : 90000;
  const ctrl = new AbortController();
  const tid   = setTimeout(() => ctrl.abort(), timeoutMs);
  opts.signal = ctrl.signal;
  let res;
  try {
    res = await fetch(path, opts);
  } catch(e) {
    clearTimeout(tid);
    if (e.name === 'AbortError') {
      console.error('[API] TIMEOUT:', path);
      if (opts._silent) throw e;
      throw new Error('O servidor demorou demasiado a responder. Tenta novamente.');
    }
    console.error('[API] fetch error:', path, e);
    throw e;
  }
  clearTimeout(tid);
  // Nao registar o corpo da resposta: passavam por aqui o perfil, a
  // biblioteca e tudo o que as rotas /api devolvem.
  const text = await res.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch(e) {
    throw new Error('Resposta inválida do servidor (HTTP ' + res.status + '): ' + text.slice(0,120));
  }
  if (!res.ok) {
    const msg = (parsed && parsed.error) ? parsed.error : ('HTTP ' + res.status);
    console.error('[API] erro', res.status, path, msg);
    throw new Error(msg);
  }
  return parsed;
}

function goHome() { window.location.href = '/'; }
function goDownloadsPage() { window.location.href = '/downloads'; }
function goBack() { window.location.href = '/select-store'; }

function _paintStoreAccount(name, avatar) {
  const nameEl = document.getElementById('ls-user-name');
  if (nameEl && name) nameEl.textContent = name;
  const avEl = document.querySelector('.ls-user-av');
  if (avEl && avatar) {
    avEl.style.backgroundImage = "url('" + avatar + "')";
    avEl.style.backgroundSize = 'cover';
    avEl.style.backgroundPosition = 'center';
    avEl.textContent = '';
  }
}

async function loadStoreAccount() {
  let pid = '';
  try { pid = localStorage.getItem('selectedProfileId') || ''; } catch(e) {}
  try {
    const cached = JSON.parse(localStorage.getItem('sl_active_profile') || 'null');
    if (cached && cached.username) {
      _paintStoreAccount(cached.username, cached.avatar_url);
      if (!pid && cached.id) pid = cached.id;
    }
  } catch(e) {}
  if (!pid) return;
  try {
    const r = await api('/api/store/account?profile_id=' + encodeURIComponent(pid));
    if (r && r.ok && r.username) _paintStoreAccount(r.username, r.avatar_url);
  } catch(e) {}
}

async function init() {
  loadStoreAccount();
  const catalogo = loadGames();
  try {
    const cfg = await api('/api/config');
    downloadDir = cfg.defaultDownloadDir || '';
    document.getElementById('dl-dir-input').value = downloadDir;
    const warn = document.getElementById('aria2-warning');
    if (warn) warn.style.display = cfg.aria2Running === false ? '' : 'none';
  } catch(e) {}
  await catalogo;
  await loadSources();
  updateGameSupport(true);
  pollDownloads();
  startDlPolling(false);
  setInterval(() => { if (!document.hidden) loadSources(); }, 5000);
  setInterval(async () => {
    if (document.hidden) return;
    try {
      const cfg = await api('/api/config');
      const warn = document.getElementById('aria2-warning');
      if (warn) warn.style.display = cfg.aria2Running === false ? '' : 'none';
    } catch(e) {}
  }, 15000);
}

async function loadGames() {
  setStatus('Loading catalogue…');
  try {
    const games = await api('/api/games');
    allGames = games; filteredGames = games;
    document.getElementById('tb-stats').textContent = games.length + ' jogos';
    document.getElementById('status-results').textContent = games.length + ' jogos';
    setStatus(games.length + ' games loaded');
    initHero();
    renderStore();
    _voltarAoSitio();
  } catch(e) {
    setStatus('⚠ Erro ao carregar catálogo — ' + (e.message || e));
    console.error('[loadGames] erro:', e);
  }
}

function getActiveSources() {
  return (sourcesData||[]).filter(s=>s.active).map(s=>s.id);
}
let _srcSigCur = null;
async function updateGameSupport(force=false) {
  const sig = _srcSig();
  if (force || sig !== _srcSigCur) {
    _srcSigCur = sig;
    _cardSourceCache = {};
    _srcBatchPending = {};
    _loadSrcCache();
    document.querySelectorAll('[data-cover-id]').forEach(_applySourceBadge);
  }
  _loadVisibleSources(filteredGames);
}

function initHero() {
  const pausa = document.getElementById('ls-pause');
  if (pausa) pausa.onclick = e => {
    e.stopPropagation();
    montraPausada = !montraPausada;
    pausa.setAttribute('aria-pressed', String(montraPausada));
    pausa.textContent = montraPausada ? '▶' : 'Ⅱ';
  };
  initMainHero();
  initRecCarousel();
}

function initMainHero() {
  mainHeroGames = escolherMontra(HERO_GAMES, 6);
  document.getElementById('ls-main-hero').hidden = !mainHeroGames.length;
  heroGames = mainHeroGames;
  mainHeroIdx = 0;
  heroIdx = 0;
  renderMainHeroDots();
  showMainHeroSlide(0);

  if (mainHeroTimer) clearInterval(mainHeroTimer);
  mainHeroTimer = setInterval(() => {
    const heroEl = document.getElementById('ls-main-hero');
    if (mainHeroGames.length > 1 && podeRodar(heroEl)) {
      showMainHeroSlide((mainHeroIdx + 1) % Math.max(mainHeroGames.length, 1));
    }
  }, 5000);
}

function mainHeroPrev() {
  if (mainHeroGames.length) showMainHeroSlide((mainHeroIdx - 1 + mainHeroGames.length) % mainHeroGames.length);
}

function mainHeroNext() {
  if (mainHeroGames.length) showMainHeroSlide((mainHeroIdx + 1) % mainHeroGames.length);
}

function renderMainHeroDots() {
  const d = document.getElementById('ls-main-hero-dots');
  if (!d) return;
  d.innerHTML = mainHeroGames.map((_, i) =>
    `<button class="ls-hdot${i === 0 ? ' active' : ''}" data-no-translate title="${esc(mainHeroGames[i].name)}" aria-label="${esc(mainHeroGames[i].name)}" data-arg0="${i}" onclick="showMainHeroSlide(Number(this.dataset.arg0))"><span>${esc(mainHeroGames[i].name)}</span></button>`
  ).join('');
}

function showMainHeroSlide(i) {
  mainHeroIdx = i;
  heroIdx = i;
  const g = mainHeroGames[i];
  if (!g) return;
  currentMainHeroGame = g;

  const heroEl = document.getElementById('ls-main-hero');
  const mainTitle = document.getElementById('ls-main-hero-title');
  const mainTagline = document.getElementById('ls-main-hero-tagline');
  const mainChips = document.getElementById('ls-main-hero-chips');
  const backdrop = document.getElementById('ls-main-hero-bg');

  // Animação de saída
  if (heroEl) {
    heroEl.classList.add('hero-transitioning');
    heroEl.classList.remove('hero-transitioning-in');
  }

  // Pequeno delay para a animação de saída
  setTimeout(() => {
    if (currentMainHeroGame !== g) return;
    if (mainTitle) mainTitle.textContent = g.name || '';
    if (mainTagline) mainTagline.textContent = g.short_description || '';
    if (mainChips) {
      mainChips.innerHTML = (g.genres || []).filter(Boolean).slice(0, 3)
        .map(x => `<span class="ls-chip">${esc(x)}</span>`).join('');
    }

    if (backdrop) {
      backdrop.style.backgroundImage = '';
      if (window.LudusImg) {
        LudusImg.resolve(g.id, {
          shape: 'hero',
          name: g.name,
          isCurrent: () => currentMainHeroGame === g,
        }).then(result => {
          if (currentMainHeroGame === g && result && result.url) {
            backdrop.style.backgroundImage = `url("${result.url}")`;
          }
        }).catch(() => {});
      }
    }

    // Animação de entrada
    if (heroEl) {
      heroEl.classList.remove('hero-transitioning');
      heroEl.classList.add('hero-transitioning-in');
      setTimeout(() => {
        heroEl.classList.remove('hero-transitioning-in');
      }, 350);
    }
  }, 250);

  document.querySelectorAll('#ls-main-hero-dots .ls-hdot').forEach((dot, j) => {
    const active = j % mainHeroGames.length === i;
    dot.classList.toggle('active', active);
    dot.setAttribute('aria-current', active ? 'true' : 'false');
  });
}

function mainHeroAction(action) {
  if (!currentMainHeroGame) return;
  if (action === 'detail') openDetail(currentMainHeroGame.id);
  else transferirJogo(currentMainHeroGame.id);
}

// ── Carrossel Recomendados e em Destaque (Estilo Steam) ────────
function initRecCarousel() {
  recGames = escolherMontra(REC_FEATURED_GAMES, 8, mainHeroGames);
  document.getElementById('ls-featured-section').hidden = !recGames.length;
  recIdx = 0;
  renderRecDots();
  showRecSlide(0);

  if (recTimer) clearInterval(recTimer);
  recTimer = setInterval(() => {
    const wrap = document.querySelector('.ls-steam-carousel-wrap');
    if (recGames.length > 1 && podeRodar(wrap) && !(window.StoreFeatured && StoreFeatured.isBusy())) {
      showRecSlide((recIdx + 1) % Math.max(recGames.length, 1));
    }
  }, 6000);


}

function recPrev() {
  if (recGames.length) showRecSlide((recIdx - 1 + recGames.length) % recGames.length);
}

function recNext() {
  if (recGames.length) showRecSlide((recIdx + 1) % recGames.length);
}

function renderRecDots() {
  const d = document.getElementById('ls-hero-dots');
  if (!d) return;
  d.innerHTML = recGames.map((_, i) =>
    `<button class="ls-hdot${i === 0 ? ' active' : ''}" aria-label="Mostrar ${esc(recGames[i].name)}" data-arg0="${esc(i)}" onclick="showRecSlide(Number(this.dataset.arg0))"></button>`
  ).join('');
}

function showRecSlide(i) {
  recIdx = i;
  const g = recGames[i];
  if (!g) return;
  currentRecGame = g;
  currentGame = g; // Compatibilidade

  const heroEl = document.getElementById('ls-hero');
  const heroTitle = document.getElementById('ls-hero-title');
  const heroTagline = document.getElementById('ls-hero-tagline');
  const heroChips = document.getElementById('ls-hero-chips');

  // Animação de saída
  if (heroEl) {
    heroEl.classList.add('steam-transitioning');
    heroEl.classList.remove('steam-transitioning-in');
  }

  // Pequeno delay para a animação de saída
  setTimeout(() => {
    if (currentRecGame !== g) return;
    if (heroTitle) heroTitle.textContent = g.name || '';
    if (heroChips) {
      heroChips.innerHTML = (g.genres || []).filter(Boolean).slice(0, 3)
        .map(x => `<span class="ls-chip">${esc(x)}</span>`).join('');
    }

    // Animação de entrada
    if (heroEl) {
      heroEl.classList.remove('steam-transitioning');
      heroEl.classList.add('steam-transitioning-in');
      setTimeout(() => {
        heroEl.classList.remove('steam-transitioning-in');
      }, 500);
    }
  }, 150);

  document.querySelectorAll('#ls-hero-dots .ls-hdot').forEach((dot, j) => {
    const active = j % recGames.length === i;
    dot.classList.toggle('active', active);
    dot.setAttribute('aria-current', active ? 'true' : 'false');
  });

  if (heroTagline) heroTagline.textContent = g.short_description || '';
  if (window.StoreFeatured) StoreFeatured.show(g);

  // Actualizar abas laterais (antigo à esquerda e novo à direita, com baixa opacidade)
  const prevIdx = (i - 1 + recGames.length) % recGames.length;
  const nextIdx = (i + 1) % recGames.length;
  const prevGame = recGames[prevIdx];
  const nextGame = recGames[nextIdx];

  const leftBg = document.getElementById('ls-rec-side-prev-bg');
  const leftInfo = document.getElementById('ls-rec-side-prev-info');
  const leftCard = document.getElementById('ls-rec-side-prev');
  const rightBg = document.getElementById('ls-rec-side-next-bg');
  const rightInfo = document.getElementById('ls-rec-side-next-info');
  const rightCard = document.getElementById('ls-rec-side-next');

  // Animação das abas laterais
  if (leftCard) {
    leftCard.classList.add('side-transitioning');
    leftCard.classList.remove('side-transitioning-in');
  }
  if (rightCard) {
    rightCard.classList.add('side-transitioning');
    rightCard.classList.remove('side-transitioning-in');
  }

  setTimeout(() => {
    if (currentRecGame !== g) return;
    if (prevGame && leftBg) {
      leftBg.style.backgroundImage = '';
      if (leftInfo) leftInfo.textContent = prevGame.name || '';
      if (leftCard) leftCard.title = prevGame.name || 'Jogo anterior';

      if (window.LudusImg) {
        LudusImg.resolve(prevGame.id, {
          shape: 'hero',
          name: prevGame.name,
          isCurrent: () => currentRecGame === g,
        }).then(result => {
          if (currentRecGame === g && result && result.url) {
            leftBg.style.backgroundImage = `url("${result.url}")`;
          }
        }).catch(() => {});
      }
    }

    if (nextGame && rightBg) {
      rightBg.style.backgroundImage = '';
      if (rightInfo) rightInfo.textContent = nextGame.name || '';
      if (rightCard) rightCard.title = nextGame.name || 'Próximo jogo';

      if (window.LudusImg) {
        LudusImg.resolve(nextGame.id, {
          shape: 'hero',
          name: nextGame.name,
          isCurrent: () => currentRecGame === g,
        }).then(result => {
          if (currentRecGame === g && result && result.url) {
            rightBg.style.backgroundImage = `url("${result.url}")`;
          }
        }).catch(() => {});
      }
    }

    // Animação de entrada das abas laterais
    if (leftCard) {
      leftCard.classList.remove('side-transitioning');
      leftCard.classList.add('side-transitioning-in');
      setTimeout(() => {
        leftCard.classList.remove('side-transitioning-in');
      }, 350);
    }
    if (rightCard) {
      rightCard.classList.remove('side-transitioning');
      rightCard.classList.add('side-transitioning-in');
      setTimeout(() => {
        rightCard.classList.remove('side-transitioning-in');
      }, 350);
    }
  }, 100);
}

function recAction(action) {
  if (!currentRecGame) return;
  if (action === 'detail') openDetail(currentRecGame.id);
  else transferirJogo(currentRecGame.id);
}

// Compatibilidade retroactiva
function heroPrev() { recPrev(); }
function heroNext() { recNext(); }
function heroAction(action) { recAction(action); }
function showHeroSlide(i) { showRecSlide(i); }
function renderHeroDots() { renderRecDots(); renderMainHeroDots(); }

window.mainHeroPrev = mainHeroPrev;
window.mainHeroNext = mainHeroNext;
window.mainHeroAction = mainHeroAction;
window.showMainHeroSlide = showMainHeroSlide;
window.recPrev = recPrev;
window.recNext = recNext;
window.recAction = recAction;
window.showRecSlide = showRecSlide;
window.heroPrev = heroPrev;
window.heroNext = heroNext;
window.heroAction = heroAction;
window.showHeroSlide = showHeroSlide;

function syncSearch() {}
// A pesquisa já não filtra a grelha "All games": tem a vista dela, ao estilo
// da Steam (js/pesquisa_steam.js), e a grelha fica como estava por baixo.
let _pesquisa = null;
let _nomesMin = null;
let _nomesMinDe = null;

function onSearch(val) {
  if (filterTimer) clearTimeout(filterTimer);
  filterTimer = setTimeout(() => {
    if (_pesquisa) _pesquisa.pesquisar(val);
  }, 120);
}

// Procura pelo nome, com todas as palavras. Os nomes em minúsculas fazem-se
// uma vez por catálogo: são dezenas de milhares, e a cada tecla.
// ---- inicio da procura da loja ----
function _procurarNaLoja(q) {
  if (_nomesMinDe !== allGames) {
    _nomesMin = allGames.map(g => String(g.name || '').toLowerCase());
    _nomesMinDe = allGames;
  }
  const palavras = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  const out = [];
  for (let i = 0; i < allGames.length; i++) {
    const n = _nomesMin[i];
    if (palavras.every(p => n.includes(p))) out.push(allGames[i]);
  }
  return out;
}
// ---- fim da procura da loja ----

function _capaDaPesquisa(el, g) {
  const id = String(g.id || '');
  const img = document.createElement('img');
  img.alt = '';
  img.decoding = 'async';
  el.appendChild(img);
  const fallback = _cardImgFallback(id, g.name);
  if (window.LudusImg && /^\d+$/.test(id)) {
    LudusImg.apply(img, id, {
      shape: 'header', name: g.name, fallback: fallback,
      isCurrent: () => img.isConnected
    }).catch(() => {});
  } else {
    img.src = fallback;
  }
}

function _criarPesquisa() {
  if (_pesquisa || !window.PesquisaSteam) return;
  _pesquisa = PesquisaSteam.criar({
    pagina: document.getElementById('ls-page'),
    input: document.getElementById('ls-search-input'),
    chave: 'ludus_pesquisa_loja',
    procurar: _procurarNaLoja,
    nome: g => g.name || '',
    grupos: [{ id: 'genero', titulo: 'Categories', valores: g => g.genres || [] }],
    ordens: [
      { id: 'rel', nome: 'Relevance' },
      { id: 'az', nome: 'Name (A–Z)' },
      { id: 'za', nome: 'Name (Z–A)' },
      { id: 'novos', nome: 'Newest' }
    ],
    ordenar(lista, ordem) {
      const nome = g => String(g.name || '');
      if (ordem === 'az') return lista.slice().sort((a, b) => nome(a).localeCompare(nome(b)));
      if (ordem === 'za') return lista.slice().sort((a, b) => nome(b).localeCompare(nome(a)));
      // Os appids da Steam crescem com o tempo: o maior é o mais recente.
      if (ordem === 'novos') return lista.slice().sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0));
      return null;
    },
    linha(g) {
      const st = _installedState[String(g.id)];
      const ano = _year(g);
      return {
        nome: g.name,
        tags: g.genres || [],
        lado: (st && st.installed ? '<span class="lp-estado">Installed</span>' : '')
          + (ano ? '<span>' + escA(ano) + '</span>' : '')
      };
    },
    capa: _capaDaPesquisa,
    abrir: g => openDetail(g.id),
    bloqueado: () => {
      const lb = document.getElementById('lightbox');
      const dl = document.getElementById('page-downloads');
      return !!((lb && lb.classList.contains('open')) || (dl && dl.classList.contains('open')));
    }
  });
}

function _scrollGridTop() {
  const p = document.getElementById('ls-page');
  if (p) p.scrollTo({ top: 0, behavior: 'auto' });
}
function _scrollGrid() {
  const p = document.getElementById('ls-page'), a = document.getElementById('ls-grid-anchor');
  if (p && a) p.scrollTo({ top: a.offsetTop - 64, behavior: 'smooth' });
}
function jumpTo(id) {
  const p = document.getElementById('ls-page');
  if (!p) return;
  if (id === 'top') { p.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  const el = document.getElementById(id);
  if (el) p.scrollTo({ top: el.offsetTop - 58, behavior: 'smooth' });
}

// A grelha começa por títulos conhecidos. O catálogo recebido continua
// disponível por inteiro e mantém a sua ordem nas restantes secções.
const GRID_POPULAR_GAMES = ['271590','1174180','1091500','1245620','1593500','292030',
  '1086940','1551360','990080','1817070','2050650','1888930','2215430','2358720',
  '1903340','2651280','1623730','1426210','553850','252490','108600','892970',
  '413150','105600','367520','1145360','268910','739630','1172620','730','570','440'];
let _grelhaDe = null, _grelhaOrdenada = [];

function gridFilteredList() {
  if (_grelhaDe !== allGames) {
    const ids = [...new Set(GRID_POPULAR_GAMES.concat(FEATURED_GAMES, AWARD_WINNERS))];
    const populares = _byIds(ids);
    const vistos = new Set(populares.map(g => String(g.id)));
    // A seguir aos conhecidos, os mais antigos da Steam: o catálogo começa
    // pelas novidades, que são quase todas jogos que ninguém procura. O que é
    // só para adultos fica para o fim.
    const antigos = [], outros = [], adultos = [];
    for (const g of allGames) {
      if (vistos.has(String(g.id))) continue;
      const generos = g.genres || [];
      if (generos.includes('Sexual Content') || generos.includes('Nudity')) adultos.push(g);
      else (Number(g.id) < 500000 ? antigos : outros).push(g);
    }
    antigos.sort((a, b) => Number(a.id) - Number(b.id));
    _grelhaOrdenada = populares.concat(antigos, outros, adultos);
    _grelhaDe = allGames;
  }
  if (gridGenre === 'All') return _grelhaOrdenada;
  return _grelhaOrdenada.filter(g => (g.genres || []).includes(gridGenre));
}

function applyGrid() {
  filteredGames = gridFilteredList();
  renderAllGames(filteredGames);
}

function setGridGenre(gname) {
  gridGenre = gname;
  _naGrelha = 0;
  buildGridTabs();
  applyGrid();
}
function setFeatGenre(gname) {
  featGenre = gname;
  buildFeatTabs();
  renderFeatured();
}

function toggleHighlightSections() {}
function setFilter() {}
function _g1(g){ return (g.genres && g.genres[0]) || (g.store==='epic'?'Epic':'Game'); }
function _metaLine(g){ return [_g1(g), _year(g)].filter(Boolean).join(' · '); }
function _initial(g){ return escA(String(g.name||'?').trim().charAt(0).toUpperCase()); }
// ---- inicio das estruturas derivadas ----
// O renderStore() chama nove funcoes seguidas, e varias percorriam os 49 mil
// jogos outra vez: o _byIds construia um mapa novo de cada vez, o _byNewest
// copiava e ordenava a lista toda para consumir 16 jogos, e o renderCategories
// filtrava tudo uma vez por cada uma das dez categorias.
//
// Medido no catalogo real, com 49 277 jogos: renderStore() a 85 ms, dos quais
// 42 ms so no renderNew().
//
// Nada disto muda enquanto o catalogo for o mesmo, por isso calcula-se uma vez.
// As duas funcoes abaixo sao puras de proposito: e assim que o
// tests/test_catalogo_derivados.py as consegue correr em Node e compara-las
// com a implementacao ingenua que ca estava.

function _construirDerivados(jogos){
  const porId = new Map();
  const contagemGeneros = {};
  for (const g of jogos) {
    porId.set(String(g.id), g);
    // Conta jogos, nao ocorrencias: o rotulo da categoria diz "N jogos", e um
    // genero repetido dentro do mesmo jogo nao pode conta-lo duas vezes.
    const vistos = new Set();
    for (const nome of (g.genres || [])) {
      if (!nome || vistos.has(nome)) continue;
      vistos.add(nome);
      contagemGeneros[nome] = (contagemGeneros[nome] || 0) + 1;
    }
  }
  return { porId, contagemGeneros };
}

function _ordenarPorMaisRecente(jogos){
  return [...jogos].sort((a,b)=>{
    const ya=Date.parse(a.release_date||'')||0, yb=Date.parse(b.release_date||'')||0;
    if (ya||yb) return yb-ya;
    return (Number(b.id)||0)-(Number(a.id)||0);
  });
}

// Mora aqui, e nao la em cima com os outros ajudantes, porque o
// _seleccionarClassicos precisa dele e o teste corre este bloco isolado.
function _year(g){ const m = String(g.release_date||g.year||'').match(/\d{4}/); return m ? m[0] : ''; }

function _seleccionarClassicos(jogos){
  // Um match de regex por jogo, 49 mil vezes, para ficar com dez.
  const classicos = jogos.filter(g => { const ano = parseInt(_year(g)); return ano && ano < 2012; });
  if (classicos.length >= 4) return classicos;
  // Sem datas utilizaveis, os ids mais baixos servem de aproximacao a idade.
  return [...jogos].sort((a,b)=>(Number(a.id)||1e9)-(Number(b.id)||1e9)).slice(0, 12);
}
// ---- fim das estruturas derivadas ----

let _derivadosDe = null, _derivadosCache = null;
let _maisRecentesCache = null, _classicosCache = null;

function _derivadosDoCatalogo(){
  // O allGames e substituido, nunca alterado no sitio (o loadGames faz
  // allGames = games), por isso comparar a identidade chega para saber se o
  // catalogo mudou.
  if (_derivadosDe !== allGames) {
    _derivadosDe = allGames;
    _derivadosCache = _construirDerivados(allGames);
    _maisRecentesCache = null;
    _classicosCache = null;
  }
  return _derivadosCache;
}

function _classicosDoCatalogo(){
  _derivadosDoCatalogo();
  if (!_classicosCache) _classicosCache = _seleccionarClassicos(allGames);
  return _classicosCache;
}

function _byNewest(list){
  if (list !== allGames) return _ordenarPorMaisRecente(list);
  _derivadosDoCatalogo();
  // Partilhado, nao copiado: o unico consumidor percorre-o sem lhe mexer.
  if (!_maisRecentesCache) _maisRecentesCache = _ordenarPorMaisRecente(allGames);
  return _maisRecentesCache;
}
function _hash(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
function _procCover(seed){
  const h=_hash(seed), t=h%5;
  const px=6+(h%88), py=8+((h>>3)%84);
  const lo=3+(h%5), hi=34+((h>>5)%34);
  const ang=(h%9)*20+64;
  const gA=(0.16+((h>>7)%11)/45).toFixed(3);
  const glow=`radial-gradient(130% 120% at ${px}% ${py}%,rgba(255,255,255,${gA}),transparent 52%)`;
  const grad=`linear-gradient(${ang}deg,hsl(0 0% ${lo}%),hsl(0 0% ${hi}%))`;
  let tex;
  if(t===0)tex='repeating-linear-gradient(118deg,rgba(255,255,255,.06) 0 1px,transparent 1px 14px)';
  else if(t===1)tex='repeating-linear-gradient(-24deg,rgba(255,255,255,.05) 0 2px,transparent 2px 17px)';
  else if(t===2)tex='repeating-linear-gradient(90deg,rgba(0,0,0,.32) 0 1px,transparent 1px 8px)';
  else if(t===3)tex='linear-gradient(180deg,transparent 46%,rgba(0,0,0,.55))';
  else tex='repeating-linear-gradient(45deg,rgba(255,255,255,.045) 0 1px,transparent 1px 11px),repeating-linear-gradient(-45deg,rgba(255,255,255,.035) 0 1px,transparent 1px 11px)';
  return `${glow},${tex},${grad}`;
}
function _dataAttrs(g, shape){
  const s = shape==='land' ? ' data-shape="land"' : '';
  return `data-cover-id="${g.id}" data-cover-name="${escA(g.name)}" data-store="${escA(g.store||'steam')}" data-cover-url="${escA(g.cover||'')}"${s}`;
}
function _applyCachedBadges(container){
  container.querySelectorAll('[data-cover-id]').forEach(card => {
    if (_cardSourceCache.hasOwnProperty(String(card.dataset.coverId))) _applySourceBadge(card);
  });
}
function _mountRow(el, list, badge){
  el.innerHTML = list.length ? list.map(g => lsCard(g, badge)).join('') : '<div class="ls-empty-sub" style="padding:16px 4px">No games in this section.</div>';
  _initCardCovers(el);
  _applyCachedBadges(el);
  if (list.length) _queueSourceBatch(list);
}

function lsCard(g, badge){
  const genre = _g1(g);
  const topBadge = badge==='new'
    ? `<div class="ls-cardbadge-new">Novo</div>`
    : `<div class="ls-cardbadge-genre">${esc(genre)}</div>`;
  const sizeBadge = g.fileSize ? `<div class="ls-cardbadge-size">${esc(g.fileSize)}</div>` : '';
  return `<div class="ls-card" ${_dataAttrs(g)} data-arg0="${esc(g.id)}" onclick="openDetail(this.dataset.arg0)">
    <div class="cover-wrap" data-initial="${_initial(g)}">${topBadge}${sizeBadge}<div class="ls-cardbadge-src"></div></div>
    <div class="ls-card-info">
      <div class="ls-card-title">${esc(g.name)}</div>
      <div class="ls-card-meta-row"><span class="ls-card-meta">${esc(_metaLine(g))}</span></div>
    </div>
  </div>`;
}

function _sideItem(g){
  return `<div class="ls-side-item" ${_dataAttrs(g)} data-arg0="${esc(g.id)}" onclick="openDetail(this.dataset.arg0)">
    <div class="ls-side-cover cover-wrap" data-initial="${_initial(g)}"></div>
    <div class="ls-side-main"><div class="ls-side-title">${esc(g.name)}</div><div class="ls-side-meta">${esc(_metaLine(g))}</div></div>
    <div class="ls-side-right"><span class="ls-side-size">${g.store==='epic'?'Epic':'Steam'}</span></div>
  </div>`;
}

// Os separadores são os géneros mais comuns entre os jogos em destaque, para
// cada um ter jogos que cheguem (os do catálogo inteiro deixavam «Casual»
// quase vazio).
function _featPool(){ return _byIds(FEATURED_GAMES); }
const _GENEROS_FORA_DOS_SEPARADORES = new Set(['', 'Sexual Content', 'Nudity', 'Violent', 'Gore', 'Open World', 'Early Access']);
function _featGenres(){
  const contas = {};
  _featPool().forEach(g => (g.genres || []).forEach(x => {
    if (!_GENEROS_FORA_DOS_SEPARADORES.has(x)) contas[x] = (contas[x] || 0) + 1;
  }));
  return Object.keys(contas).filter(x => contas[x] >= 6).sort((a, b) => contas[b] - contas[a]);
}
function buildFeatTabs(){
  const el = document.getElementById('ls-feat-tabs'); if (!el) return;
  const generos = _featGenres();
  if (featGenre !== 'All' && !generos.includes(featGenre)) featGenre = 'All';
  const tabs = ['All'].concat(generos.slice(0,4));
  el.innerHTML = tabs.map(t => `<button class="ls-pill${t===featGenre?' active':''}" data-g="${escA(t)}" onclick="setFeatGenre(this.dataset.g)">${esc(t)}</button>`).join('');
}
function buildGridTabs(){
  const el = document.getElementById('ls-grid-tabs'); if (!el) return;
  const tabs = ['All'].concat(_topGenres.slice(0,8));
  el.innerHTML = tabs.map(t => `<button class="ls-pill${t===gridGenre?' active':''}" data-g="${escA(t)}" onclick="setGridGenre(this.dataset.g)">${esc(t)}</button>`).join('');
}

function renderFeatured(){
  const el = document.getElementById('ls-feat-row'); if (!el) return;
  let pool = _featPool();
  if (!pool.length) pool = allGames;
  const list = (featGenre==='All' ? pool : pool.filter(g => (g.genres||[]).includes(featGenre))).slice(0, 18);
  _mountRow(el, list, 'genre');
}
function _byIds(ids){
  const porId = _derivadosDoCatalogo().porId;
  const out = []; ids.forEach(id => { const g = porId.get(String(id)); if (g) out.push(g); });
  return out;
}
function renderNew(){
  const el = document.getElementById('ls-new-row'); if (!el) return;
  const seen = new Set();
  let list = _byIds(NEW_RELEASES);
  list.forEach(g => seen.add(String(g.id)));
  if (list.length < 16) {
    for (const g of _byNewest(allGames)) {
      if (list.length >= 16) break;
      if (!seen.has(String(g.id))) { list.push(g); seen.add(String(g.id)); }
    }
  }
  _mountRow(el, list.slice(0, 16), 'new');
}
function renderFree(){
  const el = document.getElementById('ls-free-row'); if (!el) return;
  const featured = _byIds(['730','570','440','1172470','578080','2139460','236390','552990','1599340','1286830','8500','438100','444090','386360','444200','714010','1046930']);
  const seen = new Set(featured.map(g => String(g.id)));
  const list = featured.slice();
  for (const g of allGames) {
    if (list.length === 24) break;
    if ((g.genres || []).includes('Free To Play') && !seen.has(String(g.id))) {
      list.push(g);
      seen.add(String(g.id));
    }
  }
  document.getElementById('ls-free-section').hidden = list.length === 0;
  _mountRow(el, list.slice(0, 24), 'genre');
}
function renderLight(){
  const el = document.getElementById('ls-light-row'); if (!el) return;
  let list = _byIds(AWARD_WINNERS);
  if (list.length < 6) {
    const lightGenres = ['Indie','Casual','Puzzle','Platformer','2D'];
    list = list.concat(allGames.filter(g => (g.genres||[]).some(x => lightGenres.includes(x))));
  }
  _mountRow(el, list.slice(0, 16), 'genre');
}
function renderShowcase(){
  const el = document.getElementById('ls-showcase'); if (!el) return;
  const populares = _byIds(['367520','413150','105600','268910','1030300','1145360','1426210','1623730']);
  const pool = populares.length >= 6 ? populares : allGames.slice(0, 24);
  if (!pool.length) { el.innerHTML=''; return; }
  // Se o escolhido sair do catálogo, cai no primeiro em vez de deixar a caixa vazia.
  const big = _byIds([SPOTLIGHT])[0] || pool[0];
  // O grande não pode repetir-se na coluna do lado.
  const side = pool.filter(g => String(g.id) !== String(big.id)).slice(0, 5);
  el.innerHTML = `
    <div class="ls-show-big" ${_dataAttrs(big,'land')} data-arg0="${esc(big.id)}" onclick="openDetail(this.dataset.arg0)">
      <div class="cover-wrap" data-initial="${_initial(big)}"></div>
      <div class="ls-show-big-shade"></div>
      <div class="ls-show-big-body">
        <div class="ls-chip-row"><span class="ls-chip primary">${esc(_g1(big))}</span>${_year(big)?`<span class="ls-chip">${_year(big)}</span>`:''}</div>
        <div class="ls-show-big-title">${esc(big.name)}</div>
        <div class="ls-hero-btns">
          <button class="ls-btn-primary" data-arg0="${esc(big.id)}" onclick="event.stopPropagation();transferirJogo(this.dataset.arg0)">Download</button>
          <button class="ls-btn-ghost" data-arg0="${esc(big.id)}" onclick="event.stopPropagation();openDetail(this.dataset.arg0)">Ver mais</button>
        </div>
      </div>
    </div>
    <div class="ls-show-side">${side.map(_sideItem).join('')}</div>`;
  _initCardCovers(el);
}
function renderCategories(){
  const el = document.getElementById('ls-tiles'); if (!el) return;
  const contagem = _derivadosDoCatalogo().contagemGeneros;
  // Duas capas por categoria, sem repetir jogos. As que têm menos jogos
  // conhecidos escolhem primeiro.
  const conhecidos = _byIds([...new Set(GRID_POPULAR_GAMES.concat(FEATURED_GAMES, AWARD_WINNERS, NEW_RELEASES))]);
  const nomes = _topGenres.slice(0, 10), capas = {}, usados = new Set();
  const doGenero = n => conhecidos.filter(g => (g.genres || []).includes(n));
  nomes.slice().sort((a, b) => doGenero(a).length - doGenero(b).length).forEach(n => {
    capas[n] = doGenero(n).filter(g => !usados.has(g.id)).slice(0, 2);
    // Sem conhecidos que cheguem, os mais antigos da categoria.
    if (capas[n].length < 2) {
      const resto = allGames.filter(g => Number(g.id) < 500000 && (g.genres || []).includes(n) && !usados.has(g.id) && !capas[n].includes(g));
      capas[n] = capas[n].concat(resto.sort((a, b) => Number(a.id) - Number(b.id))).slice(0, 2);
    }
    capas[n].forEach(g => usados.add(g.id));
  });
  el.innerHTML = nomes.map(name => {
    const count = contagem[name] || 0;
    return `<button type="button" class="ls-tile" data-g="${escA(name)}" onclick="setGridGenre(this.dataset.g);_scrollGrid()">
      <span class="ls-tile-body"><span class="ls-tile-name">${esc(name)}</span><span class="ls-tile-count">${count.toLocaleString((window.LudusI18n?.locale||'en-GB'))} jogos</span></span>
      <span class="ls-tile-capas" aria-hidden="true">${capas[name].map(g => `<span ${_dataAttrs(g)}><span class="cover-wrap"></span></span>`).join('')}</span>
    </button>`;
  }).join('');
  _initCardCovers(el);
}
function renderRetro(){
  const el = document.getElementById('ls-retro-row'); if (!el) return;
  const list = _classicosDoCatalogo().slice(0, 10);
  el.innerHTML = list.map(g =>
    `<div class="ls-retro-card" ${_dataAttrs(g,'land')} data-arg0="${esc(g.id)}" onclick="openDetail(this.dataset.arg0)">
      <div class="cover-wrap" style="position:absolute;inset:0" data-initial="${_initial(g)}"></div>
      <div class="ls-retro-shade"></div>
      <div class="ls-retro-body"><span class="ls-retro-year">${_year(g)||'Clássico'}</span><div><div class="ls-retro-title">${esc(g.name)}</div><div class="ls-retro-meta">${esc(_g1(g))}</div></div></div>
    </div>`).join('');
  _initCardCovers(el);
}
function renderDiscover(){
  const el = document.getElementById('ls-discover'); if (!el || !allGames.length) return;
  if (!allGames.length) { el.replaceChildren(); return; }
  const sorteio = _sorteio();
  const g = sorteio[_rndIdx % sorteio.length];
  el.innerHTML = `
    <div class="ls-discover-visual" ${_dataAttrs(g,'land')} data-arg0="${esc(g.id)}" onclick="openDetail(this.dataset.arg0)">
      <div class="cover-wrap" data-initial="${_initial(g)}"></div>
      <div class="ls-discover-shade"></div>
      <div class="ls-discover-cap"><div class="ls-discover-cap-title">${esc(g.name)}</div><div class="ls-discover-cap-meta">${esc(_metaLine(g))}</div></div>
    </div>
    <div class="ls-discover-side">
      <span class="ls-discover-kicker">Random game</span>
      <div class="ls-discover-lead">Not sure what to play next? Let the store pick for you.</div>
      <button class="ls-btn-primary" onclick="pickRandom()"><svg style="width:16px;height:16px" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 2v6h-6"></path><path d="M3 12a9 9 0 0 1 15-6.7L21 8"></path><path d="M3 22v-6h6"></path><path d="M21 12a9 9 0 0 1-15 6.7L3 16"></path></svg>Surpreende-me</button>
    </div>`;
  _initCardCovers(el);
}
// De onde sai o jogo ao calhas: os mais conhecidos e premiados. Do catálogo
// inteiro saía quase sempre um jogo de que ninguém ouviu falar.
let _sorteioDe = null, _sorteioLista = [];
function _sorteio(){
  if (_sorteioDe !== allGames) {
    _sorteioDe = allGames;
    _sorteioLista = _byIds([...new Set(FEATURED_GAMES.concat(AWARD_WINNERS, GRID_POPULAR_GAMES))]);
    if (_sorteioLista.length < 10) _sorteioLista = allGames;
  }
  return _sorteioLista;
}
function pickRandom(){
  const lista = _sorteio();
  if (!lista.length) return;
  const antes = _rndIdx % lista.length;
  do { _rndIdx = Math.floor(Math.random() * lista.length); } while (lista.length > 1 && _rndIdx === antes);
  const passar = Array.from({length: 8}, () => lista[Math.floor(Math.random() * lista.length)].name || '');
  if (window.LojaViva) LojaViva.rodar(passar, renderDiscover); else renderDiscover();
}

function _computeTopGenres(){
  const counts = _derivadosDoCatalogo().contagemGeneros;
  _topGenres = Object.keys(counts).sort((a,b) => counts[b]-counts[a]);
}
function renderStore(){
  _computeTopGenres();
  buildFeatTabs(); buildGridTabs();
  renderFeatured(); renderShowcase(); renderCategories();
  renderNew(); renderLight(); renderFree(); renderRetro(); renderDiscover();
  if (window.LojaViva) LojaViva.desenhar();
  applyGrid();
  const tot = document.getElementById('ls-status-total'); if (tot) tot.textContent = allGames.length;
  // De volta de um jogo aberto nos resultados: reabre a mesma pesquisa.
  _criarPesquisa();
  if (_pesquisa && allGames.length) {
    const input = document.getElementById('ls-search-input');
    if (!_pesquisa.restaurar() && input && input.value.trim()) _pesquisa.pesquisar(input.value);
  }
}

function renderAllGames(list) {
  list = list || filteredGames || allGames;
  const show = list.slice(0, Math.max(MAX_CARDS, Math.min(_naGrelha, 1200)));
  _naGrelha = show.length;
  const cnt = document.getElementById('ls-grid-count');
  const results = document.getElementById('status-results');
  const empty = document.getElementById('ls-grid-empty');
  if (cnt) cnt.textContent = list.length;
  if (results) results.textContent = list.length + ' jogos';

  const grid = document.getElementById('ls-grid');
  if (!grid) return;

  _botaoDaGrelha(list);
  if (!list.length) {
    grid.innerHTML = '';
    if (empty) empty.classList.remove('ls-hidden');
    return;
  }
  if (empty) empty.classList.add('ls-hidden');

  grid.innerHTML = show.map(g => lsCard(g, 'genre')).join('');
  _initCardCovers(grid);
  _applyCachedBadges(grid);
  _queueSourceBatch(show);
}

function _botaoDaGrelha(list) {
  const mais = document.getElementById('ls-grid-mais');
  if (mais) mais.hidden = _naGrelha >= list.length || _naGrelha < GRELHA_SOZINHA_ATE;
}

// Acrescenta o lote seguinte sem mexer no que já está desenhado.
function mostrarMaisJogos(sozinho) {
  const grid = document.getElementById('ls-grid'), list = filteredGames;
  if (!grid || !list.length || !grid.children.length || _naGrelha >= list.length) return;
  if (sozinho === true && _naGrelha >= GRELHA_SOZINHA_ATE) return;
  const lote = list.slice(_naGrelha, _naGrelha + MAX_CARDS);
  grid.insertAdjacentHTML('beforeend', lote.map(g => lsCard(g, 'genre')).join(''));
  _naGrelha += lote.length;
  _initCardCovers(grid);
  _applyCachedBadges(grid);
  _queueSourceBatch(lote);
  _botaoDaGrelha(list);
}

function _cardImgFallback(id, name) {
  const label = encodeURIComponent((name||'').slice(0,28).replace(/[<>&'"]/g,''));
  const h = Math.abs(Array.from(String(id)).reduce((a,c)=>a*31+c.charCodeAt(0),0)) % 360;
  const c1 = `hsl(${215 + (h % 30)},34%,15%)`;
  const c2 = `hsl(${218 + (h % 20)},30%,9%)`;
  const c1e = encodeURIComponent(c1);
  const c2e = encodeURIComponent(c2);
  return `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='460' height='215'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0' stop-color='${c1e}'/%3E%3Cstop offset='1' stop-color='${c2e}'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='460' height='215' fill='url(%23g)'/%3E%3Ctext x='50%25' y='46%25' dominant-baseline='middle' text-anchor='middle' fill='rgba(255,255,255,0.18)' font-size='13' font-family='Inter,sans-serif' font-weight='600'%3E${label}%3C/text%3E%3Ctext x='50%25' y='62%25' dominant-baseline='middle' text-anchor='middle' fill='rgba(255,255,255,0.07)' font-size='10' font-family='Inter,sans-serif'%3EIMAGEM INDISPON%C3%8DVEL%3C/text%3E%3C/svg%3E`;
}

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

function _paintCover(coverWrap, url, portraitCard, w, h) {
  if (!coverWrap || !coverWrap.isConnected) return;
  coverWrap.querySelectorAll('.cover-fill,.cover-main').forEach(n => n.remove());
  const landscape = portraitCard && w && h && (w / h) > 1.2;
  if (landscape) {
    coverWrap.classList.add('cover-land');
    coverWrap.style.backgroundImage = 'none';
    const fill = document.createElement('div');
    fill.className = 'cover-fill';
    fill.style.backgroundImage = `url('${url}')`;
    const main = document.createElement('div');
    main.className = 'cover-main';
    main.style.backgroundImage = `url('${url}')`;
    coverWrap.insertBefore(main, coverWrap.firstChild);
    coverWrap.insertBefore(fill, coverWrap.firstChild);
  } else {
    coverWrap.classList.remove('cover-land');
    coverWrap.style.backgroundImage = `url('${url}')`;
    coverWrap.style.backgroundSize = 'cover';
    coverWrap.style.backgroundPosition = 'center';
  }
  coverWrap.dataset.coverSource = 'found';
  coverWrap.classList.add('cover-ready');
}
function _applyCoverUrl(coverWrap, url, portraitCard) {
  if (!coverWrap) return;
  const im = new Image();
  im.onload  = () => _paintCover(coverWrap, url, portraitCard, im.naturalWidth, im.naturalHeight);
  im.onerror = () => _paintCover(coverWrap, url, portraitCard, 0, 0);
  im.src = url;
}

const _coverQueue = [];
let _coverActive = 0;
// Seis por origem em HTTP/1.1: acima disso o browser enfileira e a ordem
// (de cima para baixo) deixa de valer.
const _COVER_MAX = 6;
function _coverPump() {
  while (_coverActive < _COVER_MAX && _coverQueue.length) {
    const job = _coverQueue.shift();
    _coverActive++;
    job(() => { _coverActive--; _coverPump(); });
  }
}

function _loadCardCover(coverWrap, key, urls, portraitCard) {
  const cached = _coverSearchCache[key];
  if (cached) { _applyCoverUrl(coverWrap, cached, portraitCard); return; }

  _coverQueue.push((done) => {
    let idx = 0;
    function tryNext() {
      if (idx >= urls.length) { done(); return; }
      const src = urls[idx++];
      const img = new Image();
      img.onload = () => {
        if (coverWrap.isConnected) {
          _paintCover(coverWrap, src, portraitCard, img.naturalWidth, img.naturalHeight);
        }
        _saveCoverCache(key, src);
        done();
      };
      img.onerror = tryNext;
      img.src = src;
    }
    tryNext();
  });
  _coverPump();
}

function featCardHTML(g) { return lsCard(g, 'genre'); }
let _cardCoverObserver = null;

// As capas que aterram depois de o aquecimento correr. Sem isto, a miniatura
// chegava ao disco segundos depois de o cartao ter desistido e ficava la sem
// ninguem a pedir -- so a visita seguinte e que a via.
let _ouvinteDeCapas = false;
function _ouvirCapasAtrasadas() {
  if (_ouvinteDeCapas || !window.LudusImg || !LudusImg.aoChegarCapa) return;
  _ouvinteDeCapas = true;
  LudusImg.aoChegarCapa(function (id, url, largura, altura) {
    document.querySelectorAll('[data-cover-id="' + CSS.escape(id) + '"]').forEach(function (card) {
      const wrap = card.querySelector('.cover-wrap');
      // Se ja tem imagem, foi outro caminho que ganhou a corrida. Deixa-se
      // estar: trocar agora so fazia a grelha piscar.
      if (!wrap || !wrap.isConnected || wrap.querySelector('img')) return;
      _paintCover(wrap, url, card.dataset.shape !== 'land', largura, altura);
    });
  });
}

// A raiz tem de ser o `#ls-page`, que é quem faz scroll: com a janela por raiz
// o contentor recorta a interseção e os 1200 px de avanço não contam -- as
// capas só começavam a carregar já no ecrã.
function _ensureCardObserver() {
  if (_cardCoverObserver) return _cardCoverObserver;
  const pagina = document.getElementById('ls-page');
  const observador = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      observador.unobserve(e.target);
      _loadCardCoverEl(e.target);
    }
  }, { root: pagina || null, rootMargin: '1200px 0px', threshold: 0 });
  // Sem o `#ls-page` não se guarda, para não ficar preso à raiz errada.
  if (pagina) _cardCoverObserver = observador;
  return observador;
}

function _loadCardCoverEl(card) {
  if (card.dataset.coverLoaded) return;
  card.dataset.coverLoaded = '1';
  const id = card.dataset.coverId;
  const name = card.dataset.coverName || '';
  const land = card.dataset.shape === 'land';
  const coverWrap = card.querySelector('.cover-wrap');
  if (!coverWrap) return;
  const key = land ? id + '@l' : String(id);
  const portraitCard = !land;
  const api = land
    ? `/api/img?appid=${id}&type=library_hero`
    : `/api/img?appid=${id}&type=library_600x900`;
  const fallbackApi = `/api/cover-search/${id}?name=${escU(name)}${land ? '&shape=landscape' : ''}`;
  if (card.dataset.store === 'epic') {
    _loadCardCover(coverWrap, key, [api, fallbackApi], portraitCard);
    return;
  }
  // Caminho rápido: a capa vem directamente do CDN da Steam (em paralelo e
  // servida da cache de disco nas visitas seguintes). O proxy local só entra
  // se o CDN não tiver o ficheiro.
  if (window.LudusImg) {
    LudusImg.resolve(id, { shape: land ? 'hero' : 'cartao', name })
      .then(r => {
        // Marca-a antes de pintar: a reprova das capas consulta esta lista
        // para nao trocar por baixo uma imagem que ja apareceu -- trocar so
        // a fazia piscar.
        if (LudusImg.marcarResolvida) LudusImg.marcarResolvida(id);
        if (coverWrap.isConnected) _paintCover(coverWrap, r.url, portraitCard, r.width, r.height);
      })
      .catch(() => {});
    return;
  }
  const urls = land
    ? [
      `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/library_hero.jpg`,
      `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/header.jpg`,
      `/api/img?appid=${id}&type=library_hero`,
      `/api/img?appid=${id}&type=header`,
      fallbackApi
    ]
    : [
      `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/library_600x900.jpg`,
      `/api/img?appid=${id}&type=library_600x900`,
      fallbackApi
    ];
  _loadCardCover(coverWrap, key, urls, portraitCard);
}

function _initCardCovers(container) {
  const obs = _ensureCardObserver();
  const porAquecer = [];
  container.querySelectorAll('[data-cover-id]').forEach(card => {
    if (card.dataset.coverObserved) return;
    card.dataset.coverObserved = '1';
    obs.observe(card);
    const id = card.dataset.coverId;
    if (id && /^\d+$/.test(id)) porAquecer.push(id);
  });

  // Pede ao servidor as capas deste lote antes de elas serem precisas. Sem
  // isto, cada capa fria custa uma ida a Steam feita no momento em que o
  // cartao aparece, e as idas acontecem uma a uma a medida que se rola. O
  // servidor faz o lote em paralelo: troca cinquenta esperas por uma.
  _ouvirCapasAtrasadas();
  if (porAquecer.length && window.LudusImg && LudusImg.aquecer) {
    const emPe = [], deitados = [];
    container.querySelectorAll('[data-cover-id]').forEach(card => {
      const id = card.dataset.coverId;
      if (!id || !/^\d+$/.test(id)) return;
      (card.dataset.shape === 'land' ? deitados : emPe).push(id);
    });
    if (emPe.length) LudusImg.aquecer(emPe, 'cartao');
    if (deitados.length) LudusImg.aquecer(deitados, 'landscape');
  }

  _syncInstalledActions(container);
}

/* ── Jogos instalados: botões "Jogar" e "Abrir pasta" nos cartões ───────────
   O estado vem do backend (registo de instalações + pastas da Steam) e fica
   em memória, por isso a aplicação aos cartões é instantânea. */

const _ST_ICON_PLAY   = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6,4 20,12 6,20"/></svg>';
const _ST_ICON_FOLDER = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';

let _installedState = {};

function _cardIdsIn(container) {
  const out = [];
  (container || document).querySelectorAll('.ls-card[data-cover-id]').forEach(c => {
    const id = String(c.dataset.coverId || '');
    if (id) out.push(id);
  });
  return out;
}

function _syncInstalledActions(container) {
  const ids = _cardIdsIn(container);
  const need = [...new Set(ids.filter(id => !(id in _installedState)))];
  _applyInstalledActions(container);
  if (!need.length) return;
  fetch('/api/games/installed-state', {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({ids: need})
  })
    .then(r => r.json())
    .then(d => {
      const states = (d && d.states) || {};
      need.forEach(id => { _installedState[id] = states[id] || {installed: false}; });
      _applyInstalledActions();
    })
    .catch(() => { need.forEach(id => { _installedState[id] = {installed: false}; }); });
}

function _applyInstalledActions(container) {
  (container || document).querySelectorAll('.ls-card[data-cover-id]').forEach(card => {
    const id = String(card.dataset.coverId || '');
    const st = _installedState[id];
    const info = card.querySelector('.ls-card-info');
    if (!info) return;
    let box = info.querySelector('.ls-card-actions');
    if (!st || !st.installed) {
      if (box) box.remove();
      card.classList.remove('is-installed');
      return;
    }
    card.classList.add('is-installed');
    if (!box) {
      box = document.createElement('div');
      box.className = 'ls-card-actions';
      info.appendChild(box);
    }
    const html = [];
    if (st.canLaunch) {
      html.push(`<button class="ls-cact play" title="Launch game" data-arg0="${esc(id)}" onclick="storeLaunchGame(event,this.dataset.arg0)">${_ST_ICON_PLAY}<span>Play</span></button>`);
    }
    if (st.hasFolder) {
      html.push(`<button class="ls-cact folder" title="Open the game folder" data-arg0="${esc(id)}" onclick="storeOpenFolder(event,this.dataset.arg0)">${_ST_ICON_FOLDER}<span>Folder</span></button>`);
    }
    const next = html.join('');
    if (box.innerHTML !== next) box.innerHTML = next;
  });
}

async function _storeAction(ev, url, failMsg) {
  ev.preventDefault();
  ev.stopPropagation();
  const btn = ev.currentTarget;
  if (btn) btn.disabled = true;
  try {
    const r = await fetch(url, {method: 'POST'});
    const d = await r.json().catch(() => null);
    if (!d || d.ok === false) alert((d && d.error) || failMsg);
  } catch (e) {
    alert(failMsg + '\n\n' + (e.message || e));
  }
  if (btn) btn.disabled = false;
}

async function storeLaunchGame(ev, id) {
  ev.preventDefault();
  ev.stopPropagation();
  const btn = ev.currentTarget;
  const nome = btn.closest('.ls-card')?.querySelector('.ls-card-title')?.textContent || '';
  btn.disabled = true;
  await LudusLocalizar.jogar(id, nome);
  btn.disabled = false;
}

function storeOpenFolder(ev, id) {
  return _storeAction(ev, '/api/games/open-folder/' + encodeURIComponent(id), 'Could not open the folder.');
}

// Ao voltar à janela, o estado pode ter mudado (instalou/desinstalou algo).
window.addEventListener('focus', function () {
  const ids = [...new Set(_cardIdsIn(null))];
  if (!ids.length) return;
  fetch('/api/games/installed-state', {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({ids: ids})
  })
    .then(r => r.json())
    .then(d => { Object.assign(_installedState, (d && d.states) || {}); _applyInstalledActions(); })
    .catch(() => {});
});

function setLayout(l) {
  currentLayout = l;
  document.getElementById('layout-grid-btn').classList.toggle('active', l==='grid');
  document.getElementById('layout-list-btn').classList.toggle('active', l==='list');
  renderAllGames();
}

async function openDetail(gameId) {

  window.location.replace('/details?id=' + gameId);
}

function closeLightbox() { document.getElementById('lightbox').classList.remove('open'); }

function closeDownloads() {
  document.getElementById('page-downloads').classList.remove('open');
  document.getElementById('page').style.display = '';
}

async function loadSources() {
  try {
    const prev = JSON.stringify((sourcesData||[]).map(s=>s.id+'|'+s.active));

    sourcesData = await api('/api/sources/custom');
    const next = JSON.stringify(sourcesData.map(s=>s.id+'|'+s.active));
    if (prev !== next) updateGameSupport(true);
  } catch(e) {}
}

// Os botões "Download" da loja levam à página do jogo com a gaveta de
// downloads já aberta: aí escolhe-se a fonte, o motor ou o manifest. A loja
// tinha uma segunda janela de download, mais pobre (sem motor nem manifest),
// e o botão da montra nem a usava.
function transferirJogo(gameId) {
  window.location.replace('/details?id=' + encodeURIComponent(gameId) + '&transferir=1');
}

let _dlPollInFlight    = false;

function _dlNavBadgeUpdate() {
  const badge = document.getElementById('dl-nav-badge');
  if (!badge) return;

  const active = Object.values(_dlState||{}).filter(d => ['downloading','starting','extracting'].includes(d.status));
  if (active.length > 0) {
    badge.textContent = active.length;
    badge.style.display = 'inline-block';
  } else {
    badge.style.display = 'none';
  }
}

function startDlPolling(fast) {
  if (_dlPollTimer) clearInterval(_dlPollTimer);
  // Com a janela escondida (a jogar, minimizado) não se pergunta nada; ao voltar retoma.
  _dlPollTimer = setInterval(() => { if (!document.hidden) pollDownloads(); }, fast ? 2000 : 10000);
}

function _renderDetailSidebarDl(list) {
  const secEl  = document.getElementById('detail-active-dl-section');
  const listEl = document.getElementById('detail-active-dl-list');
  const badge  = document.getElementById('detail-active-dl-badge');
  if (!secEl || !listEl) return;

  if (!list.length) { secEl.style.display = 'none'; return; }
  secEl.style.display = '';

  const active = list.filter(d => ['downloading','starting','resolving'].includes(d.status));
  if (badge) badge.textContent = active.length ? active.length + ' activo' + (active.length !== 1 ? 's' : '') : list.length + ' total';

  const fmtBytes = b => b >= 1073741824 ? (b/1073741824).toFixed(1)+' GB' : b >= 1048576 ? (b/1048576).toFixed(1)+' MB' : b >= 1024 ? (b/1024).toFixed(0)+' KB' : b+' B';
  const fmtSpeed = s => s >= 1048576 ? (s/1048576).toFixed(1)+' MB/s' : (s/1024).toFixed(0)+' KB/s';

  listEl.innerHTML = list.map(dl => {
    const pct  = Math.round(dl.percent ?? dl.progress ?? 0);
    const done = dl.status === 'downloaded';
    const statusLabel = {downloading:'A transferir',downloaded:'Concluído',paused:'Pausado',error:'Error',starting:'A iniciar',resolving:'A resolver',cancelled:'Cancelado'}[dl.status] || dl.status;

    const actions = [];
    if (dl.status === 'downloading') {
      actions.push(`<button class="detail-dl-action-btn" data-arg0="${esc(dl.id)}" onclick="pauseDl(this.dataset.arg0)">Pausar</button>`);
      actions.push(`<button class="detail-dl-action-btn danger" data-arg0="${esc(dl.id)}" onclick="cancelDl(this.dataset.arg0)">Cancel</button>`);
    } else if (dl.status === 'paused') {
      actions.push(`<button class="detail-dl-action-btn" data-arg0="${esc(dl.id)}" onclick="resumeDl(this.dataset.arg0)">Retomar</button>`);
      actions.push(`<button class="detail-dl-action-btn danger" data-arg0="${esc(dl.id)}" onclick="cancelDl(this.dataset.arg0)">Cancel</button>`);
    } else if (done) {
      actions.push(`<button class="detail-dl-action-btn launch" data-arg0="${esc(dl.id)}" onclick="launchGame(this.dataset.arg0)">▶ Jogar</button>`);
      actions.push(`<button class="detail-dl-action-btn" data-arg0="${esc(dl.id)}" onclick="openFolder(this.dataset.arg0)">📂 Pasta</button>`);
      actions.push(`<button class="detail-dl-action-btn danger" data-arg0="${esc(dl.id)}" onclick="removeDl(this.dataset.arg0)">Remove</button>`);
    } else if (['error','cancelled'].includes(dl.status)) {
      actions.push(`<button class="detail-dl-action-btn danger" data-arg0="${esc(dl.id)}" onclick="removeDl(this.dataset.arg0)">Remove</button>`);
    }

    const speed   = dl.speed || (dl.speedBps ? fmtSpeed(dl.speedBps) : '');
    const doneB   = dl.doneBytes ? fmtBytes(dl.doneBytes) : (dl.doneSize ? fmtBytes(dl.doneSize) : '');
    const totB    = dl.totalBytes ? fmtBytes(dl.totalBytes) : (dl.totalSize ? fmtBytes(dl.totalSize) : '');
    const metaStr = [speed, dl.eta, doneB && totB ? doneB+' / '+totB : (doneB||totB)].filter(Boolean).join(' · ');

    return `<div class="detail-dl-item">
      <div class="detail-dl-item-top">
        <div class="detail-dl-item-name" title="${esc(dl.gameName||dl.name||'')}">${esc((dl.gameName||dl.name||'').slice(0,30))}</div>
        <span class="detail-dl-status ${dl.status}">${statusLabel}</span>
      </div>
      ${dl.status !== 'error' && dl.status !== 'cancelled' ? `
        <div class="detail-dl-progress-wrap">
          <div class="detail-dl-progress-bar${done?' done':''}" style="width:${pct}%"></div>
        </div>
        <div class="detail-dl-item-meta"><span>${pct}%</span><span>${metaStr}</span></div>
      ` : ''}
      ${dl.error ? `<div class="detail-dl-error-msg">${esc(dl.error.slice(0,120))}</div>` : ''}
      ${actions.length ? `<div class="detail-dl-item-actions">${actions.join('')}</div>` : ''}
    </div>`;
  }).join('');
}

async function pollDownloads() {
  if (_dlPollInFlight) return;
  _dlPollInFlight = true;
  try {
    const data = await api('/api/downloads', { _silent: true });
    const list = data.downloads || [];
    const dlListEl = document.getElementById('dl-list');
    const dlEmptyEl = document.getElementById('dl-empty');
    if (!dlListEl) { _dlPollInFlight = false; return; }
    const activeIds = new Set(list.map(d=>String(d.id)));
    for (const id of Object.keys(_dlState)) if(!activeIds.has(id)) delete _dlState[id];
    if (!list.length) {
      if (dlListEl.childElementCount) dlListEl.replaceChildren();
      _dlNavBadgeUpdate();
      if (dlEmptyEl) dlEmptyEl.style.display = '';
      startDlPolling(false);
      _dlPollInFlight = false;
      return;
    }
    if (dlEmptyEl) dlEmptyEl.style.display = 'none';
    const hasActive = list.some(d => ['downloading','starting'].includes(d.status));
    startDlPolling(hasActive);
    // A transição da barra é feita pelo CSS. Não há trabalho a cada frame.
    for(const d of list) _dlState[d.id] = d;
    list.forEach(d => {
      const statusClass = d.status || 'unknown';
      const pct = d.percent ?? d.progress ?? 0;
      const isExtracting = d.status === 'extracting';
      const isDone = d.status === 'downloaded';
      const isActive = ['downloading','starting'].includes(d.status);

      const badgeLabels = {downloading:'Downloading',starting:'A Iniciar',paused:'Pausado',downloaded:'Concluído',error:'Error',cancelled:'Cancelado',extracting:'A Extrair'};
      const badge = badgeLabels[d.status] || d.status || '—';

      let progHtml = '';
      if (isActive || isExtracting) {
        const barClass = isExtracting ? 'prog-bar extract' : 'prog-bar';
        const pctStr = pct > 0 ? pct.toFixed(1)+'%' : (isExtracting ? 'A extrair…' : 'A iniciar…');
        const barStyle = pct > 0 ? `width:${pct}%` : '';
        progHtml = `<div class="prog-row">
          <div class="prog-lbl"><span>${isExtracting?'EXTRAÇÃO':'PROGRESSO'}</span><span>${pctStr}</span></div>
          <div class="prog-track"><div class="${barClass}${pct<=0?' prog-indeterminate':''}" style="${barStyle}"></div></div>
        </div>`;
      }

      let speedEta = '';
      if (isActive && (d.speed || d.eta)) {

        const spd = d.speed || '';
        const showEta = d.eta && (d.speedBps == null || d.speedBps >= 51200);
        const eta = showEta ? ' · ETA '+d.eta : '';
        if (spd || eta) speedEta = `<div class="dl-speed-eta">${spd}${eta}</div>`;
      }

      let acts = '';
      const exeOpts = d.exes && d.exes.length > 1 ? `<select class="exe-select" id="exe-${d.id}" onchange="selectedExes['${d.id}']=this.value">${d.exes.map(e=>`<option value="${escA(e)}">${escA(e.split(/[\\/]/).pop())}</option>`).join('')}</select>` : '';
      if (isDone) {
        acts = `${exeOpts}
          <button class="act-btn play" data-arg0="${esc(d.id)}" onclick="launchGame(this.dataset.arg0)">▶ Jogar</button>
          <button class="act-btn" data-arg0="${esc(d.id)}" onclick="openFolder(this.dataset.arg0)">📂 Pasta</button>
          <button class="act-btn danger" data-arg0="${esc(d.id)}" onclick="deleteFiles(this.dataset.arg0)">🗑 Delete</button>
          <button class="act-btn danger" data-arg0="${esc(d.id)}" onclick="removeDl(this.dataset.arg0)">✕ Remove</button>`;
      } else if (isActive) {
        acts = `<button class="act-btn pause" data-arg0="${esc(d.id)}" onclick="pauseDl(this.dataset.arg0)">⏸ Pausar</button>
          <button class="act-btn danger" data-arg0="${esc(d.id)}" onclick="cancelDl(this.dataset.arg0)">✕ Cancel</button>`;
      } else if (d.status === 'paused') {
        acts = `<button class="act-btn resume" data-arg0="${esc(d.id)}" onclick="resumeDl(this.dataset.arg0)">▶ Retomar</button>
          <button class="act-btn danger" data-arg0="${esc(d.id)}" onclick="cancelDl(this.dataset.arg0)">✕ Cancel</button>`;
      } else if (['error','cancelled'].includes(d.status)) {
        acts = `<button class="act-btn" data-arg0="${esc(d.id)}" onclick="openFolder(this.dataset.arg0)">📂 Pasta</button>
          <button class="act-btn danger" data-arg0="${esc(d.id)}" onclick="removeDl(this.dataset.arg0)">✕ Remove</button>`;
      }

      const dirInfo = d.downloadDir ? `<div class="dl-dir-info">📁 ${esc(d.downloadDir)}</div>` : '';

      let card = document.querySelector(`.dl-item[data-dl-id="${d.id}"]`);
      if (!card) {
        card = document.createElement('div');
        card.className = `dl-item ${statusClass}`;
        card.dataset.dlId = d.id;
        dlListEl.prepend(card);
      }
      card.className = `dl-item ${statusClass}`;
      const headHtml = `<div class="dl-item-head">
        <div><div class="dl-game-name">${esc(d.gameName||d.game||'Desconhecido')}</div><div class="dl-source-lbl">${esc(d.source||'—')}</div></div>
        <span class="dl-badge ${statusClass}">${badge}</span>
      </div>`;
      const markup = headHtml + progHtml + speedEta + dirInfo + `<div class="dl-actions" data-acts="">${acts}</div>`;
      if(card._markup !== markup){card.innerHTML=markup;card._markup=markup;}
    });

    dlListEl.querySelectorAll('.dl-item').forEach(el => {
      if (!activeIds.has(el.dataset.dlId)) el.remove();
    });
    _dlNavBadgeUpdate();
    _renderDetailSidebarDl(list);
  } catch(e) {}
  finally { _dlPollInFlight = false; }
}

async function cancelDl(id) { if (!confirm('Cancelar?')) return; await api('/api/download/'+id+'/cancel',{method:'POST'}); pollDownloads(); }
async function pauseDl(id)  { await api('/api/download/'+id+'/pause',{method:'POST'}); pollDownloads(); }
async function resumeDl(id) { await api('/api/download/'+id+'/resume',{method:'POST'}); pollDownloads(); }
async function removeDl(id) { await api('/api/download/'+id+'/remove',{method:'POST'}); pollDownloads(); }
async function deleteFiles(id) { if(!confirm('Delete the files? This cannot be undone.')) return; const r = await api('/api/download/'+id+'/delete-files',{method:'POST'}); if(r.error) alert('Erro: '+r.error); else pollDownloads(); }
async function openFolder(id) { await api('/api/download/'+id+'/open-folder',{method:'POST'}); }
async function launchGame(id) {
  const sel = document.getElementById('exe-'+id);
  const exe = selectedExes[id] || (sel ? sel.value : null);
  const btn = document.querySelector(`.dl-item[data-dl-id="${id}"] .act-btn.play`);
  if (btn) { btn.disabled = true; btn.textContent = '⏳ A abrir…'; }
  try {
    const r = await api('/api/download/'+id+'/launch', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({exePath:exe})});
    if (r.error) {
      if (r.error.toLowerCase().includes('not found') || r.error.toLowerCase().includes('executable')) {
        if (btn) { btn.disabled = true; btn.textContent = '🔍 A procurar…'; }
        const rs = await api('/api/download/'+id+'/rescan', {method:'POST'});
        if (rs.ok && (rs.exes && rs.exes.length > 0)) {
          await pollDownloads();
          const r2 = await api('/api/download/'+id+'/launch', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({exePath:rs.exes[0]})});
          if (r2.error) alert('Não foi possível abrir o jogo.\n\nErro: ' + r2.error);
        } else {
          alert('Executável não encontrado.\n\nClica em "📂 Pasta" e executa o ficheiro como administrador.');
        }
      } else { alert('Erro ao abrir o jogo: ' + r.error); }
    }
  } catch(e) { alert('Erro de comunicação com o backend: ' + (e.message || e)); }
  finally { await pollDownloads(); }
}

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

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (document.getElementById('lightbox').classList.contains('open')) closeLightbox();
    else if (document.getElementById('page-downloads').classList.contains('open')) closeDownloads();
  }
});

document.addEventListener('DOMContentLoaded', () => {
  const S = window.SL || {};
  document.body.style.webkitFontSmoothing = S.fontSmoothing !== false ? 'antialiased' : 'auto';
  init();
  initToolbarSticky();
});
