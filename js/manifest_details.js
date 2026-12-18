(function(){
'use strict';

let _gameId    = null;
let _gameData  = null;
let _infoData  = null;
let _galleryImgs = [];
let _galleryIdx  = 0;
let _sobreIdx    = 0;
let _inLibrary   = false;
let _libraryBusy = false;
let _installing  = false;
let _sbAvailable = false;
let _sbFileInfo  = null;
let _customSteamPath = null;

function esc(s) {
  return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

async function api(url, opts) {
  const r = await fetch(url, Object.assign({headers:{'Content-Type':'application/json'}}, opts||{}));
  if (!r.ok) {
    let msg = 'HTTP ' + r.status;
    try { const b = await r.json(); if (b.error) msg = b.error; } catch(_) {}
    const err = new Error(msg); err.httpStatus = r.status; throw err;
  }
  return r.json();
}

function goBack() {

  window.location.href = '/manifest_loja';
}

function _getProfileId() {
  try { return localStorage.getItem('selectedProfileId') || ''; } catch(_) { return ''; }
}

async function _checkDownloadQuota() {
  const pid = _getProfileId();
  try { return await api('/api/manifest/download-quota?profileId=' + encodeURIComponent(pid)); }
  catch(_) { return null; }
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

function _showLimitReached(q) {
  setButtonState('error');
  const plan       = (q && q.plan) || 'free';
  const limit      = (q && q.limit) || (plan === 'premium' ? 25 : 15);
  const nextSlotAt = q && q.nextSlotAt;
  const msg = plan === 'premium'
    ? 'Limit of ' + limit + ' downloads (last 24h) reached (Premium).'
    : 'Limit of ' + limit + ' downloads (last 24h) reached. Upgrade to Premium and get 25!';
  setInstallPanel('error', 'Download limit reached', msg, 'ludus');
  _renderQuotaBar({ ok:true, plan: plan, limit: limit, used: limit, remaining: 0, nextSlotAt: nextSlotAt });
  return true;
}

function _quotaSuffix(quota) {
  if (!quota || typeof quota.remaining !== 'number') return '';
  return ' · Restam ' + quota.remaining + '/' + quota.limit + ' downloads nas próximas 24h (' + (quota.plan||'free') + ').';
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
  const q = await _checkDownloadQuota();
  if (q && q.ok) _renderQuotaBar(q);
  else {
    _renderQuotaBar({ ok:true, plan:'free', limit:15, used:0, remaining:15 });
  }
}

async function loadLibraryStatus() {
  if (!_gameId) return;
  try { const d = await api('/api/biblioteca/status/' + _gameId); _inLibrary = !!d.in_library; }
  catch(e) { _inLibrary = false; }
  renderLibraryButton();
}

function renderLibraryButton() {
  const btn=document.getElementById('btn-add-library');
  const icon=document.getElementById('btn-add-library-icon');
  const label=document.getElementById('btn-add-library-label');
  if(!btn||!icon||!label) return;
  btn.classList.toggle('in-library', _inLibrary);
  btn.disabled = _libraryBusy;
  if (_inLibrary) {
    icon.innerHTML = '<polyline points="20 6 9 17 4 12"/>';
    label.textContent = 'In Library';
  } else {
    icon.innerHTML = '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>';
    label.textContent = 'Add to Library';
  }
}

window.toggleLibrary = async function() {
  if (!_gameId || _libraryBusy) return;
  _libraryBusy = true; renderLibraryButton();
  try {
    if (_inLibrary) {
      await api('/api/biblioteca/remove/' + _gameId, {method:'POST'});
      _inLibrary = false;
    } else {
      const g = _gameData || {};
      await api('/api/biblioteca/add', {method:'POST', body:JSON.stringify({
        id: String(_gameId), name: g.name || 'Jogo ' + _gameId,
        cover: `/api/cover-search/${_gameId}`,
        hero: g.background_url || g.hero_url || g.header_image || `/api/hero-img?appid=${_gameId}`,
        steamId: _gameId, platform: 'PC', status: 'wishlist',
        genres: g.genres || [], year: (g.release_date||'').match(/\d{4}/)?.[0] || '',
        developer: (g.developers&&g.developers[0]) || g.developer || '',
        description: g.description || (_infoData&&_infoData.short_description) || ''
      })});
      _inLibrary = true;
    }
  } catch(e) { console.warn('[biblioteca]', e); }
  _libraryBusy = false; renderLibraryButton();
};

async function checkSupabaseAvailability() {
  if (!_gameId) return;
  try {
    const gameName = (_gameData && _gameData.name) ? encodeURIComponent(_gameData.name) : '';
    const d = await api(`/api/manifest/supabase-check/${_gameId}?name=${gameName}`);
    _sbAvailable = !!d.found;
    _sbFileInfo  = d.fileInfo || null;
    updateSupabaseBadge();
  } catch(e) {
    _sbAvailable = false;
    _sbFileInfo  = null;
  }
}

// Diz logo ao abrir se há manifest para este jogo. Sem isto o utilizador só
// sabia que não havia depois de carregar no botão e esperar a procura toda.
async function checkManifestAvailability() {
  if (!_gameId) return;
  // Começa já a procurar o manifest, enquanto se lê a página: quando se
  // carrega no botão, a procura (uns três segundos) já está feita.
  api('/api/manifest/preparar/' + encodeURIComponent(_gameId), { method:'POST', body: JSON.stringify({ profileId: _getProfileId() }) }).catch(() => {});
  let d = null;
  try { d = await api('/api/manifest/availability/' + encodeURIComponent(_gameId)); }
  catch(e) { return; }
  if (!d || _installing) return;
  if (d.state === 'indisponivel') {
    ['btn-download-forge', 'btn-direct-install'].forEach(id => {
      const btn = document.getElementById(id);
      if (btn) { btn.disabled = true; btn.title = d.reason || ''; }
    });
    const label = document.getElementById('btn-direct-label');
    if (label) label.textContent = 'Unavailable';
    setInstallPanel('error', 'No manifest available for this game.', d.reason || '', null);
  } else if (d.state === 'so_chaves') {
    setInstallPanel('warn', 'Partial manifest only.', d.reason || '', null);
  }
}

function updateSupabaseBadge() {
  const badge = document.getElementById('badge-sb');
  const card  = document.getElementById('sb-availability-card');
  const btn   = document.getElementById('btn-download-forge');
  const label = document.getElementById('btn-dl-label');
  const icon  = document.getElementById('btn-dl-icon');

  if (_sbAvailable) {
    if (badge) badge.classList.add('show');
    if (card) card.style.display = 'flex';

    if (btn && !btn.classList.contains('installed')) {
      btn.classList.add('sb');
      if (label) label.textContent = 'Download';
      if (icon) icon.innerHTML =
        '<polyline points="20 6 9 17 4 12"/>' +
        '<path d="M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0" stroke-dasharray="2 3" fill="none"/>';
    }
  } else {
    if (badge) badge.classList.remove('show');
    if (card) card.style.display = 'none';
    if (btn) btn.classList.remove('sb');
    if (label && label.textContent.includes('Ludus')) label.textContent = 'Download';
    if (icon) icon.innerHTML =
      '<path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>';
  }
}

function sobreSetGallery(idx) {
  if (!_galleryImgs.length) return;
  idx = ((idx % _galleryImgs.length) + _galleryImgs.length) % _galleryImgs.length;
  _sobreIdx = idx; _galleryIdx = idx;
  const main = document.getElementById('sobre-gallery-main');
  if (main) { main.style.opacity='0'; setTimeout(()=>{ main.src=_galleryImgs[idx]; main.style.opacity='1'; },150); }
  document.querySelectorAll('.sobre-thumb').forEach((t,i) => t.classList.toggle('active',i===idx));
  const counter = document.getElementById('sobre-counter');
  if (counter) counter.textContent = (idx+1) + ' / ' + _galleryImgs.length;
}
function sobreNav(dir) { sobreSetGallery(_sobreIdx+dir); }

async function init() {
  const params = new URLSearchParams(location.search);
  _gameId = params.get('id');
  if (!_gameId) {
    document.querySelector('.page-content').innerHTML = '<div id="empty-state">No game specified.</div>';
    return;
  }

  let gameRes = null;
  try { gameRes = await api('/api/game/' + _gameId); }
  catch(e) {
    gameRes = {
      id: _gameId, name: 'Jogo ' + _gameId,
      cover_url: '/api/cover-search/' + _gameId,
      header_image: '/api/img?appid=' + _gameId + '&type=header',
      hero_url: '', background_url: '', description: '',
      developers: [], publishers: [], genres: []
    };
  }
  _gameData = gameRes;
  renderGame(_gameData);

  await Promise.all([
    checkSupabaseAvailability(),
    checkManifestAvailability(),
    loadLibraryStatus(),
    updateQuotaBar(),
  ]);

  try { _infoData = await api('/api/game/' + _gameId + '/info'); renderInfo(_infoData); }
  catch(e) {}
}

function renderGame(g) {
  document.title = (g.name||'Game') + ' — Ludus Steam Forge';
  document.getElementById('hero-title').textContent = g.name || ('Game ' + _gameId);

  const logoEl = document.getElementById('game-logo-hero');
  logoEl.onerror = function(){ this.style.display='none'; };
  logoEl.onload  = function(){ this.classList.add('visible'); };
  logoEl.src = '/api/img?appid=' + _gameId + '&type=logo';

  const heroBg   = document.getElementById('hero-bg');
  const heroBgBl = document.getElementById('hero-bg-blur');
  const heroUrl  = g.background_url || g.hero_url || ('/api/img?appid=' + _gameId + '&type=library_hero');
  if (heroUrl) {
    const test = new Image();
    test.onload = function(){
      heroBg.style.backgroundImage   = "url('" + heroUrl + "')";
      heroBgBl.style.backgroundImage = "url('" + heroUrl + "')";
      heroBg.style.opacity   = '0.8';
      heroBgBl.style.opacity = '1';
    };
    test.onerror = function(){ heroBg.style.opacity='0'; };
    test.src = heroUrl;
  }

  document.getElementById('game-desc').innerHTML = descricaoSegura(g.description || 'No description available.');

  if (g.genres && g.genres.length) {
    document.getElementById('sec-genres').style.display = 'block';
    document.getElementById('genre-pills-main').innerHTML =
      g.genres.map(gn => '<span class="genre-pill">'+esc(gn)+'</span>').join('');
  }

  document.getElementById('side-id').textContent = _gameId;
  document.getElementById('side-dev').textContent = (g.developers&&g.developers[0]) || '-';
  document.getElementById('side-pub').textContent = (g.publishers&&g.publishers[0]) || '-';
  document.getElementById('side-release').textContent = g.release_date || '-';
  document.getElementById('side-meta').textContent = g.metacritic || '-';

  const bar = document.getElementById('action-stats');
  let items = [];
  if (g.metacritic) items.push('<div class="stat-item"><span class="stat-label">Metacritic</span><span class="stat-value">'+esc(g.metacritic)+'</span></div>');
  if (g.release_date) items.push('<div class="stat-item"><span class="stat-label">Release</span><span class="stat-value" style="font-size:16px">'+esc(g.release_date)+'</span></div>');
  bar.innerHTML = items.join('');
}

function renderInfo(info) {
  if (info.detailed_description && info.detailed_description.trim())
    document.getElementById('game-desc').innerHTML = descricaoSegura(info.detailed_description);
  else if (info.short_description && info.short_description.trim())
    document.getElementById('game-desc').innerHTML = descricaoSegura(info.short_description);

  _galleryImgs = [];
  if (info.screenshots && info.screenshots.length) {
    _galleryImgs = info.screenshots.map(s => s.full||s.thumb||s).slice(0,5);
    document.getElementById('tab-galeria-btn').style.display = 'inline-block';
    galleryGoTo(0);
    document.getElementById('gallery-thumbs').innerHTML = _galleryImgs.map((s,i) =>
      '<img class="gallery-thumb'+(i===0?' active':'') + '" src="'+esc(s)+'" onclick="galleryGoTo('+i+')">'
    ).join('');
  }
  if (!_galleryImgs.length) {
    _galleryImgs = [
      `/api/img?appid=${_gameId}&type=library_hero`,
      `/api/img?appid=${_gameId}&type=capsule_616x353`,
      `/api/img?appid=${_gameId}&type=header`,
    ];
  }
  const sobreCarousel = document.getElementById('sobre-gallery-carousel');
  if (sobreCarousel && _galleryImgs.length) {
    sobreCarousel.style.display = ''; _sobreIdx = 0;
    const sm = document.getElementById('sobre-gallery-main'); if (sm) { sm.src=_galleryImgs[0]; sm.alt=(_gameData&&_gameData.name)||''; }
    const sc = document.getElementById('sobre-counter'); if (sc) sc.textContent='1 / '+_galleryImgs.length;
    const sr = document.getElementById('sobre-thumbs-row');
    if (sr) sr.innerHTML = _galleryImgs.slice(0,5).map((img,i) =>
      `<img class="sobre-thumb${i===0?' active':''}" src="${esc(img)}" alt="" loading="lazy" data-arg0="${esc(i)}" onclick="sobreSetGallery(Number(this.dataset.arg0))" onerror="this.style.display='none'">`
    ).join('');
    const tw = document.getElementById('gallery-thumb-widget'); if (tw) tw.style.display = '';
  }
  const req = info.pc_requirements || {};
  if (req.minimum) { document.getElementById('tab-req-btn').style.display='inline-block'; document.getElementById('req-panel-min').innerHTML=requisitosSeguros(req.minimum); }
  if (req.recommended) { document.getElementById('req-rec-tab').style.display='inline-block'; document.getElementById('req-panel-rec').innerHTML=requisitosSeguros(req.recommended); }
}

// Os requisitos vêm da Steam em HTML. Passam pelo DOMParser, que é inerte
// (não corre scripts nem carrega imagens), e só se reconstroem estas
// etiquetas, sem atributos: um <img onerror> ou um <script> ficam de fora.
const ETIQUETAS_DOS_REQUISITOS = new Set(['UL','OL','LI','BR','STRONG','B','EM','I','P','SPAN']);
const ETIQUETAS_DESCARTADAS = new Set(['SCRIPT','STYLE','TEMPLATE','NOSCRIPT','TEXTAREA','TITLE','IFRAME','OBJECT']);
// A descrição usa o mesmo filtro. Os títulos passam a negrito e os parágrafos
// que só tinham uma imagem (que não se mostra) saem, para não deixar buracos.
function descricaoSegura(raw) {
  const corpo = new DOMParser().parseFromString(String(raw ?? ''), 'text/html').body;
  corpo.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach(h => {
    const p = document.createElement('p'), b = document.createElement('strong');
    b.textContent = h.textContent; p.appendChild(b); h.replaceWith(p);
  });
  corpo.querySelectorAll('p,li,strong,span').forEach(e => { if (!e.textContent.trim()) e.remove(); });
  return requisitosSeguros(corpo.innerHTML).replace(/(?:\s*<br>\s*){2,}/g, '<br><br>').replace(/^(?:\s|<br>)+/, '');
}
function requisitosSeguros(raw) {
  const copiar = (no) => {
    if (no.nodeType === Node.TEXT_NODE) return esc(no.textContent);
    if (no.nodeType !== Node.ELEMENT_NODE || ETIQUETAS_DESCARTADAS.has(no.tagName)) return '';
    const filhos = Array.from(no.childNodes).map(copiar).join('');
    if (!ETIQUETAS_DOS_REQUISITOS.has(no.tagName)) return filhos;
    if (no.tagName === 'BR') return '<br>';
    const etiqueta = no.tagName.toLowerCase();
    return '<' + etiqueta + '>' + filhos + '</' + etiqueta + '>';
  };
  const corpo = new DOMParser().parseFromString(String(raw ?? ''), 'text/html').body;
  return Array.from(corpo.childNodes).map(copiar).join('');
}

function toggleDesc() {
  const el=document.getElementById('game-desc'); const btn=document.getElementById('desc-toggle');
  el.classList.toggle('expanded');
  btn.innerHTML = el.classList.contains('expanded')
    ? '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="transform:rotate(180deg)"><polyline points="6 9 12 15 18 9"/></svg> Ler menos'
    : '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg> Ler mais';
}
function switchTab(name,btn) {
  document.querySelectorAll('.content-tab').forEach(b=>b.classList.remove('active'));
  document.querySelectorAll('.tab-panel').forEach(p=>p.classList.remove('active'));
  btn.classList.add('active'); document.getElementById('panel-'+name).classList.add('active');
}
function switchReq(which,btn) {
  document.querySelectorAll('.req-tab').forEach(b=>b.classList.remove('active'));
  document.querySelectorAll('.req-panel').forEach(p=>p.classList.remove('active'));
  btn.classList.add('active'); document.getElementById('req-panel-'+which).classList.add('active');
}
function galleryGoTo(i) {
  _galleryIdx=i;
  const img=_galleryImgs[i];
  document.getElementById('gallery-main').src = img.full||img.thumb||img;
  document.getElementById('gallery-counter').textContent = (i+1)+' / '+_galleryImgs.length;
  document.querySelectorAll('.gallery-thumb').forEach((t,idx)=>t.classList.toggle('active',idx===i));
}
function galleryNav(dir) {
  if (!_galleryImgs.length) return;
  let next=_galleryIdx+dir;
  if (next<0) next=_galleryImgs.length-1;
  if (next>=_galleryImgs.length) next=0;
  galleryGoTo(next);
}
function openLightbox() { const img=_galleryImgs[_galleryIdx]; if(img) window.open(img.full||img.thumb||img,'_blank'); }

function setInstallPanel(state, text, sub, source) {
  const panel=document.getElementById('install-panel');
  panel.className='show '+state;
  document.getElementById('install-status-text').textContent = text||'';
  document.getElementById('install-status-sub').textContent  = sub||'';
  const icon=document.getElementById('install-status-icon');
  if (state==='ok')    { icon.innerHTML='<polyline points="20 6 9 17 4 12"/>'; icon.style.color='var(--accent-play)'; }
  else if (state==='error') { icon.innerHTML='<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>'; icon.style.color='var(--red)'; }
  else if (state==='warn')  { icon.innerHTML='<path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>'; icon.style.color='var(--accent-orange)'; }

  const tag=document.getElementById('install-source-tag');
  if (tag && source) {
    const isSB = source === 'ludus';
    tag.innerHTML = `<span class="source-tag ${isSB?'sb':'ryuu'}">${isSB?'⚡ Ludus':'🔧 Ludus'}</span>`;
  } else if (tag) { tag.innerHTML=''; }
}

function setButtonState(state) {
  const btn=document.getElementById('btn-download-forge');
  const icon=document.getElementById('btn-dl-icon');
  const label=document.getElementById('btn-dl-label');
  btn.classList.remove('installed','error','sb');
  btn.disabled=false;
  if (state==='loading') {
    btn.disabled=true; label.textContent='Installing...';
    icon.innerHTML='<circle cx="12" cy="12" r="10" stroke-dasharray="32" stroke-dashoffset="10"/>';
  } else if (state==='ok') {
    btn.classList.add('installed');
    icon.innerHTML='<polyline points="20 6 9 17 4 12"/>'; label.textContent='Installed';
  } else if (state==='error') {
    btn.classList.add('error');
    icon.innerHTML='<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>'; label.textContent='Tentar novamente';
  } else {
    if (_sbAvailable) {
      btn.classList.add('sb'); label.textContent='Download';
    } else {
      label.textContent='Download';
    }
    icon.innerHTML='<path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>';
  }
}

function _showSaveResult(result) {

  if (result && result.quota) {
    _renderQuotaBar(Object.assign({ok:true}, result.quota));
  }

  setTimeout(updateQuotaBar, 1500);
  if (result && result.ok) {
    setButtonState('ok');
    setInstallPanel('ok',
      'Manifest downloaded!',
      (result.count ? result.count + ' file(s) — ' : '') +
      'guardado em: ' + (result.savedTo || 'Downloads\\manifest_fonte_sub') +
      ' · Steam was NOT changed.' + _quotaSuffix(result.quota),
      'ludus'
    );
  } else {
    setButtonState('error');
    setInstallPanel('error',
      'Could not download the manifest.',
      ((result && result.error) || 'No manifest available.') +
      ' To install into Steam use the "Direct Install" button.',
      'ludus'
    );
  }
}

window.startInstall = async function() {
  if (_installing || !_gameId) return;
  _installing = true;
  setButtonState('loading');

  const _quota = await _checkDownloadQuota();
  if (_quota && _quota.ok && !_quota.allowed) {
    _showLimitReached(_quota);
    _installing = false;
    return;
  }

  if (_sbAvailable) {

    setInstallPanel('searching', 'Downloading manifest...', 'AppID ' + _gameId, 'ludus');
    try {
      const result = await api('/api/manifest/supabase-save', {
        method: 'POST',
        body: JSON.stringify({
          steamId:  _gameId,
          gameName: (_gameData && _gameData.name) || ('Game ' + _gameId),
          profileId: _getProfileId(),
        })
      });
      _showSaveResult(result);
    } catch(e) {
      setButtonState('error');
      setInstallPanel('error', 'Connection failed.', String(e.message || e), 'ludus');
    } finally {
      _installing = false;
    }
  } else {

    await _saveViaRyuu();
    _installing = false;
  }
};

function _saveViaRyuu() {
  setInstallPanel('searching', 'Looking for the manifest...', 'Searching repositories...', 'ludus');
  return new Promise(resolve => {
    const url = '/api/manifest/ryuu-download?appid=' + encodeURIComponent(_gameId)
              + '&gameName=' + encodeURIComponent((_gameData&&_gameData.name)||('Game '+_gameId))
              + '&profileId=' + encodeURIComponent(_getProfileId())
              + '&mode=save';
    const evtSrc = new EventSource(url);
    let settled = false;
    const finish = () => { if (!settled) { settled = true; evtSrc.close(); } };

    evtSrc.addEventListener('progress', e => {
      try {
        const d = JSON.parse(e.data);
        setInstallPanel('searching', 'Searching '+(d.source||'repositories')+'...', d.done+' / '+d.total+' attempts', 'ludus');
      } catch(_) {}
    });

    evtSrc.addEventListener('done', e => {
      if (settled) return; finish();
      try {
        const d = JSON.parse(e.data);
        if (!d.ok) { _showSaveResult({ok:false, error:d.error||'No source available.'}); resolve(); return; }

        if (d.savedTo || d.source === 'supabase') { _showSaveResult(d); resolve(); return; }
        setInstallPanel('searching', 'Saving files...', 'Extracting to the Downloads folder...', 'ludus');
        const saveBody = { steamId: _gameId, gameName: (_gameData&&_gameData.name)||('Game '+_gameId), profileId: _getProfileId() };
        if (d.fileUrl)   saveBody.fileUrl   = d.fileUrl;
        if (d.localFile) saveBody.localFile = d.localFile;
        api('/api/manifest/ryuu-save', {method:'POST', body:JSON.stringify(saveBody)})
          .then(result => _showSaveResult(result))
          .catch(err => { setButtonState('error'); setInstallPanel('error','Failed to save the files.',String(err.message||err),'ludus'); })
          .finally(() => resolve());
      } catch(_) { setButtonState('error'); setInstallPanel('error','Invalid response.','','ludus'); resolve(); }
    });

    evtSrc.addEventListener('error', e => {
      if (settled) return; finish();
      try { const d=JSON.parse(e.data||'{}'); if(d.error){ _showSaveResult({ok:false, error:d.error}); resolve(); return; } } catch(_) {}

      api('/api/manifest/ryuu-save', {method:'POST', body:JSON.stringify({steamId:_gameId, gameName:(_gameData&&_gameData.name)||('Game '+_gameId), profileId:_getProfileId()})})
        .then(result => _showSaveResult(result))
        .catch(err => { setButtonState('error'); setInstallPanel('error','Connection failed.',String(err.message||err),'ludus'); })
        .finally(() => resolve());
    });
  });
}

window.startDirectInstall = async function() {
  if (_installing || !_gameId) return;
  _installing = true;
  const btn=document.getElementById('btn-direct-install');
  const label=document.getElementById('btn-direct-label');
  if (btn) btn.disabled=true;
  if (label) label.textContent='Installing...';
  document.getElementById('btn-download-forge').disabled=true;

  const done = () => {
    _installing = false;
    if (btn) btn.disabled = false;
    document.getElementById('btn-download-forge').disabled = false;
    setTimeout(() => {
      if (label && !_installing) {
        label.textContent = 'Direct Install';
        if (btn) btn.style.background = '';
      }
    }, 4000);
  };

  const _quota = await _checkDownloadQuota();
  if (_quota && _quota.ok && !_quota.allowed) {
    _showLimitReached(_quota);
    if (label) label.textContent='Failed';
    done(); return;
  }

  setInstallPanel('searching', 'Looking for the manifest...', 'Searching repositories...', null);

  const url = '/api/manifest/ryuu-download?appid=' + encodeURIComponent(_gameId)
            + '&gameName=' + encodeURIComponent((_gameData&&_gameData.name)||('Game '+_gameId))
            + '&profileId=' + encodeURIComponent(_getProfileId())
            + '&mode=find';
  const evtSrc = new EventSource(url);
  let settled = false;

  const finish = () => { if (!settled) { settled=true; evtSrc.close(); } };

  evtSrc.addEventListener('progress', e => {
    try {
      const d = JSON.parse(e.data);
      setInstallPanel('searching', 'Looking for the manifest...', 'Searching '+(d.source||'repositories')+'... '+d.done+'/'+d.total, null);
    } catch(_) {}
  });

  evtSrc.addEventListener('done', e => {
    if (settled) return; finish();
    try {
      const d = JSON.parse(e.data);
      if (!d.ok) {
        setButtonState('error');
        setInstallPanel('error', 'Manifest not found.', d.error||'No source available.', 'ludus');
        if (label) label.textContent='Failed';
        done(); return;
      }

      setInstallPanel('searching', 'Installing files...', 'Copying to depotcache and stplug-in...', null);
      const body = { steamId: _gameId, gameName: (_gameData&&_gameData.name)||('Game '+_gameId), profileId: _getProfileId() };
      if (d.fileUrl)   body.fileUrl   = d.fileUrl;
      if (d.fileName)  body.fileName  = d.fileName;
      if (d.localFile) body.localFile = d.localFile;
      if (_customSteamPath) body.steamPath = _customSteamPath;
      api('/api/manifest/ryuu-direct-install', { method:'POST', body:JSON.stringify(body) })
        .then(result => {
          if (result.ok) {
            const estado = window.estadoManifest(result);
            if (label) label.textContent = estado.tipo === 'ok' ? 'Installed' : estado.tipo === 'warn' ? 'Check Steam' : 'Failed';
            setInstallPanel(estado.tipo, estado.titulo, estado.mensagem + _quotaSuffix(result.quota), 'ludus');
            if (result.quota) _renderQuotaBar(Object.assign({ok:true}, result.quota));
          } else {
            if (label) label.textContent='Failed';
            setInstallPanel('error','Could not install.',result.error||'Unknown error.','ludus');
          }
          setTimeout(updateQuotaBar, 1500);
        })
        .catch(err => { if (label) label.textContent='Error'; setInstallPanel('error','Connection failed.',String(err.message||err),'ludus'); setTimeout(updateQuotaBar, 1500); })
        .finally(() => done());
    } catch(_) { if (label) label.textContent='Error'; setInstallPanel('error','Invalid response.','','ludus'); done(); }
  });

  evtSrc.addEventListener('error', e => {
    if (settled) return; finish();
    try { const d=JSON.parse(e.data||'{}'); if(d.error){ if(label) label.textContent='Failed'; setInstallPanel('error','Error looking for the manifest.',d.error,'ludus'); done(); return; } } catch(_) {}
    if (label) label.textContent='Error';
    setInstallPanel('error','Connection error.','Could not reach the server.','ludus');
    done();
  });
};

window.goBack          = goBack;
window.toggleDesc      = toggleDesc;
window.switchTab       = switchTab;
window.switchReq       = switchReq;
window.galleryGoTo     = galleryGoTo;
window.galleryNav      = galleryNav;
window.openLightbox    = openLightbox;
window.sobreNav        = sobreNav;
window.sobreSetGallery = sobreSetGallery;

window.selectSteamFolder = async function() {
  // No Electron o `prompt()` não existe: a pasta escolhe-se no diálogo nativo.
  let path;
  if (window.electronAPI && typeof window.electronAPI.escolherPasta === 'function') {
    path = await window.electronAPI.escolherPasta('');
    if (!path) return;
  } else {
    path = prompt('Introduz o caminho para a pasta do Steam (ex: C:\\\\Program Files (x86)\\\\Steam):\nDeixe vazio para usar deteção automática.');
    if (path === null) return;
  }
  
  try {
    const res = await api('/api/bettersteamtools/pasta-steam', {
      method: 'POST',
      body: JSON.stringify(path === '' ? { automatico: true } : { caminho: path })
    });
    
    if (res.ok) {
      _customSteamPath = path === '' ? null : path;
      const btnLabel = document.getElementById('btn-steam-folder-label');
      if (btnLabel) {
        btnLabel.textContent = path === '' ? 'Auto' : 'Custom';
      }
      alert('Pasta do Steam ' + (path === '' ? 'configurada para deteção automática' : 'alterada com sucesso!'));
    } else {
      alert('Erro: ' + (res.error || 'Não foi possível alterar a pasta do Steam'));
    }
  } catch (e) {
    alert('Erro de conexão: ' + e.message);
  }
};

init();
})();
