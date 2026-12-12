/* Ludus · o GameBase no modo TV
 *
 * Os clássicos das consolas, para escolher do sofá: os destaques de cada
 * consola em filas, uma grelha por consola (L1/R1 mudam), a procura com o
 * teclado do ecrã, e a ficha de cada jogo, de onde ele desce para a
 * biblioteca e de onde se joga. É o mesmo servidor da página /gamebase.
 */
(function () {
  'use strict';

  var TV = window.LudusTV, UI = TV.ui, Foco = window.LudusFoco, t = TV.t;
  var no = UI.no, botao = UI.botao, grupo = UI.grupo, semTraduzir = UI.semTraduzir, desenho = UI.desenho;

  // As do /api/gamebase/platforms, pela ordem em que aparecem nos separadores.
  var CONSOLAS = {
    PS2: 'PlayStation 2', PS1: 'PlayStation', PSP: 'PlayStation Portable', GBA: 'Game Boy Advance',
    NDS: 'Nintendo DS', N64: 'Nintendo 64', SNES: 'Super Nintendo', NES: 'Nintendo (NES)',
    GBC: 'Game Boy Color', GB: 'Game Boy', GCN: 'GameCube'
  };
  var ABAS = [{ id: 'destaques', nome: 'Highlights' }].concat(Object.keys(CONSOLAS).map(function (id) { return { id: id, nome: id }; }));
  var POR_PAGINA = 120;

  // ── Os dados ────────────────────────────────────────────────────────────

  function itemDe(g) {
    var plat = String(g.platform || '').toUpperCase();
    return { tipo: 'retro', chave: 'retro:' + plat + ':' + g.name, nome: String(g.name || ''), appid: '', jogo: g };
  }

  // O mesmo nome que a página do PC usa para saber se o jogo já está no disco.
  function normalizar(s) {
    return String(s || '').replace(/\([^)]*\)/g, ' ').replace(/\[[^\]]*\]/g, ' ')
      .normalize('NFKD').replace(/[̀-ͯ]/g, '')
      .toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '');
  }
  function noDisco(g) {
    var plat = String(g.platform || '').toUpperCase(), alvo = normalizar(g.name);
    return TV.consolas.filter(function (i) { return i.jogo.system === plat && normalizar(i.nome) === alvo; })[0] || null;
  }

  var destaques = null;
  function lerDestaques() {
    if (!destaques) {
      destaques = TV.pedir('/api/gamebase/featured').then(function (d) {
        if (!d.ok) throw new Error('destaques');
        return d;
      });
      destaques.catch(function () { destaques = null; });
    }
    return destaques;
  }

  // Uma consola de cada vez, aos bocados: há consolas com milhares de jogos.
  var listas = {};
  function lista(plat) {
    if (!listas[plat]) listas[plat] = { itens: [], total: null, aLer: null };
    return listas[plat];
  }
  function lerMais(plat) {
    var l = lista(plat);
    if (l.aLer) return l.aLer;
    if (l.total !== null && l.itens.length >= l.total) return Promise.resolve(l);
    l.aLer = TV.pedir('/api/gamebase/games?platform=' + encodeURIComponent(plat) + '&limit=' + POR_PAGINA + '&offset=' + l.itens.length)
      .then(function (d) {
        if (!Array.isArray(d.games)) throw new Error('jogos');
        l.total = Number(d.total) || 0;
        l.itens = l.itens.concat(d.games.map(itemDe));
        return l;
      }).finally(function () { l.aLer = null; });
    return l.aLer;
  }

  // ── Transferências do GameBase ──────────────────────────────────────────
  // Vêm do servidor, e não só deste ecrã: um jogo que se pôs a descer na
  // página /gamebase, ou antes de reabrir o modo TV, também aparece nas
  // Consolas, com a barra, e passa a jogo da biblioteca quando chega ao disco.

  var descidas = {};          // chave -> { gid, item, parte, texto, erro }

  function chaveDe(plat, nome) { return 'retro:' + String(plat || '').toUpperCase() + ':' + nome; }

  function lerEstado(d, s) {
    if (s.status === 'error') {
      d.erro = s.error ? t('The download failed') + ': ' + s.error : t('The download failed.');
      // Diz-se uma vez por transferência, e não a cada volta.
      if (d.avisada !== s.gid) { d.avisada = s.gid; UI.avisar(d.item.nome + ' · ' + d.erro, true); }
      d.parte = null;
      return;
    }
    d.erro = '';
    if (s.status === 'resolving') { d.parte = 15; d.texto = t('Preparing the download…'); }
    else if (s.status === 'downloading') {
      var pct = Number(s.progress) || 0;
      d.parte = Math.max(15, pct);
      d.texto = t('Downloading') + ' · ' + Math.round(pct) + '%' + (s.speed ? ' · ' + s.speed : '');
    } else { d.parte = 8; d.texto = t('Looking for the game…'); }
  }

  var aVer = null;
  function verDescidas() {
    if (aVer) return aVer;
    aVer = TV.pedir('/api/gamebase/downloads').then(async function (r) {
      if (!r || !r.ok || !Array.isArray(r.downloads)) return;
      var vistas = {}, novas = false;
      // Vêm pela ordem em que começaram: se o mesmo jogo falhou e voltou a
      // descer, a falha antiga ainda lá está, e conta só a mais recente.
      r.downloads.forEach(function (s) { if (s.name) vistas[chaveDe(s.platform, s.name)] = s; });
      Object.keys(vistas).forEach(function (chave) {
        var s = vistas[chave], d = descidas[chave];
        if (!d) { d = descidas[chave] = { item: itemDe({ name: s.name, platform: s.platform }), parte: 3, texto: t('Looking for the game…'), erro: '' }; novas = true; }
        if (d.gid !== s.gid) { d.gid = s.gid; d.erro = ''; }
        lerEstado(d, s);
      });
      // As que saíram da lista chegaram ao disco (ou falharam há muito).
      var acabadas = Object.keys(descidas).filter(function (k) { return descidas[k].gid && !vistas[k]; });
      if (acabadas.length) {
        var nomes = acabadas.filter(function (k) { return !descidas[k].erro; }).map(function (k) { return descidas[k].item; });
        acabadas.forEach(function (k) { delete descidas[k]; });
        await TV.pedir('/api/emulador/jogos?actualizar=1').catch(function () {});
        await TV.lerConsolas().catch(function () {});
        nomes.forEach(function (i) {
          if (!noDisco(i.jogo)) return;
          UI.som('confirmar');
          UI.avisar(t('Added to your library') + ': ' + i.nome);
        });
      }
      redesenhar(novas || acabadas.length > 0);
    }).catch(function () {}).finally(function () { aVer = null; });
    return aVer;
  }

  // De 2 em 2 segundos com alguma a descer; sem nenhuma, de 10 em 10, para
  // dar pelas que começaram noutra página.
  var voltas = 4;            // a primeira volta já olha
  setInterval(function () {
    if (document.hidden || !UI.topo || !UI.topo()) return;
    var activas = Object.keys(descidas).some(function (k) { return !descidas[k].erro; });
    if (activas || ++voltas % 5 === 0) verDescidas();
  }, 2000);

  async function adicionar(i) {
    var g = i.jogo, d0 = descidas[i.chave];
    if (d0 && !d0.erro) return;
    var d = descidas[i.chave] = { item: i, parte: 3, texto: t('Looking for the game…'), erro: '' };
    redesenhar(true);
    try {
      var r = await TV.pedir('/api/gamebase/download', {
        game_id: g.id, game_name: g.name, platform: String(g.platform || '').toUpperCase(), genres: g.genres, speed: 'fast'
      });
      if (r.status !== 'started' && r.status !== 'ok') throw new Error(r.error || r.message || t('Could not start the download.'));
      d.gid = r.gid || 'sem-id';
      await verDescidas();
    } catch (e) {
      d.erro = (e && e.message) || t('The download failed.');
      d.parte = null;
      UI.avisar(d.erro, true);
      redesenhar(false);
    }
  }

  // Quem estiver a mostrar transferências redesenha-se. O início e a
  // biblioteca só se refazem quando há jogos a mais ou a menos; de resto
  // muda só o texto e a barra, para não tirar o foco a ninguém.
  function redesenhar(mudouALista) {
    var e = UI.topo && UI.topo();
    if (!e) return;
    if (e.id === 'retro') desenharFicha(e);
    else if (e.id === 'gamebase' || e.id === 'gamebase-procura') marcar(e.el);
    else if (e.id === 'inicio' || e.id === 'biblioteca') {
      if (mudouALista && UI.ECRAS[e.id].voltou) UI.ECRAS[e.id].voltou(e);
      else actualizarBarras(e.el);
    }
  }

  function actualizarBarras(raiz) {
    raiz.querySelectorAll('.tv-a-descer[data-chave^="retro:"]').forEach(function (b) {
      var d = descidas[b.dataset.chave];
      if (!d) return;
      var barra = b.querySelector('.tv-barra > span');
      if (barra) barra.style.width = Math.max(2, Math.min(100, d.parte || 0)) + '%';
      b.classList.toggle('falhou', !!d.erro);
      if (b.classList.contains('aberto')) {
        var estado = raiz.querySelector('.tv-estado');
        if (estado) estado.textContent = estadoDe(b.__x || b.__item) + ' · ' + consola(d.item.jogo.platform);
      }
    });
  }

  // As que ainda não chegaram ao disco, para as Consolas e a biblioteca.
  function pendentes() {
    return Object.keys(descidas).map(function (k) { return descidas[k]; })
      .filter(function (d) { return !noDisco(d.item.jogo); })
      .map(function (d) { return d.item; });
  }
  function estadoDe(i) {
    var d = descidas[i.chave];
    if (!d) return noDisco(i.jogo) ? '' : t('Not in your library');
    return d.erro || d.texto;
  }
  function parteDe(i) { var d = descidas[i.chave]; return d && !d.erro ? Math.max(2, Math.min(100, d.parte || 0)) : 0; }
  function consola(plat) { var p = String(plat || '').toUpperCase(); return CONSOLAS[p] || p; }

  // ── As caixas ───────────────────────────────────────────────────────────

  function caixa(i) {
    var b = semTraduzir(botao('tv-caixa tv-retro-caixa', [UI.arte(i, 'portrait'), semTraduzir(no('em', '', i.nome))],
      function () { UI.abrir('retro', { jogo: i.jogo }); }, function () { opcoes(i); }));
    b.__item = i;
    b.dataset.chave = i.chave;
    b.dataset.consola = String(i.jogo.platform || '').toUpperCase();
    b.setAttribute('aria-label', i.nome + ', ' + (CONSOLAS[b.dataset.consola] || b.dataset.consola));
    return b;
  }

  // O selo «na biblioteca» e o da transferência, sem refazer as caixas.
  function marcar(raiz) {
    raiz.querySelectorAll('.tv-retro-caixa').forEach(function (b) {
      var i = b.__item, d = descidas[i.chave], tem = !!noDisco(i.jogo);
      b.classList.toggle('na-biblioteca', tem);
      b.classList.toggle('a-descer', !!(d && !d.erro));
    });
  }

  function opcoes(i) {
    var tem = noDisco(i.jogo), o = [];
    if (tem) o.push({ nome: 'Play', fazer: function () { UI.fecharPainel(); jogar(tem); } });
    else if (!descidas[i.chave] || descidas[i.chave].erro) o.push({ nome: 'Add to library', fazer: function () { UI.fecharPainel(); adicionar(i); } });
    o.push({ nome: 'View game', fazer: function () { UI.fecharPainel(); UI.abrir('retro', { jogo: i.jogo }); } });
    o.push({ nome: 'Close', fazer: UI.fecharPainel });
    UI.abrirPainel({ titulo: i.nome, opcoes: o });
  }

  function jogar(doDisco) { UI.principal(doDisco); }

  // ── O ecrã GameBase ─────────────────────────────────────────────────────

  UI.ECRAS.gamebase = {
    nome: 'GameBase',
    montar: function (el, ecra) {
      ecra.dados.aba = ecra.dados.aba || 'destaques';
      ecra.acabadoDeAbrir = true;
      ecra.abas = UI.separadores(ABAS, ecra.dados.aba, function (id) { mudarAba(ecra, id); });
      ecra.abas.classList.add('tv-retro-abas');
      var procurar = botao('tv-ordem', [desenho('procurar'), no('span', '', t('Search'))], function () { UI.abrir('gamebase-procura'); });
      ecra.rolo = no('div', 'tv-rolo');
      ecra.rolo.dataset.rolo = '';
      el.append(UI.cabecalho('gamebase'), no('div', 'tv-filtros', [ecra.abas, grupo('linha', 'tv-ordens', [procurar])]), ecra.rolo);
      UI.fundo(null);
      encher(ecra);
      // As caixas «na biblioteca» precisam da lista do disco.
      if (!TV.consolas.length) TV.lerConsolas().then(function () { if (el.isConnected) marcar(el); }).catch(function () {});
    },
    voltou: function (ecra) { marcar(ecra.el); },
    focou: function (el, ecra) {
      if (el.__item) UI.fundo(el.__item);
      // Perto do fim da grelha vem a página seguinte.
      if (ecra.grelha && ecra.grelha.contains(el) && el.__item) {
        var caixas = ecra.grelha.querySelectorAll('.tv-retro-caixa');
        if ([].indexOf.call(caixas, el) >= caixas.length - 21) continuar(ecra);
      }
    },
    accao: function (nome, ecra) {
      if (nome === 'seccaoAnterior' || nome === 'seccaoSeguinte') {
        var ids = ABAS.map(function (a) { return a.id; });
        mudarAba(ecra, ids[(ids.indexOf(ecra.dados.aba) + (nome === 'seccaoSeguinte' ? 1 : -1) + ids.length) % ids.length]);
        return true;
      }
      if (nome === 'procurar') { UI.abrir('gamebase-procura'); return true; }
    },
    dicas: [['seccao', 'Change console']]
  };

  function mudarAba(ecra, id) {
    if (ecra.dados.aba === id) return;
    ecra.dados.aba = id;
    [].forEach.call(ecra.abas.children, function (b) { b.setAttribute('aria-pressed', b.dataset.chave === id ? 'true' : 'false'); });
    var noRolo = ecra.rolo.contains(document.activeElement);
    ecra.rolo.scrollTop = 0;
    UI.som('navegar');
    UI.fundo(null);
    encher(ecra);
    if (noRolo) Foco.focar(ecra.abas.querySelector('[aria-pressed="true"]'));
  }

  function aCarregar(ecra) {
    ecra.grelha = null;
    UI.trocar(ecra.rolo, [no('p', 'tv-a-carregar', t('Loading GameBase…'))]);
  }

  function falhou(ecra, tentar) {
    UI.trocar(ecra.rolo, [grupo('coluna', '', [UI.vazio('Could not load GameBase', 'Ludus did not answer. Try again.', 'Try again', tentar)])]);
    if (UI.topo() === ecra) Foco.focar(ecra.rolo.querySelector('[data-foco]'));
  }

  function encher(ecra) {
    var aba = ecra.dados.aba;
    aCarregar(ecra);
    if (aba === 'destaques') {
      lerDestaques().then(function (d) {
        if (!ecra.el.isConnected || ecra.dados.aba !== aba) return;
        var blocos = [];
        if ((d.featured || []).length) blocos.push(bloco('Highlights', d.featured.slice(0, 18)));
        (d.shelves || []).forEach(function (s) {
          if ((s.games || []).length) blocos.push(bloco(s.name, s.games.slice(0, 24), s.platform));
        });
        UI.trocar(ecra.rolo, blocos.length ? blocos : [UI.vazio('Nothing here yet', 'GameBase has no highlights right now. Pick a console above.', null)]);
        pronto(ecra);
      }).catch(function () { if (ecra.el.isConnected && ecra.dados.aba === aba) falhou(ecra, function () { encher(ecra); }); });
      return;
    }
    lerMais(aba).then(function (l) {
      if (!ecra.el.isConnected || ecra.dados.aba !== aba) return;
      ecra.grelha = grupo('grelha', 'tv-grelha', l.itens.map(caixa), true);
      ecra.fim = no('p', 'tv-a-carregar tv-retro-fim');
      contarFim(ecra, l);
      UI.trocar(ecra.rolo, l.itens.length ? [ecra.grelha, ecra.fim]
        : [UI.vazio('No games for this console', 'Try another console, or search by name.', null)]);
      pronto(ecra);
    }).catch(function () { if (ecra.el.isConnected && ecra.dados.aba === aba) falhou(ecra, function () { encher(ecra); }); });
  }

  function bloco(titulo, jogos, plat) {
    var caixas = jogos.map(function (g) { return caixa(itemDe(g)); });
    if (plat) {
      var todos = botao('tv-caixa tv-retro-todos', [no('span', '', t('See all')), semTraduzir(no('b', '', plat))], function () {
        var e = UI.topo();
        if (e && e.id === 'gamebase') mudarAba(e, plat);
      });
      todos.dataset.chave = 'todos:' + plat;
      caixas.push(todos);
    }
    var fila = grupo('linha', 'tv-linha-de-jogos', caixas, true);
    fila.dataset.rola = '';
    var b = no('section', 'tv-bloco', [semTraduzir(no('h2', '', titulo === 'Highlights' ? t(titulo) : titulo)), fila]);
    b.dataset.bloco = '';
    return b;
  }

  function contarFim(ecra, l) {
    var falta = l.total - l.itens.length;
    ecra.fim.textContent = falta > 0 ? t('Loading more games…') : '';
    ecra.fim.hidden = falta <= 0;
  }

  function continuar(ecra) {
    var aba = ecra.dados.aba, l = lista(aba);
    if (l.aLer || l.total === null || l.itens.length >= l.total) return;
    var antes = l.itens.length;
    lerMais(aba).then(function () {
      if (!ecra.el.isConnected || ecra.dados.aba !== aba || !ecra.grelha) return;
      l.itens.slice(antes).forEach(function (i) { ecra.grelha.append(caixa(i)); });
      contarFim(ecra, l);
      marcar(ecra.grelha);
    }).catch(function () {});
  }

  /* Ao abrir, o foco cai no cabeçalho enquanto os jogos não chegam: quando
   * chegam, passa para o primeiro. Depois disso fica onde a pessoa o pôs. */
  function pronto(ecra) {
    marcar(ecra.el);
    var primeiro = ecra.rolo.querySelector('[data-foco]');
    if (primeiro) primeiro.dataset.focoInicial = '';
    if (UI.topo() !== ecra) return;
    var deAbrir = ecra.acabadoDeAbrir;
    ecra.acabadoDeAbrir = false;
    if (primeiro && deAbrir && !ecra.rolo.contains(document.activeElement)) Foco.focar(primeiro);
    else if (!ecra.el.contains(document.activeElement)) UI.focarNoEcra();
  }

  // ── Procurar no GameBase ────────────────────────────────────────────────

  UI.ECRAS['gamebase-procura'] = {
    nome: 'Search GameBase',
    montar: function (el, ecra) {
      ecra.dados.texto = ecra.dados.texto || '';
      ecra.escrito = semTraduzir(no('output', 'tv-escrito'));
      var teclas = 'abcdefghijklmnopqrstuvwxyz0123456789'.split('').map(function (c) {
        return semTraduzir(botao('', c.toUpperCase(), function () { escrever(ecra, c); }));
      });
      teclas.push(botao('larga', t('Space'), function () { escrever(ecra, ' '); }),
        botao('larga', t('Erase'), function () { apagar(ecra); }),
        botao('larga', t('Clear'), function () { ecra.dados.texto = ''; procurar(ecra); }));
      teclas[0].dataset.focoInicial = '';
      ecra.grelha = grupo('grelha', 'tv-grelha', [], true);
      var rolo = no('div', 'tv-rolo', [ecra.grelha]);
      rolo.dataset.rolo = '';
      el.append(UI.cabecalho('gamebase-procura'), no('div', 'tv-procura', [
        no('div', '', [ecra.escrito, grupo('grelha', 'tv-teclas', teclas, true)]), rolo]));
      UI.fundo(null);
      procurar(ecra);
      if (!TV.consolas.length) TV.lerConsolas().then(function () { if (el.isConnected) marcar(el); }).catch(function () {});
    },
    voltou: function (ecra) { marcar(ecra.el); },
    focou: function (el) { if (el.__item) UI.fundo(el.__item); },
    accao: function (nome, ecra) {
      if (nome === 'ordenar') { apagar(ecra); return true; }
      if (nome === 'procurar') return true;
    },
    // O teclado físico também escreve aqui (ver o keydown do js/tv_page.js).
    escrever: function (ecra, c) { escrever(ecra, c); },
    apagar: function (ecra) { apagar(ecra); },
    dicas: [['ordenar', 'Erase']]
  };

  function escrever(ecra, c) {
    if (ecra.dados.texto.length >= 40) return;
    ecra.dados.texto += c;
    procurar(ecra);
  }
  function apagar(ecra) {
    UI.som('escrever');
    ecra.dados.texto = ecra.dados.texto.slice(0, -1);
    procurar(ecra);
  }

  // Espera-se que acabem de escrever: cada letra seria um pedido ao servidor.
  function procurar(ecra) {
    var texto = ecra.dados.texto;
    ecra.escrito.textContent = texto;
    ecra.escrito.dataset.dica = texto ? '' : t('Type the name of a game');
    clearTimeout(ecra.espera);
    var q = texto.trim();
    if (q.length < 2) {
      UI.trocar(ecra.grelha, q ? [no('p', 'tv-a-carregar', t('Keep typing…'))] : []);
      return;
    }
    ecra.espera = setTimeout(async function () {
      var d;
      try { d = await TV.pedir('/api/gamebase/games?platform=ALL&limit=60&q=' + encodeURIComponent(q)); } catch (e) { d = {}; }
      if (!ecra.el.isConnected || ecra.dados.texto.trim() !== q) return;
      var achados = Array.isArray(d.games) ? d.games.map(itemDe) : null;
      ecra.grelha.parentNode.scrollTop = 0;
      UI.trocar(ecra.grelha, achados === null ? [no('p', 'tv-a-carregar', t('Ludus did not answer. Try again.'))]
        : achados.length ? achados.map(caixa) : [no('p', 'tv-a-carregar', t('No results'))]);
      marcar(ecra.grelha);
    }, 280);
  }

  // ── A ficha de um jogo ──────────────────────────────────────────────────

  var fichas = {};
  function fichaDe(g) {
    var plat = String(g.platform || '').toUpperCase(), chave = plat + '|' + g.name;
    if (!fichas[chave]) {
      fichas[chave] = TV.pedir('/api/gamebase/ficha?name=' + encodeURIComponent(g.name) + '&platform=' + encodeURIComponent(plat))
        .then(function (d) { return d.ok && d.found ? d.details || {} : {}; })
        .catch(function () { delete fichas[chave]; return {}; });
    }
    return fichas[chave];
  }

  UI.ECRAS.retro = {
    nome: 'GameBase',
    montar: function (el, ecra) {
      var g = ecra.dados.jogo || {}, i = ecra.item = itemDe(g), plat = String(g.platform || '').toUpperCase();
      ecra.capa = no('div', 'tv-retro-capa', [UI.arte(i, 'portrait')]);
      ecra.capa.dataset.consola = plat;
      ecra.sub = semTraduzir(no('p', 'tv-sub', [CONSOLAS[plat] || plat].concat((g.genres || []).slice(0, 3)).join('  ·  ')));
      ecra.texto = semTraduzir(no('p', 'tv-descricao', ''));
      ecra.factos = no('div', 'tv-factos');
      ecra.barra = no('span', 'tv-barra grossa', [no('span')]);
      ecra.estado = no('div', 'tv-retro-estado', [semTraduzir(no('p', 'tv-sub')), ecra.barra]);
      ecra.botoes = grupo('linha', 'tv-botoes', []);
      el.append(UI.cabecalho('retro'), no('div', 'tv-centro-do-jogo tv-retro', [
        no('div', 'tv-retro-cima', [ecra.capa, no('div', 'tv-retro-texto', [
          semTraduzir(no('h2', 'tv-retro-nome', g.name || '')), ecra.sub, ecra.texto, ecra.factos])]),
        ecra.estado, ecra.botoes]));
      UI.fundo(i);
      desenharFicha(ecra);
      fichaDe(g).then(function (f) {
        if (!el.isConnected) return;
        ecra.ficha = f;
        desenharFicha(ecra);
      });
      if (!TV.consolas.length) TV.lerConsolas().then(function () { if (el.isConnected) desenharFicha(ecra); }).catch(function () {});
    },
    voltou: function (ecra) { UI.fundo(ecra.item); desenharFicha(ecra); },
    accao: function (nome) { if (nome === 'procurar') { UI.abrir('gamebase-procura'); return true; } }
  };

  function desenharFicha(ecra) {
    var i = ecra.item, g = i.jogo, f = ecra.ficha, d = descidas[i.chave], tem = noDisco(g);
    if (f) {
      ecra.texto.textContent = f.summary || t('There is no description of this game. GameBase only knows its name, console and genre.');
      var factos = [];
      var por = function (titulo, valor) { if (valor) factos.push(no('div', '', [no('small', '', t(titulo)), semTraduzir(no('b', '', String(valor)))])); };
      por('Release year', f.year || f.released);
      por('Developer', [].concat(f.developer || f.developers || []).slice(0, 2).join(', '));
      por('Publisher', [].concat(f.publisher || f.publishers || []).slice(0, 2).join(', '));
      ecra.factos.replaceChildren.apply(ecra.factos, factos);
    } else if (!ecra.texto.textContent) ecra.texto.textContent = t('Loading…');

    var aDescer = d && !d.erro;
    ecra.estado.hidden = !d;
    if (d) {
      ecra.estado.firstChild.textContent = d.erro || d.texto;
      ecra.estado.classList.toggle('erro', !!d.erro);
      ecra.barra.hidden = !aDescer;
      ecra.barra.firstChild.style.width = Math.max(2, Math.min(100, d.parte || 0)) + '%';
    }

    var botoes = [];
    if (tem) {
      botoes.push(botao('tv-botao principal', [desenho('jogar'), no('span', '', t('Play'))], function () { jogar(tem); }));
    } else if (aDescer) {
      botoes.push(botao('tv-botao principal a-descer', [desenho('transferir'), no('span', '', t('Downloading…'))], function () {
        UI.avisar('The game is downloading. You can leave this screen.');
      }));
    } else {
      botoes.push(botao('tv-botao principal', [desenho('juntar'), no('span', '', t(d && d.erro ? 'Try again' : 'Add to library'))], function () { adicionar(i); }));
    }
    botoes.push(botao('tv-botao', [desenho('biblioteca'), no('span', '', t('Library'))], function () { UI.irPara('biblioteca', { aba: 'consolas' }); }));
    if (!tem) botoes.push(botao('tv-botao', [desenho('consola'), no('span', '', t('Emulators'))], function () { UI.abrir('emuladores'); }));
    botoes[0].dataset.chave = 'principal';
    botoes[0].dataset.focoInicial = '';
    UI.trocar(ecra.botoes, botoes);
    if (UI.topo() === ecra && !ecra.el.contains(document.activeElement)) UI.focarNoEcra();
  }

  TV.gamebase = {
    normalizar: normalizar, itemDe: itemDe, pendentes: pendentes, estadoDe: estadoDe, parteDe: parteDe, consola: consola,
    abrir: function (i) { UI.abrir('retro', { jogo: i.jogo }); }, ver: verDescidas
  };
})();
