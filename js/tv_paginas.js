/* Ludus · o perfil e os emuladores, no modo TV
 *
 * O que a pessoa jogou e ganhou, e os emuladores de consola, sem sair do sofá.
 * Os números do perfil são os deste PC: os mesmos da biblioteca e das conquistas.
 */
(function () {
  'use strict';

  var TV = window.LudusTV, UI = TV.ui, t = TV.t;
  var no = UI.no, botao = UI.botao, grupo = UI.grupo, semTraduzir = UI.semTraduzir, desenho = UI.desenho;

  function bloco(titulo, fila) {
    fila.dataset.rola = '';
    var b = no('section', 'tv-bloco', [no('h2', '', t(titulo)), fila]);
    b.dataset.bloco = '';
    return b;
  }

  // ── Perfil ──────────────────────────────────────────────────────────────

  UI.ECRAS.perfil = {
    nome: 'Profile',
    montar: function (el, ecra) {
      ecra.rolo = no('div', 'tv-rolo');
      ecra.rolo.dataset.rolo = '';
      el.append(UI.cabecalho('perfil'), ecra.rolo);
      UI.fundo(TV.recentes()[0] || null);
      encherPerfil(ecra);
    },
    voltou: encherPerfil
  };

  function encherPerfil(ecra) {
    var p = TV.perfil(), pontos = null, jogados = TV.jogos.filter(function (i) { return Number(i.jogo.hours) > 0; });
    try { pontos = window.LudusCommunityPoints && window.LudusCommunityPoints.cached(); } catch (e) {}
    var soma = function (campo) { return jogados.reduce(function (s, i) { return s + (Number(i.jogo[campo]) || 0); }, 0); };
    var ganhas = [];
    Object.keys(TV.trofeus).forEach(function (k) {
      TV.trofeus[k].lista.forEach(function (a) { if (a.achieved) ganhas.push({ a: a, jogo: TV.trofeus[k] }); });
    });

    var numeros = [[jogados.length ? TV.numero(Math.round(soma('hours'))) + ' h' : '0 h', 'Time played'], [TV.numero(TV.jogos.length), 'Games in the library'],
      [TV.numeroDeTrofeus(ganhas.length), 'Achievements']];
    if (pontos && Number.isFinite(pontos.balance)) numeros.push([TV.numero(pontos.balance), 'Ludus Points']);
    var accoes = [botao('tv-botao principal', [desenho('trofeu'), no('span', '', t('Achievements'))], function () { UI.abrir('conquistas'); }),
      botao('tv-botao', [desenho('perfil'), no('span', '', t('Switch user'))], function () { UI.sairPara('/perfil'); })];
    accoes.forEach(function (b, n) { b.dataset.chave = 'accao' + n; });
    accoes[0].dataset.focoInicial = '';
    var cima = no('section', 'tv-de-quem', [UI.retrato(), no('div', '', [semTraduzir(no('h1', '', p.nome || t('Guest'))),
      no('div', 'tv-factos', numeros.map(function (n) { return no('div', '', [no('small', '', t(n[1])), semTraduzir(no('b', '', n[0]))]); })),
      grupo('linha', 'tv-botoes', accoes, true)])]);
    cima.dataset.topo = '';
    var saem = [cima];

    var mais = jogados.slice().sort(function (a, b) { return b.jogo.hours - a.jogo.hours; }).slice(0, 12);
    if (mais.length) {
      saem.push(bloco('Most played', grupo('linha', 'tv-linha-de-jogos com-horas', mais.map(function (i) {
        var b = UI.caixaDeJogo(i);
        b.append(semTraduzir(no('small', 'tv-horas', TV.numero(i.jogo.hours) + ' h')));
        return b;
      }), true)));
    }
    ganhas = ganhas.filter(function (g) { return g.a.unlocked_at; }).sort(function (x, y) { return y.a.unlocked_at - x.a.unlocked_at; }).slice(0, 12);
    if (ganhas.length) {
      saem.push(bloco('Latest achievements', grupo('linha', 'tv-cartoes baixos', ganhas.map(function (g) {
        var img = null;
        if (/^(https?:\/\/|\/)/.test(g.a.icon || '')) { img = no('img'); img.alt = ''; img.loading = 'lazy'; img.src = g.a.icon; }
        var b = semTraduzir(botao('tv-cartao de-conquista-da-loja ' + TV.raridade(g.a), [img, no('small', '', g.jogo.nome), no('span', '', g.a.name || g.a.id)],
          function () { UI.abrir('conquistas-jogo', { appid: g.jogo.appid }); }));
        b.dataset.chave = g.jogo.appid + ':' + g.a.id;
        return b;
      }), true)));
    }
    UI.trocar(ecra.rolo, saem);
  }

  // ── Emuladores ──────────────────────────────────────────────────────────

  UI.ECRAS.emuladores = {
    nome: 'Emulators',
    montar: function (el, ecra) {
      ecra.lista = grupo('coluna', 'tv-lista estreita', [], true);
      var rolo = no('div', 'tv-rolo', [no('p', 'tv-a-carregar', t('Each console opens in its own emulator. Install the ones you need once, and the games open from the Consoles tab.')), ecra.lista]);
      rolo.dataset.rolo = '';
      el.append(UI.cabecalho('emuladores'), rolo);
      UI.fundo(null);
      lerEmuladores(ecra);
      ecra.relogio = setInterval(function () { if (ecra.aInstalar && !document.hidden) lerEmuladores(ecra); }, 1000);
    },
    saiu: function (ecra) { if (UI.topo() !== ecra) clearInterval(ecra.relogio); }
  };

  async function lerEmuladores(ecra) {
    if (ecra.aLer) return;
    ecra.aLer = true;
    var r;
    try { r = await Promise.all([TV.pedir('/api/emulador/estado'), TV.pedir('/api/emulador/jogos')]); } catch (e) { r = null; }
    ecra.aLer = false;
    if (!ecra.el.isConnected) { clearInterval(ecra.relogio); return; }
    if (!r || !r[0].__ok || !r[1].__ok) {
      if (!ecra.lista.children.length) UI.trocar(ecra.lista, [UI.vazio('Could not read the emulators', 'Ludus did not answer. Try again.', 'Try again', function () { lerEmuladores(ecra); })]);
      if (UI.topo() === ecra) UI.focarNoEcra();
      return;
    }
    var casa = r[0], nomes = r[1].systems || {}, todos = emuladores(casa, r[1].emulators || {}, nomes);
    ecra.aInstalar = todos.some(function (e) { return e.parte !== null; });
    UI.trocar(ecra.lista, todos.map(linha));
    if (UI.topo() === ecra && !ecra.lista.contains(document.activeElement)) UI.focarNoEcra();
  }

  /* O do Ludus e os de fora, com a mesma forma. `parte` é quanto já desceu, ou
   * null se não está a instalar. */
  function emuladores(casa, fora, nomes) {
    var deFora = {}, saem = [];
    Object.keys(fora).forEach(function (k) { (fora[k].systems || []).forEach(function (s) { deFora[s] = true; }); });
    saem.push({
      chave: 'ludus', nome: 'Ludus', sistemas: Object.keys(nomes).filter(function (s) { return !deFora[s]; }).map(function (s) { return nomes[s]; }),
      pronto: !!casa.installed, auto: true, mb: casa.sizeMB, erro: casa.estado === 'erro',
      parte: casa.estado === 'a_descarregar' ? (casa.total ? casa.feitos / casa.total * 100 : 0) : null,
      instalar: '/api/emulador/instalar', remover: casa.installed ? '/api/emulador/desinstalar' : ''
    });
    Object.keys(fora).forEach(function (k) {
      var e = fora[k], i = e.installing || {}, aAndar = i.fase === 'a descarregar' || i.fase === 'a extrair';
      saem.push({
        chave: k, nome: e.name, sistemas: (e.systems || []).map(function (s) { return nomes[s] || s; }), pronto: !!e.ready, auto: !!e.auto, mb: e.autoSizeMB, erro: i.fase === 'erro',
        parte: aAndar ? (i.total ? Math.min(100, i.feitos / i.total * 100) : 0) : null,
        // Só se apaga o que foi o Ludus a instalar.
        instalar: '/api/emulador/externos/' + k + '/instalar', remover: e.managed ? '/api/emulador/externos/' + k + '/desinstalar' : ''
      });
    });
    return saem;
  }

  function estado(e) {
    if (e.parte !== null) return t('Installing…') + ' ' + Math.round(e.parte) + '%';
    if (e.pronto) return t('Ready');
    if (e.erro) return t('Could not install. Try again.');
    return e.auto ? t('Install') + (e.mb ? ' · ' + e.mb + ' MB' : '') : t('Needs to be set up on the PC');
  }

  function linha(e) {
    var meio = no('span', 'meio', [semTraduzir(no('strong', '', e.nome)), semTraduzir(no('small', '', e.sistemas.join(' · ')))]);
    if (e.parte !== null) { var barra = no('span', 'tv-barra', [no('span')]); barra.firstChild.style.width = e.parte + '%'; meio.append(barra); }
    var b = botao('tv-item de-emulador' + (e.pronto ? ' feita' : ''), [desenho('consola'), meio, semTraduzir(no('b', 'tv-situacao', estado(e)))], function () { tratar(e); });
    b.dataset.chave = e.chave;
    return b;
  }

  function tratar(e) {
    if (e.parte !== null) return;
    var fechar = { nome: 'Close', fazer: UI.fecharPainel };
    if (e.pronto) {
      UI.abrirPainel({ titulo: e.nome, texto: t('This emulator is ready. The games open from the Consoles tab.'), opcoes: (e.remover ? [{ nome: 'Uninstall', perigo: true, fazer: function () {
        UI.fecharPainel();
        pedirAoEmulador(e.remover, 'Could not uninstall it.');
      } }] : []).concat([fechar]).reverse() });
    } else if (e.auto) pedirAoEmulador(e.instalar, 'Could not install. Try again.');
    else {
      UI.abrirPainel({ titulo: e.nome, texto: t('This one is downloaded from its own site, and then you tell Ludus where it is. That needs a mouse.'), opcoes: [
        { nome: 'Open the Emulator page', fazer: function () { UI.sairPara('/emulador'); } }, fechar] });
    }
  }

  async function pedirAoEmulador(url, erro) {
    try {
      var d = await TV.pedir(url, {});
      if (!d.ok) UI.avisar(erro, true);
    } catch (e) { UI.avisar('Ludus did not answer. Try again.', true); }
    if (UI.topo().id === 'emuladores') lerEmuladores(UI.topo());
  }

  TV.emuladores = { juntar: emuladores };
})();
