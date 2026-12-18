// Correções dos jogos instalados: uma única ação para aplicar o fix.

// ---- inicio das regras do ecra de servidores ----
// Puras: o tests/test_servidores_ecra.py corre-as em node, sem DOM.

var ROTULOS_DA_FASE = {
  'a verificar': 'A verificar…',
  'por instalar': 'Sem correção',
  'a instalar': 'A aplicar na pasta…',
  'instalado': 'Correção ativa',
  'a correr': 'Jogo em execução',
  'parado': 'Correção ativa',
  'a parar': 'A restaurar…',
  'erro': 'Erro'
};

function rotuloDaFase(fase){
  return ROTULOS_DA_FASE[fase] || 'Stopped';
}

// A classe de cor: verde a correr, ambar enquanto faz alguma coisa.
function classeDaFase(fase){
  if (fase === 'a correr') return 'a-correr';
  if (fase === 'a instalar' || fase === 'a arrancar' || fase === 'a parar') return 'ocupado';
  return '';
}

// O botão aplica o fix; não inicia nem gere servidores.
function botaoPrincipal(s){
  if (!s) return { texto: '', accao: '', desligado: true };
  if (s.instalado === false) return { texto: 'Adicionar fix', accao: '', desligado: true };
  if (s.fase === 'a instalar') return { texto: 'A aplicar na pasta…', accao: '', desligado: true };
  return { texto: 'Adicionar fix', accao: 'instalar', desligado: false };
}

function tamanhoGb(gb){
  var n = Number(gb) || 0;
  return n < 1 ? Math.round(n * 1024) + ' MB' : n.toFixed(1).replace(/\.0$/, '') + ' GB';
}

// Os enderecos para partilhar, ja com a porta do jogo. Um endereco sem porta
// e meio endereco: o Valheim, por exemplo, nao encontra o servidor sem ela.
function enderecosParaPartilhar(enderecos, portas){
  var porta = null;
  (portas || []).forEach(function(p){ if (porta === null && p && p[0]) porta = p[0]; });
  return (enderecos || []).map(function(e){
    return {
      rede: e.rede,
      texto: porta ? e.ip + ':' + porta : e.ip,
      destaque: e.rede !== 'Local network' && e.rede !== 'Internet'
    };
  });
}

// "UDP 2456, 2457 · TCP 8888": as portas agrupadas por protocolo, que e como
// o router as pede.
function textoDasPortas(portas){
  var por = {};
  var ordem = [];
  (portas || []).forEach(function(p){
    var proto = p[1];
    if (!por[proto]) { por[proto] = []; ordem.push(proto); }
    if (por[proto].indexOf(p[0]) < 0) por[proto].push(p[0]);
  });
  return ordem.map(function(proto){ return proto + ' ' + por[proto].join(', '); }).join(' · ');
}

// Ha quanto tempo esta ligado.
function tempoLigado(inicio, agora){
  var s = Math.max(0, Math.floor((agora - inicio)));
  if (!inicio || isNaN(s)) return '';
  var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
  if (h > 0) return 'up ' + h + ' h ' + m + ' min';
  if (m > 0) return 'up ' + m + ' min';
  return 'up less than a minute';
}
// ---- fim das regras do ecra de servidores ----


(function(){
  var catalogo = [], pagina = 0, pesquisa = '';
  var dados = null;          // a ultima resposta da /api/servidores
  var escolhido = null;      // id do servidor aberto no painel
  var temporizador = null;

  function el(id){ return document.getElementById(id); }

  function pedir(url, corpo){
    var opcoes = corpo === undefined ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo || {})
    };
    return fetch(url, opcoes).then(function(r){
      return r.json().catch(function(){ return { ok: false, error: 'HTTP ' + r.status }; });
    });
  }

  var porId = new Map(), locais = new Map(), sequencia = 0;
  function servidor(id){ return porId.get(id); }

  // A capa vem da Steam, e so ha capa com o numero do jogo na Steam. Sem ele,
  // ou se a imagem falhar, a capa fica transparente e ve-se a inicial que esta
  // por baixo -- em vez do icone de imagem partida.
  var capasPendentes = new WeakMap();
  var observarCapas = typeof IntersectionObserver === 'function' ? new IntersectionObserver(function(entries){
    entries.forEach(function(entry){
      if (!entry.isIntersecting) return;
      observarCapas.unobserve(entry.target);
      var carregar = capasPendentes.get(entry.target);
      capasPendentes.delete(entry.target);
      if (carregar) carregar();
    });
  }, {rootMargin:'180px'}) : null;

  function capa(img, s){
    var appid = String(s.jogo || '');
    img.classList.remove('carregada');
    img.removeAttribute('src');
    if (!window.LudusImg || !/^\d+$/.test(appid)) return;
    var token = {}; img._capaToken = token;
    img.decoding = 'async';
    img.onload = function(){ img.classList.add('carregada'); };
    img.onerror = function(){ img.classList.remove('carregada'); };
    function carregar(){
      window.LudusImg.apply(img, appid, {
        shape:'header',name:s.nome,
        isCurrent:function(){return img.isConnected && img._capaToken === token;}
      }).catch(function(){});
    }
    if (observarCapas) { capasPendentes.set(img,carregar);observarCapas.observe(img); }
    else Promise.resolve().then(carregar);
  }

  function inicial(nome){
    return String(nome || '?').trim().charAt(0).toUpperCase();
  }

  // ── A lista ──────────────────────────────────────────────────────────────

  function desenharLista(){
    var lista = el('lista');
    var paginas = Math.max(1, Math.ceil(total / 48));
    var visiveis = catalogo;
    el('srv-contagem').textContent = total + ' jogos · Página ' + (pagina + 1) + ' de ' + paginas;
    el('srv-anterior').disabled = pagina === 0;
    el('srv-seguinte').disabled = pagina >= paginas - 1;
    var cartoes = lista.querySelectorAll('.srv-cartao');
    var chave = visiveis.map(function(s){return s.id;}).join('|');
    // Os cartoes fazem-se uma vez e depois so se actualiza o estado. Refaze-los
    // a cada dois segundos piscava as capas.
    if (lista.dataset.chave !== chave) {
      lista.dataset.chave = chave;
      if (observarCapas) lista.querySelectorAll('img').forEach(function(img){ observarCapas.unobserve(img);capasPendentes.delete(img); });
      lista.textContent = '';
      visiveis.forEach(function(s){
        var b = document.createElement('article');
        b.className = 'srv-cartao';
        b.dataset.id = s.id;
        var miniatura = document.createElement('span');
        miniatura.className = 'srv-miniatura';
        var letra = document.createElement('span');
        letra.className = 'srv-inicial';
        letra.textContent = inicial(s.nome);
        var img = document.createElement('img');
        img.className = 'srv-capa';
        img.alt = '';
        img.loading = 'lazy';
        capa(img, s);
        miniatura.appendChild(letra);
        miniatura.appendChild(img);
        var texto = document.createElement('span');
        texto.className = 'srv-cartao-texto';
        var nome = document.createElement('span');
        nome.className = 'srv-cartao-nome';
        nome.textContent = s.nome;
        var estado = document.createElement('span');
        estado.className = 'srv-estado';
        texto.appendChild(nome);
        texto.appendChild(estado);
        b.appendChild(miniatura);
        b.appendChild(texto);
        var abrir = document.createElement('button'); abrir.type = 'button'; abrir.className = 'srv-ver';
        abrir.textContent = 'Ver detalhes'; abrir.setAttribute('aria-label', 'Ver detalhes de ' + s.nome);
        abrir.onclick = function(){ escolher(s.id); el('painel').scrollIntoView({behavior:'smooth',block:'start'}); };
        var fix = document.createElement('button'); fix.type = 'button'; fix.className = 'sl-btn primary srv-fix';
        fix.onclick = function(){ if (!servidor(s.id).instalado) return; escolher(s.id); el('painel').scrollIntoView({behavior:'smooth',block:'start'}); accao('instalar'); };
        b.append(abrir,fix);
        lista.appendChild(b);
      });
      cartoes = lista.querySelectorAll('.srv-cartao');
    }
    [].forEach.call(cartoes, function(b){
      var s = servidor(b.dataset.id);
      if (!s) return;
      var estado = b.querySelector('.srv-estado');
      estado.textContent = !dados ? 'A verificar…' : s.instalado ? rotuloDaFase(s.fase) : 'Não instalado';
      var fix = b.querySelector('.srv-fix');
      fix.textContent = 'Adicionar fix';
      fix.disabled = aAplicar || !s.instalado || s.fase === 'a instalar';
      fix.title = s.instalado ? 'Aplicar correção neste jogo' : 'Instala este jogo para adicionar uma correção';
      estado.className = 'srv-estado ' + classeDaFase(s.fase);
      b.classList.toggle('escolhido', s.id === escolhido);
    });
  }

  // ── O painel ─────────────────────────────────────────────────────────────

  function escolher(id){
    escolhido = id;
    try { localStorage.setItem('ludus_servidor_escolhido', id); } catch (e) {}
    desenharLista();
    desenharPainel();
  }

  function desenharPainel(){
    var s = servidor(escolhido);
    el('painel').hidden = !s;
    if (!s) return;

    if (el('p-nome').textContent !== s.nome) {
      el('p-nome').textContent = s.nome;
      el('p-inicial').textContent = inicial(s.nome);
      capa(el('p-capa'), s);
    }
    el('p-fase').textContent = !dados ? 'A verificar…' : !s.instalado ? 'Não instalado' : rotuloDaFase(s.fase) +
      (s.fase === 'a correr' && s.inicio ? ' · ' + tempoLigado(s.inicio, Date.now() / 1000) : '');
    el('p-fase').className = 'srv-fase ' + classeDaFase(s.fase);
    // «~0 MB» nao diz nada a ninguem: sem download, a linha nao aparece.
    el('p-tamanho').hidden = !(Number(s.tamanho_gb) > 0);
    el('p-tamanho').textContent = 'Server download ~' + tamanhoGb(s.tamanho_gb);

    var bt = botaoPrincipal(s);
    var principal = el('bt-principal');
    principal.textContent = aAplicar ? 'A procurar e aplicar fix…' : bt.texto;
    principal.disabled = bt.desligado || aAplicar;
    principal.dataset.accao = bt.accao;
    principal.classList.toggle('danger', bt.accao === 'parar');
    principal.classList.toggle('primary', bt.accao !== 'parar');
    var aInstalar = s.fase === 'a instalar';
    el('progresso').hidden = !aInstalar;
    if (aInstalar) {
      var barra = el('progresso-cheio').parentNode;
      var temNumero = typeof s.progresso === 'number';
      barra.classList.toggle('indefinida', !temNumero);
      el('progresso-cheio').style.width = temNumero ? Math.max(2, s.progresso) + '%' : '';
      el('progresso-texto').textContent = s.mensagem || 'Working…';
    }
    var erroFix = errosFix[s.id] || s.erro || '';
    el('p-erro').hidden = !erroFix;
    el('p-erro').textContent = erroFix;

  }

  var aAplicar = false;
  var errosFix = {};
  function accao(nome){
    var id = escolhido;
    if (aAplicar || nome !== 'instalar' || !servidor(id) || !servidor(id).instalado) return;
    aAplicar = true;
    delete errosFix[id];
    el('bt-principal').disabled = true;
    el('bt-principal').textContent = 'A procurar e aplicar fix…';
    desenharLista();
    el('p-erro').hidden = true;
    pedir('/api/servidores/' + encodeURIComponent(id) + '/instalar', {}).then(function(res){
      errosFix[id] = res.ok ? '' : (res.error || 'Não foi possível adicionar o fix.');
      return actualizar().then(function(){
        if (escolhido !== id) return;
        el('p-erro').hidden = !!res.ok;
        el('p-erro').textContent = res.error || 'Não foi possível adicionar o fix.';
        if (res.ok) el('p-fase').textContent = 'Correção adicionada';
      });
    }).catch(function(){
      errosFix[id] = 'Não foi possível adicionar o fix. Tenta novamente.';
      if (escolhido !== id) return;
      el('p-erro').hidden = false;
      el('p-erro').textContent = 'Não foi possível adicionar o fix. Tenta novamente.';
    }).finally(function(){
      aAplicar = false;
      desenharLista();
      var s = servidor(escolhido);
      el('bt-principal').disabled = !s || !s.instalado || s.fase === 'a instalar';
      el('bt-principal').textContent = 'Adicionar fix';
    });
  }

  el('bt-principal').addEventListener('click', function(){ accao('instalar'); });

  // ── Actualizar ───────────────────────────────────────────────────────────

  function actualizar(){
    var turno = ++sequencia;
    return pedir('/api/servidores?vista=correcoes').then(function(r){
      if (turno !== sequencia) return;
      if (!r || !r.ok) throw Error('Não foi possível verificar as instalações.');
      var novos = new Map(r.servidores.map(function(s){ return [String(s.id),s.fase]; }));
      var mudou = !dados;
      new Set([...locais.keys(),...novos.keys()]).forEach(function(id){
        var s = servidor(id);
        if (!s || locais.get(id) === novos.get(id)) return;
        s.instalado = novos.has(id);
        s.fase = novos.get(id) || 'por instalar';
        mudou = true;
      });
      locais = novos;
      dados = r;
      if (mudou) { desenharLista(); desenharPainel(); }
    });
  }

  var total = 0, pedidoPagina = 0, esperaPesquisa;
  async function carregarPagina(numero){
    var turno = ++pedidoPagina;
    try{
      var r = await pedir('/api/games/correcoes?page=' + numero + '&q=' + encodeURIComponent(pesquisa));
      if(turno !== pedidoPagina) return;
      if(!Array.isArray(r.games)) throw Error('Catálogo indisponível');
      pagina = r.page;
      total = r.total;
      porId.clear();
      catalogo = r.games.map(function(g){
        var id = String(g.id);
        var s = {id:id,jogo:id,nome:g.name || id,instalado:locais.has(id),fase:locais.get(id) || 'por instalar'};
        porId.set(id,s);
        return s;
      });
      if(!porId.has(escolhido)) escolhido = null;
      desenharLista();
      desenharPainel();
    }catch(e){
      if(turno === pedidoPagina) el('srv-contagem').textContent='Não foi possível carregar os jogos. Tenta novamente.';
    }
  }

  function ciclo(){
    clearTimeout(temporizador);
    // Mais depressa enquanto alguma coisa esta a acontecer.
    var ocupado = dados && dados.servidores.some(function(s){ return s.fase === 'a verificar' || classeDaFase(s.fase) !== ''; });
    temporizador = setTimeout(function(){
      if (document.hidden) { ciclo(); return; }
      actualizar().then(ciclo, ciclo);
    }, ocupado ? 1500 : 20000);
  }

  el('srv-pesquisa').maxLength = 120;
  el('srv-pesquisa').addEventListener('input',function(){
    pesquisa=this.value.trim();
    ++pedidoPagina;
    clearTimeout(esperaPesquisa);
    esperaPesquisa=setTimeout(function(){carregarPagina(0);},150);
  });
  el('srv-anterior').onclick=function(){carregarPagina(pagina-1);};
  el('srv-seguinte').onclick=function(){carregarPagina(pagina+1);};
  carregarPagina(0);
  actualizar().then(ciclo,function(){
    el('srv-contagem').textContent='Falha ao verificar instalações. A tentar novamente…';
    ciclo();
  });
})();
