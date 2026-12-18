/* Loja GameBase — mesma linguagem da loja principal do Ludus.
 *
 * Diferenças em relação à versão anterior:
 *  - as capas são carregadas só quando o cartão entra no ecrã e resolvidas em
 *    lote (antes era um pedido por cartão, cada um capaz de consultar cinco
 *    fontes externas);
 *  - a entrada da loja mostra clássicos e prateleiras por consola, em vez de
 *    30 mil títulos por ordem alfabética a começar em nomes obscuros;
 *  - o download acontece num modal, sem sair da página.
 */
'use strict';

const PLAT = {
  PSP:  { name: 'PlayStation Portable', color: '#00a8e0', glow: 'rgba(0,168,224,.30)' },
  PS2:  { name: 'PlayStation 2',        color: '#6699ff', glow: 'rgba(102,153,255,.30)' },
  PS1:  { name: 'PlayStation',          color: '#8aa0ff', glow: 'rgba(120,140,255,.30)' },
  GBA:  { name: 'Game Boy Advance',     color: '#c77dff', glow: 'rgba(155,47,201,.30)' },
  GBC:  { name: 'Game Boy Color',       color: '#7dd1a0', glow: 'rgba(55,214,122,.30)' },
  GB:   { name: 'Game Boy',             color: '#9bbf6a', glow: 'rgba(140,170,90,.30)' },
  NDS:  { name: 'Nintendo DS',          color: '#ff5f56', glow: 'rgba(255,95,86,.30)' },
  N64:  { name: 'Nintendo 64',          color: '#f0c14b', glow: 'rgba(240,193,75,.30)' },
  SNES: { name: 'Super Nintendo',       color: '#b8a0ff', glow: 'rgba(150,120,255,.30)' },
  NES:  { name: 'NES',                  color: '#ff8c69', glow: 'rgba(255,110,80,.30)' },
  GCN:  { name: 'GameCube',             color: '#7d9cff', glow: 'rgba(90,120,255,.30)' }
};
const PLAT_IDS = Object.keys(PLAT);

const GCOL = {
  Action: '#ff5f56', Adventure: '#37d67a', RPG: '#f0c14b', Strategy: '#5aa2ff',
  Racing: '#ff9f43', Fighting: '#fd79a8', 'Open World': '#00cec9', Horror: '#a29bfe',
  Platformer: '#fdcb6e', FPS: '#e17055', Stealth: '#00b894', Sports: '#55efc4',
  Other: '#9aa0aa'
};

const PAGE = 60;

let shelves = [];          // [{platform, name, games[]}]
let featured = [];
let featPlat = 'All';

let gridGames = [], gridTotal = 0, gridOffset = 0, gridLoading = false;
let curPlat = 'all', curGenre = 'all', curSearch = '';
let searchTimer = null, reqSeq = 0;

let heroList = [], heroIdx = 0, heroTimer = null, heroGen = 0;

// ── utilidades ─────────────────────────────────────────────────────────────
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function platInfo(p) { return PLAT[p] || { name: p || 'GameBase', color: '#9aa0aa', glow: 'rgba(255,255,255,.14)' }; }
function g1(g) { return (g.genres && g.genres[0]) || 'Other'; }
function romKey(g) { return (g.name + '|' + (g.platform || '')).toLowerCase(); }

function goHome() { document.getElementById('fo').classList.add('go'); setTimeout(() => location.href = '/inicio', 200); }
function jumpTo(id) {
  const page = document.getElementById('ls-page');
  if (id === 'top') { page.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  const el = document.getElementById(id);
  if (el) page.scrollTo({ top: el.offsetTop - 64, behavior: 'smooth' });
}

async function api(url, opts) {
  const r = await fetch(url, opts);
  return r.json();
}

// ── capas ──────────────────────────────────────────────────────────────────
// O catálogo Libretro já traz a capa; só os jogos sem capa é que precisam de
// ser resolvidos, e esses vão em lote para não fazer um pedido por cartão.
const artCache = {};
let artQueue = [], artTimer = null;

function queueArtwork(game, coverWrap) {
  const key = romKey(game);
  if (key in artCache) {
    if (artCache[key]) paintCover(coverWrap, artCache[key]);
    return;
  }
  artQueue.push({ key: key, name: game.name, platform: game.platform || '', wrap: coverWrap });
  if (artTimer) return;
  artTimer = setTimeout(flushArtwork, 90);
}

async function flushArtwork() {
  artTimer = null;
  const lote = artQueue.splice(0, 60);
  if (!lote.length) return;
  const porChave = {};
  lote.forEach(j => { (porChave[j.key] = porChave[j.key] || []).push(j.wrap); });
  const items = [];
  const vistos = {};
  lote.forEach(j => {
    if (vistos[j.key]) return;
    vistos[j.key] = 1;
    items.push({ name: j.name, platform: j.platform });
  });
  try {
    const d = await api('/api/gamebase/artwork-batch', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: items })
    });
    const art = (d && d.art) || {};
    Object.keys(art).forEach(k => {
      artCache[k] = art[k] || null;
      (porChave[k] || []).forEach(w => { if (art[k]) paintCover(w, art[k]); });
    });
  } catch (e) { /* fica sem capa; o placeholder mantém-se */ }
  if (artQueue.length) artTimer = setTimeout(flushArtwork, 90);
}

function paintCover(wrap, url) {
  if (!wrap || !wrap.isConnected) return;
  const im = new Image();
  im.decoding = 'async';
  im.onload = () => {
    if (!wrap.isConnected) return;
    wrap.style.backgroundImage = "url('" + url + "')";
    wrap.style.backgroundSize = 'cover';
    wrap.style.backgroundPosition = 'center';
    wrap.classList.add('cover-ready');
  };
  im.src = url;
}

let coverObs = null;
function observeCovers(container) {
  if (!coverObs) {
    coverObs = new IntersectionObserver(entries => {
      entries.forEach(e => {
        if (!e.isIntersecting) return;
        coverObs.unobserve(e.target);
        const card = e.target;
        const idx = Number(card.dataset.romIdx);
        const game = (window['_ROMS_' + card.dataset.romSet] || [])[idx];
        const wrap = card.querySelector('.cover-wrap');
        if (!game || !wrap) return;
        if (game.cover) paintCover(wrap, game.cover);
        else queueArtwork(game, wrap);
      });
    }, { rootMargin: '900px 0px', threshold: 0 });
  }
  container.querySelectorAll('.ls-card[data-rom-idx]').forEach(c => {
    if (c.dataset.romObs) return;
    c.dataset.romObs = '1';
    coverObs.observe(c);
  });
}

// ── cartões ────────────────────────────────────────────────────────────────
function romCard(g, setName, idx) {
  const p = platInfo(g.platform);
  const genre = g1(g);
  const gc = GCOL[genre] || '#9aa0aa';
  const jaTem = temRom(g);
  const have = jaTem ? '<div class="rs-have-badge">✓ Saved</div>' : '';
  // Antes havia uma etiqueta da consola no canto da capa, por cima do
  // cabeçalho que as caixas de PS2 e PSP já trazem; a consola passa para a
  // linha de baixo, ao lado do género, como na loja principal.
  const inicial = esc(String(g.name || '?').trim().charAt(0).toUpperCase());
  return '<div class="ls-card' + (jaTem ? ' rs-have' : '') + '"'
    + ' data-rom-set="' + esc(setName) + '" data-rom-idx="' + idx + '"'
    + ' onclick="openRom(\'' + esc(setName) + '\',' + idx + ')">'
    + '<div class="cover-wrap" data-initial="' + inicial + '">'
    + have
    + '</div>'
    + '<div class="ls-card-info">'
    + '<div class="ls-card-title" title="' + esc(g.name) + '">' + esc(g.name) + '</div>'
    + '<div class="ls-card-meta-row rs-meta"><span class="ls-card-meta rs-meta-genero">' + esc(genre) + '</span>'
    + '<span class="rs-meta-sep" aria-hidden="true">·</span>'
    + '<span class="ls-card-meta rs-meta-consola" translate="no" title="' + esc(p.name) + '" style="color:' + p.color + '">' + esc(g.platform || '') + '</span></div>'
    + '</div></div>';
}

function mountCards(container, list, setName) {
  window['_ROMS_' + setName] = list;
  container.innerHTML = list.length
    ? list.map((g, i) => romCard(g, setName, i)).join('')
    : '<div class="rs-empty-sub" style="padding:14px 2px">No games in this section.</div>';
  observeCovers(container);
}

// ── hero ───────────────────────────────────────────────────────────────────
function initHero(list) {
  heroList = list.slice(0, 6);
  heroIdx = 0;
  const dots = document.getElementById('rs-hero-dots');
  dots.innerHTML = heroList.map((_, i) =>
    '<div class="ls-hdot' + (i === 0 ? ' active' : '') + '" onclick="event.stopPropagation();showHero(' + i + ')"></div>').join('');
  showHero(0);
  if (heroTimer) clearInterval(heroTimer);
  heroTimer = setInterval(() => showHero((heroIdx + 1) % Math.max(heroList.length, 1)), 7000);
}
function heroPrev() { if (heroList.length) showHero((heroIdx - 1 + heroList.length) % heroList.length); }
function heroNext() { if (heroList.length) showHero((heroIdx + 1) % heroList.length); }

function showHero(i) {
  const g = heroList[i];
  if (!g) return;
  heroIdx = i;
  const meu = ++heroGen;
  const bg = document.getElementById('rs-hero-bg');
  bg.classList.add('fading');
  setTimeout(() => {
    if (meu !== heroGen) return;
    const p = platInfo(g.platform);
    document.getElementById('rs-hero-title').textContent = g.name;
    document.getElementById('rs-hero-tagline').textContent =
      p.name + (EXTERNO[g.platform] ? ' · descarrega e joga no ' + EXTERNO[g.platform] + '.' : ' · descarrega e joga no emulador do Ludus.');
    document.getElementById('rs-hero-chips').innerHTML =
      '<span class="ls-chip primary">' + esc(g.platform || '') + '</span>'
      + '<span class="ls-chip">' + esc(GENERO_PT[g1(g)] || g1(g)) + '</span>';
    if (g.cover) {
      const im = new Image();
      im.onload = () => { if (meu === heroGen) bg.style.backgroundImage = "url('" + g.cover + "')"; };
      im.src = g.cover;
    } else {
      bg.style.backgroundImage = 'linear-gradient(135deg,' + p.glow + ',rgba(10,10,12,.9))';
    }
    pintarPilha(i);
    document.querySelectorAll('#rs-hero-dots .ls-hdot').forEach((d, j) => d.classList.toggle('active', j === i));
    bg.classList.remove('fading');
  }, 300);
}
// A capa do jogo em destaque, nítida, com as dos dois seguintes por trás.
// As consolas que o emulador do Ludus não corre (ver `emulador.py`).
const EXTERNO = {PSP: 'PPSSPP', PS2: 'PCSX2', GCN: 'Dolphin', WII: 'Dolphin'};
const GENERO_PT = {Action: 'Ação', Adventure: 'Aventura', RPG: 'RPG', Strategy: 'Estratégia', Racing: 'Corrida',
  Fighting: 'Luta', 'Open World': 'Mundo aberto', Horror: 'Terror', Platformer: 'Plataformas', FPS: 'FPS',
  Stealth: 'Furtividade', Sports: 'Desporto', Puzzle: 'Puzzle', Shooter: 'Tiros', Other: 'Outros'};
function pintarPilha(i) {
  const pilha = document.getElementById('rs-hero-pilha');
  if (!pilha) return;
  pilha.innerHTML = '';
  [2, 1, 0].forEach(passo => {
    const g = heroList[(i + passo) % heroList.length];
    if (!g || !g.cover || (passo && heroList.length <= passo)) return;
    const img = document.createElement('img');
    img.className = 'rs-pilha-capa p' + passo;
    img.alt = ''; img.decoding = 'async'; img.referrerPolicy = 'no-referrer';
    img.onerror = () => img.remove();
    img.src = g.cover;
    pilha.appendChild(img);
  });
}
function heroAction() {
  abrirDetalhes(heroList[heroIdx]);
}

// ── destaques + prateleiras ────────────────────────────────────────────────
async function loadFeatured() {
  let d = null;
  try { d = await api('/api/gamebase/featured'); } catch (e) { return; }
  if (!d || !d.ok) return;
  shelves = d.shelves || [];
  featured = d.featured || [];

  const comCapa = featured.filter(g => g.cover);
  initHero((comCapa.length ? comCapa : featured).slice(0, 6));

  buildFeatTabs();
  renderFeatRow();
  renderTiles();
  renderShelves();
}

function buildFeatTabs() {
  const tabs = ['All'].concat(shelves.map(s => s.platform));
  document.getElementById('rs-feat-tabs').innerHTML = tabs.map(t =>
    '<button class="ls-pill' + (t === featPlat ? ' active' : '') + '" onclick="setFeatPlat(\'' + esc(t) + '\')">'
    + esc(t) + '</button>').join('');
}
function setFeatPlat(p) { featPlat = p; buildFeatTabs(); renderFeatRow(); }

function renderFeatRow() {
  const lista = featPlat === 'All'
    ? featured
    : (shelves.find(s => s.platform === featPlat) || { games: [] }).games;
  mountCards(document.getElementById('rs-feat-row'), lista.slice(0, 20), 'feat');
}

function renderTiles() {
  const el = document.getElementById('rs-tiles');
  el.innerHTML = PLAT_IDS.map(id => {
    const p = PLAT[id];
    return '<div class="rs-tile" data-code="' + id + '" style="--rs-color:' + p.color + ';--rs-glow:' + p.glow + '"'
      + ' onclick="pickPlatform(\'' + id + '\')">'
      + '<div class="rs-tile-code">' + id + '</div>'
      + '<div class="rs-tile-name">' + esc(p.name) + '</div></div>';
  }).join('');
}

// Setas das filas (as mesmas da loja: js/loja_filas.js liga-as).
const SETA_ESQ = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>';
const SETA_DIR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';

function renderShelves() {
  const host = document.getElementById('rs-shelves');
  host.innerHTML = shelves.map((s, i) =>
    '<div class="ls-section">'
    + '<div class="ls-sec-head"><div class="ls-sec-title">' + esc(s.name) + '</div>'
    + '<span class="rs-count">' + s.games.length + ' classics</span>'
    + '<div class="ls-spacer"></div>'
    + '<button class="ls-pill" onclick="pickPlatform(\'' + esc(s.platform) + '\')">See all</button></div>'
    + '<div class="ls-row-shell">'
    + '<button type="button" class="ls-row-nav" data-row-direction="-1" aria-label="Scroll left" aria-controls="rs-shelf-' + i + '" disabled>' + SETA_ESQ + '</button>'
    + '<div class="ls-row" id="rs-shelf-' + i + '"></div>'
    + '<button type="button" class="ls-row-nav" data-row-direction="1" aria-label="Scroll right" aria-controls="rs-shelf-' + i + '" disabled>' + SETA_DIR + '</button>'
    + '</div></div>').join('');
  shelves.forEach((s, i) => {
    const row = document.getElementById('rs-shelf-' + i);
    if (row) mountCards(row, s.games, 'shelf' + i);
  });
  // Estas filas nascem depois de a página abrir: liga-se as setas agora.
  if (window.LojaFilas) window.LojaFilas.ligar(host);
}

// ── grelha / catálogo ──────────────────────────────────────────────────────
function pickPlatform(p) {
  curPlat = p;
  curGenre = 'all';
  buildPlatTabs();
  fetchGrid(true);
  jumpTo('rs-grid-anchor');
}

function buildPlatTabs() {
  const tabs = [['all', 'All']].concat(PLAT_IDS.map(id => [id, id]));
  document.getElementById('rs-plat-tabs').innerHTML = tabs.map(([id, label]) =>
    '<button class="ls-pill' + (curPlat === id ? ' active' : '') + '" onclick="pickPlatform(\'' + id + '\')">'
    + esc(label) + '</button>').join('');
  document.querySelectorAll('.rs-tile').forEach(t =>
    t.classList.toggle('active', t.dataset.code === curPlat));
  const titulo = document.getElementById('rs-grid-title');
  titulo.textContent = curPlat === 'all' ? 'All games' : platInfo(curPlat).name;
}

function buildGenreTabs() {
  const cont = {};
  gridGames.forEach(g => (g.genres || []).forEach(x => { cont[x] = (cont[x] || 0) + 1; }));
  const ordenados = Object.keys(cont).sort((a, b) => cont[b] - cont[a] || a.localeCompare(b)).slice(0, 10);
  const el = document.getElementById('rs-genre-tabs');
  if (!ordenados.length) { el.innerHTML = ''; return; }
  el.innerHTML = [['all', 'All genres']].concat(ordenados.map(g => [g, g + ' (' + cont[g] + ')']))
    .map(([id, label]) =>
      '<button class="ls-pill' + (curGenre === id ? ' active' : '') + '" onclick="pickGenre(\'' + esc(id) + '\')">'
      + esc(label) + '</button>').join('');
}
function pickGenre(g) { curGenre = g; buildGenreTabs(); renderGrid(); }

async function fetchGrid(reset) {
  if (gridLoading && !reset) return;
  gridLoading = true;
  if (reset) { gridOffset = 0; gridGames = []; }
  const meu = ++reqSeq;
  const plat = curPlat === 'all' ? 'ALL' : curPlat;
  const url = '/api/gamebase/games?platform=' + encodeURIComponent(plat)
    + '&q=' + encodeURIComponent(curSearch)
    + '&limit=' + PAGE + '&offset=' + gridOffset;
  if (reset) renderGridLoading();
  let d = null;
  try { d = await api(url); } catch (e) { /* ignorado */ }
  if (meu !== reqSeq) return;                 // resposta de um pedido antigo
  gridLoading = false;
  if (!d) { renderGrid(); return; }
  gridTotal = d.total || 0;
  gridGames = gridGames.concat(d.games || []);
  gridOffset = gridGames.length;
  buildGenreTabs();
  renderGrid();
}

function renderGridLoading() {
  const grid = document.getElementById('rs-grid');
  grid.innerHTML = Array.from({ length: 12 }, () =>
    '<div class="ls-card"><div class="cover-wrap"></div>'
    + '<div class="ls-card-info"><div class="ls-card-title">&nbsp;</div></div></div>').join('');
  document.getElementById('rs-grid-empty').classList.add('ls-hidden');
  document.getElementById('rs-more-wrap').innerHTML = '';
}

function gridList() {
  if (curGenre === 'all') return gridGames;
  return gridGames.filter(g => (g.genres || []).includes(curGenre));
}

function renderGrid() {
  const lista = gridList();
  const grid = document.getElementById('rs-grid');
  const vazio = document.getElementById('rs-grid-empty');
  document.getElementById('rs-grid-count').textContent = gridTotal;

  if (!lista.length) {
    grid.innerHTML = '';
    vazio.classList.remove('ls-hidden');
    document.getElementById('rs-more-wrap').innerHTML = '';
    return;
  }
  vazio.classList.add('ls-hidden');
  mountCards(grid, lista, 'grid');

  const wrap = document.getElementById('rs-more-wrap');
  if (curGenre === 'all' && gridGames.length < gridTotal) {
    wrap.className = 'rs-more';
    wrap.innerHTML = '<button id="rs-more-btn">Load more ('
      + (gridTotal - gridGames.length) + ' left)</button>';
    document.getElementById('rs-more-btn').onclick = function () {
      this.disabled = true; this.textContent = 'Loading…';
      fetchGrid(false);
    };
  } else {
    wrap.className = '';
    wrap.innerHTML = '';
  }
}

// ── pesquisa ───────────────────────────────────────────────────────────────
// Com texto na caixa, a página mostra a vista de resultados (pesquisa_steam.js)
// em vez das prateleiras; a grelha "All games" fica como estava.
let pesquisa = null;
const PESQUISA_LIMITE = 600;

function onSearch(v) {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { if (pesquisa) pesquisa.pesquisar(v); }, 200);
}

function criarPesquisa() {
  if (pesquisa || !window.PesquisaSteam) return;
  pesquisa = PesquisaSteam.criar({
    pagina: document.getElementById('ls-page'),
    input: document.getElementById('ls-search-input'),
    chave: 'ludus_pesquisa_gamebase',
    retrato: true,
    procurar: q => api('/api/gamebase/games?platform=ALL&q=' + encodeURIComponent(q)
      + '&limit=' + PESQUISA_LIMITE + '&offset=0')
      .then(d => ({ itens: (d && d.games) || [], total: (d && d.total) || 0 })),
    nome: g => g.name || '',
    grupos: [
      { id: 'consola', titulo: 'Consoles', modo: 'ou', valores: g => g.platform ? [g.platform] : [],
        rotulo: p => platInfo(p).name },
      { id: 'genero', titulo: 'Categories', valores: g => g.genres || [] }
    ],
    ordens: [
      { id: 'rel', nome: 'Relevance' },
      { id: 'az', nome: 'Name (A–Z)' },
      { id: 'za', nome: 'Name (Z–A)' },
      { id: 'consola', nome: 'Console' }
    ],
    ordenar(lista, ordem, q) {
      const nome = g => String(g.name || '');
      if (ordem === 'rel') {
        // Os clássicos da lista curada primeiro (é o que a loja mostra de
        // entrada), e dentro de cada parte pela proximidade do nome. Sem isto
        // "mario" começava por "Mario 16" e "Mario Kun", antes do Super Mario 64.
        const essenciais = new Set();
        featured.forEach(g => essenciais.add(romKey(g)));
        shelves.forEach(s => (s.games || []).forEach(g => essenciais.add(romKey(g))));
        const ess = g => (essenciais.has(romKey(g)) ? 0 : 1);
        return PesquisaSteam.porRelevancia(lista, q, nome).sort((a, b) => ess(a) - ess(b));
      }
      if (ordem === 'az') return lista.slice().sort((a, b) => nome(a).localeCompare(nome(b)));
      if (ordem === 'za') return lista.slice().sort((a, b) => nome(b).localeCompare(nome(a)));
      if (ordem === 'consola') return lista.slice().sort((a, b) =>
        platInfo(a.platform).name.localeCompare(platInfo(b.platform).name) || nome(a).localeCompare(nome(b)));
      return null;
    },
    linha: g => ({
      nome: g.name,
      tags: g.genres || [],
      lado: (temRom(g) ? '<span class="lp-estado">Saved</span>' : '')
        + '<span>' + esc(platInfo(g.platform).name) + '</span>'
    }),
    capa(el, g) {
      if (g.cover) paintCover(el, g.cover);
      else queueArtwork(g, el);
    },
    abrir: g => abrirDetalhes(g),
    bloqueado: () => {
      const m = document.getElementById('rs-modal');
      return !!(m && m.classList.contains('open'));
    }
  });
}

// ── jogos já descarregados ──────────────────────────────────────────────────
// O backend devolve os nomes dos ficheiros já guardados, normalizados da mesma
// forma que os títulos do catálogo, para se poder marcar o cartão.
let downloaded = {};
function normRom(s) {
  return String(s || '')
    .replace(/\([^)]*\)/g, ' ').replace(/\[[^\]]*\]/g, ' ')
    .toLowerCase().replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '');
}
async function loadDownloaded() {
  try {
    const d = await api('/api/gamebase/downloaded');
    downloaded = {};
    ((d && d.names) || []).forEach(n => { downloaded[n] = true; });
  } catch (e) { downloaded = {}; }
}
function temRom(g) { return !!downloaded[normRom(g.name)]; }

// ── modal de download ──────────────────────────────────────────────────────
let romAtual = null, romSpeed = 'fast', romPoll = null, saveDir = '';

// Abrir um jogo leva directamente à página dele, que tem a ficha, o botão de
// adicionar à biblioteca e as opções de download. A janela de download ficou
// só por trás do código antigo que ainda a chama.
function abrirDetalhes(g) {
  if (!g) return;
  const jogo = Object.assign({}, g);
  if (!jogo.cover && artCache[romKey(g)]) jogo.cover = artCache[romKey(g)];
  document.getElementById('fo').classList.add('go');
  setTimeout(() => {
    location.href = '/gamebase/details?game=' + encodeURIComponent(JSON.stringify(jogo));
  }, 180);
}
function openRom(setName, idx) {
  abrirDetalhes((window['_ROMS_' + setName] || [])[idx]);
}

function openRomGame(g) {
  romAtual = g;
  romSpeed = 'fast';
  const p = platInfo(g.platform);
  document.getElementById('rs-modal-plat').textContent = p.name;
  document.getElementById('rs-modal-title').textContent = g.name;
  document.getElementById('rs-modal-genres').innerHTML =
    (g.genres || []).map(x => '<span>' + esc(x) + '</span>').join('');
  const cover = document.getElementById('rs-modal-cover');
  cover.style.backgroundImage = g.cover ? "url('" + g.cover + "')" : 'none';
  if (!g.cover) {
    const key = romKey(g);
    if (artCache[key]) cover.style.backgroundImage = "url('" + artCache[key] + "')";
  }
  document.querySelectorAll('.rs-speed-opt').forEach(b =>
    b.classList.toggle('active', b.dataset.speed === 'fast'));
  setStatus('', '');
  showProgress(false);
  const go = document.getElementById('rs-go');
  go.disabled = false;
  go.textContent = 'Download';
  document.getElementById('rs-modal').classList.add('open');
  loadSaveDir();
}

function openRomDetails() {
  if (!romAtual) return;
  location.href = '/gamebase/details?game=' + encodeURIComponent(JSON.stringify(romAtual));
}

function closeRomModal() {
  document.getElementById('rs-modal').classList.remove('open');
  if (romPoll) { clearInterval(romPoll); romPoll = null; }
}

function pickSpeed(s, btn) {
  romSpeed = s;
  document.querySelectorAll('.rs-speed-opt').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
}

async function loadSaveDir() {
  try {
    const d = await api('/api/gamebase/save-dir');
    saveDir = (d && d.save_dir) || '';
  } catch (e) { saveDir = ''; }
  document.getElementById('rs-savedir').value = saveDir || '';
  document.getElementById('rs-savedir').placeholder = 'Default folder';
}

async function chooseSaveDir() {
  try {
    const d = await api('/api/gamebase/browse-folder', { method: 'POST' });
    if (!d || d.cancelled || !d.path) return;
    const r = await api('/api/gamebase/save-dir', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ save_dir: d.path })
    });
    if (r && r.ok === false) { setStatus(r.error || 'Invalid folder.', 'err'); return; }
    saveDir = d.path;
    document.getElementById('rs-savedir').value = saveDir;
    loadDownloaded().then(renderGrid);
  } catch (e) {
    setStatus('Could not choose the folder.', 'err');
  }
}

function setStatus(txt, tipo) {
  const el = document.getElementById('rs-status');
  el.textContent = txt || '';
  el.className = 'rs-status' + (txt ? ' show' : '') + (tipo ? ' ' + tipo : '');
}
function showProgress(on) {
  document.getElementById('rs-prog').classList.toggle('show', !!on);
}

async function startRomDownload() {
  if (!romAtual) return;
  const go = document.getElementById('rs-go');
  go.disabled = true;
  go.textContent = 'Preparing…';
  setStatus('Looking for the game at the source…', '');
  showProgress(false);

  let d = null;
  try {
    d = await api('/api/gamebase/download', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        game_id: romAtual.id || 0,
        game_name: romAtual.name,
        platform: romAtual.platform,
        platform_slug: romAtual.platform_slug || '',
        genres: romAtual.genres || [],
        speed: romSpeed,
        save_dir: saveDir || null
      })
    });
  } catch (e) {
    setStatus('Failed to reach the server.', 'err');
    go.disabled = false; go.textContent = 'Download';
    return;
  }

  if (!d || d.status === 'error' || d.error) {
    setStatus((d && d.error) || 'Could not start the download.', 'err');
    go.disabled = false; go.textContent = 'Download';
    return;
  }

  const gid = d.gid || d.id;
  if (!gid) {
    setStatus('The server did not return a download identifier.', 'err');
    go.disabled = false; go.textContent = 'Download';
    return;
  }
  setStatus('', '');
  showProgress(true);
  go.textContent = 'Downloading…';
  pollRom(gid);
}

function pollRom(gid) {
  if (romPoll) clearInterval(romPoll);
  const tick = async () => {
    let s = null;
    try { s = await api('/api/gamebase/status?gid=' + encodeURIComponent(gid)); } catch (e) { return; }
    if (!s) return;
    const pct = Math.max(0, Math.min(100, Math.round(Number(s.progress) || 0)));
    document.getElementById('rs-prog-pct').textContent = pct + '%';
    document.getElementById('rs-prog-fill').style.width = pct + '%';
    document.getElementById('rs-prog-phase').textContent = faseRom(s.status);
    document.getElementById('rs-prog-meta').textContent =
      [s.speed || '', s.file || ''].filter(Boolean).join(' · ') || '—';

    if (s.status === 'complete' || s.status === 'completed' || s.status === 'done') {
      clearInterval(romPoll); romPoll = null;
      showProgress(false);
      setStatus('Game saved to ' + (s.save_path || s.save_dir || saveDir || 'GameBase folder') + '.', 'ok');
      const go = document.getElementById('rs-go');
      go.disabled = false; go.textContent = 'Download again';
      if (romAtual) downloaded[normRom(romAtual.name)] = true;
      renderGrid();
    } else if (s.status === 'error' || s.status === 'not_found') {
      clearInterval(romPoll); romPoll = null;
      showProgress(false);
      setStatus(s.error || 'The download failed. Try the alternative connection.', 'err');
      const go = document.getElementById('rs-go');
      go.disabled = false; go.textContent = 'Try again';
    }
  };
  tick();
  romPoll = setInterval(tick, 1200);
}

function faseRom(st) {
  if (st === 'searching') return 'Searching for the game…';
  if (st === 'resolving') return 'Fetching the link…';
  if (st === 'downloading') return 'Downloading';
  if (st === 'starting') return 'Starting…';
  return 'Downloading';
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeRomModal();
});

// ── arranque ───────────────────────────────────────────────────────────────
(function start() {
  const p = new URLSearchParams(location.search);
  const requestedPlatform = (p.get('platform') || '').toUpperCase();
  if (PLAT_IDS.includes(requestedPlatform)) curPlat = requestedPlatform;
  // De volta de um jogo aberto nos resultados, reabre a mesma pesquisa; um
  // ?q= no endereço abre a vista de resultados com esse texto.
  criarPesquisa();
  if (pesquisa && !pesquisa.restaurar() && p.get('q')) {
    const si = document.getElementById('ls-search-input');
    if (si) si.value = p.get('q');
    pesquisa.pesquisar(p.get('q'));
  }
  buildPlatTabs();
  loadDownloaded().then(() => {
    // Com uma pesquisa aberta (reaberta ao voltar de um jogo), os clássicos e
    // os jogos guardados só chegam agora: a vista reordena-se com eles.
    loadFeatured().then(() => { if (pesquisa && pesquisa.ativa()) pesquisa.redesenhar(); });
    fetchGrid(true).then(() => {
      if (PLAT_IDS.includes(requestedPlatform)) jumpTo('rs-grid-anchor');
    });
  });
})();
