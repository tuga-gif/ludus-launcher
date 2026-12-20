(function(){
'use strict';

// A barra de janela e injectada pelo servidor em todas as paginas (ver o
// `nav_dock.py`). O que esta pagina tem de fazer e abrir-lhe os 32px no topo.
if(window.electronAPI){
  document.getElementById('root').style.paddingTop='32px';
}

function go(href){
  document.getElementById('fo').classList.add('go');
  setTimeout(()=>window.location.href=href,260);
}
window.go=go;

function goBack(){
  // A página de onde se veio (js/voltar.js). O referrer abaixo fica só como
  // recurso: as páginas mandam `no-referrer` e ele vem quase sempre vazio.
  if(window.LudusVoltar && window.LudusVoltar.voltar()) return;
  try {
    var ref = document.referrer;
    if(ref){
      var refPath = new URL(ref).pathname;
      if(refPath && refPath !== '/biblioteca' && refPath !== '/'){
        go(refPath);
        return;
      }
    }
  } catch(e){}
  go('/inicio');
}
window.goBack=goBack;

let _games = [];
let _filter = 'all';
let _search = '';
let _currentGame = null;
let _achMap = {};
let _play = null;

const STATUS_LABEL = {playing:'Playing', completed:'Completed', paused:'Paused', wishlist:'Wishlist'};

// A etiqueta do cartao, com uma regra: «Playing» só aparece se o jogo estiver
// mesmo a correr.
//
// O `status` e a prateleira gravada, e durante muito tempo a app punha-lhe
// «playing» sozinha ao detectar o jogo aberto -- e nunca mais lho tirava.
// Ficavam jogos a dizer «Playing» meses depois, e um jogo que só tinha sido
// descarregado dizia o mesmo com zero horas. O servidor já manda o `playing`
// calculado a partir das sessoes vivas; e esse que manda.
//
// Um `status` gravado como «playing» sem sessao viva não mostra nada, em vez
// de mentir. Isso também limpa o que ficou mal gravado antes, sem ter de
// mexer no ficheiro da biblioteca de ninguem.
function estadoDoCartao(g){
  if(g.playing) return {classe:'playing', rotulo:'Playing'};
  if(g.status === 'playing') return {classe:'', rotulo:''};
  return {classe:g.status||'', rotulo:STATUS_LABEL[g.status]||g.status||''};
}

// ---- inicio do tamanho das capas ----
// A grelha sempre teve um tamanho só, e num ecra grande as capas ficam
// pequenas de mais para se reconhecer um jogo pela arte. Aqui escolhe-se, e a
// escolha fica guardada no `sl_settings` -- o mesmo sítio das outras
// preferencias de interface -- para sobreviver a mudar de página e a fechar a
// aplicação.
//
// Sao três larguras minimas de coluna, no CSS, e nada mais: o cartao já tem
// `aspect-ratio`, portanto a altura vai atrás sozinha.
const COVER_SIZES = ['s', 'm', 'l'];
const COVER_SIZE_DEFAULT = 's';

function coverSizeGuardado(){
  try{
    const s = JSON.parse(localStorage.getItem('sl_settings') || '{}');
    if(COVER_SIZES.includes(s.libraryCoverSize)) return s.libraryCoverSize;
  }catch(e){}
  return COVER_SIZE_DEFAULT;
}

function applyCoverSize(size){
  const grid = document.getElementById('games-grid');
  if(grid) grid.dataset.size = size;
  document.querySelectorAll('#cover-size .cs-btn').forEach(b=>{
    const activo = b.dataset.size === size;
    b.classList.toggle('active', activo);
    b.setAttribute('aria-pressed', activo ? 'true' : 'false');
  });
}

window.setCoverSize = function(size){
  if(!COVER_SIZES.includes(size)) return;
  applyCoverSize(size);
  try{
    const s = JSON.parse(localStorage.getItem('sl_settings') || '{}');
    s.libraryCoverSize = size;
    localStorage.setItem('sl_settings', JSON.stringify(s));
  }catch(e){}
};
// ---- fim do tamanho das capas ----


// ── Novidades da versão ───────────────────────────────────────────────────
// O tour das novidades vive no js/novidades.js (carregado antes deste
// ficheiro). Aqui só se pede para o abrir; ele próprio sabe se já foi visto.
function mostrarNovidades(){
  if(window.LudusNovidades) window.LudusNovidades.mostrar();
}

async function boot(){
  mostrarNovidades();
  applyCoverSize(coverSizeGuardado());
  const ordenar = document.getElementById('lib-sort-sel');
  if(ordenar) ordenar.value = _ordem;
  await loadLibrary();
  loadAchievements();
  if(typeof window.achWidgetInit==='function'){
    window.achWidgetInit({ onUnlock: onAchievementUnlocked });
  }
}

async function loadAchievements(){
  try{
    const r = await fetch('/api/ach-watcher/all-games');
    if(!r.ok) throw new Error(r.status);
    const data = await r.json();
    _achMap = {};
    for(const g of (data.games||[])){
      _achMap[String(g.steamId)] = { unlocked:g.unlocked, total:g.total, pct:g.pct };
    }
    renderGames();
    if(_currentGame) renderAchSummary(_currentGame);
  }catch(e){

  }
}

function onAchievementUnlocked(ach){

  const sid = String(ach.gameId||ach.game_id||ach.steamId||'');
  if(!sid) return;
  loadAchievements();
}

function achInfoFor(g){
  const sid = String(g.steamId||g.id||'');
  return _achMap[sid] || null;
}

function renderAchSummary(g){
  const info = achInfoFor(g);
  const valEl = document.getElementById('dp-stat-ach-val');
  if(valEl){
    if(info && info.total>0){
      valEl.textContent = `${info.unlocked}/${info.total}`;
      valEl.title = info.pct + '% complete';
    } else {
      valEl.textContent = '—';
      valEl.title = 'No achievement data for this game';
    }
  }
  const abVal  = document.getElementById('dp-ab-ach');
  const abFill = document.getElementById('dp-ab-achfill');
  const abBox = document.getElementById('dp-ab-ach-box');
  if(abBox) abBox.style.display = (info && info.total>0) ? '' : 'none';
  if(abVal && abFill){
    if(info && info.total>0){
      abVal.textContent = `${info.unlocked} / ${info.total}`;
      abFill.style.width = (info.pct||0) + '%';
    } else {
      abVal.textContent = '—';
      abFill.style.width = '0%';
    }
  }
}

async function loadLibrary(){
  try {
    const r = await fetch('/api/biblioteca/games');
    if(!r.ok) throw new Error(r.status);
    const data = await r.json();
    _games = data.games || [];
    _lists = data.lists || _lists || [];
    _renderListSidebar();
    renderGames();
    updateTopStats();
  } catch(e) {

    _games = _mockGames();
    renderGames();
    updateTopStats();
  }
}

function _mockGames(){
  return [
    { id:'1', name:'The Witcher 3', platform:'PC', status:'completed', hours:120, cover:'', hero:'', genres:['RPG','Adventure'], year:2015, developer:'CD Projekt Red', description:'An epic open-world RPG where you play as Geralt of Rivia, a monster hunter.', installed:true },
    { id:'2', name:'Cyberpunk 2077', platform:'PC', status:'playing',   hours:45,  cover:'', hero:'', genres:['RPG','Action'],    year:2020, developer:'CD Projekt Red', description:'In a dystopian future, become an urban mercenary in Night City.', installed:true },
    { id:'3', name:'Elden Ring',     platform:'PC', status:'paused',    hours:30,  cover:'', hero:'', genres:['Soulslike','RPG'], year:2022, developer:'FromSoftware', description:'Explore the Lands Between and defeat the demigod lords to restore the Elden Ring.', installed:true },
    { id:'4', name:'Red Dead Redemption 2', platform:'PC', status:'completed', hours:85, cover:'', hero:'', genres:['Action','Adventure'], year:2018, developer:'Rockstar Games', description:'Live the life of an outlaw at the twilight of the American cowboy era.', installed:true },
    { id:'5', name:'Baldur\'s Gate 3', platform:'PC', status:'playing', hours:60, cover:'', hero:'', genres:['RPG','Strategy'], year:2023, developer:'Larian Studios', description:'A turn-based RPG based on D&D where your choices shape the fate of Faerun.', installed:true },
    { id:'6', name:'Hollow Knight',  platform:'PC', status:'paused',   hours:18,  cover:'', hero:'', genres:['Metroidvania','Indie'], year:2017, developer:'Team Cherry', description:'Explore a subterranean insect kingdom in a demanding platforming adventure.', installed:true },
  ];
}

function _sid(g){ return g.steamId || g.id || ''; }

// ── Capas rápidas ──────────────────────────────────────────────────────────
// O <img> aponta logo para o CDN da Steam (ou para o URL que já funcionou
// antes, guardado localmente); só se falhar é que se recorre ao proxy local.
function _coverChain(g, shape){
  const sid = _sid(g);
  const list = [];
  if(shape === 'portrait' && g.cover) list.push(g.cover);
  if(shape !== 'portrait' && g.hero) list.push(g.hero);
  if(sid){
    if(window.LudusImg){
      const cached = LudusImg.cacheGet(sid, shape);
      if(cached) list.push(cached);
      list.push.apply(list, LudusImg.urls(sid, shape, g.name));
    } else {
      list.push(`/api/img?appid=${sid}&type=${shape==='portrait'?'library_600x900':'header'}`);
      list.push(`/api/cover-search/${sid}?name=${encodeURIComponent(g.name||'')}`);
    }
  }
  const seen = new Set();
  return list.filter(u => u && !seen.has(u) && seen.add(u));
}

function bindCover(img, g, shape){
  if(!img) return;
  const sid = _sid(g);
  const chain = _coverChain(g, shape);
  if(!chain.length){ img.style.visibility = 'hidden'; return; }
  let i = 0;
  img.onload = function(){
    img.style.visibility = '';
    if(window.LudusImg && sid) LudusImg.cacheSet(sid, shape, img.getAttribute('src'));
  };
  img.onerror = function(){
    if(i < chain.length) img.src = chain[i++];
    else { img.onerror = null; img.style.visibility = 'hidden'; }
  };
  img.src = chain[i++];
}

function _filteredList(){
  let list = _games.slice();
  if(_listFilter){
    const lst = _lists.find(l => l.id === _listFilter);
    const ids = new Set((lst && lst.games || []).map(String));
    list = list.filter(g => ids.has(String(g.id)));
  } else {
    // fora de uma lista, esconde os jogos marcados como ocultos
    if(_filter !== 'hidden') list = list.filter(g => !g.hidden);
  }
  if(_filter === 'hidden') list = _games.filter(g => g.hidden);
  else if(_filter !== 'all') list = list.filter(g=>g.status===_filter);
  if(_search) {
    const q = _search.toLowerCase();
    list = list.filter(g=>g.name.toLowerCase().includes(q) || (g.platform||'').toLowerCase().includes(q));
  }
  return list.sort(ORDENS[_ordem] || ORDENS.name);
}

// ---- inicio da ordenação ----
// A grelha saía pela ordem do ficheiro, que é a ordem em que os jogos foram
// acrescentados: com trinta jogos já não se encontrava nada sem procurar. A
// escolha fica no `sl_settings`, como o tamanho das capas.
const porNome = (a,b)=>String(a.name||'').localeCompare(String(b.name||''), undefined, {sensitivity:'base', numeric:true});
const ORDENS = {
  name:      porNome,
  recent:    (a,b)=>(b.playing?1:0)-(a.playing?1:0) || (b.last_played||0)-(a.last_played||0) || porNome(a,b),
  hours:     (a,b)=>(b.hours||0)-(a.hours||0) || porNome(a,b),
  added:     (a,b)=>(b.added_at||0)-(a.added_at||0) || porNome(a,b),
  installed: (a,b)=>(b.installed?1:0)-(a.installed?1:0) || porNome(a,b)
};
let _ordem = (function(){
  try{
    const guardada = JSON.parse(localStorage.getItem('sl_settings') || '{}').librarySort;
    if(Object.prototype.hasOwnProperty.call(ORDENS, guardada)) return guardada;
  }catch(e){}
  return 'name';
})();

window.setLibrarySort = function(ordem){
  if(!Object.prototype.hasOwnProperty.call(ORDENS, ordem)) return;
  _ordem = ordem;
  try{
    const s = JSON.parse(localStorage.getItem('sl_settings') || '{}');
    s.librarySort = ordem;
    localStorage.setItem('sl_settings', JSON.stringify(s));
  }catch(e){}
  renderGames();
};
// ---- fim da ordenação ----


// ── O ecra de "não ha nada" ────────────────────────────────────────────────
//
// Era um só, fixo: «Your library is empty -- you have not added any games
// yet», com um botao para a loja. Aparecia sempre, mesmo com a biblioteca
// cheia -- bastava carregar em «Hidden» sem ter nenhum oculto, ou procurar
// por uma palavra que não desse, para a app dizer que não se tinha jogos
// nenhuns. Dizer o que não e verdade faz a pessoa pensar que perdeu tudo.
//
// Agora a mensagem diz o motivo real de a lista estar vazia, e o botao leva
// ao sítio que resolve esse motivo -- que nem sempre e a loja.
const VAZIO_POR_ESTADO = {
  hidden:    ['🙈', 'No hidden games',
              'No game is hidden. To hide one, open it and choose Hide from the menu.'],
  playing:   ['🎮', 'You are not playing anything',
              'No game is marked as Playing.'],
  completed: ['🏁', 'You have not finished any yet',
              'No game is marked as Completed.'],
  paused:    ['⏸️', 'No games on hold',
              'No game is marked as Paused.']
};

function aplicarEcraVazio(){
  const ico   = document.getElementById('empty-ico');
  const tit   = document.getElementById('empty-title');
  const sub   = document.getElementById('empty-sub');
  const botao = document.getElementById('empty-cta');
  if(!ico || !tit || !sub) return;

  function pintar(emoji, titulo, texto, rotuloBotao, accao){
    ico.textContent = emoji;
    tit.textContent = titulo;
    sub.textContent = texto;
    if(botao){
      botao.textContent = rotuloBotao || '';
      botao.style.display = rotuloBotao ? '' : 'none';
      botao.onclick = accao || null;
    }
  }

  const verTudo = function(){
    const bt = document.getElementById('f-all');
    if(bt) window.setFilter('all', bt);
  };

  if(_search){
    pintar('🔎', 'No results',
           'No game has «' + _search + '» in its name.',
           'Clear the search', function(){
             const campo = document.getElementById('search-box');
             if(campo) campo.value = '';
             applyFilters();
           });
    return;
  }

  if(_listFilter){
    const lst = _lists.find(l => l.id === _listFilter);
    pintar('📄', 'This list is empty',
           'You have not put any game in «' + ((lst && lst.name) || 'this list') + '».',
           'See all games', verTudo);
    return;
  }

  const conhecido = VAZIO_POR_ESTADO[_filter];
  if(conhecido){
    pintar(conhecido[0], conhecido[1], conhecido[2], 'See all games', verTudo);
    return;
  }

  // Aqui sim: a biblioteca esta mesmo vazia.
  pintar('📚', 'Your library is empty',
         'No games yet. Start with the store.',
         'Go to the store', function(){ go('/catalogue'); });
}

// Quantos jogos estao escondidos, escrito ao lado do filtro. Sem isto só se
// sabia carregando -- e um filtro que abre vazio parece partido.
function actualizarContagemDeOcultos(){
  const bt = document.getElementById('f-hidden');
  if(!bt) return;
  const quantos = _games.filter(g => g.hidden).length;
  bt.textContent = 'Hidden';
  if(quantos){
    const marca = document.createElement('span');
    marca.className = 'sb-filter-n';
    marca.textContent = String(quantos);
    bt.appendChild(marca);
  }
}

function renderGames(){
  document.getElementById('loading').classList.add('hide');
  actualizarContagemDeOcultos();
  const grid  = document.getElementById('games-grid');
  const empty = document.getElementById('empty');
  const shelfRecent = document.getElementById('shelf-recent');
  const shelfAll    = document.getElementById('shelf-all');

  const list = _filteredList();

  renderSidebar(list);

  if(list.length === 0){
    grid.innerHTML='';
    document.getElementById('recent-row').innerHTML='';
    shelfRecent.style.display='none';
    shelfAll.style.display='none';
    aplicarEcraVazio();
    empty.classList.add('show');
    document.getElementById('status-count').textContent='';
    return;
  }
  empty.classList.remove('show');
  shelfAll.style.display='';
  document.getElementById('status-count').textContent = list.length + ' game' + (list.length!==1?'s':'');
  document.getElementById('shelf-count').textContent = '(' + list.length + ')';

  renderRecentShelf(list);
  renderGrid(list, grid);
}

function renderSidebar(list){
  const sb = document.getElementById('sb-list');
  const sorted = list.slice().sort((a,b)=>a.name.localeCompare(b.name));
  sb.innerHTML='';
  sorted.forEach(g=>{
    const row = document.createElement('div');
    row.className='sb-row';
    row.dataset.gid = String(g.id||'');
    if(_currentGame && String(_currentGame.id)===String(g.id)) row.classList.add('active');
    row.innerHTML=`
      <div class="sb-row-thumb"><img loading="lazy" alt=""></div>
      <div class="sb-row-name">${esc(g.name)}</div>
      <div class="sb-row-dot ${esc(estadoDoCartao(g).classe)}" title="${esc(estadoDoCartao(g).rotulo)}"></div>`;
    bindCover(row.querySelector('.sb-row-thumb img'), g, 'header');
    row.onclick = ()=>openDetail(g);
    sb.appendChild(row);
  });
}

function renderRecentShelf(list){
  const shelf = document.getElementById('shelf-recent');
  const row = document.getElementById('recent-row');
  if(_search){ shelf.style.display='none'; row.innerHTML=''; return; }

  // «Recently Played» pela última vez que se jogou. Estava pelas horas
  // totais, e a prateleira mostrava sempre os mesmos quatro -- os mais
  // jogados de sempre -- mesmo sem lhes tocar há meses. Quem está a correr
  // agora vem à frente; quem nunca foi jogado não entra.
  const recent = list.filter(g=>g.playing || g.last_played || g.hours)
                     .sort(ORDENS.recent).slice(0,4);

  if(!recent.length){ shelf.style.display='none'; row.innerHTML=''; return; }
  shelf.style.display='';
  row.innerHTML='';
  recent.forEach(g=>{
    const el = document.createElement('div');
    el.className='recent-card';
    el.tabIndex=0;
    // «A jogar» quer dizer agora, e quem sabe isso e o `playing`, que o
    // servidor calcula a cada pedido a partir das sessoes vivas. Antes lia-se
    // o `status`, que e a prateleira gravada -- e ficava a dizer «a jogar»
    // semanas depois de se ter fechado o jogo.
    const metaHtml = g.playing
      ? `<span class="rc-playing">● Playing</span> · ${horasLegiveis(g.hours)}h`
      : `${horasLegiveis(g.hours)}h played`;
    el.innerHTML=`
      <img loading="lazy" alt="${esc(g.name)}">
      <div class="recent-card-shade"></div>
      <div class="recent-card-name">${esc(g.name)}</div>
      <div class="recent-card-meta">${metaHtml}</div>`;
    bindCover(el.querySelector('img'), g, 'header');
    el.onclick = ()=>openDetail(g);
    el.onkeydown = e=>{ if(e.key==='Enter'||e.key===' '){e.preventDefault();openDetail(g);} };
    row.appendChild(el);
  });
}

// ── Ações rápidas nos cartões (jogo instalado) ─────────────────────────────
const ICON_PLAY   = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6,4 20,12 6,20"/></svg>';
const ICON_FOLDER = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';

function gameActionsHTML(g){
  if(!g.installed) return '';
  const id = esc(String(g.id));
  const parts = [];
  if(g.canLaunch){
    parts.push(`<button class="gc-act play" title="Launch game" onclick="cardLaunch(event,'${id}')">${ICON_PLAY}<span>Play</span></button>`);
  }
  if(g.hasFolder !== false){
    parts.push(`<button class="gc-act folder" title="Open game folder" onclick="cardOpenFolder(event,'${id}')">${ICON_FOLDER}<span>Folder</span></button>`);
  }
  return parts.length ? `<div class="gc-actions">${parts.join('')}</div>` : '';
}

window.cardLaunch = function(ev, id){
  ev.preventDefault(); ev.stopPropagation();
  launchGameById(id);
};

window.cardOpenFolder = async function(ev, id){
  ev.preventDefault(); ev.stopPropagation();
  const btn = ev.currentTarget;
  if(btn) btn.disabled = true;
  const r = await _bibJSON('/api/biblioteca/open-folder/'+id);
  if(btn) btn.disabled = false;
  if(r && r.ok === false) alert(r.error || 'Could not open the folder.');
};

function renderGrid(list, grid){
  grid.innerHTML='';
  list.forEach((g,i)=>{
    const el = document.createElement('div');
    el.className='game-card';
    el.style.animationDelay=Math.min(i*22,380)+'ms';
    el.tabIndex=0;

    const achInfo = achInfoFor(g);
    const achComplete = achInfo && achInfo.total>0 && achInfo.unlocked===achInfo.total;
    const achBadgeHtml = achInfo && achInfo.total>0
      ? `<div class="gc-ach${achComplete?' complete':''}">🏆 ${achInfo.unlocked}/${achInfo.total}</div>`
      : '';

    el.innerHTML=`
      <img loading="lazy" alt="${esc(g.name)}">
      <div class="gc-status ${esc(estadoDoCartao(g).classe)}">${esc(estadoDoCartao(g).rotulo)}</div>
      ${achBadgeHtml}
      <button class="gc-store" title="See in the store" onclick="event.stopPropagation();location.href='/details?id=${esc(String(g.steamId||g.id))}'" style="position:absolute;top:8px;right:8px;z-index:4;width:30px;height:30px;border-radius:8px;border:1px solid rgba(255,255,255,.25);background:rgba(0,0,0,.5);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="width:15px;height:15px"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>
      </button>
      <div class="gc-shade"></div>
      <div class="gc-info">
        <div class="gc-name">${esc(g.name)}</div>
        <div class="gc-meta">${esc(g.platform||'PC')} · ${horasLegiveis(g.hours)}h played</div>
        ${gameActionsHTML(g)}
      </div>`;

    bindCover(el.querySelector('img'), g, 'portrait');
    el.onclick = ()=>openDetail(g);
    el.onkeydown = e=>{ if(e.key==='Enter'||e.key===' '){e.preventDefault();openDetail(g);} };
    grid.appendChild(el);
  });
}

function updateTopStats(){
  const total = _games.length;
  const hours = _games.reduce((s,g)=>s+(g.hours||0),0);
  document.getElementById('stat-total').textContent = total;
  document.getElementById('stat-hours').textContent = horasLegiveis(hours)+'h';
}

window.applyFilters = function(){
  _search = document.getElementById('search-box').value.trim();
  renderGames();
};

window.importSteamLibrary = function(btn){
  const old = btn ? btn.innerHTML : '';
  if(btn){ btn.disabled = true; btn.textContent = 'Importing…'; }
  fetch('/api/biblioteca/import-pc', { method:'POST' })
    .then(r => r.json())
    .then(d => {
      if(d.ok){
        if(btn) btn.textContent = '+' + d.added + ' · Steam ' + (d.steam ?? '—') + ' · Epic ' + (d.epic ?? '—');
        setTimeout(() => location.reload(), 1800);
      } else if(btn){
        btn.textContent = d.error || 'Neither Steam nor Epic Games was found.';
        setTimeout(() => { btn.innerHTML = old; btn.disabled = false; }, 2600);
      }
    })
    .catch(() => { if(btn){ btn.textContent = 'Error'; setTimeout(() => { btn.innerHTML = old; btn.disabled = false; }, 2600); } });
};
window.setFilter = function(f, btn){
  _filter = f;
  _listFilter = null;
  document.querySelectorAll('.sb-list-item').forEach(b=>b.classList.remove('active'));
  document.querySelectorAll('.sb-filter').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active');
  renderGames();
};

function _markSidebarActive(id){
  document.getElementById('sb-home').classList.toggle('active', !id);
  document.querySelectorAll('.sb-row').forEach(r=>{
    r.classList.toggle('active', !!id && r.dataset.gid===String(id));
  });
}

window.openDetail = function(g){
  _currentGame = g;

  bindCover(document.getElementById('dp-hero-img'), g, 'hero');

  document.getElementById('dp-platform').textContent = g.platform||'PC';
  document.getElementById('dp-title').textContent = g.name||'—';

  const tagsEl = document.getElementById('dp-tags');
  tagsEl.innerHTML = (g.genres||[]).map(t=>`<span class="dp-tag">${esc(t)}</span>`).join('');

  document.getElementById('dp-status-sel').value = g.status||'playing';
  document.getElementById('dp-ab-hours').textContent = horasLegiveis(g.hours)+'h';
  _applyActionState(g);
  // se este jogo está a descarregar, mostra a barra em vez do botão
  _showDlProgress(false);
  _syncDlForCurrent();

  desenharVisaoGeral(g);

  setTab('overview', document.getElementById('tab-overview'));
  document.getElementById('home-view').classList.add('hide');
  const dv = document.getElementById('detail-view');
  dv.classList.add('open');
  dv.scrollTop = 0;
  _markSidebarActive(g.id);
};

// ── Visão geral do jogo ─────────────────────────────────────────────────────
// À esquerda o teu progresso (sem repetir as horas, que já estão na barra de
// cima), o resumo, imagens, funcionalidades e etiquetas; à direita a tua
// avaliação e a ficha. A ficha vem da Steam pelo mesmo `/api/game/<id>/info`
// da página de detalhes da loja, e só para jogos com id da Steam.

const _ESTADO_PT = {playing:'A jogar', completed:'Concluído', paused:'Em pausa', wishlist:'Lista de desejos'};
const _fichas = {};

function _quando(ts){
  if(!ts) return '';
  const s = Math.max(1, Math.round(Date.now()/1000 - Number(ts)));
  if(s < 3600) return 'há ' + Math.max(1, Math.round(s/60)) + ' min';
  if(s < 86400) return 'há ' + Math.round(s/3600) + ' h';
  const d = Math.round(s/86400);
  if(d === 1) return 'ontem';
  if(d < 30) return 'há ' + d + ' dias';
  if(d < 365) return 'há ' + Math.round(d/30) + (Math.round(d/30) === 1 ? ' mês' : ' meses');
  const a = Math.round(d/365);
  return 'há ' + a + (a === 1 ? ' ano' : ' anos');
}
function _data(ts){
  if(!ts) return '';
  try{ return new Date(Number(ts)*1000).toLocaleDateString('pt-PT', {day:'numeric', month:'short', year:'numeric'}); }
  catch(e){ return ''; }
}
function _cartao(valor, rotulo, titulo){
  return `<div class="dp-stat-card"${titulo ? ` title="${esc(titulo)}"` : ''}><div class="dp-stat-val">${esc(valor)}</div><div class="dp-stat-lbl">${esc(rotulo)}</div></div>`;
}

function desenharVisaoGeral(g){
  const sessoes = Number(g.sessions || 0);
  const horas = Number(g.hours || 0);
  const media = sessoes > 0 ? horas / sessoes : 0;
  document.getElementById('dp-stats-row').innerHTML =
    _cartao(g.last_played ? _quando(g.last_played) : 'Nunca', 'Última vez', g.last_played ? _data(g.last_played) : '') +
    _cartao(String(sessoes), sessoes === 1 ? 'Sessão' : 'Sessões') +
    _cartao(media ? horasLegiveis(media) + 'h' : '—', 'Média por sessão') +
    _cartao(g.added_at ? _data(g.added_at) : '—', 'Na biblioteca desde');
  renderAchSummary(g);
  desenharEstrelas(g);
  document.getElementById('dp-description').textContent = g.description || 'Sem descrição.';
  ['dp-shots-wrap', 'dp-feat-wrap', 'dp-tags-wrap', 'dp-comparar'].forEach(id => { document.getElementById(id).hidden = true; });
  desenharFicha(g, null);
  desenharAtividade(g);
  carregarFicha(g);
}

// A tua avaliação: cinco estrelas, guardadas no `score` do jogo.
function desenharEstrelas(g){
  const onde = document.getElementById('dp-stars');
  const nota = Math.max(0, Math.min(5, Number(g.score) || 0));
  onde.innerHTML = '';
  for(let i = 1; i <= 5; i++){
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dp-star' + (i <= nota ? ' on' : '');
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', i === nota ? 'true' : 'false');
    b.setAttribute('aria-label', i + (i === 1 ? ' estrela' : ' estrelas'));
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-.8z"/></svg>';
    b.onclick = () => guardarNota(g, i === nota ? 0 : i);
    onde.appendChild(b);
  }
  const txt = document.createElement('span');
  txt.className = 'dp-stars-txt';
  txt.textContent = nota ? nota + ' de 5' : 'Sem avaliação';
  onde.appendChild(txt);
}
async function guardarNota(g, nota){
  g.score = nota || null;
  const idx = _games.findIndex(x => x.id === g.id);
  if(idx !== -1) _games[idx].score = g.score;
  desenharEstrelas(g);
  try{
    await fetch('/api/biblioteca/update', {method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({id: g.id, score: g.score})});
  }catch(_){}
}

function _linha(rotulo, valor, titulo){
  if(valor == null || valor === '' || (Array.isArray(valor) && !valor.length)) return '';
  const v = Array.isArray(valor) ? valor.join(', ') : String(valor);
  return `<dt>${esc(rotulo)}</dt><dd${titulo ? ` title="${esc(titulo)}"` : ''}>${esc(v)}</dd>`;
}
function desenharFicha(g, info){
  const x = (info && info.extra) || {};
  const d = (info && info.jogo) || {};
  let html = '';
  html += _linha('Estado', _ESTADO_PT[g.status] || g.status || '');
  html += _linha('Plataforma', g.platform || 'PC');
  html += _linha('Lançamento', d.release_date || g.year || '');
  html += _linha('Produtora', (d.developers && d.developers.length ? d.developers.slice(0, 2) : g.developer) || '');
  const editoras = (d.publishers || []).slice(0, 2).join(', ');
  if(editoras && editoras !== (d.developers || []).slice(0, 2).join(', ')) html += _linha('Editora', editoras);
  html += _linha('Géneros', (d.genres && d.genres.length ? d.genres : g.genres || []).slice(0, 3));
  if(x.languages && x.languages.length){
    const pt = x.portuguese || {};
    html += _linha('Português', pt.audio ? 'Legendas e voz' : pt.text ? 'Legendas' : 'Não tem',
      x.languages.map(l => l.name + (l.audio ? ' (voz)' : '')).join(', '));
  }
  if(x.controller) html += _linha('Comando', x.controller === 'full' ? 'Suporte total' : 'Suporte parcial');
  if(x.age) html += _linha('Idade', x.age + '+');
  html += _linha('Espaço em disco', x.storage || '');
  if(info && info.achievements && info.achievements.total) html += _linha('Conquistas', String(info.achievements.total));
  if(x.dlc_count) html += _linha('DLCs', String(x.dlc_count));
  document.getElementById('dp-info-grid').innerHTML = html;
}

// O teu tempo ao lado do tempo médio de quem joga (SteamSpy).
function desenharComparacao(g, x){
  const el = document.getElementById('dp-comparar');
  const media = Number(x.playtime_avg || 0), meu = Number(g.hours || 0);
  if(!media){ el.hidden = true; return; }
  const maximo = Math.max(media, meu) || 1;
  const frase = meu >= media ? 'Já passaste a média dos jogadores' : 'Os jogadores passam em média ' + horasLegiveis(media) + 'h neste jogo';
  el.innerHTML = `<div class="dp-cmp-frase">${esc(frase)}</div>
    <div class="dp-cmp-linha"><span>Tu</span><div class="dp-cmp-barra"><div class="dp-cmp-fill tu" style="width:${Math.round(meu / maximo * 100)}%"></div></div><b>${esc(horasLegiveis(meu))}h</b></div>
    <div class="dp-cmp-linha"><span>Média</span><div class="dp-cmp-barra"><div class="dp-cmp-fill" style="width:${Math.round(media / maximo * 100)}%"></div></div><b>${esc(horasLegiveis(media))}h</b></div>`;
  el.hidden = false;
}

async function carregarFicha(g){
  const sid = String(g.steamId || '');
  if(!/^\d+$/.test(sid)) return;
  try{
    if(!_fichas[sid]){
      const [info, jogo] = await Promise.all([
        fetch('/api/game/' + sid + '/info').then(r => r.ok ? r.json() : null),
        fetch('/api/game/' + sid).then(r => r.ok ? r.json() : null).catch(() => null)
      ]);
      if(!info) return;
      info.jogo = jogo || {};
      _fichas[sid] = info;
    }
  }catch(e){ return; }
  if(!_currentGame || _currentGame.id !== g.id) return;     // entretanto mudou de jogo
  const info = _fichas[sid], x = info.extra || {};
  desenharFicha(g, info);
  desenharComparacao(g, x);
  if(!g.description && info.short_description){
    document.getElementById('dp-description').textContent =
      new DOMParser().parseFromString(String(info.short_description), 'text/html').body.textContent || 'Sem descrição.';
  }
  const shots = (info.screenshots || []).filter(u => /^https:\/\/[a-z0-9.-]*steamstatic\.com\//i.test(u)).slice(0, 6);
  if(shots.length){
    const onde = document.getElementById('dp-shots');
    onde.innerHTML = '';
    shots.forEach(u => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'dp-shot';
      const img = document.createElement('img');
      img.src = u; img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
      b.appendChild(img);
      b.onclick = () => { document.getElementById('dp-lightbox-img').src = u; document.getElementById('dp-lightbox').hidden = false; };
      onde.appendChild(b);
    });
    document.getElementById('dp-shots-wrap').hidden = false;
  }
  const chips = (id, lista) => {
    document.getElementById(id).innerHTML = lista.map(t => `<span class="dp-chip">${esc(t)}</span>`).join('');
  };
  if(x.features && x.features.length){ chips('dp-feat', x.features.slice(0, 10)); document.getElementById('dp-feat-wrap').hidden = false; }
  if(x.user_tags && x.user_tags.length){ chips('dp-utags', x.user_tags.slice(0, 12)); document.getElementById('dp-tags-wrap').hidden = false; }
}

// Só o que aconteceu de facto. Antes, um jogo sem histórico mostrava
// "Adicionado hoje" e "Jogado ontem", inventados.
function desenharAtividade(g){
  const acts = [];
  if(g.playing) acts.push({type:'green', text:'A jogar agora', date:''});
  if(g.last_played) acts.push({type:'green', text:'Jogado pela última vez', date:_data(g.last_played) + ' · ' + _quando(g.last_played)});
  const info = achInfoFor(g);
  if(info && info.total > 0) acts.push({type:'blue', text:'Conquistas: ' + info.unlocked + ' de ' + info.total + ' (' + (info.pct || 0) + '%)', date:''});
  if(Number(g.sessions || 0)) acts.push({type:'blue', text:g.sessions + (Number(g.sessions) === 1 ? ' sessão de jogo' : ' sessões de jogo') + ', ' + horasLegiveis(g.hours) + 'h no total', date:''});
  if(g.added_at) acts.push({type:'blue', text:'Acrescentado à biblioteca', date:_data(g.added_at)});
  (Array.isArray(g.activity) ? g.activity : []).forEach(a => acts.push(a));
  document.getElementById('dp-activity-list').innerHTML = acts.length ? acts.map(a => `
    <div class="dp-activity-item">
      <div class="dp-activity-dot ${a.type === 'green' ? 'green' : 'blue'}"></div>
      <div class="dp-activity-text">${esc(a.text)}</div>
      <div class="dp-activity-date">${esc(a.date || '')}</div>
    </div>`).join('') : '<div class="dp-activity-vazio">Ainda não há atividade deste jogo.</div>';
}

window.closeDetail = function(){
  document.getElementById('detail-view').classList.remove('open');
  document.getElementById('home-view').classList.remove('hide');
  _currentGame = null;
  _markSidebarActive(null);
};

window.setTab = function(tab, btn){
  document.querySelectorAll('.dp-tab').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById('tab-content-overview').style.display = tab==='overview'?'block':'none';
  document.getElementById('tab-content-activity').style.display  = tab==='activity'?'block':'none';
};

window.updateStatus = async function(status){
  if(!_currentGame) return;
  _currentGame.status = status;

  const idx = _games.findIndex(g=>g.id===_currentGame.id);
  if(idx!==-1) _games[idx].status = status;
  renderGames();

  try {
    await fetch('/api/biblioteca/update', {
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body: JSON.stringify({id:_currentGame.id, status})
    });
  } catch(_){}
};

function _fmtHMS(sec){
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec/3600), m = Math.floor((sec%3600)/60), s = sec%60;
  const p = n => String(n).padStart(2,'0');
  return p(h)+':'+p(m)+':'+p(s);
}
async function _bibPost(url){
  try { const r = await fetch(url, {method:'POST'}); return await r.json(); }
  catch(_){ return null; }
}
function _renderPlayBar(){
  if(!_play) return;
  const sec = _play.base + (Date.now()-_play.t0)/1000;
  const t = document.getElementById('pb-time');
  if(t) t.textContent = _fmtHMS(sec);
}
async function _playHeartbeat(){
  if(!_play) return;
  const res = await _bibPost('/api/biblioteca/heartbeat/'+_play.id);
  if(res && typeof res.play_seconds === 'number'){

    _play.base = res.play_seconds;
    _play.t0   = Date.now();
  }
}

async function _bibJSON(url, body){
  try {
    const opt = {method:'POST', headers:{'Content-Type':'application/json'}};
    if(body) opt.body = JSON.stringify(body);
    const r = await fetch(url, opt);
    return await r.json();
  } catch(_){ return null; }
}
async function _bibGET(url){
  try { const r = await fetch(url); return await r.json(); }
  catch(_){ return null; }
}

// prompt() está desativado no Electron — usamos um input in-app.
let _promptResolve = null;
function slPrompt(title, initial){
  return new Promise(resolve => {
    _promptResolve = resolve;
    const modal = document.getElementById('lib-prompt');
    document.getElementById('lp-title').textContent = title || '';
    const inp = document.getElementById('lp-input');
    inp.value = (initial != null ? String(initial) : '');
    modal.classList.add('open');
    setTimeout(() => { inp.focus(); inp.select(); }, 30);
    inp.onkeydown = e => {
      if(e.key === 'Enter'){ e.preventDefault(); submitPrompt(); }
      else if(e.key === 'Escape'){ closePrompt(null); }
    };
  });
}
window.submitPrompt = function(){
  const v = document.getElementById('lp-input').value;
  closePrompt(v);
};
window.closePrompt = function(value){
  document.getElementById('lib-prompt').classList.remove('open');
  const r = _promptResolve; _promptResolve = null;
  if(r) r(value);
};

function _applyActionState(g){
  const btn = document.getElementById('dp-play-btn');
  const lbl = document.getElementById('dp-play-label');
  const miFolder = document.getElementById('mi-folder');
  const miUninstall = document.getElementById('mi-uninstall');
  const miHide = document.getElementById('mi-hide');
  if(!btn) return;
  const installed = !!g.installed;
  btn.classList.toggle('install', !installed);
  lbl.textContent = installed ? 'Play' : 'Install';
  btn.querySelector('svg').innerHTML = installed
    ? '<polygon points="5,3 19,12 5,21"/>'
    : '<path d="M12 3v12m0 0l-4-4m4 4l4-4M4 21h16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';
  // Instalado mas sem se saber que ficheiro o abre: em vez de um botão morto,
  // o mesmo botão pergunta.
  const porEscolher = installed && g.canLaunch === false;
  if(porEscolher) lbl.textContent = 'Choose file';
  btn.title = porEscolher ? 'Ludus could not tell which file starts this game.' : '';
  const folderBtn = document.getElementById('dp-folder-btn');
  if(folderBtn) folderBtn.style.display = installed ? '' : 'none';
  if(miFolder) miFolder.style.display = installed ? '' : 'none';
  if(miUninstall) miUninstall.style.display = installed && !g.epicApp ? '' : 'none';
  if(miHide) miHide.textContent = g.hidden ? 'Mostrar' : 'Ocultar';
}

window.primaryAction = function(){
  if(!_currentGame) return;
  if(_currentGame.installed && _currentGame.canLaunch === false) localizarJogo();
  else if(_currentGame.installed) launchGameById(_currentGame.id);
  else openInstallModal();
};

// Dizer onde está o jogo. Sem `erro`, é a pessoa que quer mudar o ficheiro.
window.localizarJogo = function(id, erro){
  const g = (id && _games.find(x => String(x.id) === String(id))) || _currentGame;
  if(!g || !window.LudusLocalizar) return;
  LudusLocalizar.abrir({
    id: g.steamId || g.id, nome: g.name, pasta: g.installDir || '', erro,
    jogar: () => launchGameById(g.id),
    aoGuardar: async () => {
      await loadLibrary();
      const fresh = _games.find(x => String(x.id) === String(g.id));
      if(fresh && _currentGame && String(_currentGame.id) === String(g.id)) openDetail(fresh);
    }
  });
};

// ── Instalar dentro da biblioteca ───────────────────────────────
let _installGame = null, _pendingVer = null, _installEngine = 'turbo';
let _dlPoll = null, _activeDlId = null;

window.setInstallMethod = function(m){
  document.getElementById('lm-sources').classList.toggle('active', m==='sources');
  document.getElementById('lm-manifest').classList.toggle('active', m==='manifest');
  document.getElementById('li-src-pane').style.display = (m==='sources') ? '' : 'none';
  document.getElementById('li-mf-pane').style.display  = (m==='manifest') ? '' : 'none';
  document.getElementById('li-sub').textContent = (m==='manifest') ? 'Steam Tools · Manifest' : 'Choose a source';
  // Ao escolher o manifest, a procura começa já; o botão encontra-a feita.
  if(m==='manifest' && _installGame){
    let pid=''; try{ pid=localStorage.getItem('selectedProfileId')||''; }catch(e){}
    fetch('/api/manifest/preparar/'+encodeURIComponent(String(_sid(_installGame))), {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({profileId:pid})}).catch(()=>{});
  }
};

window.installManifest = async function(mode){
  if(!_installGame) return;
  var sid = String(_installGame.steamId || _installGame.id);
  var name = _installGame.name || ('Game ' + sid);
  var pid = ''; try { pid = localStorage.getItem('selectedProfileId') || ''; } catch(e){}
  var bM = document.getElementById('li-mf-manual'), bD = document.getElementById('li-mf-direct');
  var st = document.getElementById('li-mf-status');
  bM.disabled = true; bD.disabled = true;
  st.className = 'li-mf-status';
  st.textContent = (mode==='manual') ? 'Downloading the manifest files…' : 'Installing the manifest into Steam…';
  try {
    var sb = false;
    try { var c = await _bibGET('/api/manifest/supabase-check/'+encodeURIComponent(sid)); sb = !!(c && c.found); } catch(e){}
    var ep, body = {steamId:sid, gameName:name, profileId:pid};
    if(mode==='manual'){ ep = sb ? '/api/manifest/supabase-save' : '/api/manifest/ryuu-save'; }
    else { ep = sb ? '/api/manifest/supabase-download' : '/api/manifest/ryuu-direct-install'; body.restartSteam = false; }
    var r = await _bibJSON(ep, body);
    if(r && r.ok){
      if(mode==='manual'){
        var n = r.count || (r.files && r.files.length) || 0;
        st.className = 'li-mf-status ok';
        st.textContent = 'Files downloaded' + (n?(' — '+n+' file(s)'):'') + (r.savedTo?(' · '+r.savedTo):'');
      } else {
        var estado = window.estadoManifest(r);
        st.className = 'li-mf-status ' + (estado.tipo==='error'?'err':estado.tipo);
        st.textContent = estado.titulo + ' ' + estado.mensagem;
      }
    } else {
      st.className = 'li-mf-status err';
      st.textContent = 'Unable to continue: ' + ((r && r.error) || 'no manifest available for this game.');
    }
  } catch(e){
    st.className = 'li-mf-status err';
    st.textContent = 'Communication failure: ' + String((e && e.message) || e);
  } finally {
    bM.disabled = false; bD.disabled = false;
  }
};

window.escolherDestino = async function(){
  const campo = document.getElementById('li-dir');
  if(!window.electronAPI?.escolherPasta){ campo.focus(); return; }
  const pasta = await window.electronAPI.escolherPasta(campo.value);
  if(pasta) campo.value = LudusTransferencias.pasta(pasta);
};

window.openInstallModal = async function(){
  if(!_currentGame) return;
  _installGame = _currentGame;
  _pendingVer = null;
  const destino = document.getElementById('li-dir');
  destino.value = '';
  _bibGET('/api/download-config').then(cfg => {
    if(cfg && !destino.value) destino.value = cfg.defaultDir || cfg.effectiveDir || '';
  });
  document.getElementById('li-title').textContent = 'Install ' + (_installGame.name||'');
  document.getElementById('li-sub').textContent = 'Choose a source';
  setInstallMethod('sources');
  var mst = document.getElementById('li-mf-status'); if(mst){ mst.textContent=''; mst.className='li-mf-status'; }
  document.getElementById('li-engine').style.display = 'none';
  document.getElementById('li-sources').style.display = 'none';
  document.getElementById('li-empty').style.display = 'none';
  document.getElementById('li-loading').style.display = '';
  document.getElementById('lib-install').classList.add('open');

  let sources = [];
  try { sources = await _bibGET('/api/sources/custom') || []; } catch(_){}
  const activeIds = (Array.isArray(sources)?sources:[]).filter(s=>s.active).map(s=>s.id);
  if(!activeIds.length){
    document.getElementById('li-loading').style.display='none';
    document.getElementById('li-empty').style.display='';
    return;
  }
  _fetchVersions(activeIds, 0);
};

// Parava no primeiro resultado: se a Xatab respondia antes da FitGirl, a
// janela desenhava a Xatab e nunca mais perguntava, e a FitGirl ficava de fora
// mesmo tendo o jogo. Agora desenha o que já chegou e continua a perguntar
// enquanto o servidor disser que há fontes a carregar.
async function _fetchVersions(activeIds, attempt){
  const jogo = _installGame;
  let d = null;
  try {
    const r = await fetch('/api/search-versions', {method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({gameName:jogo.name, steamId:_sid(jogo), activeSources:activeIds})});
    d = await r.json();
  } catch(_){}
  // A janela fechou ou abriu-se para outro jogo entretanto.
  if(jogo !== _installGame || !document.getElementById('lib-install').classList.contains('open')) return;
  const vers = (d && d.versions) || [];
  const aCarregar = (d && d.loading) || [];
  const continuar = aCarregar.length > 0 && attempt < 8;
  if(vers.length) _renderInstallSources(vers, continuar ? aCarregar : []);
  if(continuar){
    setTimeout(()=>_fetchVersions(activeIds, attempt+1), 2200 + attempt*600);
    return;
  }
  if(!vers.length){
    document.getElementById('li-loading').style.display='none';
    document.getElementById('li-empty').style.display='';
  }
}

function _renderInstallSources(vers, aCarregar){
  const byS = {}, order = [];
  vers.forEach(v => { const k=v.sourceId||v.source; if(!byS[k]){byS[k]={name:v.source,vers:[]};order.push(k);} byS[k].vers.push(v); });
  const box = document.getElementById('li-sources');
  box.innerHTML = order.map(k => {
    const s = byS[k];
    return `<div class="li-src"><div class="li-src-name">${esc(s.name)}</div>` +
      s.vers.map((v,i) => {
        const unsup = v.linkSupported === false;
        const size = _sizeLabel(v.fileSize);
        const label = unsup ? 'Abrir no navegador' : 'Install';
        return `<button class="li-ver" data-magnet="${esc(v.magnet||'')}" data-source="${esc(v.source||'')}" data-sid="${esc(v.sourceId||v.source||'')}" data-unsup="${unsup}" onclick="pickInstallVersion(this)">
          <span class="li-ver-name">${esc((v.title||s.name).slice(0,46))}</span>
          <span class="li-ver-size">${esc(size)||'—'}</span>
          <span class="li-ver-go">${label}</span></button>`;
      }).join('') + `</div>`;
  }).join('') + ((aCarregar && aCarregar.length)
    ? `<div class="li-src-name" role="status" style="font-weight:400;opacity:.7;"><span>Searching</span> <span>${esc(aCarregar.slice(0,3).join(', '))}…</span></div>`
    : '');
  // Desenhar de novo não pode desfazer a escolha que já se fez.
  if(_pendingVer){
    box.querySelectorAll('.li-ver').forEach(b=>{
      if(b.getAttribute('data-magnet')===_pendingVer.magnet) b.classList.add('chosen');
    });
  }
  document.getElementById('li-loading').style.display='none';
  document.getElementById('li-empty').style.display='none';
  box.style.display='';
  LudusSementes.marcar(box);
}

function _fmtBytes(n){
  n = Number(n)||0; if(!n) return '';
  const u=['B','KB','MB','GB','TB']; let i=0; while(n>=1024&&i<u.length-1){n/=1024;i++;}
  return n.toFixed(n<10&&i>0?1:0)+' '+u[i];
}
// fileSize pode vir já formatado ("68.3 GB") ou em bytes — aceita ambos.
function _sizeLabel(v){
  if(v == null || v === '') return '';
  if(typeof v === 'string' && /[a-z]/i.test(v)) return v.trim();
  const n = Number(v);
  return isFinite(n) && n > 0 ? _fmtBytes(n) : String(v);
}

window.pickInstallVersion = async function(btn){
  const magnet = btn.getAttribute('data-magnet')||'';
  const source = btn.getAttribute('data-source')||'';
  const sid = btn.getAttribute('data-sid')||source;
  const unsup = btn.getAttribute('data-unsup')==='true';
  if(unsup){ clearInstallChoice(); LudusTransferencias.navegador(magnet); return; }
  if(!magnet){ alert('Link unavailable.'); return; }
  _pendingVer = {magnet, source, sid};
  const selection = _pendingVer;
  _installEngine = '';
  document.getElementById('li-engine-go').disabled = true;
  document.getElementById('li-engine').style.display = 'none';
  document.querySelectorAll('.li-ver.chosen').forEach(b=>b.classList.remove('chosen'));
  btn.classList.add('chosen');
  document.getElementById('li-engine-src').textContent = source || 'Selected source';

  const kind = magnet.startsWith('magnet:') ? 'magnet' : 'http';
  let list = [];
  try { const d = await _bibGET('/api/download/engines?uri='+encodeURIComponent(magnet)); list = (d&&d.engines)||[]; } catch(_){}
  if(_pendingVer !== selection) return;
  // Todos os que servem para este tipo de link, incluindo os que nao dao --
  // apagados e com o motivo. Filtra-los para fora era o que deixava os magnets
  // com um botao so (ver o mesmo painel em js/details_game.js).
  // So o que e accionavel (ver a mesma linha em js/details_game.js).
  const doTipo = list.filter(e => (!e.kind || e.kind===kind) && e.oferecer!==false);
  const usable = doTipo.filter(e => e.available!==false);
  const opts = doTipo;
  // O escolhido sai de entre os que correm, nunca de entre os apagados.
  const rec = (usable.find(e=>e.recommended)||usable[0]||{}).id || '';
  _installEngine = rec;
  document.getElementById('li-engine-go').disabled = !rec;
  if(!rec) document.getElementById('li-engine-src').textContent = 'Sem motor disponível. Escolhe outra fonte ou tenta novamente.';
  document.getElementById('li-engine-opts').innerHTML = opts.map(e => {
    const fora = e.available===false;
    // Uma <div> e nao um <button disabled>: um botao desactivado nao deixa
    // passar cliques, nem os do botao de instalar que vai la dentro.
    if(fora){
      return `<div class="li-eng indisponivel" data-eng="${esc(e.id)}">
      <span class="li-eng-name">${esc(e.name)}</span>
      <span class="li-eng-desc">${esc(e.reason||'não está disponível nesta máquina')}</span>
      ${e.instalavel
        ? `<button type="button" class="li-eng-obter" onclick="instalarLibtorrent(this)">Instalar</button>`
        : (e.instalarMotivo?`<span class="li-eng-porque">${esc(e.instalarMotivo)}</span>`:'')}</div>`;
    }
    return `<button class="li-eng${e.id===rec?' active':''}"
      data-eng="${esc(e.id)}" onclick="pickInstallEngine('${esc(e.id)}')">
      <span class="li-eng-name">${esc(e.name)}${e.recommended?' <span class="li-eng-rec">Recomendado</span>':''}</span>
      <span class="li-eng-desc">${esc(e.tagline||'')}</span>
      ${e.quando?`<span class="li-eng-quando">${esc(e.quando)}</span>`:''}</button>`;
  }).join('');
  document.getElementById('li-engine').style.display='';
};

// Instalar o que falta ao motor Swarm. O gemeo disto esta no
// js/details_game.js -- sao dois ecras a desenhar o mesmo painel.
//
// Nao promete que fica pronto: o modulo so entra num processo que arranque
// depois disto, portanto a mensagem final e para fechar e abrir a app.
window.instalarLibtorrent = async function(botao){
  if(!botao || botao.disabled) return;
  const antes = botao.textContent;
  botao.disabled = true;
  botao.textContent = 'Installing…';
  const caixa = botao.closest('.li-eng');
  const r = await _bibPost('/api/download/engines/libtorrent');
  const nota = document.createElement('span');
  nota.className = 'li-eng-porque' + (r && r.ok ? ' bom' : '');
  nota.textContent = (r && r.mensagem) || 'Could not install.';
  if(caixa){
    const velha = caixa.querySelector('.li-eng-porque');
    if(velha) velha.remove();
    caixa.appendChild(nota);
  }
  if(r && r.ok){ botao.remove(); }
  else { botao.disabled = false; botao.textContent = antes; }
};

window.pickInstallEngine = function(id){
  _installEngine = id;
  document.querySelectorAll('.li-eng').forEach(b=>b.classList.toggle('active', b.getAttribute('data-eng')===id));
};

window.clearInstallChoice = function(){
  _pendingVer = null;
  document.querySelectorAll('.li-ver.chosen').forEach(b=>b.classList.remove('chosen'));
  document.getElementById('li-engine').style.display='none';
};

window.confirmInstall = async function(){
  if(!_pendingVer || !_installGame || !_installEngine) return;
  const go = document.getElementById('li-engine-go');
  go.disabled = true; go.textContent = 'Starting…';
  try {
    const r = await _bibJSON('/api/download', {
      magnet:_pendingVer.magnet, gameName:_installGame.name, steamId:_installGame.steamId||_installGame.id,
      downloadDir:LudusTransferencias.pasta(document.getElementById('li-dir').value),
      source:_pendingVer.sid, method:_installEngine });
    if(!r || !r.id || r.error){ alert(r?.error || 'Não foi possível iniciar a transferência.'); }
    else { _activeDlId = r && r.id; closeInstallModal(); _startDlPoll(); }
  } catch(e){ alert('Failed to start: '+(e.message||e)); }
  finally { go.disabled=false; go.textContent='Start download'; }
};

window.closeInstallModal = function(){
  document.getElementById('lib-install').classList.remove('open');
};

window.cancelInstall = async function(){
  if(_activeDlId) await _bibJSON('/api/download/'+_activeDlId+'/cancel');
  _stopDlPoll();
  _showDlProgress(false);
  await loadLibrary();
};

function _dlForGame(list){
  if(!_installGame && !_currentGame) return null;
  const g = _currentGame || _installGame;
  const sid = String(g.steamId||g.id);
  return (list||[]).find(d => String(d.steamId)===sid || (_activeDlId && d.id===_activeDlId)) || null;
}

function _showDlProgress(on){
  const prog = document.getElementById('dp-dl-progress');
  const btn = document.getElementById('dp-play-btn');
  if(!prog||!btn) return;
  prog.style.display = on ? '' : 'none';
  btn.style.display = on ? 'none' : '';
  const folderBtn = document.getElementById('dp-folder-btn');
  if(folderBtn && on) folderBtn.style.display = 'none';
  else if(folderBtn && _currentGame) folderBtn.style.display = _currentGame.installed ? '' : 'none';
}

// Enquanto o torrent nao tem metadados nao ha bytes nenhuns: a percentagem
// que chega e a do download dos *metadados*, que o aria2 conta como trabalho
// seu e leva aos 100% antes de o jogo comecar do zero. Mostrada na barra, ela
// enchia-se e voltava atras sem nada ter sido transferido.
function _dlAEsperar(d){
  return d.torrentPhase==='a-medir-o-enxame' || d.torrentPhase==='metadata'
      || d.torrentPhase==='connecting';
}

function _dlPhaseText(d){
  const peers = Number(d.connections||0), seeds = Number(d.seeders||0);
  if(d.status==='paused') return 'Paused';
  if(d.torrentPhase==='a-medir-o-enxame') return 'Measuring the swarm…';
  if(d.torrentPhase==='metadata') return peers?('Fetching torrent · '+peers+' peers'):'Fetching torrent…';
  if(d.torrentPhase==='connecting') return seeds?('Connecting · '+seeds+' seeders'):'Connecting to seeders…';
  if(d.status==='downloaded') return 'Installed';
  return 'Downloading';
}

async function _pollDownloadsOnce(){
  let list = [];
  try { const r = await fetch('/api/downloads'); const d = await r.json(); list = Array.isArray(d)?d:(d.downloads||[]); } catch(_){ return; }
  const dl = _dlForGame(list);
  if(!dl){ return; }
  _activeDlId = dl.id;
  const pct = _dlAEsperar(dl) ? 0 : (dl.percentExact??dl.percent??dl.progress??0);
  const numero = !pct && dl.doneBytes && dl.totalBytes && !_dlAEsperar(dl) ? '<0.01' : pct;
  if(dl.status==='downloaded'){
    _showDlProgress(false);
    _stopDlPoll();
    await loadLibrary();
    const fresh = _games.find(x => String(x.id)===String((_currentGame||_installGame).id));
    if(fresh) openDetail(fresh);
    return;
  }
  if(dl.status==='error'||dl.status==='cancelled'){ _showDlProgress(false); _stopDlPoll(); return; }
  // mostrar barra na barra de ações (se o detalhe deste jogo está aberto)
  const g = _currentGame;
  if(g && String(g.steamId||g.id)===String(dl.steamId)){
    _showDlProgress(true);
    document.getElementById('dp-dl-phase').textContent = _dlPhaseText(dl);
    document.getElementById('dp-dl-pct').textContent = numero+'%';
    document.getElementById('dp-dl-fill').style.width = Math.min(pct,100)+'%';
    const speed = dl.speed || '';
    const meta = [speed, dl.doneBytes&&dl.totalBytes?(_fmtBytes(dl.doneBytes)+' / '+_fmtBytes(dl.totalBytes)):''].filter(Boolean).join(' · ');
    document.getElementById('dp-dl-meta').textContent = meta || '—';
  }
  _markCardDownloading(String(dl.steamId), numero);
}

function _markCardDownloading(sid, pct){
  const badge = document.getElementById('dl-badge-'+sid);
  if(badge) badge.textContent = pct+'%';
}

function _startDlPoll(){
  _showDlProgress(true);
  if(_dlPoll) clearInterval(_dlPoll);
  _pollDownloadsOnce();
  // Com a janela escondida (a jogar, minimizado) não se pergunta nada; ao voltar retoma.
  _dlPoll = setInterval(function(){ if(!document.hidden) _pollDownloadsOnce(); }, 2000);
}
function _stopDlPoll(){ if(_dlPoll){ clearInterval(_dlPoll); _dlPoll=null; } }

// Ao abrir o detalhe (ou carregar a página), retoma o poll se houver um
// download activo para o jogo — a % continua a aparecer na biblioteca.
async function _syncDlForCurrent(){
  if(!_currentGame) return;
  let list = [];
  try { const r = await fetch('/api/downloads'); const d = await r.json(); list = Array.isArray(d)?d:(d.downloads||[]); } catch(_){ return; }
  const sid = String(_currentGame.steamId||_currentGame.id);
  const dl = list.find(d => String(d.steamId)===sid && ['downloading','starting','resolving','paused'].includes(d.status));
  if(dl){ _activeDlId = dl.id; _startDlPoll(); }
}

window.toggleMoreMenu = function(ev){
  ev && ev.stopPropagation();
  const m = document.getElementById('dp-more-menu');
  m.classList.toggle('open');
};
document.addEventListener('click', function(){
  const m = document.getElementById('dp-more-menu'); if(m) m.classList.remove('open');
  const lp = document.getElementById('dp-listpicker'); if(lp) lp.classList.remove('open');
});

window.openGameStore = function(){
  if(!_currentGame) return;
  location.href = '/details?id=' + encodeURIComponent(String(_currentGame.steamId || _currentGame.id));
};

window.openGameFolder = async function(){
  if(!_currentGame) return;
  const r = await _bibJSON('/api/biblioteca/open-folder/'+_currentGame.id);
  if(r && r.ok === false) alert(r.error || 'Could not open the folder.');
};

window.uninstallGame = function(){
  if(!_currentGame) return;
  return uninstallGameById(_currentGame.id, _currentGame.name);
};

window.uninstallGameById = async function(id, name){
  const g = _games.find(x => String(x.id) === String(id));
  const nome = name || (g && g.name) || 'this game';
  const pasta = (g && g.installDir) || '';
  const ok = await slConfirm(
    'Uninstall ' + nome + '?',
    (g && g.external ? 'Ludus did not install this game, so it only forgets where it is. The files stay on your PC.'
                     : 'The game files will be deleted from disk. This action cannot be undone.')
      + (pasta ? '\n\n' + pasta : ''),
    'Uninstall');
  if(!ok) return;

  _setBusy(true, 'Uninstalling ' + nome + '…');
  const r = await _bibJSON('/api/biblioteca/uninstall/' + id);
  _setBusy(false);

  if(!r || r.ok === false){
    await slAlert('Could not uninstall',
                  (r && r.error) || 'The server did not respond. Please try again.');
    return;
  }
  await loadLibrary();
  if(_currentGame && String(_currentGame.id) === String(id)){
    const fresh = _games.find(x => String(x.id) === String(id));
    if(fresh) openDetail(fresh);
  }
};

// ── Diálogos in-app (o Electron não tem prompt/confirm nativos fiáveis) ────
let _confirmResolve = null;
function slConfirm(titulo, texto, botao){
  return new Promise(resolve => {
    _confirmResolve = resolve;
    const m = document.getElementById('lib-confirm');
    document.getElementById('lc-title').textContent = titulo || '';
    document.getElementById('lc-text').textContent  = texto || '';
    const ok = document.getElementById('lc-ok');
    ok.textContent = botao || 'Confirm';
    m.classList.add('open');
    setTimeout(() => ok.focus(), 30);
  });
}
window.closeConfirm = function(v){
  document.getElementById('lib-confirm').classList.remove('open');
  const r = _confirmResolve; _confirmResolve = null;
  if(r) r(!!v);
};
function slAlert(titulo, texto){
  return new Promise(resolve => {
    const m = document.getElementById('lib-confirm');
    const cancel = document.getElementById('lc-cancel');
    const ok = document.getElementById('lc-ok');
    document.getElementById('lc-title').textContent = titulo || '';
    document.getElementById('lc-text').textContent  = texto || '';
    cancel.style.display = 'none';
    ok.textContent = 'Close';
    m.classList.add('open');
    setTimeout(() => ok.focus(), 30);
    _confirmResolve = () => { cancel.style.display = ''; resolve(); };
  });
}

function _setBusy(on, texto){
  const el = document.getElementById('lib-busy');
  if(!el) return;
  el.querySelector('.lb-text').textContent = texto || '';
  el.classList.toggle('open', !!on);
}

window.editPlaytime = async function(){
  if(!_currentGame) return;
  var cur = _currentGame.hours || 0;
  var val = await slPrompt('Hours played for "'+(_currentGame.name||'this game')+'"', cur);
  if(val === null) return;
  var h = parseFloat(String(val).replace(',', '.'));
  if(isNaN(h) || h < 0){ alert('Enter a valid number of hours.'); return; }
  var r = await _bibJSON('/api/biblioteca/set-playtime/'+_currentGame.id, {hours:h});
  if(r && r.ok){
    _currentGame.hours = r.hours;
    document.getElementById('dp-ab-hours').textContent = horasLegiveis(r.hours)+'h';
    await loadLibrary();
    var fresh = _games.find(x => String(x.id) === String(_currentGame.id));
    if(fresh) openDetail(fresh);
  } else if(r) alert(r.error||'Failed to save.');
};

window.toggleHidden = async function(){
  if(!_currentGame) return;
  const r = await _bibJSON('/api/biblioteca/hide/'+_currentGame.id);
  if(r && r.ok){
    _currentGame.hidden = r.hidden;
    _applyActionState(_currentGame);
    await loadLibrary();
    if(window.LudusCommunityLibrary) await window.LudusCommunityLibrary.changed();
  }
};

window.openListPicker = async function(ev){
  ev && ev.stopPropagation();
  const lp = document.getElementById('dp-listpicker');
  const data = await _bibGET('/api/biblioteca/lists') || {};
  const lists = (data && data.lists) || _lists || [];
  const gid = String(_currentGame.id);
  lp.innerHTML =
    lists.map(l => {
      const on = (l.games||[]).map(String).includes(gid);
      return `<button class="dp-lp-item${on?' on':''}" onclick="toggleGameInList('${l.id}',event)">
        <span class="dp-lp-check">${on?'✓':''}</span>${esc(l.name)}</button>`;
    }).join('') +
    `<div class="dp-menu-sep"></div>
     <button class="dp-lp-item new" onclick="createListInline(event)">+ New list…</button>`;
  lp.classList.add('open');
};

window.toggleGameInList = async function(listId, ev){
  ev && ev.stopPropagation();
  await _bibJSON('/api/biblioteca/lists/'+listId+'/games', {gameId:String(_currentGame.id)});
  await _refreshLists();
  openListPicker();
};

window.createListInline = async function(ev){
  ev && ev.stopPropagation();
  const name = await slPrompt('New list name');
  if(!name || !name.trim()) return;
  const r = await _bibJSON('/api/biblioteca/lists', {name:name.trim()});
  if(r && r.ok){
    await _bibJSON('/api/biblioteca/lists/'+r.list.id+'/games', {gameId:String(_currentGame.id)});
    await _refreshLists();
    openListPicker();
  } else if(r) alert(r.error||'Failed to create list.');
};

let _lists = [];
async function _refreshLists(){
  const d = await _bibGET('/api/biblioteca/lists');
  _lists = (d && d.lists) || [];
  _renderListSidebar();
}
function _renderListSidebar(){
  const box = document.getElementById('sb-lists');
  if(!box) return;
  box.innerHTML = _lists.length
    ? _lists.map(l => `<button class="sb-list-item" data-list="${l.id}" onclick="filterByList('${l.id}')">
        <span class="sb-list-name">${esc(l.name)}</span><span class="sb-list-count">${(l.games||[]).length}</span></button>`).join('')
    : '<div class="sb-list-empty">No lists</div>';
}
window.filterByList = function(id){
  _listFilter = (_listFilter === id) ? null : id;
  if(_listFilter) _filter = 'all';
  document.querySelectorAll('.sb-list-item').forEach(b => b.classList.toggle('active', _listFilter && b.dataset.list===_listFilter));
  renderGames();
};
let _listFilter = null;

window.createListFromSidebar = async function(){
  const name = await slPrompt('New list name');
  if(!name || !name.trim()) return;
  const r = await _bibJSON('/api/biblioteca/lists', {name:name.trim()});
  if(r && r.ok) await _refreshLists();
  else if(r) alert(r.error||'Failed to create list.');
};

window.launchGame = function(){
  if(!_currentGame) return;
  launchGameById(_currentGame.id);
};

window.launchGameById = async function(id){
  const g = _games.find(x => String(x.id) === String(id));
  const name = g ? g.name : 'Game';

  if(_play){
    if(String(_play.id) === String(id)) return;
    await stopPlaying();
  }
  const res  = await _bibPost('/api/biblioteca/launch/'+id);
  // Não abriu: diz-se porquê, em vez de ficar a contar tempo de um jogo fechado.
  if(!res || res.ok === false){
    const erro = (res && res.error) || 'The server did not respond. Please try again.';
    if(res && res.canChoose) localizarJogo(id, erro);
    else await slAlert('The game did not open', erro);
    return;
  }
  const base = (res && res.game && (res.game.play_seconds||0)) || (g && g.play_seconds) || 0;
  _play = { id:String(id), name, base, t0:Date.now(), hb:null, ui:null };
  const nameEl = document.getElementById('pb-name');
  if(nameEl) nameEl.textContent = name;
  document.getElementById('play-bar').classList.add('show');
  _renderPlayBar();
  _play.ui = setInterval(_renderPlayBar, 1000);
  _play.hb = setInterval(_playHeartbeat, 30000);
  if(g){ g.status = 'playing'; }
};

window.stopPlaying = async function(){
  if(!_play) return;
  const id = _play.id;
  clearInterval(_play.ui);
  clearInterval(_play.hb);
  _play = null;
  document.getElementById('play-bar').classList.remove('show');
  await _bibPost('/api/biblioteca/stop/'+id);

  await loadLibrary();
  if(_currentGame && String(_currentGame.id) === String(id)){
    const fresh = _games.find(x => String(x.id) === String(id));
    if(fresh) openDetail(fresh);
  }
};

window.addEventListener('beforeunload', function(){
  if(_play && navigator.sendBeacon){
    navigator.sendBeacon('/api/biblioteca/stop/'+_play.id);
  }
});

document.addEventListener('keydown', e=>{
  if(e.key!=='Escape') return;
  // Tratado aqui: o Esc global (js/voltar.js) não volta a agir.
  e.preventDefault();
  // Com as novidades abertas, o Esc é só para as fechar (fá-lo o
  // js/novidades.js). Antes fechava-as e saía da biblioteca ao mesmo tempo.
  const novidades = document.getElementById('upd-back');
  if(novidades && !novidades.hidden) return;
  if(_currentGame) closeDetail();
  else goBack();
});

// ---- inicio do formato das horas ----
// Somar decimais em binario acumula erro: 0.1 + 0.2 da 0.30000000000000004.
// O backend já arredonda as horas de cada jogo a uma casa (o _bib_set_hours do
// app.py), mas a soma da biblioteca inteira juntava os restos de todos e o
// cartao das horas mostrava "311.40000000000003h".
//
// Passa tudo o que se escreve em horas por aqui. Uma casa decimal chega para
// tempo de jogo, e os inteiros ficam sem o ".0" pendurado.
function horasLegiveis(valor){
  var n = Number(valor);
  if (!isFinite(n) || n <= 0) return '0';
  return String(Math.round(n * 10) / 10);
}
// ---- fim do formato das horas ----

function esc(s){
  return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

boot();
})();

(function(){
  if(window._achwInitialized) return;
  window._achwInitialized = true;

  var _sse = null;
  var _pollTimer = null;
  var _opts = { ignoreSteamId: null, onUnlock: null };

  function _esc(s){
    return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  function _connectSSE(){
    if(_sse) return;
    try{
      _sse = new EventSource('/api/ach-watcher/events');
      _sse.addEventListener('achievement_unlocked', function(ev){
        try{ _handleUnlock(JSON.parse(ev.data)); }
        catch(e){ console.warn('[achw] invalid event', ev.data); }
      });
      _sse.onerror = function(){
        if(_sse){ _sse.close(); _sse = null; }
        setTimeout(_connectSSE, 8000);
      };
    }catch(e){
      console.warn('[achw] SSE unsupported, falling back to polling', e);
      _startPolling();
    }
  }

  function _startPolling(){
    if(_pollTimer) return;
    _pollTimer = setInterval(function(){
      fetch('/api/ach-watcher/unlocked')
        .then(function(r){ return r.json(); })
        .then(function(d){ (d.achievements||[]).forEach(_handleUnlock); })
        .catch(function(){});
    }, 8000);
  }

  function _handleUnlock(ach){
    if(!ach) return;
    var sid = ach.gameId || ach.game_id || ach.steamId;

    if(_opts.ignoreSteamId && sid && String(sid) === String(_opts.ignoreSteamId)) {
      if(typeof _opts.onUnlock === 'function') _opts.onUnlock(ach);
      return;
    }
    if (!(window.electronAPI && window.electronAPI.conquistasNoHud)) _showToast(ach);
    if(typeof _opts.onUnlock === 'function') _opts.onUnlock(ach);
  }

  function _showToast(ach){
    var container = document.getElementById('achw-notif-container');
    if(!container) return;

    // Pedia `/sons/notification.mp4` -- um ficheiro que nunca existiu na
    // pasta, e com extensao de video. As conquistas estiveram sempre mudas,
    // e em silencio: o `catch` engolia o erro.
    //
    // E o sino da Switch, e nao um dos sons graves da app: desbloquear uma
    // conquista tem de soar diferente de carregar num botao.
    if(window.LudusSons) window.LudusSons.conquista();

    var icon = ach.icon || ach.icon_gray || '';
    var el = document.createElement('div');
    el.className = 'achw-toast';
    el.innerHTML =
      '<div class="achw-icon">' +
        (icon
          ? '<img src="' + _esc(icon) + '" alt="" onerror="this.parentElement.textContent=\'🏆\'">'
          : '🏆') +
      '</div>' +
      '<div class="achw-body">' +
        '<div class="achw-eyebrow">Achievement Unlocked</div>' +
        '<div class="achw-name">' + _esc(ach.name || ach.id || 'Achievement') + '</div>' +
        '<div class="achw-game">' + _esc(ach.gameName || ach.game_name || '') + '</div>' +
      '</div>' +
      '<button class="achw-dismiss" onclick="window._achwDismiss(this.closest(\'.achw-toast\'))">✕</button>';
    container.appendChild(el);
    setTimeout(function(){ window._achwDismiss(el); }, 6000);
  }

  window._achwDismiss = function(el){
    if(!el || el._dismissing) return;
    el._dismissing = true;
    el.classList.add('out');
    setTimeout(function(){ if(el.parentNode) el.remove(); }, 320);
  };

  window.achWidgetInit = function(opts){
    _opts = Object.assign({ ignoreSteamId: null, onUnlock: null }, opts || {});
    _connectSSE();
  };

  window.achWidgetSetIgnore = function(steamId){
    _opts.ignoreSteamId = steamId;
  };

  window.addEventListener('beforeunload', function(){
    if(_sse){ _sse.close(); _sse = null; }
    if(_pollTimer){ clearInterval(_pollTimer); _pollTimer = null; }
  });
})();
