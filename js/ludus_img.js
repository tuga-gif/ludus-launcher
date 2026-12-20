/* Ludus · carregamento rápido de capas
 *
 * ## A ordem, e porque é esta
 *
 * Primeiro a **miniatura local** (`/api/capa`), depois o CDN da Steam, depois
 * o proxy. Foi ao contrário durante muito tempo, e medir mostrou o custo: numa
 * página da loja, **30 pedidos ao CDN, todos a devolver zero bytes**, com
 * mediana de 245 ms cada. Os jogos recentes guardam os ficheiros com nome em
 * hash, e o caminho padrão do CDN simplesmente não existe para eles -- portanto
 * cada capa pagava uma ida à internet que nunca podia funcionar, antes sequer
 * de se tentar o que funciona.
 *
 * A capa local é WebP, até 600×900 ou 1232×706, com qualidade 90 para
 * preservar detalhe em ecrãs de alta densidade. Fica guardada pelo
 * `capas.py` e sobrevive a fechar a app -- ao contrário da cache do Chromium,
 * que se perde quando alguém limpa o browser.
 *
 * O CDN continua a seguir a ela, porque para os jogos antigos funciona e é
 * servido por Cloudflare. O proxy fica para o que nenhum dos dois resolve.
 *
 * O URL que funcionou para cada jogo fica guardado em localStorage, por isso
 * a partir da segunda vez nem sequer há tentativas falhadas.
 */
(function () {
  'use strict';
  if (window.LudusImg) return;

  var CDN = 'https://cdn.cloudflare.steamstatic.com/steam/apps/';

  // Abre a ligação ao CDN mal a página arranca, para a primeira capa não pagar
  // o custo do handshake TLS.
  try {
    var l = document.createElement('link');
    l.rel = 'preconnect';
    l.href = 'https://cdn.cloudflare.steamstatic.com';
    l.crossOrigin = 'anonymous';
    (document.head || document.documentElement).appendChild(l);
  } catch (e) {}

  var SHAPE_FILES = {
    portrait:  ['library_600x900.jpg'],
    cartao:    ['library_600x900.jpg'],
    landscape: ['capsule_616x353.jpg', 'header.jpg'],
    header:    ['header.jpg', 'capsule_616x353.jpg'],
    hero:      ['library_hero.jpg', 'capsule_616x353.jpg'],
    small:     ['capsule_231x87.jpg', 'header.jpg']
  };

  var PROXY_TYPE = {
    'library_600x900.jpg': 'library_600x900',
    'capsule_616x353.jpg': 'capsule_616x353',
    'header.jpg':          'header',
    'library_hero.jpg':    'library_hero',
    'capsule_231x87.jpg':  'capsule_231x87'
  };

  // ── cache persistente do URL que funcionou ────────────────────────────────
  var CACHE_KEY = 'ludus_img_urls_v2';
  var CACHE_MAX = 4000;
  var _mem = (function () {
    try { return JSON.parse(localStorage.getItem(CACHE_KEY) || '{}') || {}; }
    catch (e) { return {}; }
  })();
  var _saveTimer = null;

  function _persist() {
    if (_saveTimer) return;
    _saveTimer = setTimeout(function () {
      _saveTimer = null;
      try {
        var keys = Object.keys(_mem);
        if (keys.length > CACHE_MAX) {
          for (var i = 0; i < keys.length - CACHE_MAX; i++) delete _mem[keys[i]];
        }
        localStorage.setItem(CACHE_KEY, JSON.stringify(_mem));
      } catch (e) {}
    }, 800);
  }

  function cacheKey(appid, shape) { return String(appid) + '|' + shape; }
  function cacheGet(appid, shape) { return _mem[cacheKey(appid, shape)] || null; }
  function cacheSet(appid, shape, url) { _mem[cacheKey(appid, shape)] = url; _persist(); }
  function cacheDel(appid, shape) { delete _mem[cacheKey(appid, shape)]; _persist(); }

  // ── lista de candidatos, do mais rápido para o mais lento ─────────────────
  // Nos jogos mais recentes a Steam guarda os ficheiros com nome em hash e o
  // caminho directo não existe; nesse caso o proxy local resolve o nome real.
  // Só se tenta um host de CDN — o segundo usa o mesmo nome de ficheiro, por
  // isso falharia exactamente da mesma maneira e só atrasava a capa.
  // As formas que a miniatura local cobre, e com que nome. As outras (hero,
  // small) não passam por lá: são usadas em sítios onde o tamanho grande é o
  // que interessa, e encolhê-las seria estragá-las.
  var FORMA_LOCAL = {
    portrait: 'portrait',
    cartao: 'cartao',       // a mesma capa, no tamanho dos cartões da Loja
    landscape: 'landscape',
    header: 'landscape'
  };

  function urls(appid, shape, name) {
    shape = SHAPE_FILES[shape] ? shape : 'portrait';
    var files = SHAPE_FILES[shape];
    var out = [];
    var i;

    // A miniatura local primeiro: é a única candidata que pode responder sem
    // sair da máquina, e é a mais pequena das três.
    if (FORMA_LOCAL[shape]) {
      // `rapido=1`: ou a miniatura ja esta em disco e vem em milissegundos,
      // ou o servidor desiste na hora e deixa o CDN tentar. Sem isto uma
      // miniatura fria prendia um dos vinte lugares da fila durante quase um
      // segundo, e vinte cartoes frios deixavam a grelha vazia.
      out.push('/api/capa/' + encodeURIComponent(appid)
               + '?forma=' + FORMA_LOCAL[shape] + '&rapido=1&v=hq2');
    }

    for (i = 0; i < files.length; i++) out.push(CDN + appid + '/' + files[i]);
    for (i = 0; i < files.length; i++) {
      var t = PROXY_TYPE[files[i]];
      // nocdn=1 diz ao backend para não repetir o pedido ao CDN que acabou de
      // falhar aqui e ir directo à API que resolve o nome real do ficheiro.
      if (t) out.push('/api/img?appid=' + encodeURIComponent(appid) + '&type=' + t + '&nocdn=1');
    }
    var cs = '/api/cover-search/' + encodeURIComponent(appid);
    var q = [];
    if (name) q.push('name=' + encodeURIComponent(name));
    if (shape !== 'portrait' && shape !== 'cartao') q.push('shape=landscape');
    out.push(cs + (q.length ? '?' + q.join('&') : ''));
    return out;
  }

  // ── fila com concorrência limitada ────────────────────────────────────────
  //
  // Seis, e não vinte. O primeiro candidato de cada capa é sempre o
  // `/api/capa` -- a miniatura local --, portanto a fila toda desagua numa
  // origem só, e o Chromium abre seis ligações por origem em HTTP/1.1. Os
  // catorze pedidos a mais não iam mais depressa: ficavam numa fila dentro
  // do browser, que os serve pela ordem que lhe apetecer. A ordem por que os
  // pusemos aqui -- os cartões de cima primeiro -- deixava de contar.
  var MAX_PARALLEL = 6;
  var _queue = [];
  var _active = 0;

  function _pump() {
    while (_active < MAX_PARALLEL && _queue.length) {
      var job = _queue.shift();
      _active++;
      job(function () { _active--; _pump(); });
    }
  }

  var _probes = new Set();

  function _cancelObsolete() {
    Array.from(_probes).forEach(function (probe) {
      if (probe.isCurrent && !probe.isCurrent()) probe.cancel();
    });
  }

  function _probe(url, ok, fail, isCurrent) {
    var img = new Image();
    var settled = false;
    var timer;
    var probe = {isCurrent: isCurrent, cancel: function () { finish(false); }};
    function finish(success) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      _probes.delete(probe);
      img.onload = img.onerror = null;
      if (success) ok(url, img.naturalWidth, img.naturalHeight);
      else {
        img.removeAttribute('src');
        fail();
      }
    }
    img.decoding = 'async';
    img.onload = function () { finish(true); };
    img.onerror = function () { finish(false); };
    _probes.add(probe);
    // A dead host must not reserve a queue slot indefinitely. The backend
    // proxy gets more time than local thumbnails and the direct CDN.
    timer = setTimeout(function () { finish(false); },
      url.indexOf('/api/img') === 0 || url.indexOf('/api/cover-search') === 0 ? 8000 : 2500);
    img.src = url;
  }

  /** Resolve a cover without letting slow fallback chains block cached covers. */
  function resolve(appid, opts) {
    opts = opts || {};
    _cancelObsolete();
    var shape = SHAPE_FILES[opts.shape] ? opts.shape : 'portrait';
    var list = (opts.first ? [opts.first] : []).concat(urls(appid, shape, opts.name));
    list = list.filter(function (url, index) { return list.indexOf(url) === index; });
    var cached = cacheGet(appid, shape);
    var isCurrent = opts.isCurrent || function () { return true; };

    return new Promise(function (done, fail) {
      var i = 0;
      if (!isCurrent()) { fail(new Error('capa fora da pesquisa')); return; }
      if (cached) {
        _probe(cached,
          function (u, w, h) { done({url:u, width:w, height:h}); },
          function () {
            if (isCurrent()) cacheDel(appid, shape);
            enqueue();
          }, isCurrent);
      } else enqueue();

      function enqueue() {
        if (!isCurrent()) { fail(new Error('capa fora da pesquisa')); return; }
        if (i >= list.length) { fail(new Error('sem capa')); return; }
        _queue.push(function (release) {
          if (!isCurrent()) { release(); fail(new Error('capa fora da pesquisa')); return; }
          var url = list[i++];
          _probe(url, function (u, w, h) {
            cacheSet(appid, shape, u);
            release();
            done({url:u, width:w, height:h});
          }, function () {
            // Release before scheduling the next candidate, so queued local
            // thumbnails get a turn before expensive network fallbacks.
            release();
            enqueue();
          }, isCurrent);
        });
        _pump();
      }
    });
  }

  /** Aplica a capa a um <img>, com fallback automático. */
  function apply(imgEl, appid, opts) {
    if (!imgEl) return Promise.reject(new Error('sem elemento'));
    return resolve(appid, opts).then(function (r) {
      if (imgEl.isConnected !== false && (!opts || !opts.isCurrent || opts.isCurrent())) imgEl.src = r.url;
      return r;
    }).catch(function (e) {
      if (opts && opts.fallback && imgEl.isConnected !== false && (!opts.isCurrent || opts.isCurrent())) imgEl.src = opts.fallback;
      throw e;
    });
  }

  /* Aquecer um lote de capas.
   *
   * Sem isto, cada capa fria custa uma ida à Steam feita no momento em que o
   * cartão aparece -- e as idas acontecem uma a uma, à medida que se rola. O
   * servidor faz o lote em paralelo, portanto pedir-lhe as próximas cinquenta
   * antes de elas serem precisas troca cinquenta esperas por uma.
   *
   * Falha em silêncio de propósito: o aquecimento é uma optimização, e uma
   * optimização que rebenta a página é pior do que não existir.
   */
  var _aquecidas = Object.create(null);

  // ---- inicio da reprova das capas ----
  // O aquecimento enchia o disco e ninguem voltava la buscar.
  //
  // O /api/capas/aquecer devolve em ~1 ms e responde
  // {em_cache: [...], a_caminho: [...]} -- a lista exacta das capas que
  // ficaram a ser buscadas em segundo plano. Medidas a aterrar num lote de
  // oito: 304 ms, 1265 ms, 2428 ms e 3388 ms.
  //
  // E esta resposta ia para o lixo: era um `.catch()` sem `.then` nenhum. O
  // cliente perguntava pela miniatura uma vez so -- antes de ela existir --,
  // levava 404, e seguia para o CDN (~245 ms, e falha nos jogos modernos) e
  // depois para o proxy. A miniatura aterrava segundos depois e ficava em
  // disco sem ninguem a pedir, ate a visita seguinte.
  //
  // Servir uma miniatura que ja esta em disco custa 0,5 ms. Era isso que se
  // estava a deitar fora.

  // Quem vale a pena voltar a pedir: as que ficaram a caminho, menos as que
  // entretanto ja apareceram por outro caminho -- se o CDN ganhou a corrida,
  // trocar a imagem so a fazia piscar.
  function _idsPorReprovar(resposta, jaResolvidos) {
    var caminho = resposta && resposta.a_caminho;
    if (resposta && Array.isArray(resposta.em_curso)) {
      caminho = (Array.isArray(caminho) ? caminho : []).concat(resposta.em_curso);
    }
    if (!caminho || !caminho.length || typeof caminho === 'string') return [];
    var fora = jaResolvidos || {};
    var out = [];
    for (var i = 0; i < caminho.length; i++) {
      var id = String(caminho[i]);
      if (!fora[id]) out.push(id);
    }
    return out;
  }

  /* As esperas entre tentativas.
   *
   * ## O que medir mostrou
   *
   * As quatro esperas de antes -- 700, 1400, 2600, 4000 -- somam-se, portanto
   * as tentativas caiam aos **700, 2100, 4700 e 8700 ms**. E as miniaturas
   * ficam prontas aos 304, 937, 1265, 2428 e 3388 ms.
   *
   * Ou seja: a que ficava pronta aos 937 ms so era pedida aos 2100, e a que
   * ficava pronta aos 2428 so aos 4700. Passava-se **mais de um segundo com
   * a capa ja em disco e o cartao a mostrar a letra** -- que e exactamente o
   * "ainda demora a carregar" de quem pesquisa, porque um jogo que a
   * pesquisa traz nunca foi aquecido antes.
   *
   * Agora caiem aos 350, 750, 1300, 2000, 2900, 4100, 5700, 7700 e 10200 ms:
   * apanham cada uma das cinco medidas mais cedo do que antes, e chegam mais
   * longe do que os 8700 para as que se atrasam mesmo.
   *
   * São mais tentativas, e podem ser: cada uma custa **2 ms de servidor**
   * (medido no `rapido=1`), so pergunta pelas que ainda nao apareceram, e a
   * lista encolhe a cada volta -- as ultimas costumam nao ter ninguem.
   */
  function _atrasosDeReprova() {
    return [350, 400, 550, 700, 900, 1200, 1600, 2000, 2500];
  }
  // ---- fim da reprova das capas ----

  /* Juntar os aquecimentos de toda a página num pedido.
   *
   * ## O que medir mostrou
   *
   * Numa página da loja: **46 POSTs ao `/api/capas/aquecer`**. Cada um
   * custava 2 ms de servidor e 1 ms de descarga -- e **305 ms só a abrir a
   * ligação**, porque o servidor fecha-a a cada resposta. O browser só deixa
   * seis a correr ao mesmo tempo, portanto os 46 punham-se à frente do CSS e
   * do JS da própria página: 2,9 s e 4,9 s à espera na fila, e 12,5 s até o
   * último aquecimento sair da frente.
   *
   * Doze segundos e meio de fila para 92 ms de trabalho.
   *
   * ## Onde estava o erro
   *
   * Não era aqui: o `aquecer` já juntava 120 ids num pedido. Era ser chamado
   * **uma vez por fila de cartões**, e a loja tem muitas -- nove sítios
   * diferentes chamam o `_initCardCovers`, e cada um pedia o seu lote.
   *
   * Juntar neste ponto arruma os nove de uma vez, sem lhes tocar.
   */
  // ---- inicio da juncao dos aquecimentos ----
  var ESPERA_DE_JUNCAO = 60;   // ms: o bastante para apanhar as filas todas
  var LOTE_MAXIMO = 120;       // o que o servidor aceita de cada vez

  // O `slice(0, 120)` que aqui estava nao era um limite: era uma perda. Os
  // ids a mais ficavam marcados como aquecidos e nunca eram pedidos a
  // ninguem, e com 187 cartoes numa pagina isso acontecia mesmo.
  function _lotesDeAquecimento(ids, maximo) {
    var lotes = [];
    for (var i = 0; i < ids.length; i += maximo) {
      lotes.push(ids.slice(i, i + maximo));
    }
    return lotes;
  }

  var _filaDeAquecimento = Object.create(null);   // forma -> ids à espera
  var _despachoMarcado = null;

  function aquecer(ids, shape) {
    var forma = FORMA_LOCAL[shape] || 'portrait';
    var novos = [];
    for (var i = 0; i < (ids || []).length; i++) {
      var chave = ids[i] + '|' + forma;
      if (_aquecidas[chave]) continue;
      _aquecidas[chave] = 1;
      novos.push(String(ids[i]));
    }
    if (!novos.length) return Promise.resolve();

    _filaDeAquecimento[forma] = (_filaDeAquecimento[forma] || []).concat(novos);

    // Marcado a contar do *primeiro* que chega, e não reiniciado a cada
    // chamada: com scroll infinito a acrescentar filas sem parar, um timer
    // que se reinicia nunca dispararia e o aquecimento não chegava a sair.
    if (!_despachoMarcado) {
      _despachoMarcado = setTimeout(_despacharAquecimento, ESPERA_DE_JUNCAO);
    }
    return Promise.resolve();
  }

  function _despacharAquecimento() {
    _despachoMarcado = null;
    var formas = Object.keys(_filaDeAquecimento);
    for (var f = 0; f < formas.length; f++) {
      var forma = formas[f];
      var espera = _filaDeAquecimento[forma];
      if (!espera || !espera.length) continue;
      _filaDeAquecimento[forma] = [];
      var lotes = _lotesDeAquecimento(espera, LOTE_MAXIMO);
      for (var i = 0; i < lotes.length; i++) _pedirAquecimento(lotes[i], forma);
    }
  }

  function _pedirAquecimento(ids, forma) {
    return fetch('/api/capas/aquecer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: ids, forma: forma })
    })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (resposta) {
        var porPedir = _idsPorReprovar(resposta, _resolvidos);
        if (porPedir.length) _reprovar(porPedir, forma, 0);
      })
      .catch(function () {});
  }
  // ---- fim da juncao dos aquecimentos ----

  // Volta a pedir a miniatura, agora que ela pode ja estar em disco. Cada
  // tentativa so pergunta pelas que ainda nao apareceram, portanto a lista
  // encolhe sozinha e a ultima tentativa costuma nao ter ninguem.
  function _reprovar(ids, forma, tentativa) {
    var atrasos = _atrasosDeReprova();
    if (tentativa >= atrasos.length) return;
    setTimeout(function () {
      var faltam = [];
      ids.forEach(function (id) {
        if (_resolvidos[id]) return;
        var url = '/api/capa/' + encodeURIComponent(id) + '?forma=' + forma + '&rapido=1&v=hq2';
        _probe(url, function (u, w, h) {
          _resolvidos[id] = 1;
          cacheSet(id, forma, u);
          _avisarChegada(id, u, w, h);
        }, function () { faltam.push(id); });
      });
      _reprovar(ids, forma, tentativa + 1);
    }, atrasos[tentativa]);
  }

  // Quem quiser saber que uma capa chegou tarde inscreve-se aqui. E assim que
  // o cartao troca o marcador de posicao pela imagem sem ter de perguntar.
  var _resolvidos = {};
  var _ouvintes = [];
  function _avisarChegada(id, url, largura, altura) {
    for (var i = 0; i < _ouvintes.length; i++) {
      try { _ouvintes[i](String(id), url, largura, altura); } catch (e) {}
    }
  }
  function aoChegarCapa(fn) { if (typeof fn === 'function') _ouvintes.push(fn); }
  function marcarResolvida(id) { _resolvidos[String(id)] = 1; }

  window.LudusImg = {
    urls: urls,
    resolve: resolve,
    apply: apply,
    aquecer: aquecer,
    aoChegarCapa: aoChegarCapa,
    marcarResolvida: marcarResolvida,
    cacheGet: cacheGet,
    cacheSet: cacheSet,
    /** URL directo do CDN — bom para usar como src inicial sem esperar. */
    direct: function (appid, shape) {
      var files = SHAPE_FILES[SHAPE_FILES[shape] ? shape : 'portrait'];
      return CDN + appid + '/' + files[0];
    }
  };
})();
