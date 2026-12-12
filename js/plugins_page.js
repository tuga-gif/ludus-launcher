// A página dos plugins: instalar, ligar, abrir e apagar, mais a aba de
// desenvolvimento. A comunicação com o plugin aberto está em plugins_ponte.js.

(function(){
  'use strict';

  var plugins = [];
  var aberto = null;            // { plugin, ligacao }
  var aConfirmar = null;

  function el(id){ return document.getElementById(id); }

  function dizer(texto, mau){
    var a = el('aviso');
    a.textContent = texto || '';
    a.hidden = !texto;
    a.classList.toggle('mau', !!mau);
  }

  function api(metodo, url, corpo){
    var opcoes = { method: metodo, headers: {} };
    if (corpo !== undefined) {
      opcoes.headers['Content-Type'] = 'application/json';
      opcoes.body = JSON.stringify(corpo);
    }
    return fetch(url, opcoes).then(function(r){
      return r.json().catch(function(){ return {}; }).then(function(d){
        if (!r.ok || d.ok === false) throw new Error(d.error || ('Error ' + r.status));
        return d;
      });
    });
  }

  function rotaDoPlugin(id, resto){
    return '/api/plugins/' + encodeURIComponent(id) + '/' + resto;
  }

  // ── registo da aba de dev ───────────────────────────────────────────
  function registar(pluginId, texto, mau){
    var lista = el('registo');
    var linha = document.createElement('li');
    linha.textContent = new Date().toLocaleTimeString() + '  ' + pluginId + '  ' + texto;
    if (mau) linha.className = 'mau';
    lista.appendChild(linha);
    while (lista.children.length > 200) lista.removeChild(lista.firstChild);
    lista.scrollTop = lista.scrollHeight;
  }

  // ── confirmação ──────────────────────────────────────────────────────
  function confirmar(titulo, texto, itens, botao, perigo){
    el('conf-titulo').textContent = titulo;
    el('conf-texto').textContent = texto;
    var lista = el('conf-lista');
    lista.textContent = '';
    (itens || []).forEach(function(i){
      var li = document.createElement('li');
      li.textContent = i;
      lista.appendChild(li);
    });
    var sim = el('conf-sim');
    sim.textContent = botao;
    sim.className = 'sl-btn ' + (perigo ? 'danger' : 'primary');
    el('confirmar').hidden = false;
    sim.focus();
    return new Promise(function(resolver){ aConfirmar = resolver; });
  }

  function fecharConfirmacao(resposta){
    el('confirmar').hidden = true;
    if (aConfirmar) { var r = aConfirmar; aConfirmar = null; r(resposta); }
  }

  // ── lista ────────────────────────────────────────────────────────────
  function botao(texto, classe, acao){
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'sl-btn' + (classe ? ' ' + classe : '');
    b.textContent = texto;
    b.addEventListener('click', acao);
    return b;
  }

  function etiquetas(classe, rotulo, textos){
    var ul = document.createElement('ul');
    ul.className = classe;
    ul.setAttribute('aria-label', rotulo);
    textos.forEach(function(t){
      var li = document.createElement('li');
      li.textContent = t;
      ul.appendChild(li);
    });
    return ul;
  }

  function cartao(p){
    var c = document.createElement('article');
    c.className = 'plugin' + (p.active ? ' ligado' : ' desligado')
      + (p.errors.length ? ' com-erros' : '');

    var marca = document.createElement('div');
    marca.className = 'plugin-marca';
    marca.setAttribute('aria-hidden', 'true');
    marca.textContent = String(p.name || p.id || '?').trim().charAt(0) || '?';
    c.appendChild(marca);

    var info = document.createElement('div');
    info.className = 'plugin-info';
    var topo = document.createElement('div');
    topo.className = 'plugin-topo';
    var nome = document.createElement('span');
    nome.className = 'plugin-nome';
    nome.textContent = p.name;
    topo.appendChild(nome);
    if (p.version) {
      var v = document.createElement('span');
      v.className = 'plugin-versao';
      v.textContent = 'v' + p.version;
      topo.appendChild(v);
    }
    var estado = document.createElement('span');
    estado.className = 'plugin-estado' + (p.active ? ' ligado' : '');
    estado.textContent = p.active ? 'On' : 'Off';
    topo.appendChild(estado);
    info.appendChild(topo);
    if (p.author) {
      var a = document.createElement('span');
      a.className = 'plugin-autor';
      a.textContent = 'by ' + p.author;
      info.appendChild(a);
    }
    c.appendChild(info);

    var accoes = document.createElement('div');
    accoes.className = 'plugin-accoes';
    if (p.active && p.url) accoes.appendChild(botao('Open', 'primary', function(){ abrir(p); }));
    if (!p.errors.length) {
      accoes.appendChild(botao(p.active ? 'Turn off' : 'Turn on', '', function(){ alternar(p); }));
    }
    if (p.dev) accoes.appendChild(botao('Reload', '', function(){ recarregar(p.id); }));
    accoes.appendChild(botao('Remove', 'danger', function(){ remover(p); }));
    c.appendChild(accoes);

    if (p.description) {
      var d = document.createElement('p');
      d.className = 'plugin-desc';
      d.textContent = p.description;
      c.appendChild(d);
    }
    if (p.permissions.length) {
      c.appendChild(etiquetas('plugin-perms', 'Permissions',
        p.permissions.map(function(x){ return x.label; })));
    }
    if (p.panels.length) {
      c.appendChild(etiquetas('plugin-perms paineis', 'Panels',
        p.panels.map(function(x){ return 'Panel in ' + x.label; })));
    }
    if (p.network.length) {
      c.appendChild(etiquetas('plugin-perms sites', 'Internet sites',
        p.network.map(function(s){ return 'Connects to ' + s; })));
    }
    if (p.dev && p.path) {
      var caminho = document.createElement('div');
      caminho.className = 'plugin-caminho';
      caminho.textContent = p.path;
      c.appendChild(caminho);
    }
    if (p.errors.length) c.appendChild(etiquetas('plugin-erros', 'Errors', p.errors));
    return c;
  }

  function desenhar(){
    var normais = plugins.filter(function(p){ return !p.dev; });
    var dev = plugins.filter(function(p){ return p.dev; });
    [['lista', 'vazio', normais], ['lista-dev', 'vazio-dev', dev]].forEach(function(par){
      var alvo = el(par[0]);
      alvo.textContent = '';
      par[2].forEach(function(p){ alvo.appendChild(cartao(p)); });
      el(par[1]).hidden = par[2].length > 0;
    });
    el('conta-instalados').textContent = normais.length ? String(normais.length) : '';
    el('conta-dev').textContent = dev.length ? String(dev.length) : '';
    dev.forEach(function(p){
      if (!p.active) return;
      api('GET', rotaDoPlugin(p.id, 'estilo')).then(function(d){
        if (d.error) registar(p.id, 'style.css refused: ' + d.error, true);
      }).catch(function(){});
    });
  }

  function carregar(){
    return api('GET', '/api/plugins').then(function(d){
      plugins = (d.plugins || []).map(function(p){
        p.permissions = p.permissions || [];
        p.panels = p.panels || [];
        p.network = p.network || [];
        p.errors = p.errors || [];
        return p;
      });
      desenhar();
      if (aberto) {
        var atual = plugins.filter(function(p){ return p.id === aberto.plugin.id; })[0];
        if (!atual || !atual.active) fechar();
        else { aberto.plugin = atual; aberto.ligacao.atualizar(atual); }
      }
    }).catch(function(e){ dizer('Could not load the plugins: ' + e.message, true); });
  }

  // ── ações ────────────────────────────────────────────────────────────
  function alternar(p){
    var ligar = !p.active;
    var itens = p.permissions.filter(function(x){ return x.id !== 'network'; })
      .map(function(x){ return x.label; })
      .concat(p.panels.map(function(x){ return 'Show a panel in ' + x.label; }))
      .concat(p.network.map(function(s){ return 'Connect to ' + s; }));
    var texto = 'This plugin will be able to:';
    var leJogos = p.permissions.some(function(x){ return x.id === 'library:read' || x.id === 'playing:read'; });
    if (p.network.length && leJogos) {
      texto = 'This plugin can see your games and connect to the internet, so it can send '
        + 'what it sees to ' + p.network.join(', ') + '. Only turn it on if you trust them. It will be able to:';
    }
    var pedir = ligar && itens.length
      ? confirmar('Turn on ' + p.name + '?', texto, itens, 'Turn on')
      : Promise.resolve(true);
    pedir.then(function(sim){
      if (!sim) return;
      return api('POST', rotaDoPlugin(p.id, 'ativar'), { ativo: ligar }).then(function(){
        dizer(p.name + (ligar ? ' is on.' : ' is off.'));
        return carregar();
      });
    }).catch(function(e){ dizer(e.message, true); });
  }

  function remover(p){
    var texto = p.dev
      ? 'Ludus stops loading this folder. Your files are not touched.'
      : 'The plugin and the data it saved are deleted from this PC. You can install it again at any time.';
    confirmar('Remove ' + p.name + '?', texto, [], 'Remove', true).then(function(sim){
      if (!sim) return;
      if (aberto && aberto.plugin.id === p.id) fechar();
      return api('POST', rotaDoPlugin(p.id, 'remover')).then(function(){
        dizer(p.name + ' was removed.');
        return carregar();
      });
    }).catch(function(e){ dizer(e.message, true); });
  }

  function recarregar(id){
    carregar().then(function(){
      if (aberto && aberto.plugin.id === id) abrir(aberto.plugin);
      registar(id, 'reloaded');
    });
  }

  function instalar(ev){
    ev.preventDefault();
    var url = el('url-instalar').value.trim();
    var b = el('botao-instalar');
    b.disabled = true;
    dizer('Downloading...');
    api('POST', '/api/plugins/instalar', { url: url }).then(function(r){
      el('url-instalar').value = '';
      var msg = r.name + (r.updated ? ' was updated.' : ' was installed. Turn it on to use it.');
      if (r.disabled) msg += ' It asks for new permissions, so it was turned off.';
      dizer(msg);
      return carregar();
    }).catch(function(e){ dizer(e.message, true); })
      .then(function(){ b.disabled = false; });
  }

  function carregarPasta(ev){
    ev.preventDefault();
    var caminho = el('pasta-dev').value.trim();
    api('POST', '/api/plugins/dev/carregar', { caminho: caminho }).then(function(r){
      var comErros = !!(r.errors && r.errors.length);
      registar(r.id, comErros ? 'loaded with errors' : 'loaded', comErros);
      dizer('Folder loaded. Turn the plugin on to open it.');
      return carregar();
    }).catch(function(e){ dizer(e.message, true); });
  }

  // ── o plugin aberto ──────────────────────────────────────────────────
  function abrir(p){
    fechar();
    var ligacao = window.LudusPonte.criarQuadro(p, p.url, {
      contexto: { page: 'plugins' },
      registar: registar
    });
    el('palco-quadro').appendChild(ligacao.quadro);
    el('palco-nome').textContent = p.name;
    el('palco').hidden = false;
    aberto = { plugin: p, ligacao: ligacao };
    registar(p.id, 'opened');
    el('palco').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function fechar(){
    if (!aberto) return;
    aberto.ligacao.desligar();
    aberto = null;
    el('palco').hidden = true;
  }

  // ── abas ─────────────────────────────────────────────────────────────
  function mostrarAba(qual){
    var dev = qual === 'dev';
    el('aba-instalados').setAttribute('aria-selected', String(!dev));
    el('aba-dev').setAttribute('aria-selected', String(dev));
    el('painel-instalados').hidden = dev;
    el('painel-dev').hidden = !dev;
    try { sessionStorage.setItem('ludus-plugins-aba', qual); } catch (_) {}
  }

  function iniciar(){
    el('aba-instalados').addEventListener('click', function(){ mostrarAba('instalados'); });
    el('aba-dev').addEventListener('click', function(){ mostrarAba('dev'); });
    el('form-instalar').addEventListener('submit', instalar);
    el('form-dev').addEventListener('submit', carregarPasta);
    el('palco-fechar').addEventListener('click', fechar);
    el('limpar-registo').addEventListener('click', function(){ el('registo').textContent = ''; });
    el('conf-sim').addEventListener('click', function(){ fecharConfirmacao(true); });
    el('conf-nao').addEventListener('click', function(){ fecharConfirmacao(false); });
    el('confirmar').addEventListener('click', function(e){ if (e.target === el('confirmar')) fecharConfirmacao(false); });
    document.addEventListener('keydown', function(e){
      if (e.key === 'Escape' && !el('confirmar').hidden) fecharConfirmacao(false);
    });
    var aba = 'instalados';
    try { aba = sessionStorage.getItem('ludus-plugins-aba') || aba; } catch (_) {}
    mostrarAba(aba === 'dev' ? 'dev' : 'instalados');
    carregar();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
