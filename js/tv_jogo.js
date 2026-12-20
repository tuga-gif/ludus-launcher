/* Ludus · a página de um jogo no modo TV
 *
 * Tudo o que a página normal diz de um jogo, arrumado para se ler do sofá e
 * percorrer com o comando: o que é e o que se pode fazer com ele no primeiro
 * ecrã; descendo, o trailer e as imagens, a informação, as conquistas, o texto
 * completo, os requisitos e jogos parecidos.
 */
(function () {
  'use strict';

  var TV = window.LudusTV, UI = TV.ui, Foco = window.LudusFoco, t = TV.t;
  var no = UI.no, botao = UI.botao, grupo = UI.grupo, semTraduzir = UI.semTraduzir, desenho = UI.desenho;

  // ── Os dados ────────────────────────────────────────────────────────────
  // Dois pedidos da loja: um traz o texto e os extras, o outro quem fez o jogo
  // e quando saiu. Qualquer um pode falhar sem levar o outro.

  var fichas = {};
  function fichaDe(i) {
    if (!/^\d+$/.test(i.appid)) return Promise.resolve({});
    if (!fichas[i.appid]) {
      fichas[i.appid] = Promise.all(['info', 'details'].map(function (r) {
        return TV.pedir('/api/game/' + i.appid + '/' + r).catch(function () { return {}; });
      })).then(function (r) {
        var d = Object.assign({}, r[1], r[0]);
        d.extra = d.extra || {};
        if (!d.__ok && !d.short_description && !d.description) delete fichas[i.appid];
        return d;
      });
    }
    return fichas[i.appid];
  }

  /* O HTML da Steam em parágrafos de texto. O documento do DOMParser não corre
   * guiões nem vai buscar imagens, e dele só sai texto. */
  function paragrafos(html) {
    var doc = new DOMParser().parseFromString(String(html || ''), 'text/html'), saem = [];
    doc.querySelectorAll('script,style,img,video').forEach(function (x) { x.remove(); });
    doc.querySelectorAll('br').forEach(function (x) { x.replaceWith('\n'); });
    doc.querySelectorAll('p,h1,h2,h3,li,ul,div').forEach(function (x) {
      if (/^H\d$/.test(x.tagName)) x.prepend('\u0001');
      x.prepend('\n'); x.append('\n');
    });
    doc.body.textContent.split(/\n+/).forEach(function (linha) {
      var titulo = linha.indexOf('\u0001') >= 0, texto = linha.replace(/\u0001/g, '').replace(/\s+/g, ' ').trim();
      if (texto) saem.push({ titulo: titulo, texto: texto });
    });
    return saem;
  }

  // ── O ecrã ──────────────────────────────────────────────────────────────

  function bloco(titulo, dentro) {
    var b = no('section', 'tv-bloco', [no('h2', '', t(titulo)), dentro]);
    b.dataset.bloco = '';
    return b;
  }
  function fila(classe) {
    var f = grupo('linha', classe, [], true);
    f.dataset.rola = '';
    return f;
  }

  UI.ECRAS.ficha = {
    nome: 'Game',
    montar: function (el, ecra) {
      var d = ecra.dados, i = ecra.item = TV.porAppid(d.appid) || { tipo: 'loja', chave: 'loja:' + d.appid, nome: d.nome, appid: d.appid, jogo: {} };
      ecra.sub = semTraduzir(no('p', 'tv-sub'));
      ecra.texto = semTraduzir(no('p', 'tv-descricao'));
      ecra.botoes = grupo('linha', 'tv-botoes', [], true);
      ecra.abertura = no('section', 'tv-abertura', [UI.logotipo(i), ecra.sub, ecra.texto, ecra.botoes]);
      ecra.abertura.dataset.topo = '';
      ecra.resto = no('div', 'tv-resto');
      ecra.rolo = no('div', 'tv-rolo da-ficha', [ecra.abertura, ecra.resto]);
      ecra.rolo.dataset.rolo = '';
      el.append(UI.cabecalho('ficha', no('span')), ecra.rolo);
      botoes(ecra);
      UI.fundo(i);
      fichaDe(i).then(function (f) {
        if (!el.isConnected) return;
        ecra.ficha = f;
        preencher(ecra, f);
      });
    },
    voltou: function (ecra) { UI.fundo(ecra.item); botoes(ecra); },
    focou: function (el, ecra) {
      var emCima = ecra.abertura.contains(el) || !ecra.rolo.contains(el);
      // A arte recua quando se começa a ler.
      ecra.el.classList.toggle('a-ler', !emCima);
      document.body.classList.toggle('a-ler', !emCima);
    },
    saiu: function () { document.body.classList.remove('a-ler'); },
    accao: function (nome, ecra) {
      // O círculo, a meio da página, volta primeiro ao cimo.
      if (nome === 'voltar' && ecra.resto.contains(document.activeElement)) {
        UI.som('voltar');
        Foco.focar(ecra.botoes.querySelector('[data-foco]'));
        return true;
      }
    }
  };

  function botoes(ecra) {
    var i = ecra.item = TV.porAppid(ecra.dados.appid) || ecra.item, f = ecra.ficha || {}, saem = [];
    if (i.tipo === 'pc') saem.push(UI.pilulaPrincipal(i));
    else saem.push(botao('tv-botao principal', [desenho('transferir'), no('span', '', t('Download'))], function () { UI.transferir(i); }));
    if (f.trailer || f.trailer_hls) saem.push(botao('tv-botao', [desenho('jogar'), no('span', '', t('Trailer'))], function () { abrirTrailer(i, f); }));
    if (i.tipo !== 'pc') saem.push(botao('tv-botao', [desenho('juntar'), no('span', '', t('Add to library'))], function () { juntar(ecra); }));
    else {
      var mais = botao('tv-botao so-icone', [desenho('mais')], function () { UI.opcoesDoJogo(i); });
      mais.setAttribute('aria-label', t('Options'));
      saem.push(mais);
    }
    saem.forEach(function (b, p) { b.dataset.chave = 'b' + p; });
    saem[0].dataset.focoInicial = '';
    UI.trocar(ecra.botoes, saem);
  }

  TV.juntarABiblioteca = async function (i) {
    try {
      var d = await TV.pedir('/api/biblioteca/add', { id: i.appid, steamId: i.appid, name: i.nome, genres: i.jogo.genres || [] });
      if (!d.ok) throw new Error('juntar');
      await TV.lerBiblioteca();
      UI.som('sucesso');
      UI.avisar('Added to your library.');
      return true;
    } catch (e) { UI.avisar('Could not add the game.', true); return false; }
  };
  async function juntar(ecra) {
    if (await TV.juntarABiblioteca(ecra.item) && ecra.el.isConnected) botoes(ecra);
  }

  function preencher(ecra, f) {
    var i = ecra.item, x = f.extra;
    ecra.sub.textContent = [(f.developers || []).slice(0, 2).join(', '), f.release_date, (f.genres || []).slice(0, 3).join(', ')].filter(Boolean).join('  ·  ');
    ecra.texto.textContent = f.short_description || f.description || '';
    botoes(ecra);
    var r = ecra.resto;
    r.replaceChildren();

    if ((f.screenshots || []).length) {
      var imagens = fila('tv-cartoes altos');
      if (f.trailer || f.trailer_hls) {
        var capa = no('img');
        capa.alt = '';
        capa.src = f.trailer_thumb || '';
        var tr = botao('tv-cartao de-imagem de-trailer', [capa, desenho('jogar')], function () { abrirTrailer(i, f); });
        tr.setAttribute('aria-label', t('Trailer'));
        imagens.append(tr);
      }
      UI.juntarImagens(imagens, f.screenshots);
      r.append(bloco('Trailer and images', imagens));
    }

    var info = fila('tv-cartoes');
    informacao(i, f, x).forEach(function (c) { info.append(c); });
    if (info.children.length) r.append(bloco('Information', info));

    var meus = TV.trofeus[i.appid], dele = f.achievements || {};
    if (meus || (dele.highlighted || []).length) r.append(bloco('Achievements', conquistas(i, meus, dele)));

    var texto = paragrafos(f.detailed_description).slice(0, 24);
    if (texto.length) {
      r.append(bloco('About the game', grupo('coluna', 'tv-leitura', texto.map(function (p) {
        return semTraduzir(botao(p.titulo ? 'titulo' : '', p.texto, null));
      }))));
    }

    var req = f.pc_requirements || {}, cartoes = [['Minimum', req.minimum], ['Recommended', req.recommended]].map(function (q) {
      var linhas = paragrafos(q[1]).map(function (p) { return p.texto; }).filter(function (l) { return !/^(m[ií]nimos?|recomendados?|minimum|recommended)\s*:?$/i.test(l); });
      return linhas.length ? botao('tv-requisitos', [no('strong', '', t(q[0]))].concat(linhas.map(function (l) { return semTraduzir(no('span', '', l)); })), null) : null;
    }).filter(Boolean);
    if (cartoes.length) r.append(bloco('System requirements', grupo('linha', 'tv-dois', cartoes)));

    var deGenero = no('div');
    r.append(deGenero);
    TV.lerCatalogo().then(function () { if (deGenero.isConnected) parecidos(i, f, deGenero); }).catch(function () {});
  }

  function facto(titulo, valor, resto, fazer) {
    return UI.cartao(titulo, [semTraduzir(no('b', 'texto', valor)), resto ? semTraduzir(no('span', '', resto)) : null].filter(Boolean), fazer || null, 'de-facto');
  }

  function informacao(i, f, x) {
    var saem = [], ps = (x.features || []).some(function (n) { return /dualsense|dualshock/i.test(n); });
    var comando = { full: 'Full support', partial: 'Partial support' }[x.controller] || 'No support';
    if (f.extra.features) {
      saem.push(facto('Controller', t(comando), ps ? 'DualSense' : '', i.tipo === 'pc' && i.jogo.canLaunch ? function () { UI.abrirComandoDoJogo(i); } : null));
    }
    var votos = (f.total_positive || 0) + (f.total_negative || 0);
    if (votos > 20) saem.push(facto('Player reviews', Math.round(f.total_positive / votos * 100) + '%', TV.numero(votos) + ' ' + t('votes')));
    if (x.portuguese && (x.languages || []).length) {
      saem.push(facto('Portuguese', t(x.portuguese.audio ? 'Text and voices' : x.portuguese.text ? 'Text' : 'Not available'), x.languages.length + ' ' + t('languages')));
    }
    if (x.storage) saem.push(facto('Disk space', typeof x.storage === 'number' ? TV.numero(x.storage) + ' GB' : String(x.storage)));
    if (x.playtime_avg) saem.push(facto('Average time', TV.numero(x.playtime_avg) + ' h'));
    if (x.dlc_count) saem.push(facto('Extra content', String(x.dlc_count)));
    if (x.age) saem.push(facto('Age', x.age + '+'));
    if ((f.publishers || []).length) saem.push(facto('Publisher', f.publishers[0]));
    return saem;
  }

  function conquistas(i, meus, dele) {
    var f = fila('tv-cartoes baixos');
    if (meus) {
      var anel = semTraduzir(no('span', 'tv-anel', meus.parte + '%'));
      anel.style.setProperty('--parte', meus.parte);
      f.append(UI.cartao('Yours', [anel, semTraduzir(no('span', '', meus.feitos + ' / ' + meus.total))], function () { UI.abrir('conquistas-jogo', { appid: i.appid }); }));
    } else if (dele.total) f.append(facto('In total', String(dele.total)));
    (dele.highlighted || []).slice(0, 10).forEach(function (a) {
      if (!/^https:\/\//.test(a.path || '')) return;
      var img = no('img');
      img.alt = '';
      img.loading = 'lazy';
      img.src = a.path;
      f.append(semTraduzir(botao('tv-cartao de-conquista-da-loja', [img, no('span', '', a.name || '')], null)));
    });
    return f;
  }

  // A ficha vem na língua da loja e o catálogo em inglês.
  var GENEROS = { 'ação': 'Action', 'acção': 'Action', 'aventura': 'Adventure', 'simulação': 'Simulation', 'estratégia': 'Strategy',
    'corridas': 'Racing', 'desporto': 'Sports', 'desportos': 'Sports', 'acesso antecipado': '' };

  function parecidos(i, f, onde) {
    var este = TV.catalogo.filter(function (x) { return x.appid === i.appid; })[0], generos = (este && este.jogo.genres) || [];
    if (!generos.length) generos = f.genres || [];
    generos = generos.map(function (g) { var en = GENEROS[String(g).toLowerCase()]; return en === undefined ? g : en; }).filter(Boolean);
    if (!generos.length) return;
    var achados = TV.catalogo.slice(0, 5000).filter(TV.daSala).filter(function (x) { return x.appid !== i.appid; }).map(function (x) {
      return { x: x, n: (x.jogo.genres || []).filter(function (g) { return generos.indexOf(g) >= 0; }).length };
    }).filter(function (p) { return p.n; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 14);
    if (!achados.length) return;
    var f = fila('tv-linha-de-jogos');
    achados.forEach(function (p) { f.append(UI.caixaDeJogo(p.x)); });
    onde.replaceWith(bloco('More like this', f));
  }

  // ── O trailer ───────────────────────────────────────────────────────────
  // Os novos vêm em HLS com o som à parte, e o hls.light não junta as duas
  // coisas: toca-se o som num segundo elemento, acertado pelo primeiro.

  var cinema = null;

  function carregarHls() {
    if (window.Hls) return Promise.resolve();
    return new Promise(function (certo, errado) {
      var s = document.createElement('script');
      s.src = '/js/hls.light.min.js';
      s.onload = certo; s.onerror = errado;
      document.head.append(s);
    });
  }
  function ligarHls(media, url, aoFalhar) {
    var h = new window.Hls({ maxBufferLength: 12, maxBufferSize: 20e6, backBufferLength: 4, capLevelToPlayerSize: true });
    h.on(window.Hls.Events.ERROR, function (_e, d) { if (d && d.fatal) aoFalhar(); });
    h.loadSource(url);
    h.attachMedia(media);
    return h;
  }

  async function abrirTrailer(i, f) {
    var video = no('video'), el = no('section', '', [video, no('div', 'tv-cinema-barra', [semTraduzir(no('strong', '', i.nome)), no('div', 'tv-barra', [no('span')]), semTraduzir(no('span'))])]);
    el.id = 'tv-cinema';
    el.setAttribute('aria-label', t('Trailer'));
    var c = cinema = { el: el, video: video, som: null, hls: [], antes: document.activeElement, barraAte: performance.now() + 3500 };
    video.autoplay = true;
    video.playsInline = true;
    document.body.append(el);
    document.body.classList.add('a-ver-trailer');
    if (TV.musica) TV.musica.calar(true);
    UI.desenharDicas();
    video.addEventListener('ended', fecharTrailer);
    video.addEventListener('timeupdate', function () { acertar(c); });
    el.addEventListener('click', function () { pausar(c); });
    var falhou = function () {
      if (cinema !== c) return;
      fecharTrailer();
      UI.avisar('Could not play the trailer.', true);
    };
    try {
      if (f.trailer_hls) {
        await carregarHls();
        if (cinema !== c) return;
        c.hls.push(ligarHls(video, f.trailer_hls, falhou));
        if (f.trailer_audio) {
          c.som = new Audio();
          c.hls.push(ligarHls(c.som, f.trailer_audio, function () { c.som = null; }));
        }
      } else {
        video.addEventListener('error', falhou);
        video.src = f.trailer;
      }
      await video.play();
      if (c.som) c.som.play().catch(function () {});
    } catch (e) { falhou(); }
  }

  function acertar(c) {
    var v = c.video, s = c.som, barra = c.el.lastChild;
    if (s && !v.paused && Math.abs(s.currentTime - v.currentTime) > 0.25) s.currentTime = v.currentTime;
    barra.children[1].firstChild.style.width = (v.duration ? v.currentTime / v.duration * 100 : 0) + '%';
    var falta = Math.max(0, Math.round((v.duration || 0) - v.currentTime));
    barra.children[2].textContent = Math.floor(falta / 60) + ':' + String(falta % 60).padStart(2, '0');
    barra.classList.toggle('sumida', !v.paused && performance.now() > c.barraAte);
  }
  function pausar(c) {
    c.barraAte = performance.now() + 3500;
    if (c.video.paused) { c.video.play().catch(function () {}); if (c.som) c.som.play().catch(function () {}); }
    else { c.video.pause(); if (c.som) c.som.pause(); }
    acertar(c);
  }
  function fecharTrailer() {
    var c = cinema;
    if (!c) return;
    cinema = null;
    c.hls.forEach(function (h) { h.destroy(); });
    c.video.pause();
    if (c.som) c.som.pause();
    c.el.remove();
    document.body.classList.remove('a-ver-trailer');
    if (TV.musica) TV.musica.calar(false);
    UI.devolverFoco(c.antes);
  }

  UI.camada('cinema', {
    aberta: function () { return !!cinema; },
    accao: function (nome) {
      if (nome === 'voltar') { UI.som('voltar'); fecharTrailer(); }
      else if (nome === 'confirmar') pausar(cinema);
      else if (nome === 'esquerda' || nome === 'direita') {
        cinema.barraAte = performance.now() + 3500;
        cinema.video.currentTime = Math.max(0, cinema.video.currentTime + (nome === 'direita' ? 10 : -10));
        acertar(cinema);
      }
    },
    dicas: [['confirmar', 'Pause'], ['voltar', 'Back']]
  });

  TV.fichaDe = fichaDe;
  TV.paginaDoJogo = { paragrafos: paragrafos };
})();
