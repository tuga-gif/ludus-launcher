// A ponte entre o Ludus e os plugins abertos (na página Plugins ou num
// painel da Loja, do Modo TV, da Biblioteca ou da página de um jogo).
//
// Cada plugin corre num iframe com sandbox: origem opaca, sem rede, sem o
// token da API local. O único canal é o postMessage. Cada pedido é validado
// aqui, comparado com as permissões do manifest e só depois passado ao
// servidor, que volta a verificar tudo.

// ---- inicio das regras da ponte ----
// Puras: o tests/test_plugins.py corre-as sem DOM.

// Pedido do plugin -> permissão necessária (null = nenhuma).
var PEDIDOS_DE_PLUGIN = {
  'hello': null,
  'library.read': 'library:read',
  'playing.read': 'playing:read',
  'storage.get': 'storage',
  'storage.set': 'storage',
  'notify': 'notifications',
  'open': 'open-pages'
};

function permissaoNecessaria(tipo){
  return Object.prototype.hasOwnProperty.call(PEDIDOS_DE_PLUGIN, tipo)
    ? PEDIDOS_DE_PLUGIN[tipo] : undefined;
}

function pedidoDePluginValido(m){
  if (!m || typeof m !== 'object' || m.ludus !== 1) return false;
  if (typeof m.type !== 'string' || permissaoNecessaria(m.type) === undefined) return false;
  if (typeof m.id !== 'number' && typeof m.id !== 'string') return false;
  return String(m.id).length <= 40;
}

function pluginTemPermissao(plugin, permissao){
  if (permissao === null) return true;
  return !!plugin && (plugin.permissions || []).some(function(p){ return p.id === permissao; });
}

// Variáveis do tema que o plugin recebe para ficar com o aspeto da app.
var VARIAVEIS_DO_TEMA = ['--sl-accent', '--sl-accent-2', '--sl-fg', '--sl-fg-3', '--sl-fg-4',
  '--sl-bg', '--sl-bg-raise', '--sl-surface', '--sl-surface-h', '--sl-line', '--sl-line-h',
  '--sl-ok', '--sl-danger', '--sl-r', '--sl-r-sm', '--sl-r-lg', '--sl-type-body'];

function valorDeTemaSeguro(valor){
  valor = String(valor || '').trim();
  return valor.length > 0 && valor.length <= 160 && !/url\(|[<>{};\\]/i.test(valor);
}

function textoDeNotificacao(dados){
  var texto = dados && typeof dados.text === 'string' ? dados.text : '';
  return texto.replace(/\s+/g, ' ').trim().slice(0, 200);
}

var ID_DE_JOGO = /^[A-Za-z0-9_.:-]{1,80}$/;

// Só páginas da app, de uma lista fechada: o plugin nunca escolhe o endereço.
function destinoDeAbertura(dados){
  if (!dados || typeof dados !== 'object') return null;
  var paginas = { library: '/biblioteca', store: '/catalogue', tv: '/tv' };
  if (dados.page === 'game') {
    var id = typeof dados.id === 'string' || typeof dados.id === 'number' ? String(dados.id) : '';
    return ID_DE_JOGO.test(id) ? '/details?id=' + encodeURIComponent(id) : null;
  }
  return Object.prototype.hasOwnProperty.call(paginas, dados.page) ? paginas[dados.page] : null;
}
// ---- fim das regras da ponte ----

(function(){
  'use strict';

  var ligados = [];               // [{ quadro, plugin, opcoes }]
  var ultimaNotificacao = 0;
  var ultimaAbertura = 0;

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

  function rota(id, resto){
    return '/api/plugins/' + encodeURIComponent(id) + '/' + resto;
  }

  function tema(){
    var estilo = getComputedStyle(document.documentElement);
    var saida = {};
    VARIAVEIS_DO_TEMA.forEach(function(nome){
      var valor = estilo.getPropertyValue(nome);
      if (valorDeTemaSeguro(valor)) saida[nome] = valor.trim();
    });
    return saida;
  }

  function notificar(p, dados){
    var texto = textoDeNotificacao(dados);
    if (!texto) return Promise.reject(new Error('Empty notification.'));
    var agora = Date.now();
    if (agora - ultimaNotificacao < 3000) return Promise.reject(new Error('Too many notifications.'));
    ultimaNotificacao = agora;
    var n = document.getElementById('lx-plugin-nota');
    if (!n) {
      n = document.createElement('div');
      n.id = 'lx-plugin-nota';
      n.className = 'lx-plugin-nota';
      n.setAttribute('role', 'status');
      document.body.appendChild(n);
    }
    n.textContent = '';
    var origem = document.createElement('small');
    origem.textContent = p.name;
    n.appendChild(origem);
    n.appendChild(document.createTextNode(texto));
    n.hidden = false;
    clearTimeout(notificar._t);
    notificar._t = setTimeout(function(){ n.hidden = true; }, 5000);
    return Promise.resolve(true);
  }

  function abrirPagina(dados){
    var destino = destinoDeAbertura(dados);
    if (!destino) return Promise.reject(new Error('That page cannot be opened.'));
    var agora = Date.now();
    if (agora - ultimaAbertura < 2000) return Promise.reject(new Error('Too many requests.'));
    ultimaAbertura = agora;
    setTimeout(function(){ location.assign(destino); }, 0);
    return Promise.resolve(true);
  }

  function tratar(ligacao, m){
    var p = ligacao.plugin;
    switch (m.type) {
      case 'hello':
        return Promise.resolve({
          api: 1,
          plugin: { id: p.id, name: p.name, version: p.version },
          permissions: (p.permissions || []).map(function(x){ return x.id; }),
          context: ligacao.opcoes.contexto || { page: 'plugins' },
          theme: tema()
        });
      case 'library.read':
        return api('GET', rota(p.id, 'biblioteca')).then(function(d){ return d.games; });
      case 'playing.read':
        return api('GET', rota(p.id, 'a-jogar')).then(function(d){ return d.playing; });
      case 'storage.get':
        return api('GET', rota(p.id, 'dados')).then(function(d){ return d.dados; });
      case 'storage.set':
        return api('POST', rota(p.id, 'dados'), { dados: m.data === undefined ? null : m.data })
          .then(function(){ return true; });
      case 'notify':
        return notificar(p, m.data);
      case 'open':
        return abrirPagina(m.data);
    }
    return Promise.reject(new Error('Unknown request.'));
  }

  function responder(quadro, id, ok, dados, erro){
    if (!quadro.contentWindow) return;
    // A origem do plugin é opaca ("null"), por isso o destino tem de ser '*'.
    // O iframe não consegue navegar para fora dos ficheiros do próprio plugin
    // (CSP da página e src/main/plugins-guard.js): só ele recebe a resposta.
    quadro.contentWindow.postMessage({
      ludus: 1, reply: id, ok: ok,
      data: dados === undefined ? null : dados, error: erro || null
    }, '*');
  }

  window.addEventListener('message', function(e){
    var ligacao = null;
    for (var i = 0; i < ligados.length; i++) {
      if (ligados[i].quadro.contentWindow && e.source === ligados[i].quadro.contentWindow) {
        ligacao = ligados[i];
        break;
      }
    }
    if (!ligacao) return;
    var p = ligacao.plugin, registar = ligacao.opcoes.registar || function(){};
    var m = e.data;
    if (!pedidoDePluginValido(m)) {
      registar(p.id, 'ignored an invalid message', true);
      return;
    }
    var permissao = permissaoNecessaria(m.type);
    if (!pluginTemPermissao(p, permissao)) {
      registar(p.id, m.type + ' refused: no "' + permissao + '" permission', true);
      responder(ligacao.quadro, m.id, false, null, 'Permission not granted: ' + permissao);
      return;
    }
    tratar(ligacao, m).then(function(dados){
      registar(p.id, m.type + ' ok');
      responder(ligacao.quadro, m.id, true, dados);
    }, function(erro){
      registar(p.id, m.type + ' failed: ' + erro.message, true);
      responder(ligacao.quadro, m.id, false, null, erro.message);
    });
  });

  // Cria o iframe isolado de um plugin e liga-o à ponte.
  function criarQuadro(plugin, url, opcoes){
    var quadro = document.createElement('iframe');
    quadro.setAttribute('sandbox', 'allow-scripts');
    quadro.setAttribute('referrerpolicy', 'no-referrer');
    quadro.setAttribute('allow', '');
    quadro.title = plugin.name;
    quadro.src = url;
    var ligacao = { quadro: quadro, plugin: plugin, opcoes: opcoes || {} };
    ligados.push(ligacao);
    return {
      quadro: quadro,
      atualizar: function(novo){ ligacao.plugin = novo; },
      desligar: function(){
        ligados = ligados.filter(function(l){ return l !== ligacao; });
        quadro.remove();
      }
    };
  }

  window.LudusPonte = { criarQuadro: criarQuadro };
})();
