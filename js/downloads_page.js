(function(){
    'use strict';
    var listEl = document.getElementById('dl-list');
    var emptyEl = document.getElementById('empty');
    var subEl = document.getElementById('subtitle');
    var pollTimer = null, inFlight = false, pollFailed = false;
    var pending = new Set();
    var feedback = document.getElementById('dl-feedback');

    var ACTIVE = ['starting','downloading','metadata','connecting','extracting','queued'];

    function go(href){ window.location.href = href; }
    window.goInicio = function(){
      // A página de onde se veio (js/voltar.js); o referrer vem quase sempre
      // vazio, porque as páginas mandam `no-referrer`.
      if (window.LudusVoltar && window.LudusVoltar.voltar()) return;
      try {
        var ref = document.referrer;
        if(ref){
          var refPath = new URL(ref).pathname;
          if(refPath && refPath !== '/downloads' && refPath !== '/'){
            go(refPath);
            return;
          }
        }
      } catch(e){}
      go('/inicio');
    };

    var _coverFallbacks=[
      function(id){ return '/api/cover-search/'+id; },
      function(id){ return '/api/img?appid='+id+'&type=library_600x900'; },
      function(id){ return '/api/img?appid='+id+'&type=portrait'; },
      function(id){ return '/api/img?appid='+id+'&type=header'; },
      function(id){ return '/api/img?appid='+id+'&type=capsule_616x353'; }
    ];
    var _coverIdx={};
    var _coverCache={};
    var _coverCurrent={};

    function _coverInitial(id){
      if(_coverCache[id]) return _coverCache[id];
      if(_coverCurrent[id]) return _coverCurrent[id];
      var url = _coverFallbacks[0](id);
      _coverIdx[id]=0;
      _coverCurrent[id]=url;
      return url;
    }
    function _placeholder(id, name){
      var letter = name ? name[0].toUpperCase() : (id ? String(id).slice(-1) : '?');
      var colors=['#6e40c9','#3a86ff','#e63946','#f4a261','#2a9d8f','#e76f51','#457b9d','#8338ec'];
      var bg=colors[(parseInt(id)||0)%colors.length];
      var svg='<svg xmlns="http://www.w3.org/2000/svg" width="300" height="140" viewBox="0 0 300 140"><rect width="300" height="140" fill="#111"/><rect width="300" height="140" fill="'+bg+'" opacity="0.18"/><text x="150" y="78" font-family="system-ui,sans-serif" font-size="56" font-weight="700" fill="'+bg+'" opacity="0.9" text-anchor="middle" dominant-baseline="middle">'+letter+'</text></svg>';
      return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
    }
    window.coverOk = function(img){
      var id=img.getAttribute('data-sid'); if(!id) return;
      if(img.src && img.src.indexOf('data:image')!==0){ _coverCache[id]=img.src; _coverCurrent[id]=img.src; }
    };
    window.coverErr = function(img){
      var id=img.getAttribute('data-sid'); if(!id){ img.onerror=null; return; }
      var i=(_coverIdx[id]===undefined?-1:_coverIdx[id])+1;
      _coverIdx[id]=i;
      if(i<_coverFallbacks.length){ var u=_coverFallbacks[i](id); _coverCurrent[id]=u; img.src=u; }
      else { img.onerror=null; var u2=_placeholder(id, img.getAttribute('data-name')); _coverCurrent[id]=u2; img.src=u2; }
    };

    // ---- inicio das regras do cartao de download ----
    // Puras: decidem o que o cartao diz. E o que o
    // tests/test_downloads_fase_do_torrent.py corre no node.

    // Um magnet comeca sem metadados. Durante esse tempo o aria2 ainda nao
    // sabe o nome dos ficheiros nem o tamanho: nao ha bytes, nem velocidade,
    // nem percentagem que signifique alguma coisa. Sao 30 segundos num
    // torrent saudavel e minutos num jogo grande com poucas sementes.
    //
    // O `status` que vem do servidor continua a ser "downloading" essas
    // vezes todas -- quem sabe a diferenca e o `torrentPhase`. Olhar so para
    // o status era escrever "A transferir" a 0%, sem velocidade, parado: a
    // app afirmava estar a fazer aquilo que nao estava a fazer, e quem
    // olhava concluia, com razao, que nada acontecia.
    function faseDoTorrente(d){
      var f = String(d.torrentPhase||'').toLowerCase();
      if(f==='a-medir-o-enxame' || f==='metadata' || f==='connecting') return f;
      return '';
    }

    function statusInfo(d){
      var s = (d.status||'').toLowerCase();
      if(s==='downloaded' || s==='completed' || s==='done') return {label:'Done', cls:'done'};
      if(s==='paused') return {label:'Pausado', cls:'paused'};
      if(s==='error' || s==='cancelled') return {label: s==='cancelled'?'Cancelado':'Error', cls:'error'};
      if(s==='extracting') return {label:'A extrair', cls:''};
      if(s==='queued') return {label:'Em fila', cls:''};
      var fase = faseDoTorrente(d);
      if(fase==='a-medir-o-enxame') return {label:'A medir o enxame', cls:''};
      if(fase==='metadata')         return {label:'À procura de seeders', cls:''};
      if(fase==='connecting')       return {label:'A ligar aos seeders', cls:''};
      if(s==='starting' || s==='connecting' || s==='metadata') return {label:'A iniciar', cls:''};
      return {label:'A transferir', cls:''};
    }

    // O Batedor mede o enxame ao terceiro segundo -- quantas sementes e
    // quantos pares os trackers dizem ter -- e guarda-o em `enxame`. Esconder
    // esses numeros era esconder a unica prova de que vale a pena esperar.
    function detalheDaEspera(d){
      if(!faseDoTorrente(d)) return '';
      var e = d.enxame || {};
      var partes = [];
      if(typeof e.sementes === 'number') partes.push(e.sementes + ' sementes');
      if(typeof e.pares === 'number')    partes.push(e.pares + ' pares');
      var ligacoes = Number(d.connections||0);
      if(!partes.length && ligacoes) partes.push(ligacoes + ' ligações');
      if(!partes.length) return 'ainda sem resposta dos trackers';
      return partes.join(' · ');
    }

    function pct(d){
      var s = (d.status||'').toLowerCase();
      if(s==='extracting' && typeof d.extractProgress==='number') return Math.max(0,Math.min(100,d.extractProgress));
      // A percentagem da espera e a do download dos *metadados*, que o aria2
      // conta como trabalho seu: chega aos 100% quando eles chegam e e
      // seguido por outro, o do jogo, que comeca do zero. A barra ia a 100 e
      // voltava a 0 sem nada ter sido transferido.
      if(faseDoTorrente(d)) return 0;
      return Math.max(0, Math.min(100, Number(d.percent)||0));
    }
    // ---- fim das regras do cartao de download ----

    function cardHTML(d){
      var si = statusInfo(d);
      var p = pct(d);
      var clickGame = d.steamId ? "openGame('"+d.steamId+"')" : "";
      var nameAttr = String(d.game||'').replace(/"/g,'&quot;');
      var coverImg = d.steamId
        ? '<img class="dl-cover" data-sid="'+d.steamId+'" data-name="'+nameAttr+'" src="'+_coverInitial(d.steamId)+'" alt="" onload="coverOk(this)" onerror="coverErr(this)" onclick="'+clickGame+'">'
        : '<div class="dl-cover"></div>';

      var meta = '';
      if(si.cls==='done'){ meta = '<span><b>Ready to install</b></span>'; }
      else if(si.cls==='error'){ meta = '<span><b>'+(d.output? String(d.output).slice(0,60) : 'Failed')+'</b></span>'; }
      else {
        var espera = detalheDaEspera(d);
        if(espera){ meta = '<span><b>'+espera+'</b></span>'; }
        else {
          meta = '<span><b>'+p.toFixed(0)+'%</b></span>';
          if(d.speed) meta += '<span>'+d.speed+'</span>';
          if(d.eta)   meta += '<span>ETA '+d.eta+'</span>';
        }
      }

      var acts = '';
      var s = (d.status||'').toLowerCase();
      if(si.cls==='done'){
        acts += '<button class="dl-btn play" title="Install / Open" onclick="launch(\''+d.id+'\')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"/></svg></button>';
        acts += '<button class="dl-btn open" title="Open folder" onclick="openFolder(\''+d.id+'\')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg></button>';
        acts += '<button class="dl-btn cancel" title="Remove from list" onclick="removeDl(\''+d.id+'\')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>';
      } else if(si.cls==='error'){
        acts += '<button class="dl-btn cancel" title="Remove from list" onclick="removeDl(\''+d.id+'\')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>';
      } else if(s==='paused'){
        acts += '<button class="dl-btn play" title="Retomar" onclick="resume(\''+d.id+'\')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"/></svg></button>';
        acts += '<button class="dl-btn cancel" title="Cancelar download" aria-label="Cancelar download" onclick="cancelDownload(\''+d.id+'\')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg><span>Cancelar</span></button>';
      } else {
        acts += '<button class="dl-btn" title="Pausar" onclick="pause(\''+d.id+'\')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg></button>';
        acts += '<button class="dl-btn cancel" title="Cancelar download" aria-label="Cancelar download" onclick="cancelDownload(\''+d.id+'\')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg><span>Cancelar</span></button>';
      }

      return ''+
        coverImg +
        '<div class="dl-main" '+(d.steamId?'onclick="'+clickGame+'"':'')+'>'+
          '<div class="dl-top"><span class="dl-name">'+(d.game||'Download')+'</span><span class="dl-status '+si.cls+'">'+si.label+'</span></div>'+
          '<div class="dl-bar"><div class="dl-bar-fill '+si.cls+'" style="width:'+p+'%"></div></div>'+
          '<div class="dl-meta">'+meta+'</div>'+
        '</div>'+
        '<div class="dl-actions">'+acts+'</div>';
    }

    function render(downloads){
      if(!downloads || !downloads.length){
        listEl.style.display='none';
        emptyEl.style.display='flex';
        subEl.textContent = 'No active downloads.';
        return;
      }
      listEl.style.display='flex';
      emptyEl.style.display='none';
      var active = downloads.filter(function(d){ return ACTIVE.indexOf((d.status||'').toLowerCase())!==-1; }).length;
      subEl.textContent = downloads.length + (downloads.length===1?' download':' downloads') + (active? ' · '+active+' running' : '');

      var existing = new Map();
      Array.from(listEl.children).forEach(function(card){ existing.set(card.dataset.downloadId, card); });
      downloads.forEach(function(d){
        var key = String(d.id);
        var card = existing.get(key);
        var html = cardHTML(d);
        if(!card){
          card = document.createElement('div');
          card.className = 'dl-card';
          card.dataset.downloadId = key;
          card.innerHTML = html;
          listEl.appendChild(card);
        } else if(card._html !== html){
          // Preservar a imagem enquanto chegam actualizações de progresso:
          // recriar o img a cada segundo interrompia capas ainda a carregar.
          var template = document.createElement('template');
          template.innerHTML = html;
          var cover = card.querySelector('.dl-cover');
          var nextCover = template.content.querySelector('.dl-cover');
          if(cover.getAttribute('data-sid') !== nextCover.getAttribute('data-sid')) cover.replaceWith(nextCover);
          ['.dl-main', '.dl-actions'].forEach(function(selector){
            card.querySelector(selector).replaceWith(template.content.querySelector(selector));
          });
        }
        card._html = html;
        existing.delete(key);
        card.querySelectorAll('button').forEach(function(b){ b.disabled = pending.has(key); });
      });
      existing.forEach(function(card){ card.remove(); });
    }

    window.openGame = function(id){ if(id) go('/details?id='+encodeURIComponent(id)); };

    function notify(message, error){
      feedback.textContent = message;
      feedback.classList.toggle('error', !!error);
      feedback.hidden = false;
    }
    async function downloadAction(id, action){
      id = String(id);
      if(pending.has(id)) return;
      pending.add(id);
      listEl.querySelectorAll('.dl-card').forEach(function(card){
        if(card.dataset.downloadId === id) card.querySelectorAll('button').forEach(function(b){ b.disabled = true; });
      });
      try {
        var response = await fetch('/api/download/'+encodeURIComponent(id)+'/'+action, {method:'POST'});
        var data = await response.json();
        if(!response.ok || data.error || data.ok === false) throw new Error(data.error || 'Não foi possível concluir a ação.');
        if(action === 'cancel' || action === 'remove'){
          listEl.querySelectorAll('.dl-card').forEach(function(card){
            if(card.dataset.downloadId === id) card.remove();
          });
          notify(action === 'cancel' ? 'Download cancelado.' : 'Download removido da lista.');
        }
      } catch(error){
        notify(error.message || 'Não foi possível contactar o servidor. Tenta novamente.', true);
      } finally {
        pending.delete(id);
        listEl.querySelectorAll('.dl-card').forEach(function(card){
          if(card.dataset.downloadId === id) card.querySelectorAll('button').forEach(function(b){ b.disabled = false; });
        });
        poll();
      }
    }
    window.pause = function(id){ return downloadAction(id, 'pause'); };
    window.resume = function(id){ return downloadAction(id, 'resume'); };
    window.cancelDownload = function(id){ return downloadAction(id, 'cancel'); };
    window.removeDl = function(id){ return downloadAction(id, 'remove'); };
    window.launch = function(id){ return downloadAction(id, 'launch'); };
    window.openFolder = function(id){ return downloadAction(id, 'open-folder'); };

    function hasActive(downloads){
      return downloads.some(function(d){ return ACTIVE.indexOf((d.status||'').toLowerCase())!==-1; });
    }

    async function poll(){
      if(inFlight) return;
      inFlight = true;
      var controller = new AbortController();
      var timeout = setTimeout(function(){ controller.abort(); }, 10000);
      try {
        var r = await fetch('/api/downloads', {signal:controller.signal});
        var data = await r.json();
        if(!r.ok || !data || !Array.isArray(data.downloads)) throw new Error('Não foi possível carregar os downloads. A tentar novamente…');
        var downloads = data.downloads;
        render(downloads);
        if(pollFailed){ feedback.hidden = true; pollFailed = false; }
        schedule(hasActive(downloads) ? 1000 : 2500);
      } catch(e){
        pollFailed = true;
        subEl.textContent = 'Não foi possível atualizar os downloads.';
        notify('Não foi possível carregar os downloads. A tentar novamente…', true);
        schedule(3000);
      } finally { clearTimeout(timeout); inFlight = false; }
    }

    function schedule(ms){
      if(pollTimer) clearTimeout(pollTimer);
      pollTimer = setTimeout(poll, ms);
    }

    // O `body.electron` e o que abre os 32px no topo (ver o
    // downloads_page.css); a barra em si vem do servidor.
    if(window.electronAPI){ document.body.classList.add('electron'); }

    poll();
  })();
