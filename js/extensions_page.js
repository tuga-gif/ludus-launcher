(function(){
'use strict';

// A barra de janela e injectada pelo servidor em todas as paginas (ver o
// `nav_dock.py`). O que esta pagina tem de fazer e abrir-lhe os 32px no topo.
if(window.electronAPI){
  document.getElementById('root').style.paddingTop='32px';
}

var _exts = [], _ageVerified = false, _pendingInstall = null, _browseGames = [];

function esc(s){
  return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

// ---- inicio do passo do fps ----
// Em que passo da configuracao do FPS por cima dos jogos esta esta maquina.
// Descarregar a ferramenta vem antes da permissao: sem ela nao ha nada para
// medir, mesmo com a permissao dada (um administrador ja a tem de origem).
function passoDoFps(estado){
  if (!estado || !estado.suportado) return 'nao_suportado';
  if (estado.permissao === 'falta_configurar' || !estado.ferramenta) return 'configurar';
  if (estado.permissao === 'falta_sessao') return 'sessao';
  return 'pronto';
}
// ---- fim do passo do fps ----

var _fpsEstado = null;
var _CHAVE_ABRIR_FPS = 'ludus_fps_configurar';

async function _lerFpsEstado(){
  try {
    var r = await fetch('/api/fps-jogo/estado', {cache:'no-store'});
    _fpsEstado = await r.json();
  } catch(e){ _fpsEstado = null; }
}

async function load(){
  try {
    var r = await fetch('/api/extensions', {cache:'no-store'});
    var d = await r.json();
    _exts = d.extensions || [];
    _ageVerified = !!d.ageVerified;
    var fps = _exts.find(function(x){ return x.id === 'fps'; });
    if(fps && fps.installed) await _lerFpsEstado();
    render();
    // Ligar uma funcionalidade recarrega a pagina. A janela abre-se do outro
    // lado da recarga, para quem acabou de ligar o FPS ver logo o passo seguinte.
    var abrir = false;
    try { abrir = sessionStorage.getItem(_CHAVE_ABRIR_FPS) === '1';
          sessionStorage.removeItem(_CHAVE_ABRIR_FPS); } catch(e){}
    if(abrir && passoDoFps(_fpsEstado) !== 'pronto') openFpsConfig();
  } catch(e){
    document.getElementById('ext-grid').innerHTML = '<div class="ext-error">Could not load the extensions.</div>';
  }
}

function _row(e){
  var installed = e.installed;
  var content = e.kind !== 'feature' && e.kind !== 'service';
  var feature = !content;
  var tags = '';
  if(e.ageGate) tags += '<span class="ext-tag age">18+</span>';
  if(installed) tags += '<span class="ext-tag on">'+(content?'Instalado':'Active')+'</span>';
  if(installed && content && e.count != null) tags += '<span class="ext-tag">'+e.count+' games</span>';

  var actions;
  if(feature){
    var extraFps = (e.id === 'fps' && installed)
      ? '<button class="ext-btn" onclick="openFpsConfig()">Set up in-game FPS</button>' : '';
    actions = installed
      ? extraFps + '<button class="ext-btn ghost" onclick="removeExt(\''+esc(e.id)+'\')">Desativar</button>'
      : '<button class="ext-btn primary" onclick="installExt(\''+esc(e.id)+'\')">Enable</button>';
  } else {
    actions = installed
      ? '<button class="ext-btn" onclick="browseExt(\''+esc(e.id)+'\')">View games</button>'
        + '<button class="ext-btn ghost" onclick="removeExt(\''+esc(e.id)+'\')">Remove</button>'
      : '<button class="ext-btn primary" onclick="installExt(\''+esc(e.id)+'\')">Install</button>';
  }
  return '<div class="ext-row'+(installed?' installed':'')+'">'
    + '<div class="ext-row-main">'
    +   '<div class="ext-row-head"><span class="ext-row-name">'+esc(e.name)+'</span>'+tags+'</div>'
    +   '<div class="ext-row-desc">'+esc(e.desc)+'</div>'
    +   (installed && ['modo_tv','gestor_espaco','gamebase_consolas','gestor_mods'].includes(e.id)
      ? '<div class="ext-row-desc" role="status" id="ext-runtime-'+esc(e.id)+'">A carregar a extensão…</div>' : '')
    + '</div>'
    + '<div class="ext-row-actions">'+actions+'</div>'
    + '</div>';
}

function render(){
  // As recomendadas saem dos grupos normais para não aparecerem duas vezes.
  var groups = [
    ['Recommended by Ludus',   function(e){ return e.recommended; }, 'rec'],
    ['Game collections',        function(e){ return !e.recommended && e.kind !== 'feature' && e.kind !== 'service'; }],
    ['App features',    function(e){ return !e.recommended && e.kind === 'feature'; }],
    ['Background services', function(e){ return !e.recommended && e.kind === 'service'; }]
  ];
  var html = '';
  groups.forEach(function(g){
    var list = _exts.filter(g[1]);
    if(!list.length) return;
    html += '<div class="ext-group-title'+(g[2]?' is-rec':'')+'"><span>'+g[0]+'</span>'
          + '<span class="ext-group-count">'+list.length+'</span></div>';
    html += '<div class="ext-list'+(g[2]?' is-rec':'')+'">' + list.map(_row).join('') + '</div>';
  });
  document.getElementById('ext-grid').innerHTML = html;
}

function _afterToggle(id){
  var ext = _exts.find(function(x){ return x.id===id; });
  // As funcionalidades são injectadas ao carregar a página, por isso só se
  // vêem depois de recarregar. Serviços e colecções não precisam.
  if(ext && ext.kind === 'feature'){ location.reload(); }
  else { load(); }
}

window.installExt = async function(id){
  var ext = _exts.find(function(x){ return x.id===id; });
  if(!ext) return;
  if(ext.ageGate && !_ageVerified){
    _pendingInstall = id;
    openAgeGate();
    return;
  }
  await _doInstall(id);
};

async function _doInstall(id){
  var r = await fetch('/api/extensions/'+id+'/install', {method:'POST', cache:'no-store', headers:{'Content-Type':'application/json'}});
  var d = await r.json();
  if(d && d.ok){
    if(id === 'fps'){ try { sessionStorage.setItem(_CHAVE_ABRIR_FPS, '1'); } catch(e){} }
    _afterToggle(id);
  }
  else if(d && d.error === 'age_required'){ _pendingInstall = id; openAgeGate(); }
  else if(d){ alert(d.error || 'Could not install it.'); }
}

window.removeExt = async function(id){
  var r = await fetch('/api/extensions/'+id+'/uninstall', {method:'POST', cache:'no-store', headers:{'Content-Type':'application/json'}});
  var d = await r.json();
  if(d && d.ok) _afterToggle(id);
  else if(d && d.error){ alert(d.error); }
};

/* ── Confirmação de idade ── */
function openAgeGate(){
  document.getElementById('ag-agree').checked = false;
  document.getElementById('ag-confirm').disabled = true;
  document.getElementById('age-gate').classList.add('open');
}
window.closeAgeGate = function(){
  document.getElementById('age-gate').classList.remove('open');
  _pendingInstall = null;
};
document.getElementById('ag-agree').addEventListener('change', function(e){
  document.getElementById('ag-confirm').disabled = !e.target.checked;
});
window.confirmAge = async function(){
  if(!document.getElementById('ag-agree').checked) return;
  await fetch('/api/extensions/age-verify', {method:'POST', cache:'no-store', headers:{'Content-Type':'application/json'}});
  _ageVerified = true;
  var id = _pendingInstall;
  document.getElementById('age-gate').classList.remove('open');
  _pendingInstall = null;
  if(id) await _doInstall(id);
};

/* ── FPS por cima dos jogos ── */
var _TEXTO_DO_PASSO = {
  nao_suportado: 'The counter over other apps only works on Windows. Inside Ludus it keeps working.',
  configurar: 'To read the frame rate of your games, Windows needs your account in the '
    + '<strong>Performance Log Users</strong> group. Ludus downloads PresentMon (by Intel, about 1 MB) '
    + 'and asks for administrator permission <strong>once</strong>. Nothing is injected into your games.',
  sessao: 'Almost there: <strong>sign out of Windows and back in</strong> (or restart the PC). '
    + 'After that the frame rate shows up in the top-left corner of any app.',
  pronto: 'Ready. Keep Ludus running (it can be minimized) and open a game. '
    + 'The FPS counter follows the active app on any monitor. Use windowed or borderless fullscreen mode; '
    + 'exclusive fullscreen is not supported. The indicator stays visible when Ludus is minimized '
    + 'and uses Windows desktop frames when the active app has no measurement. '
    + 'These are labelled Desktop and are not the game frame rate.'
};

function _desenharFpsConfig(erro){
  var passo = passoDoFps(_fpsEstado);
  document.getElementById('fc-texto').innerHTML = _TEXTO_DO_PASSO[passo];
  var caixaErro = document.getElementById('fc-erro');
  caixaErro.textContent = erro || '';
  caixaErro.hidden = !erro;
  var botao = document.getElementById('fc-acao');
  botao.hidden = passo !== 'configurar';
  botao.disabled = false;
  botao.textContent = 'Set up';
}

window.openFpsConfig = async function(){
  await _lerFpsEstado();
  _desenharFpsConfig('');
  document.getElementById('fps-config').classList.add('open');
};
window.closeFpsConfig = function(){
  document.getElementById('fps-config').classList.remove('open');
  render();
};
window.configurarFps = async function(){
  var botao = document.getElementById('fc-acao');
  botao.disabled = true;
  botao.textContent = 'Waiting for Windows…';
  try {
    var r = await fetch('/api/fps-jogo/configurar', {method:'POST', cache:'no-store',
                        headers:{'Content-Type':'application/json'}});
    var d = await r.json();
    if(d && d.estado) _fpsEstado = d.estado;
    _desenharFpsConfig(d && !d.ok ? d.erro : '');
  } catch(e){
    _desenharFpsConfig('Could not reach Ludus. Try again.');
  }
};

/* ── Navegar os jogos de uma extensão ── */
window.browseExt = async function(id){
  var ext = _exts.find(function(x){ return x.id===id; });
  document.getElementById('ext-browse-title').textContent = (ext?ext.name:'Games');
  document.getElementById('ext-browse-grid').innerHTML = '<div class="ext-loading">Loading…</div>';
  document.getElementById('ext-main').style.display = 'none';
  document.getElementById('ext-browse').style.display = '';
  document.getElementById('ext-search-input').value = '';
  window.scrollTo(0,0);
  try {
    var r = await fetch('/api/extensions/'+id+'/games', {cache:'no-store'});
    var d = await r.json();
    _browseGames = d.games || [];
    document.getElementById('ext-browse-count').textContent = _browseGames.length + ' games';
    renderGames(_browseGames);
  } catch(e){
    document.getElementById('ext-browse-grid').innerHTML = '<div class="ext-error">Failed to load the games.</div>';
  }
};

function renderGames(games){
  document.getElementById('ext-browse-grid').innerHTML = games.map(function(g){
    return '<a class="ext-game" href="/details/'+encodeURIComponent(g.id)+'">'
      + '<div class="ext-game-cover" style="background-image:url(\'/api/img?appid='+encodeURIComponent(g.id)+'&type=library_600x900\')">'
      +   '<img src="/api/img?appid='+encodeURIComponent(g.id)+'&type=library_600x900" alt="" loading="lazy" onerror="this.style.display=\'none\'">'
      + '</div>'
      + '<div class="ext-game-name">'+esc(g.name)+'</div>'
      + '</a>';
  }).join('') || '<div class="ext-error">No games in this collection.</div>';
}

window.filterGames = function(){
  var query = document.getElementById('ext-search-input').value.toLowerCase().trim();
  if(!query){
    renderGames(_browseGames);
    document.getElementById('ext-browse-count').textContent = _browseGames.length + ' games';
    return;
  }
  var filtered = _browseGames.filter(function(g){
    return g.name.toLowerCase().indexOf(query) !== -1;
  });
  renderGames(filtered);
  document.getElementById('ext-browse-count').textContent = filtered.length + ' games';
};

window.closeBrowse = function(){
  document.getElementById('ext-browse').style.display = 'none';
  document.getElementById('ext-main').style.display = '';
};

var _runtimeStarted = Date.now();
function runtimeStatus(){
  ['modo_tv','gestor_espaco','gamebase_consolas','gestor_mods'].forEach(function(id){
    var el = document.getElementById('ext-runtime-'+id);
    if(!el) return;
    var status = id === 'modo_tv' ? window.LudusControllerStatus : null;
    var ready = id === 'gestor_espaco' ? document.getElementById('lx-tool-disk')
      : id === 'gamebase_consolas' ? document.getElementById('lx-tool-consoles')
      : id === 'gestor_mods' ? document.getElementById('lx-tool-mods') : null;
    var message = status ? status.message : ready ? 'Disponível na barra de ferramentas.'
      : Date.now() - _runtimeStarted > 5000
        ? 'A extensão não carregou. Reinstala a versão atualizada do Ludus.' : 'A carregar a extensão…';
    if(el.textContent !== message) el.textContent = message;
  });
}
setInterval(runtimeStatus, 750);
load();
})();
