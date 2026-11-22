(function(){
  'use strict';

  // Duas paginas ficaram com isto ligado quando as outras foram desligadas.
  //
  // Custava em tres frentes. Lia `outerWidth`/`innerWidth` de 800 em 800 ms,
  // e essa leitura obriga o browser a recalcular o layout da pagina toda.
  // Corria um `debugger` a cada segundo. E quando *achava* que as
  // ferramentas estavam abertas, atirava a pessoa para fora da pagina e
  // apagava o DOM -- sem ter maneira de ter a certeza: uma janela estreita
  // ou um painel encostado davam o mesmo sinal.
  //
  // Deixou tambem de fazer sentido: as ferramentas ja nao abrem na versao
  // instalada (`devTools: DEV_MODE` no main.js). Ficava so o custo.
  var ANTI_DEVTOOLS_ENABLED = false;
  if (!ANTI_DEVTOOLS_ENABLED) return;
  document.addEventListener('keydown', function(e) {
    if (e.key === 'F12') { e.preventDefault(); e.stopPropagation(); return false; }
    if (e.ctrlKey && e.shiftKey && ['i','I','j','J','c','C','k','K'].indexOf(e.key) !== -1) { e.preventDefault(); e.stopPropagation(); return false; }
    if (e.ctrlKey && (e.key === 'u' || e.key === 'U')) { e.preventDefault(); e.stopPropagation(); return false; }
    if (e.ctrlKey && (e.key === 's' || e.key === 'S')) { e.preventDefault(); e.stopPropagation(); return false; }
  }, true);
  document.addEventListener('contextmenu', function(e) { e.preventDefault(); e.stopPropagation(); return false; }, true);
  var _devOpen = false;
  function _checkDevTools() {
    var open = (window.outerWidth - window.innerWidth) > 160 || (window.outerHeight - window.innerHeight) > 160;
    if (open && !_devOpen) { _devOpen = true; _onDevOpen(); } else if (!open) { _devOpen = false; }
  }
  var _dbgInterval = setInterval(function() {
    var t = Date.now(); (function(){ debugger; })();
    if (Date.now() - t > 100) { clearInterval(_dbgInterval); _onDevOpen(); }
  }, 1000);
  function _onDevOpen() {
    try { window.location.replace('/'); } catch(e) {}
    try { document.documentElement.innerHTML = ''; } catch(e) {}
  }
  setInterval(_checkDevTools, 800);
  window.addEventListener('resize', _checkDevTools);
})();

  // A barra de janela e injectada pelo servidor (ver o `nav_dock.py`); aqui
  // so se abre o espaco que ela ocupa.
  if(window.electronAPI){
    document.documentElement.style.setProperty('--titlebar-h','32px');
  }

  (function(){
    var DEFAULTS = {
      bgColor:'#08090c', grainIntensity:40, ambientLight:true, borderRadius:6,
      fontBody:'Inter', fontDisplay:'Space Grotesk', fontScale:100,
      fontSmoothing:true, animations:true, animSpeed:380,
      sfxEnabled:true, sfxVolume:35, hoverSfx:true, pressSfx:true, appName:'Ludus',
    };
    var S;
    try { var raw = localStorage.getItem('sl_settings'); S = raw ? Object.assign({}, DEFAULTS, JSON.parse(raw)) : Object.assign({}, DEFAULTS); }
    catch(e){ S = Object.assign({}, DEFAULTS); }
    window.SL = S;
    var r = document.documentElement;
    r.style.setProperty('--bg', S.bgColor);
    (function(){
      var hex = S.bgColor || '#000';
      function isLight(h){ if(!h||h[0]!=='#')return false; var rv=parseInt(h.slice(1,3),16)||0,g=parseInt(h.slice(3,5),16)||0,b=parseInt(h.slice(5,7),16)||0; return(rv*0.299+g*0.587+b*0.114)>160; }
      if(isLight(hex)){
        var el=document.documentElement; el.classList.add('theme-light');
        el.style.setProperty('--text','rgba(0,0,0,0.87)'); el.style.setProperty('--dim','rgba(0,0,0,0.45)');
        el.style.setProperty('--border','rgba(0,0,0,0.10)'); el.style.setProperty('--surface','rgba(0,0,0,0.04)');
      }
    })();
    r.style.setProperty('--font-body',    "'" + S.fontBody + "', sans-serif");
    r.style.setProperty('--font-display', "'" + S.fontDisplay + "', serif");
    r.style.setProperty('--anim-speed',   S.animSpeed + 'ms');
    document.body.style.background = S.bgColor;
    if(!S.fontSmoothing) document.body.style.webkitFontSmoothing = 'auto';
    if(!S.animations){
      var s = document.createElement('style');
      s.textContent = '*, *::before, *::after { animation-duration:0.001ms !important; transition-duration:0.001ms !important; }';
      document.head.appendChild(s);
    }
  })();

  (function(){
    var S = window.SL;

    var clockEl = document.getElementById('t-clock');
    (function tick(){
      var d = new Date();
      clockEl.textContent = String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0');
      setTimeout(tick, 30000);
    })();
    document.getElementById('brand').textContent = S.appName || 'Ludus';

    function go(path){
      var fo = document.getElementById('fo');
      if(fo) fo.classList.add('go');
      setTimeout(function(){
        if(window.electronAPI && window.electronAPI.navigate) window.electronAPI.navigate(path);
        else if(window.pywebview) window.pywebview.api.navigate(path);
        else window.location.href = path;
      }, 380);
    }
    window.go = go;

    function pS(){ if(window.LudusSons) window.LudusSons.tocar('confirmar'); }
    function pH(){ try{ var a=document.getElementById('ss'); if(a&&S.sfxEnabled&&S.hoverSfx){ a.currentTime=0; a.volume=((S.sfxVolume||35)/100)*0.5; a.play(); } }catch(e){} }

    var _toastTimer = null;
    function showToast(msg, dur){
      // Com o dock na pagina, o aviso sai do botao Pages.
      if(window.LudusIlha && window.LudusIlha.mostrar(msg, {tipo:'info', duracao:dur})) return;
      var t = document.getElementById('toast');
      if(!t) return;
      t.textContent = msg;
      t.classList.add('show');
      if(_toastTimer) clearTimeout(_toastTimer);
      _toastTimer = setTimeout(function(){ t.classList.remove('show'); }, dur||2200);
    }

    var PALETTE = [
      'rgba(160,180,255,0.85)','rgba(160,230,200,0.85)','rgba(255,200,140,0.85)',
      'rgba(200,160,255,0.85)','rgba(255,160,160,0.85)','rgba(140,210,255,0.85)',
      'rgba(255,230,140,0.85)','rgba(180,255,180,0.85)'
    ];
    var LS_GAMELIBRARY = 'sl_gamelibrary_sources';
    function loadGameLibrary(){ try{ return JSON.parse(localStorage.getItem(LS_GAMELIBRARY)) || []; } catch(e){ return []; } }
    function saveGameLibrarySources(arr){ try{ localStorage.setItem(LS_GAMELIBRARY, JSON.stringify(arr)); } catch(e){} }
    var gameLibrarySources = loadGameLibrary();

    var _syncCount = 0;
    function syncFromBackend(renderAlways){
      var thisSyncIdx = ++_syncCount;
      fetch('/api/sources/custom')
        .then(function(r){ return r.json(); })
        .then(function(serverSources){
          if(!Array.isArray(serverSources)) {
            if(renderAlways) renderCustomCards();
            return;
          }
          var changed = false;

          serverSources.forEach(function(ss){
            var local = gameLibrarySources.find(function(r){ return r.id === ss.id || r.url === ss.url; });
            if(local){
              if(local.id !== ss.id){ local.id = ss.id; changed = true; }
              if(ss.count && local.count !== ss.count){ local.count = ss.count; changed = true; }

              if(local.active !== ss.active){ local.active = ss.active; changed = true; }
              if(local.name !== ss.name && ss.name){ local.name = ss.name; changed = true; }
              if(local.lastEntry !== (ss.lastEntry||'') || !!local.stale !== !!ss.stale){ local.lastEntry = ss.lastEntry||''; local.stale = !!ss.stale; changed = true; }
            } else {
              gameLibrarySources.push({id:ss.id, name:ss.name, url:ss.url, active:ss.active, count:ss.count||0, lastEntry:ss.lastEntry||'', stale:!!ss.stale});
              changed = true;
            }
          });

          if(serverSources.length > 0 || thisSyncIdx >= 2) {
            var backendIds  = serverSources.map(function(ss){ return ss.id; });
            var backendUrls = serverSources.map(function(ss){ return ss.url; });
            var before = gameLibrarySources.length;
            gameLibrarySources = gameLibrarySources.filter(function(r){

              if(!r.id) return true;

              return backendIds.indexOf(r.id) !== -1 || backendUrls.indexOf(r.url) !== -1;
            });
            if(gameLibrarySources.length !== before) changed = true;
          }

          if(changed) saveGameLibrarySources(gameLibrarySources);
          renderCustomCards();
        })
        .catch(function(){ if(renderAlways) renderCustomCards(); });
    }

    syncFromBackend(false);
    setTimeout(function(){ syncFromBackend(true); }, 1500);
    setTimeout(function(){ syncFromBackend(true); }, 5000);

    var customCurrentIdx = -1;
    var customTrack      = document.getElementById('src-grid');

    // Tudo o que depende de gameLibrarySources é desenhado aqui — contagem e estado
    // vazio incluídos — para não haver hipótese de ficarem dessincronizados.
    function prettyHost(u){
      try { return new URL(u).hostname.replace(/^www\./, ''); }
      catch(e){ return (u || '').replace(/^https?:\/\//, '').split('/')[0] || '—'; }
    }

    function dataLegivel(iso){
      var p = String(iso || '').split('-');
      return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : '';
    }

    function renderCustomCards(){
      customTrack.innerHTML = '';

      var count = document.getElementById('count-loja');
      if(count) count.textContent = gameLibrarySources.length;
      var empty = document.getElementById('src-empty');
      if(empty) empty.style.display = gameLibrarySources.length ? 'none' : '';

      gameLibrarySources.forEach(function(src, idx){
        var card = document.createElement('div');
        card.className = 'src-card' + (src.active ? ' is-on' : '');
        card.dataset.cidx = idx;

        // interruptor ligar/desligar (preto e branco)
        var tog = document.createElement('button');
        tog.className = 'src-toggle';
        tog.setAttribute('role', 'switch');
        tog.setAttribute('aria-checked', src.active ? 'true' : 'false');
        tog.setAttribute('aria-label', (src.active ? 'Desligar ' : 'Ligar ') + (src.name || 'fonte'));
        tog.addEventListener('click', function(ev){ ev.stopPropagation(); toggleGameLibrarySource(idx); });

        // nome + domínio
        var body = document.createElement('div');
        body.className = 'src-body';
        var nm = document.createElement('div');
        nm.className = 'src-name';
        nm.textContent = src.name || 'Source';
        var url = document.createElement('div');
        url.className = 'src-url';
        url.textContent = prettyHost(src.url || '');
        body.appendChild(nm); body.appendChild(url);
        // Um espelho que deixou de ser actualizado continua a responder, só
        // que sem os jogos novos. Sem este aviso parecia que o Ludus é que
        // não os encontrava.
        if(src.stale && src.lastEntry){
          var parada = document.createElement('div');
          parada.className = 'src-stale';
          parada.textContent = 'Sem entradas novas desde ' + dataLegivel(src.lastEntry) + ' — os jogos mais recentes não aparecem';
          body.appendChild(parada);
        } else if(src.lastEntry){
          // Em dia também se diz: é a maneira de ver, fonte a fonte, que o
          // Ludus a foi buscar e até quando ela vai.
          var emDia = document.createElement('div');
          emDia.className = 'src-fresh';
          emDia.textContent = 'Última entrada: ' + dataLegivel(src.lastEntry);
          body.appendChild(emDia);
        }

        // contagem
        var cnt = document.createElement('div');
        cnt.className = 'src-count';
        // Sem contagem ainda, uma fonte ligada está a descarregar: diz-se,
        // em vez de ficar em branco (ou «0 jogos», que parecia avaria).
        cnt.textContent = src.count ? src.count.toLocaleString((window.LudusI18n?.locale||'en-GB')) + ' jogos'
                        : (src.active ? 'A carregar…' : '');

        // apagar
        var del = document.createElement('button');
        del.className = 'src-del';
        del.setAttribute('aria-label', 'Delete ' + (src.name || 'source'));
        del.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>';
        del.addEventListener('click', function(ev){ ev.stopPropagation(); deleteGameLibrarySource(idx); });

        card.appendChild(tog); card.appendChild(body); card.appendChild(cnt); card.appendChild(del);

        card.addEventListener('click', function(){
          pH();
          customCurrentIdx = idx;
          toggleGameLibrarySource(idx);   // clicar em qualquer parte da linha liga/desliga
        });
        customTrack.appendChild(card);
      });

      // tira-resumo: um quadrado por fonte (cheio = ligada)
      var tally = document.getElementById('src-tally');
      if(tally) tally.innerHTML = gameLibrarySources.map(function(s){ return '<i class="' + (s.active ? 'on' : '') + '"></i>'; }).join('');
      var aEl = document.getElementById('count-active');
      if(aEl) aEl.textContent = gameLibrarySources.filter(function(s){ return s.active; }).length;

      updateSelection();
    }

    function updateSelection(){
      var cards = customTrack.querySelectorAll('.src-card');
      cards.forEach(function(c, i){ c.classList.toggle('selected', i === customCurrentIdx); });
    }

    function toggleGameLibrarySource(idx){
      pS();
      var src = gameLibrarySources[idx]; if(!src) return;
      src.active = !src.active;
      saveGameLibrarySources(gameLibrarySources);
      customCurrentIdx = idx;
      renderCustomCards();
      showToast((src.name||'Source') + (src.active ? ' activada' : ' desactivada'));

      fetch('/api/sources/custom/set-active',{ method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({id:src.id, active:src.active}) }).catch(function(){});
    }

    function deleteGameLibrarySource(idx){
      var src = gameLibrarySources[idx]; if(!src) return;
      pS();
      gameLibrarySources.splice(idx, 1);
      saveGameLibrarySources(gameLibrarySources);
      if(customCurrentIdx >= gameLibrarySources.length) customCurrentIdx = gameLibrarySources.length - 1;
      renderCustomCards();
      showToast((src.name||'Source') + ' removida');
      fetch('/api/sources/custom/remove',{ method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({id:src.id}) }).catch(function(){});
    }

    function esperarPelaContagem(id, nome, tentativa){
      if(tentativa > 20) { showToast(nome + ': a lista não respondeu. Verifica o endereço.'); return; }
      setTimeout(function(){
        fetch('/api/sources/custom').then(function(r){ return r.json(); }).then(function(lista){
          var s = Array.isArray(lista) && lista.find(function(x){ return x.id === id; });
          if(!s) return;
          var local = gameLibrarySources.find(function(x){ return x.id === id; });
          if(local){ local.count = s.count || 0; local.lastEntry = s.lastEntry || ''; local.stale = !!s.stale; }
          saveGameLibrarySources(gameLibrarySources);
          renderCustomCards();
          if(s.count) showToast(nome + ': ' + s.count.toLocaleString((window.LudusI18n?.locale||'en-GB')) + ' jogos');
          else esperarPelaContagem(id, nome, tentativa + 1);
        }).catch(function(){ esperarPelaContagem(id, nome, tentativa + 1); });
      }, tentativa < 5 ? 1500 : 3000);
    }

    function addCustomSource(){
      var input = document.getElementById('custom-url-input');
      var url   = (input.value||'').trim();
      if(!url){ showToast('Introduz um URL'); return; }
      if(!url.startsWith('http')){ showToast('Invalid URL'); return; }
      if(!url.includes('.json')){ showToast('URL deve terminar em .json'); return; }

      var cleanUrl = url.split('?')[0];
      if(gameLibrarySources.some(function(s){ return s.url===cleanUrl || s.url===url; })){ showToast('Source already added'); return; }

      var rawName = cleanUrl.split('/').pop().replace('.json','').replace(/[-_]/g,' ');
      var name = rawName.charAt(0).toUpperCase() + rawName.slice(1);
      pS(); input.value = '';
      showToast('Loading ' + name + '…');

      fetch('/api/sources/custom/add', {
        method:  'POST',
        headers: {'Content-Type': 'application/json'},
        body:    JSON.stringify({ url: cleanUrl, name: name })
      })
        .then(function(r){ return r.json(); })
        .then(function(resp){
          if(resp && resp.source && resp.source.id){
            var realId    = resp.source.id;
            var realName  = resp.source.name  || name;
            var realCount = resp.source.count || 0;

            var existing = gameLibrarySources.find(function(s){ return s.url === cleanUrl || s.id === realId; });
            if(!existing){
              gameLibrarySources.push({ id: realId, name: realName, url: cleanUrl, active: true, count: realCount });
            } else {
              existing.id     = realId;
              existing.name   = realName;
              existing.count  = realCount;
              existing.active = true;
            }
            saveGameLibrarySources(gameLibrarySources);
            customCurrentIdx = gameLibrarySources.findIndex(function(s){ return s.id === realId; });
            renderCustomCards();
            // A lista descarrega-se depois de a resposta chegar (uma fonte grande
            // leva uns segundos), por isso o número ainda é zero aqui. Pergunta-
            // se outra vez até ele aparecer, e só então se anuncia.
            showToast(realName + ' acrescentada — a carregar a lista…');
            esperarPelaContagem(realId, realName, 0);
          } else {

            var msg = (resp && resp.error) ? resp.error : 'Invalid JSON or unreachable URL';
            showToast('Error: ' + msg);
          }
        })
        .catch(function(){ showToast('Could not reach the backend. Check that it is running.'); });
    }

    function customNav(dir){
      if(!gameLibrarySources.length) return;
      pH();
      if(dir < 0) customCurrentIdx = Math.max(0, customCurrentIdx - 1);
      else        customCurrentIdx = Math.min(gameLibrarySources.length - 1, customCurrentIdx + 1);
      updateSelection();
      var row = customTrack.querySelectorAll('.src-card')[customCurrentIdx];
      if(row && row.scrollIntoView) row.scrollIntoView({block:'nearest'});
    }

    document.getElementById('custom-add-btn').addEventListener('click', addCustomSource);
    document.getElementById('custom-url-input').addEventListener('keydown', function(e){ if(e.key==='Enter') addCustomSource(); });

    document.addEventListener('keydown', function(e){
      var inInput = document.activeElement && document.activeElement.id === 'custom-url-input';
      if(inInput){
        if(e.key === 'Escape'){ document.activeElement.blur(); document.getElementById('custom-url-input').value=''; }
        return;
      }
      if(e.key==='ArrowUp')   { e.preventDefault(); customNav(-1); }
      if(e.key==='ArrowDown') { e.preventDefault(); customNav(+1); }
      if((e.key===' '||e.key==='Enter') && customCurrentIdx>=0){ e.preventDefault(); toggleGameLibrarySource(customCurrentIdx); }
      // Só o Delete, e uma fonte por cada vez que se carrega. O Backspace
      // também apagava, e é a tecla de "voltar atrás": como a selecção passa
      // logo para a fonte seguinte, umas quantas carregadelas (ou a tecla
      // presa) apagavam a lista inteira sem aviso. Foi assim que uma
      // instalação ficou só com a Xatab e sem a FitGirl nem a SteamRIP.
      if(e.key==='Delete' && !e.repeat && customCurrentIdx>=0){ e.preventDefault(); deleteGameLibrarySource(customCurrentIdx); }
      // Volta à página de onde se veio (js/voltar.js); o menu só se não houver.
      if(e.key==='Escape') {
        e.preventDefault();
        if(!(window.LudusVoltar && window.LudusVoltar.voltar())) go('/menu');
      }
    });

    renderCustomCards();

  })();
