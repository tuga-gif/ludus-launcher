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

let _gamesMap = {};
let _sortMode = 'pct';
let _searchQ  = '';
let _dpGame   = null;
let _dpFilter = 'all';
let _watcher  = null;
const achievementSymbol = '<svg class="achievement-symbol" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M8 4h8v6a4 4 0 0 1-8 0V4Z"/><path d="M8 6H5v3a4 4 0 0 0 4 4m7-7h3v3a4 4 0 0 1-4 4m-3 1v5m-4 1h8"/></svg>';

// ---- inicio das regras da vitrina ----
// Puras: o tests/test_conquistas_ecra.py corre-as em Node.

// Os jogos escondidos, guardados no browser.
//
// Fica no `localStorage` e nao no servidor de proposito: e uma preferencia de
// quem esta a olhar para o ecra, nao um dado do jogo. Nao vale uma rota, nao
// vale um ficheiro em disco, e se um dia se perder o que se perde e uma
// escolha de arrumacao -- nao progresso.
const CHAVE_OCULTOS = 'sl_conquistas_ocultos';

function lerOcultos(loja){
  try {
    const bruto = (loja || localStorage).getItem(CHAVE_OCULTOS);
    const lista = bruto ? JSON.parse(bruto) : [];
    // Filtra-se o que la estiver: o valor e editavel a mao pela consola, e um
    // numero ou um objecto no meio da lista rebentava o `includes`.
    return Array.isArray(lista) ? lista.filter(x => typeof x === 'string' && x) : [];
  } catch (e) {
    // Janela privada, definicoes apertadas, JSON estragado. Nada escondido e
    // a resposta certa: mostra-se tudo, que e o estado de quem nunca mexeu.
    return [];
  }
}

function gravarOcultos(ids, loja){
  try {
    (loja || localStorage).setItem(CHAVE_OCULTOS, JSON.stringify(ids));
    return true;
  } catch (e) {
    return false;
  }
}

// Os trofeus a por na vitrina.
//
// Os mais raros que a pessoa **tem** -- desbloqueados, nao os que faltam. Um
// mural com o que nao se conseguiu e outra coisa, e nao e esta.
//
// Sem percentagem nao entram: uma conquista sobre a qual nao se sabe a
// raridade nao e uma conquista comum, e po-la no fim da fila como se fosse a
// mais comum de todas era dizer uma coisa que ninguem sabe.
function trofeusMaisRaros(jogos, quantos){
  const saida = [];
  for (const g of (jogos || [])) {
    for (const a of (g.achievements || [])) {
      if (!a || !a.achieved) continue;
      const p = Number(a.percentagem);
      if (a.percentagem === null || a.percentagem === undefined
          || isNaN(p) || p < 0 || p > 100) continue;
      saida.push({
        percentagem: p,
        raridade:    a.raridade || '',
        nome:        a.name || a.id || '',
        icone:       a.icon || '',
        jogo:        g.name || '',
        jogoId:      String(g.steamId || '')
      });
    }
  }
  // Do mais raro para o menos. Em empate, o nome, para a ordem nao dancar
  // entre duas leituras da mesma lista.
  saida.sort((a, b) => (a.percentagem - b.percentagem)
                       || a.nome.localeCompare(b.nome));
  return saida.slice(0, quantos || 12);
}

// Quantos jogos estao a 100%.
//
// E o numero de que as pessoas se lembram, e a pagina nao o dizia em lado
// nenhum: tinha "quantas conquistas" e "quantos jogos", e um jogo acabado
// contava exactamente como um jogo comecado.
function jogosPerfeitos(jogos){
  let n = 0;
  for (const g of (jogos || [])) {
    if (g && g.total > 0 && g.unlocked >= g.total) n++;
  }
  return n;
}
// ---- fim das regras da vitrina ----

let _ocultos = lerOcultos();

async function boot(){
  await loadAllAchievements();
  startWatcherSSE();
  startPolling();
}

async function loadAllAchievements(){
  try{
    const r = await fetch('/api/ach-watcher/all-games');
    if(!r.ok) throw new Error(r.status);
    const data = await r.json();
    _gamesMap = {};
    for(const g of (data.games||[])){
      _gamesMap[g.steamId] = g;
    }
    renderGames();
    updateTopStats();
  }catch(e){
    console.error('[conquistas] load error',e);
    document.getElementById('loading').classList.add('hide');
    document.getElementById('empty').classList.add('show');
  }
}

function renderGames(){
  document.getElementById('loading').classList.add('hide');
  const grid = document.getElementById('games-grid');
  const empty = document.getElementById('empty');
  let games = Object.values(_gamesMap).filter(g => !_ocultos.includes(String(g.steamId)));

  // A vitrina e as contas do topo seguem o que esta a vista. Esconder um jogo
  // e dizer "este nao conta para mim"; deixar os numeros a conta-lo era
  // esconde-lo a meias.
  renderVitrina(games);
  renderOcultos();

  if(_searchQ){
    const q=_searchQ.toLowerCase();
    games=games.filter(g=>g.name.toLowerCase().includes(q));
  }

  if(_sortMode==='pct')       games.sort((a,b)=>b.pct-a.pct);
  else if(_sortMode==='recent')games.sort((a,b)=>(b.lastUnlock||0)-(a.lastUnlock||0));
  else                         games.sort((a,b)=>a.name.localeCompare(b.name));

  if(games.length===0){
    grid.innerHTML='';
    empty.classList.add('show');
    return;
  }
  empty.classList.remove('show');

  grid.innerHTML='';
  games.forEach((g,i)=>{
    const pct = g.total>0 ? Math.round((g.unlocked/g.total)*100):0;
    const complete = pct===100;
    const card = document.createElement('div');
    card.className='game-card'+(complete?' complete':'');
    card.style.animationDelay=(i*40)+'ms';
    card.tabIndex=0;
    // O id vai para dentro de enderecos: passa pelo encodeURIComponent, e não
    // pelo esc(). Sao coisas diferentes -- um escapa HTML, o outro escapa URL.
    const idNoUrl = encodeURIComponent(g.steamId);

    // O anel: a cor vai ate a percentagem e o resto fica apagado. O angulo e
    // o valor, por isso e escrito aqui e nao na folha de estilo.
    const corDoAnel = complete ? 'var(--gold)' : 'var(--blue)';
    const anel = `conic-gradient(${corDoAnel} ${pct}%, rgba(255,255,255,0.07) ${pct}% 100%)`;

    card.innerHTML=`
      <div class="card-hero">
        <img src="${esc(g.headerUrl || `/api/img?appid=${idNoUrl}&type=header`)}"
             loading="lazy" alt="${esc(g.name)}">
        ${complete?'<div class="card-badge">100%</div>':''}
        <button class="card-ocultar" type="button" title="Hide this game" aria-label="Hide this game">
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 3l14 14"/><path d="M8.2 4.3A7.6 7.6 0 0 1 10 4.2c4 0 6.7 3.4 6.7 5.8 0 .8-.3 1.7-.9 2.6"/><path d="M13.6 13.9a7.4 7.4 0 0 1-3.6.9c-4 0-6.7-3.4-6.7-5.8 0-1.3.8-2.9 2.2-4.1"/></svg>
        </button>
        <div class="card-anel${complete?' complete':''}" style="background:${anel}">
          <div class="card-anel-dentro"><span class="card-anel-pct">${pct}%</span></div>
        </div>
      </div>
      <div class="card-body">
        <div class="card-name" translate="no">${esc(g.name)}</div>
        <div class="prog-row">
          <div class="prog-bar"><div class="prog-fill${complete?' complete':''}" style="width:${pct}%"></div></div>
          <div class="prog-pct${complete?' complete':''}">${pct}%</div>
        </div>
        <div class="prog-count">${g.unlocked} / ${g.total} <span>Unlocked</span></div>
      </div>`;

    // O clique no botao nao pode abrir o jogo por baixo dele.
    const botaoOcultar = card.querySelector('.card-ocultar');
    if (botaoOcultar) {
      botaoOcultar.addEventListener('click', e => {
        e.stopPropagation();
        ocultarJogo(g.steamId);
      });
      botaoOcultar.addEventListener('keydown', e => e.stopPropagation());
    }
    // A imagem de recurso liga-se aqui, e não num `onerror=` no HTML. Nesse
    // atributo o valor ficava em dois contextos ao mesmo tempo -- HTML por
    // fora, JavaScript por dentro -- e o `esc()` não servia de nada: o browser
    // desfaz as entidades antes de o JavaScript ser lido, portanto um `'` no
    // id voltava a ser um `'` e fechava a string. Como ouvinte, o id e uma
    // variavel de JavaScript e nunca chega a ser interpretado como marcacao.
    const capa = card.querySelector('.card-hero img');
    if (capa) {
      capa.addEventListener('error', function aoFalhar() {
        capa.removeEventListener('error', aoFalhar);
        capa.src = '/api/cover-search/' + idNoUrl + '?shape=landscape';
      });
    }

    card.onclick=()=>openDetail(g.steamId);
    card.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openDetail(g.steamId);}};
    grid.appendChild(card);
  });
}

function updateTopStats(){
  const games=Object.values(_gamesMap).filter(g=>!_ocultos.includes(String(g.steamId)));
  const totalAch=games.reduce((s,g)=>s+g.unlocked,0);
  document.getElementById('stat-total-ach').textContent=totalAch;
  document.getElementById('stat-total-games').textContent=games.length;
  document.getElementById('stat-perfect').textContent=jogosPerfeitos(games);
}

// ── A vitrina ─────────────────────────────────────────────────────────────

function renderVitrina(games){
  const secao = document.getElementById('vitrina');
  const fila  = document.getElementById('vitrina-fila');
  const nota  = document.getElementById('vitrina-nota');
  if(!secao || !fila) return;

  // Recheck here so a refresh can never restore trophies from hidden games.
  games = games.filter(g => !_ocultos.includes(String(g.steamId)));

  const trofeus = trofeusMaisRaros(games, 12);
  // Sem raridade conhecida nao ha vitrina. Uma faixa vazia no topo, com um
  // titulo a prometer trofeus, e pior do que nao haver faixa nenhuma.
  if(!trofeus.length){
    secao.hidden = true;
    fila.innerHTML = '';
    return;
  }
  secao.hidden = false;
  nota.textContent = ['pt', 'br'].includes(window.LudusI18n?.language)
    ? `${trofeus.length} troféus · ${games.length} ${games.length === 1 ? 'jogo' : 'jogos'}`
    : 'The rarest ' + trofeus.length + ' you own, of '
      + games.length + (games.length === 1 ? ' game' : ' games');

  fila.innerHTML = '';
  trofeus.forEach(t => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'trofeu';
    el.title = t.nome + (t.jogo ? ' — ' + t.jogo : '');

    const icone = document.createElement('div');
    icone.className = 'trofeu-icone';
    if(t.icone){
      const img = document.createElement('img');
      img.alt = '';
      img.loading = 'lazy';
      img.addEventListener('error', function aoFalhar(){
        img.removeEventListener('error', aoFalhar);
        icone.textContent = '';
        const vazio = document.createElement('div');
        vazio.className = 'sem-arte';
        vazio.innerHTML = achievementSymbol;
        icone.appendChild(vazio);
      });
      img.src = t.icone;
      icone.appendChild(img);
    } else {
      const vazio = document.createElement('div');
      vazio.className = 'sem-arte';
      vazio.innerHTML = achievementSymbol;
      icone.appendChild(vazio);
    }

    const texto = document.createElement('div');
    texto.className = 'trofeu-texto';
    const pct = document.createElement('div');
    pct.className = 'trofeu-pct';
    pct.textContent = percentagemGlobal(t.percentagem);
    const nome = document.createElement('div');
    nome.className = 'trofeu-nome';
    nome.textContent = t.nome;
    const jogo = document.createElement('div');
    jogo.className = 'trofeu-jogo';
    jogo.textContent = t.jogo;
    texto.appendChild(pct);
    texto.appendChild(nome);
    texto.appendChild(jogo);

    // Tudo por `textContent`: os nomes vem de ficheiros de fora e nunca
    // chegam a ser lidos como marcacao.
    el.appendChild(icone);
    el.appendChild(texto);
    // Carregar num trofeu abre o jogo dele. E o gesto que se espera: "onde e
    // que eu ganhei isto?"
    el.addEventListener('click', () => { if(t.jogoId) openDetail(t.jogoId); });
    fila.appendChild(el);
  });
}

// ── Esconder e voltar a mostrar ───────────────────────────────────────────

window.ocultarJogo = function(steamId){
  const id = String(steamId);
  if(_ocultos.includes(id)) return;
  _ocultos = _ocultos.concat([id]);
  gravarOcultos(_ocultos);
  if(String(_dpGame) === id) closeDetail();
  document.querySelectorAll('.notif-toast').forEach(el => {
    if(el.dataset.gameId === id) el.remove();
  });
  renderGames();
  updateTopStats();
};

window.mostrarJogo = function(steamId){
  const id = String(steamId);
  _ocultos = _ocultos.filter(x => x !== id);
  gravarOcultos(_ocultos);
  renderGames();
  updateTopStats();
};

window.mostrarTodos = function(){
  _ocultos = [];
  gravarOcultos(_ocultos);
  fecharOcultos();
  renderGames();
  updateTopStats();
};

window.toggleOcultos = function(){
  const painel = document.getElementById('ocultos-painel');
  const botao  = document.getElementById('ocultos-btn');
  if(!painel || !botao) return;
  const abrir = painel.hidden;
  painel.hidden = !abrir;
  botao.setAttribute('aria-expanded', abrir ? 'true' : 'false');
};

function fecharOcultos(){
  const painel = document.getElementById('ocultos-painel');
  const botao  = document.getElementById('ocultos-btn');
  if(painel) painel.hidden = true;
  if(botao)  botao.setAttribute('aria-expanded', 'false');
}

window.addEventListener('storage', event => {
  if(event.key !== CHAVE_OCULTOS && event.key !== null) return;
  _ocultos = lerOcultos();
  if(_ocultos.includes(String(_dpGame))) closeDetail();
  document.querySelectorAll('.notif-toast').forEach(el => {
    if(_ocultos.includes(el.dataset.gameId)) el.remove();
  });
  renderGames();
  updateTopStats();
});

function renderOcultos(){
  const botao = document.getElementById('ocultos-btn');
  const conta = document.getElementById('ocultos-conta');
  const lista = document.getElementById('ocultos-lista');
  if(!botao || !conta || !lista) return;

  // Só os que ainda existem na resposta. Um jogo escondido que saiu do
  // catálogo não pode ficar a contar para um número que não se consegue
  // desfazer.
  const presentes = _ocultos.filter(id => _gamesMap[id]);
  conta.textContent = presentes.length;
  botao.hidden = presentes.length === 0;
  if(botao.hidden) fecharOcultos();

  lista.innerHTML = '';
  presentes.forEach(id => {
    const g = _gamesMap[id];
    const linha = document.createElement('div');
    linha.className = 'oculto-linha';

    const capa = document.createElement('div');
    capa.className = 'oculto-capa';
    const img = document.createElement('img');
    img.alt = '';
    img.loading = 'lazy';
    img.src = g.headerUrl || ('/api/img?appid=' + encodeURIComponent(id) + '&type=header');
    capa.appendChild(img);

    const nome = document.createElement('div');
    nome.className = 'oculto-nome';
    nome.textContent = g.name || id;
    nome.title = nome.textContent;

    const voltar = document.createElement('button');
    voltar.type = 'button';
    voltar.className = 'oculto-voltar';
    voltar.textContent = 'Show';
    voltar.addEventListener('click', () => mostrarJogo(id));

    linha.appendChild(capa);
    linha.appendChild(nome);
    linha.appendChild(voltar);
    lista.appendChild(linha);
  });
}

window.filterGames=function(){
  _searchQ=document.getElementById('search-box').value.trim();
  renderGames();
};
window.setSort=function(mode){
  _sortMode=mode;
  document.querySelectorAll('.sort-btn').forEach(b=>b.classList.remove('active'));
  document.getElementById('sort-'+mode).classList.add('active');
  renderGames();
};

window.openDetail=function(steamId){
  const id = String(steamId);
  if(_ocultos.includes(id)) return;
  _dpGame=id;
  _dpFilter='all';
  document.querySelectorAll('.dp-filter-btn').forEach((b,i)=>b.classList.toggle('active',i===0));
  renderDetail();
  document.getElementById('detail-panel').classList.add('open');
};
window.closeDetail=function(){
  document.getElementById('detail-panel').classList.remove('open');
  _dpGame=null;
};
window.setDpFilter=function(mode,btn){
  _dpFilter=mode;
  document.querySelectorAll('.dp-filter-btn').forEach(b=>b.classList.remove('active'));
  btn.classList.add('active');
  renderDetail();
};

// ---- inicio das regras da raridade no ecra ----
// Puras: o tests/test_conquistas_raridade.py corre-as em Node.

// Como se escreve uma percentagem global.
//
// Acima de 10% arredonda-se: a diferenca entre 46% e 46.3% nao muda nada para
// quem le. Abaixo de 10% guarda-se a casa, porque ai a diferenca entre 2.4% e
// 0.4% e a diferenca entre "poucos" e "quase ninguem" -- que e exactamente o
// que faz um trofeu valer alguma coisa.
function percentagemGlobal(p){
  if (p === null || p === undefined) return '';
  var n = Number(p);
  if (isNaN(n) || n < 0 || n > 100) return '';
  return (n < 10 ? n.toFixed(1) : Math.round(n)) + '%';
}

// A frase ao lado do numero. Sem ela, "2.3%" e um numero solto: pode ler-se
// como "tenho 2.3% disto feito", que e o contrario do que quer dizer.
function fraseDaRaridade(p, raridade){
  var numero = percentagemGlobal(p);
  if (!numero) return '';
  return numero + ' of players' + (raridade ? ' · ' + raridade : '');
}

// A classe CSS de cada degrau.
//
// Uma tabela e nao uma transformacao do texto: sao cinco nomes conhecidos, que
// vem do `conquistas_raridade.py`, e uma tabela diz quais sao. Tirar acentos e
// espacos por expressao regular dava o mesmo resultado e escondia a lista --
// e no dia em que aparecesse um degrau novo, gerava-lhe uma classe que nao
// existe em folha de estilo nenhuma, sem se queixar.
var CLASSES_DA_RARIDADE = {
  'common':    'rar-comum',
  'uncommon':  'rar-incomum',
  'rare':      'rar-rara',
  'very rare': 'rar-muito-rara',
  'legendary': 'rar-lendaria'
};

// Uma conquista sem numero nao e uma conquista comum: e uma sobre a qual nao
// se sabe. Sao coisas diferentes e mostram-se de maneira diferente.
function classeDaRaridade(raridade){
  return CLASSES_DA_RARIDADE[raridade] || '';
}
// ---- fim das regras da raridade no ecra ----

function renderDetail(){
  if(_ocultos.includes(String(_dpGame))){ closeDetail(); return; }
  const g=_gamesMap[_dpGame];
  if(!g) return;
  document.getElementById('dp-game-name').textContent=g.name;
  const pct=g.total>0?Math.round((g.unlocked/g.total)*100):0;
  const complete=pct===100;
  const ringColor=complete?'var(--green)':'var(--blue)';
  const ring=document.getElementById('dp-prog-ring');
  ring.style.background=`conic-gradient(${ringColor} ${pct}%, rgba(255,255,255,0.08) ${pct}% 100%)`;
  ring.classList.toggle('complete',complete);
  document.getElementById('dp-prog-pct').textContent=pct+'%';
  document.getElementById('dp-prog-txt').textContent=`${g.unlocked} / ${g.total}`;
  const list=document.getElementById('dp-list');
  let achs=g.achievements||[];
  if(_dpFilter==='unlocked') achs=achs.filter(a=>a.achieved);
  if(_dpFilter==='locked')   achs=achs.filter(a=>!a.achieved);

  achs.sort((a,b)=>(b.achieved?1:0)-(a.achieved?1:0));
  list.innerHTML='';
  achs.forEach(a=>{
    const icon=a.achieved?(a.icon||''):(a.icon_gray||a.icon||'');
    const el=document.createElement('div');
    el.className='ach-item'+(a.achieved?' unlocked':' locked');
    el.innerHTML=`
      <div class="ach-icon-wrap${a.achieved?'':' locked-ico'}">
        ${icon
          ? `<img src="${esc(icon)}" loading="lazy" alt="">`
          : `<div class="ach-icon-fallback">${achievementSymbol}</div>`}
      </div>
      <div class="ach-info">
        <div class="ach-name">${esc(a.name||humanizeId(a.id)||'Achievement')}</div>
        ${a.description?`<div class="ach-desc">${esc(a.description)}</div>`:''}
        ${fraseDaRaridade(a.percentagem,a.raridade)
          ? `<div class="ach-rar ${classeDaRaridade(a.raridade)}">${esc(fraseDaRaridade(a.percentagem,a.raridade))}</div>`
          : ''}
      </div>
      <div class="ach-badge ${a.achieved?'unlocked':'locked'}">${a.achieved?'Unlocked':'Locked'}</div>`;
    const image = el.querySelector('.ach-icon-wrap img');
    if(image) image.addEventListener('error', () => {
      image.parentElement.innerHTML = `<div class="ach-icon-fallback">${achievementSymbol}</div>`;
    }, { once: true });
    list.appendChild(el);
  });
  if(achs.length===0){
    list.innerHTML=`<div style="color:var(--text-3);font-size:13px;text-align:center;padding:40px;">No achievements in this category</div>`;
  }
}

function startWatcherSSE(){
  if(_watcher) _watcher.close();
  _watcher=new EventSource('/api/ach-watcher/events');
  _watcher.addEventListener('achievement_unlocked',e=>{
    try{ handleNewUnlock(JSON.parse(e.data)); }catch(_){}
  });
  _watcher.onerror=()=>{ setTimeout(startWatcherSSE,5000); };
}

function handleNewUnlock(ach){
  const sid=ach.gameId||ach.game_id;
  if(!sid) return;

  if(_gamesMap[sid]){
    const g=_gamesMap[sid];
    const existing=g.achievements.find(a=>a.id===ach.id||a.name===ach.name);
    if(existing){ existing.achieved=true; existing.icon=ach.icon||existing.icon; }
    else g.achievements.push({...ach,achieved:true});
    g.unlocked=g.achievements.filter(a=>a.achieved).length;
    g.lastUnlock=Date.now();
  }
  renderGames();
  updateTopStats();
  if(_dpGame===String(sid)) renderDetail();
  if (!_ocultos.includes(String(sid)) && !(window.electronAPI && window.electronAPI.conquistasNoHud)) showNotif(ach);
}

function startPolling(){
  setInterval(async()=>{
    try{
      const r=await fetch('/api/ach-watcher/unlocked');
      const d=await r.json();
      for(const a of (d.achievements||[])) handleNewUnlock(a);
    }catch(_){}
  },8000);
}

function showNotif(ach){
  const gameId = String(ach.gameId || ach.game_id || '');
  if(_ocultos.includes(gameId)) return;

  // Pedia o `/sons/notification.mp4`, que nunca existiu -- e o
  // `catch` engolia o erro, portanto as conquistas eram mudas.
  if(window.LudusSons) window.LudusSons.conquista();

  const icon=ach.icon||ach.icon_gray||'';
  const container=document.getElementById('notif-container');
  const el=document.createElement('div');
  el.className='notif-toast';
  el.dataset.gameId=gameId;
  el.innerHTML=`
    <div class="notif-icon">
      ${icon?`<img src="${esc(icon)}" alt="" style="width:100%;height:100%;object-fit:cover;">`:`<div class="ach-icon-fallback">${achievementSymbol}</div>`}
    </div>
    <div class="notif-body">
      <div class="notif-eyebrow">Conquista Desbloqueada</div>
      <div class="notif-name">${esc(ach.name||ach.id||'Conquista')}</div>
      <div class="notif-game">${esc(ach.gameName||ach.game_name||'')}</div>
    </div>
    <button class="notif-dismiss" onclick="dismissNotif(this.closest('.notif-toast'))">✕</button>`;
  container.appendChild(el);
  setTimeout(()=>dismissNotif(el),6000);
}
window.dismissNotif=function(el){
  if(!el||el._dismissing) return;
  el._dismissing=true;
  el.classList.add('out');
  setTimeout(()=>el.remove(),320);
};

async function updateStatus(){
  try{
    const r=await fetch('/api/ach-watcher/status');
    const d=await r.json();
    const dot=document.getElementById('status-dot');
    const txt=document.getElementById('status-emu');
    if(d.running){
      dot.style.background='var(--green)';
      dot.style.boxShadow='0 0 6px var(--green)';
      txt.textContent=d.activeEmulators&&d.activeEmulators.length?'EMU: '+d.activeEmulators.join(', '):'';
    }else{
      dot.style.background='rgba(255,255,255,0.2)';
      dot.style.boxShadow='none';
    }
  }catch(_){}
}
setInterval(updateStatus,10000);
updateStatus();

// O painel dos escondidos fecha-se ao carregar fora dele. Sem isto ficava
// aberto por cima da grelha, e o unico jeito de o fechar era voltar a
// carregar exactamente no botao.
document.addEventListener('click',e=>{
  const caixa = document.getElementById('ocultos-caixa');
  if(caixa && !caixa.contains(e.target)) fecharOcultos();
});

document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){
    const painel = document.getElementById('ocultos-painel');
    // Por ordem de "o que esta a frente": primeiro o painel, depois o
    // detalhe do jogo, e so no fim se sai da pagina.
    if(painel && !painel.hidden) fecharOcultos();
    else if(_dpGame) closeDetail();
    else go('/inicio');
  }
});

function esc(s){
  return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function humanizeId(id){
  if(!id) return '';
  return String(id).replace(/^(ACH|ACHIEVEMENT|ACHIEVE|STAT)[_\-]*/i,'')
    .replace(/[_\-]+/g,' ').trim().replace(/\s+/g,' ')
    .toLowerCase().replace(/\b\w/g,c=>c.toUpperCase());
}

boot();
})();
