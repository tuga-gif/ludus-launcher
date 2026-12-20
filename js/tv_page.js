/* Ludus · modo TV, os ecrãs
 *
 * Um Ludus à parte, para o sofá: os jogos numa fila de mosaicos em cima, a arte
 * do escolhido a encher o ecrã, e em baixo o botão Jogar e os cartões dele. As
 * páginas estão no menu que sobe do fundo, como no resto da app.
 *
 * Os ecrãs empilham-se (`abrir` e `recuar`). Os de baixo ficam escondidos e
 * não se destroem: voltar atrás dá exactamente o sítio de onde se saiu.
 *
 * Comando, teclado e rato acabam todos em `accao()`, com os mesmos nomes.
 */
(function () {
  'use strict';

  var TV = window.LudusTV, Foco = window.LudusFoco, Comando = window.LudusComando, D = TV.descarga;
  var t = TV.t, pedir = TV.pedir;
  var $ = function (id) { return document.getElementById(id); };
  var NOMES_DAS_LINGUAS = {pt: 'Português (Portugal)', br: 'Português (Brasil)', en: 'English', es: 'Español', fr: 'Français', ru: 'Русский'};
  var janela = (window.ludus && window.ludus.window) || null;

  function som(nome) { if (window.LudusSons) window.LudusSons.tocar(nome); }
  function vibrar(forca, duracao) { if (TV.preferencias.vibrar) Comando.vibrar(forca, duracao); }

  // ── Construir ───────────────────────────────────────────────────────────

  function no(tag, classe, dentro) {
    var el = document.createElement(tag);
    if (classe) el.className = classe;
    if (Array.isArray(dentro)) dentro.forEach(function (x) { if (x) el.append(x); });
    else if (dentro != null) el.textContent = dentro;
    return el;
  }

  /* Um sítio onde o foco pára. `fazer` é o que a cruz faz; `opcoes` o que o
   * botão Options abre. */
  function botao(classe, dentro, fazer, opcoes) {
    var b = no('button', classe, dentro);
    b.type = 'button';
    b.tabIndex = -1;
    b.dataset.foco = '';
    if (fazer) b.addEventListener('click', fazer);
    if (opcoes) b.__opcoes = opcoes;
    return b;
  }

  function grupo(tipo, classe, dentro, lembra) {
    var g = no('div', classe, dentro);
    g.dataset.grupo = tipo;
    // Nestas, quem chega de fora entra pelo primeiro: é o botão principal.
    if (/^tv-(botoes|cartoes)/.test(classe)) g.dataset.doInicio = '';
    if (lembra) g.dataset.lembra = '';
    return g;
  }

  function semTraduzir(el) { el.setAttribute('translate', 'no'); return el; }

  // Desenhos nossos, todos na mesma grelha de 24.
  var DESENHOS = {
    loja: '<path d="M4 9l1.5-5h13L20 9M5 9v11h14V9M9 13h6"/>',
    biblioteca: '<rect x="3.5" y="4" width="4.5" height="16" rx="1"/><rect x="10" y="4" width="4.5" height="16" rx="1"/><path d="M16.8 5l3.4.9-3.2 14-3.4-.9"/>',
    transferir: '<path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M4.5 20h15"/>',
    procurar: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    definicoes: '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1l2-1.5-2-3.4-2.3 1a7 7 0 0 0-1.7-1L16.5 3h-4l-.4 2.6a7 7 0 0 0-1.7 1l-2.3-1-2 3.4L5 11a7 7 0 0 0 0 2l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 1.7 1l.4 2.6h4l.4-2.6a7 7 0 0 0 1.7-1l2.3 1 2-3.4-2-1.5c.1-.3.1-.7.1-1z"/>',
    inicio: '<path d="M4 11l8-7 8 7v9h-5.5v-5.5h-5V20H4z"/>',
    jogo: '<rect x="2.5" y="7" width="19" height="11" rx="5"/><path d="M7.5 10.5v4M5.5 12.5h4"/><circle cx="15.5" cy="13.8" r=".6"/><circle cx="17.8" cy="11.4" r=".6"/>',
    consola: '<rect x="2.5" y="8" width="19" height="8" rx="2"/><path d="M6.5 12h4M17 12h.01M14 12h.01"/>',
    som: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>',
    mudo: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5"/>',
    energia: '<path d="M12 3.5v8M7 6.6a7.5 7.5 0 1 0 10 0"/>',
    perfil: '<circle cx="12" cy="8.5" r="4"/><path d="M4.5 20.5c0-4 3.4-6 7.5-6s7.5 2 7.5 6"/>',
    trofeu: '<path d="M7.5 4h9v4.5a4.5 4.5 0 0 1-9 0zM7.5 5.5H4.5V7a3 3 0 0 0 3 3M16.5 5.5h3V7a3 3 0 0 1-3 3M12 13v4M8.5 20h7M10 17h4v3h-4z"/>',
    jogar: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>',
    mais: '<circle cx="5.5" cy="12" r="1.1" fill="currentColor"/><circle cx="12" cy="12" r="1.1" fill="currentColor"/><circle cx="18.5" cy="12" r="1.1" fill="currentColor"/>',
    parar: '<path d="M8.5 5.5v13M15.5 5.5v13"/>',
    certo: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    sino: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2.2 2.2 0 0 0 4 0"/>',
    disco: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M3.5 14.5h17M17 17h.01"/>',
    sair: '<path d="M13 4h7v7M20 4l-9 9M17 14v6H4V7h6"/>',
    juntar: '<path d="M12 5v14M5 12h14"/>',
    cruz: '<path d="M5 5l14 14M19 5L5 19"/>', circulo: '<circle cx="12" cy="12" r="8"/>',
    quadrado: '<rect x="5" y="5" width="14" height="14"/>', triangulo: '<path d="M12 4l9 16H3z"/>',
    tracos: '<path d="M5 7h14M5 12h14M5 17h14"/>',
    comunidade: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19c0-3.3 2.7-5.2 6-5.2s6 1.9 6 5.2M15.5 5.6a3.2 3.2 0 0 1 0 5.9M17.5 14.2c2.1.6 3.5 2.2 3.5 4.8"/>'
  };
  function desenho(nome) {
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    s.innerHTML = DESENHOS[nome];        // só o que está escrito aqui em cima
    return s;
  }

  // ── Imagens ─────────────────────────────────────────────────────────────

  var aVista = new IntersectionObserver(function (entradas) {
    entradas.forEach(function (e) {
      if (!e.isIntersecting) return;
      aVista.unobserve(e.target);
      pintar(e.target);
    });
  }, { rootMargin: '500px', scrollMargin: '500px' });

  function pintar(caixa) {
    var img = caixa.querySelector('img');
    TV.arte(caixa.__item, caixa.__forma, function () { return caixa.isConnected; }).then(function (url) {
      img.onload = function () { caixa.classList.add('com-arte'); };
      img.src = url;
    }).catch(function () {});            // sem arte fica o nome
  }

  function arte(i, forma) {
    var img = no('img');
    img.alt = '';
    img.decoding = 'async';
    var caixa = semTraduzir(no('span', 'tv-img', [no('i', '', i.nome), img]));
    caixa.__item = i;
    caixa.__forma = forma;
    aVista.observe(caixa);
    return caixa;
  }

  var artes = document.querySelectorAll('.tv-arte'), arteVista = 0, fundoDe = '', esperaDoFundo = null;

  function fundo(i) {
    var chave = i ? i.chave : '';
    if (chave === fundoDe) return;
    fundoDe = chave;
    clearTimeout(esperaDoFundo);
    // Quem passa depressa pela fila não faz descarregar vinte fundos.
    esperaDoFundo = setTimeout(function () {
      var ainda = function () { return fundoDe === chave; };
      var apagar = function () { if (ainda()) artes.forEach(function (a) { a.classList.remove('vista'); }); };
      if (!i) { apagar(); return; }
      // Das consolas só há capas, que ficam desfocadas por trás.
      var soCapa = i.tipo === 'consola' || i.tipo === 'retro';
      TV.arte(i, soCapa ? 'portrait' : 'hero', ainda)
        .then(function (url) { return { url: url, capa: soCapa }; })
        .catch(function () { return TV.arte(i, 'portrait', ainda).then(function (url) { return { url: url, capa: true }; }); })
        .then(function (a) {
          if (!ainda()) return;
          var seguinte = artes[1 - arteVista];
          seguinte.onload = function () {
            if (!ainda()) return;
            seguinte.classList.add('vista');
            artes[arteVista].classList.remove('vista');
            arteVista = 1 - arteVista;
          };
          seguinte.classList.toggle('capa', a.capa);
          seguinte.src = a.url;
        }).catch(apagar);
    }, 200);
  }

  // ── A pilha de ecrãs ────────────────────────────────────────────────────

  var ECRAS = {}, pilha = [];
  function topo() { return pilha[pilha.length - 1]; }

  function abrir(id, dados) {
    var de = topo();
    if (de && ECRAS[de.id].saiu) ECRAS[de.id].saiu(de);
    if (de) { de.foco = document.activeElement; de.chave = de.foco && de.foco.dataset.chave; de.el.hidden = true; }
    var ecra = { id: id, dados: dados || {}, el: no('section', 'tv-ecra') };
    ecra.el.dataset.ecra = id;
    ecra.el.setAttribute('aria-label', t(ECRAS[id].nome));
    $('tv-ecras').append(ecra.el);
    pilha.push(ecra);
    document.body.dataset.ecra = id;
    ECRAS[id].montar(ecra.el, ecra);
    focarNoEcra();
    desenharDicas();
    guardarSitio();
    return ecra;
  }

  function recuar() {
    if (pilha.length < 2) return false;
    var sai = pilha.pop();
    if (ECRAS[sai.id].saiu) ECRAS[sai.id].saiu(sai);
    sai.el.remove();
    var e = topo();
    e.el.hidden = false;
    document.body.dataset.ecra = e.id;
    if (ECRAS[e.id].voltou) ECRAS[e.id].voltou(e);
    // O ecrã pode ter-se redesenhado: a mesma coisa procura-se pela chave.
    var alvo = e.foco && e.el.contains(e.foco) ? e.foco : e.chave && e.el.querySelector('[data-chave="' + CSS.escape(e.chave) + '"]');
    if (alvo) Foco.focar(alvo); else focarNoEcra();
    desenharDicas();
    guardarSitio();
    return true;
  }

  function irParaOInicio() {
    while (pilha.length > 1) recuar();
  }

  /* Ir a outro ecrã do mesmo nível não empilha: Biblioteca, Loja e Troféus
   * abrem sempre a um círculo do início. */
  function irPara(id, dados) {
    if (topo().id === id && !dados) return;
    irParaOInicio();
    if (id !== 'inicio') abrir(id, dados);
  }

  function focarNoEcra() {
    // No arranque pode ainda não haver ecrã nenhum; quem o abrir dá-lhe o foco.
    if (camada() !== 'ecra' || !pilha.length) return;
    var e = topo(), el = e.el.querySelector('[data-foco-inicial]');
    // Sem um sítio marcado, o conteúdo antes do cabeçalho.
    var corpo = e.el.querySelector('[data-rolo]');
    if (!el || !el.getClientRects().length) el = (corpo && Foco.primeiro(corpo)) || Foco.primeiro(e.el);
    if (el) Foco.focar(el);
  }

  /* Redesenha uma parte do ecrã sem perder o foco de quem lá está. */
  function trocar(alvo, filhos) {
    var de = alvo.contains(document.activeElement) && document.activeElement;
    var chave = de && de.dataset.chave;
    alvo.replaceChildren.apply(alvo, filhos);
    if (!de) return;
    var outra = (chave && alvo.querySelector('[data-chave="' + CSS.escape(chave) + '"]')) || alvo.querySelector('[data-foco]');
    if (outra) Foco.focar(outra); else focarNoEcra();
  }

  function guardarSitio() {
    try {
      sessionStorage.setItem('ludus_tv_sitio', JSON.stringify({
        pilha: pilha.map(function (e) { return { id: e.id, dados: e.dados }; }), inicio: inicio.chave, aba: inicio.aba
      }));
    } catch (e) {}
  }

  function sairPara(url) { guardarSitio(); location.href = url; }

  // ── Barra de cima ───────────────────────────────────────────────────────

  function retrato() {
    var p = TV.perfil(), r = semTraduzir(no('span', 'tv-retrato', p.nome ? p.nome[0].toUpperCase() : ''));
    if (!p.nome) r.append(desenho('perfil'));
    if (p.avatar) {
      var img = no('img');
      img.alt = '';
      img.onerror = function () { img.remove(); };
      img.src = p.avatar;
      r.append(img);
    }
    return r;
  }

  function redondo(nome, rotulo, fazer, aqui) {
    var b = botao('tv-redondo', [desenho(nome)], fazer);
    b.setAttribute('aria-label', t(rotulo));
    if (aqui) b.setAttribute('aria-pressed', 'true');
    return b;
  }

  function cabecalho(id, meio) {
    var marca = no('img', 'tv-marca');
    marca.src = '/img/logo_ludus.png';
    marca.alt = 'Ludus';
    var eu = botao('tv-redondo tv-eu', [retrato()], abrirPerfil);
    eu.setAttribute('aria-label', t('Profile'));
    var pontos = semTraduzir(no('span', 'tv-pontos', [no('b'), no('small', '', 'LP')]));
    mostrarPontos(pontos);
    return no('header', 'tv-cabeca', [marca, meio || no('h1', '', t(ECRAS[id].nome)), grupo('linha', 'tv-canto', [
      pontos, redondo('procurar', 'Search', function () { if (topo().id !== 'procura') abrir('procura'); }, id === 'procura'),
      redondo('definicoes', 'Settings', function () { irPara('definicoes'); }, id === 'definicoes'),
      eu, semTraduzir(no('time', 'tv-relogio', TV.hora()))
    ])]);
  }

  // Os Ludus Points de quem tem conta. Quem os vai buscar é o
  // js/tempo_comunidade.js; aqui só se mostra o último saldo conhecido.
  function mostrarPontos(onde) {
    var p = null;
    try { p = window.LudusCommunityPoints && window.LudusCommunityPoints.cached(); } catch (e) {}
    onde.hidden = !p || !Number.isFinite(p.balance);
    if (!onde.hidden) onde.firstChild.textContent = TV.numero(p.balance);
  }
  document.addEventListener('ludus-points', function () { document.querySelectorAll('.tv-pontos').forEach(mostrarPontos); });

  function contarDescargas(onde) {
    var n = TV.descargas.filter(D.aCorrer).length;
    (onde || document).querySelectorAll('.tv-quantas').forEach(function (b) { b.textContent = n ? String(n) : ''; });
  }

  function separadores(nomes, qual, mudar) {
    return grupo('linha', 'tv-separadores', nomes.map(function (n) {
      var b = botao('tv-separador', t(n.nome), function () { mudar(n.id); });
      b.setAttribute('aria-pressed', n.id === qual ? 'true' : 'false');
      b.dataset.chave = n.id;
      return b;
    }));
  }

  // ── Estado de um jogo ───────────────────────────────────────────────────

  function estadoDe(i) {
    if (i.tipo === 'retro') return TV.gamebase ? TV.gamebase.estadoDe(i) : '';
    if (i.tipo === 'consola') return i.jogo.mode === 'nenhum' ? 'Not playable yet' : '';
    if (i.tipo === 'loja') return '';
    if (i.jogo.playing) return 'Playing now';
    if (i.jogo.canLaunch) return '';
    return i.jogo.installed ? 'No application was found to launch.' : 'Not installed';
  }

  function rotuloPrincipal(i) {
    if (i.tipo === 'consola') return 'Play';
    if (i.tipo === 'retro') return 'View game';
    if (i.jogo.playing) return 'Go to the game';
    return i.jogo.canLaunch ? 'Play' : 'Download';
  }

  function principal(i) {
    if (i.tipo === 'consola') { jogarConsola(i); return; }
    if (i.tipo === 'retro') { abrir('retro', { jogo: i.jogo }); return; }
    if (i.jogo.playing) { abrirSessao(i, 'Playing now'); return; }
    if (i.jogo.canLaunch) { jogarPC(i); return; }
    transferir(i);
  }

  // A cena está no js/tv_transferencias.js.
  function transferir(i) { abrir('obter', { appid: i.appid, nome: i.nome }); }

  function opcoesDoJogo(i) {
    var o = [];
    if (i.tipo !== 'loja') o.push({ nome: rotuloPrincipal(i), fazer: function () { fecharPainel(); principal(i); } });
    if (i.appid && topo().id !== 'ficha') o.push({ nome: 'View in store', fazer: function () { fecharPainel(); abrirFicha(i); } });
    if (TV.trofeus[i.appid]) o.push({ nome: 'Achievements', fazer: function () { fecharPainel(); abrir('conquistas-jogo', { appid: i.appid }); } });
    if (i.tipo === 'pc' && i.jogo.canLaunch) o.push({ nome: 'Controller setup', fazer: function () { abrirComandoDoJogo(i); } });
    if (i.tipo === 'pc') o.push({ nome: 'Hide from the library', fazer: function () { esconder(i); } });
    o.push({ nome: 'Close', fazer: fecharPainel });
    abrirPainel({ titulo: i.nome, opcoes: o });
  }

  async function esconder(i) {
    fecharPainel();
    try {
      var d = await pedir('/api/biblioteca/hide/' + encodeURIComponent(i.jogo.id), { hidden: true });
      if (!d.ok) throw new Error('esconder');
      TV.jogos = TV.jogos.filter(function (x) { return x.chave !== i.chave; });
      actualizarEcras();
      avisar('Hidden. You can bring it back from the library, under Hidden.');
    } catch (e) { avisar('Could not hide the game.', true); }
  }

  // O ecrã está no js/tv_jogo.js.
  function abrirFicha(i) { abrir('ficha', { appid: i.appid, nome: i.nome }); }

  // ── Início ──────────────────────────────────────────────────────────────

  var inicio = { aba: 'jogos', chave: '' };
  // O comando já não tem separador no início: testa-se nas definições.
  var ABAS = [{ id: 'jogos', nome: 'Games' }, { id: 'consolas', nome: 'Consoles' }];
  // As medidas da fila no css/tv_page.css, em unidades `--u`.
  var MOSAICO = 6, FOLGA = 0.9;

  ECRAS.inicio = {
    nome: 'Home screen',
    dicas: [['seccao', 'Change tab']],
    montar: function (el, ecra) {
      ecra.abas = separadores(ABAS, inicio.aba, mudarAba);
      ecra.fila = grupo('linha', 'tv-mosaicos', [], true);
      ecra.centro = no('div', 'tv-centro-do-jogo');
      ecra.palco = no('div', 'tv-palco', [ecra.fila, ecra.centro]);
      ecra.comando = no('div', 'tv-montra');
      ecra.el = el;
      el.append(cabecalho('inicio', ecra.abas), ecra.palco, ecra.comando);
      desenharInicio(ecra);
    },
    voltou: desenharInicio,
    saiu: function () { TV.montraDoComando.fechar(); },
    focou: function (el, ecra) {
      if (inicio.aba === 'comando') return;
      ecra.el.classList.toggle('em-baixo', !!el.closest('.tv-cartoes'));
      if (el.classList.contains('tv-mosaico')) escolherMosaico(ecra, el);
    },
    accao: function (nome, ecra) {
      if (nome === 'seccaoAnterior' || nome === 'seccaoSeguinte') {
        var ids = ABAS.map(function (a) { return a.id; });
        mudarAba(ids[(ids.indexOf(inicio.aba) + (nome === 'seccaoSeguinte' ? 1 : -1) + ids.length) % ids.length]);
        return true;
      }
      if (inicio.aba === 'comando') {
        if (nome === 'voltar') { abrirCentro(); return true; }
        return false;
      }
      // Os gatilhos vão de uma ponta à outra da fila.
      if ((nome === 'saltarAtras' || nome === 'saltarFrente') && ecra.fila.contains(document.activeElement)) {
        Foco.focar(nome === 'saltarAtras' ? ecra.fila.firstChild : ecra.fila.lastChild);
        return true;
      }
      // O círculo, a meio do ecrã, sobe primeiro à fila dos jogos.
      if (nome === 'voltar') {
        if (ecra.fila.contains(document.activeElement)) abrirCentro(); else Foco.focar(ecra.actual || ecra.fila.firstChild);
        return true;
      }
    }
  };

  function mudarAba(aba) {
    if (aba === inicio.aba) return;
    inicio.aba = aba;
    inicio.chave = '';
    var ecra = pilha[0], noTopo = ecra.abas.contains(document.activeElement);
    [].forEach.call(ecra.abas.children, function (b) { b.setAttribute('aria-pressed', b.dataset.chave === aba ? 'true' : 'false'); });
    ecra.fila.__ultimo = null;
    ecra.el.classList.remove('em-baixo');
    desenharInicio(ecra);
    som('navegar');
    if (!noTopo) Foco.focar(aba === 'comando' ? Foco.primeiro(ecra.comando) : ecra.actual);
  }

  /* O separador do comando não tem jogos: é o próprio comando, ao vivo. */
  function desenharInicio(ecra) {
    var doComando = inicio.aba === 'comando';
    ecra.palco.hidden = doComando;
    ecra.comando.hidden = !doComando;
    if (!doComando) { TV.montraDoComando.fechar(); desenharMosaicos(ecra); return; }
    fundo(null);
    TV.montraDoComando.abrir(ecra.comando);
    guardarSitio();
  }

  // Os jogos de consola no disco, e à frente os que estão a descer do GameBase.
  function consolasEPendentes() {
    return (TV.gamebase ? TV.gamebase.pendentes() : []).concat(TV.consolas);
  }

  function atalhosDoInicio() {
    if (inicio.aba === 'consolas') {
      return { antes: [], depois: [
        { chave: 'a:gamebase', nome: 'GameBase', icone: 'loja', texto: 'Console classics to add to your library.', fazer: function () { abrir('gamebase'); } },
        { chave: 'a:emulador', nome: 'Emulator', icone: 'consola', texto: 'Install the emulator and choose the external ones.', fazer: function () { abrir('emuladores'); } }
      ] };
    }
    return {
      antes: [{ chave: 'a:loja', nome: 'Store', icone: 'loja', texto: 'Find your next game.', fazer: function () { abrir('loja'); } }],
      depois: [
        { chave: 'a:transferencias', nome: 'Downloads', icone: 'transferir', texto: 'See what is downloading.', fazer: function () { abrir('transferencias'); } },
        { chave: 'a:biblioteca', nome: 'Library', icone: 'biblioteca', texto: 'All your games in one place.', fazer: function () { abrir('biblioteca'); } },
        { chave: 'a:comunidade', nome: 'Community', icone: 'comunidade', texto: 'Posts, rankings and who is playing.', fazer: function () { abrir('comunidade'); } }
      ]
    };
  }

  function desenharMosaicos(ecra) {
    var atalhos = atalhosDoInicio();
    var jogos = (inicio.aba === 'consolas' ? consolasEPendentes() : TV.recentes()).slice(0, 14);
    var tudo = atalhos.antes.concat(jogos, atalhos.depois);
    if (!tudo.some(function (x) { return x.chave === inicio.chave; })) inicio.chave = (jogos[0] || tudo[0]).chave;

    var tinhaFoco = ecra.fila.contains(document.activeElement);
    var antigos = {};
    [].forEach.call(ecra.fila.children, function (b) { antigos[b.dataset.chave] = b; });
    ecra.fila.replaceChildren.apply(ecra.fila, tudo.map(function (x) {
      var b = antigos[x.chave];
      if (!b) {
        b = semTraduzir(botao('tv-mosaico', [x.icone ? no('span', 'tv-atalho', [desenho(x.icone), x.icone === 'transferir' ? no('b', 'tv-quantas') : null]) : arte(x, 'portrait'), no('em', '', x.icone ? t(x.nome) : x.nome)],
          function () { if (b.__x.icone) b.__x.fazer(); else principal(b.__x); },
          function () { if (!b.__x.icone) opcoesDoJogo(b.__x); }));
        b.dataset.chave = x.chave;
        b.setAttribute('aria-label', x.icone ? t(x.nome) : x.nome);
        if (x.tipo === 'retro') { b.classList.add('tv-a-descer'); b.insertBefore(no('span', 'tv-barra', [no('span')]), b.lastChild); }
      }
      b.__x = x;
      if (x.tipo === 'retro') b.querySelector('.tv-barra > span').style.width = TV.gamebase.parteDe(x) + '%';
      if (x.chave === inicio.chave) b.dataset.focoInicial = ''; else delete b.dataset.focoInicial;
      return b;
    }));
    var este = [].filter.call(ecra.fila.children, function (b) { return b.dataset.chave === inicio.chave; })[0];
    contarDescargas(ecra.fila);
    ecra.fila.__ultimo = este;
    escolherMosaico(ecra, este);
    if (tinhaFoco) Foco.focar(este);
  }

  function escolherMosaico(ecra, b) {
    if (ecra.actual !== b) {
      if (ecra.actual) ecra.actual.classList.remove('aberto');
      ecra.actual = b;
    }
    b.classList.add('aberto');
    inicio.chave = b.dataset.chave;
    var onde = [].indexOf.call(ecra.fila.children, b);
    // A fila anda por baixo do mosaico aberto; nos primeiros fica parada.
    var parados = 3, saltos = Math.max(0, onde - parados);
    ecra.fila.style.transform = 'translate3d(calc(var(--u)*' + (-saltos * (MOSAICO + FOLGA)).toFixed(2) + '),0,0)';
    // Só se redesenha quando há o que mudar: a biblioteca relê-se a cada volta
    // de um jogo, e trocar o botão Jogar por outro igual tirava-lhe o foco.
    var g = b.__x.jogo || {}, tr = TV.trofeus[b.__x.appid];
    var assinatura = JSON.stringify([inicio.chave, g.playing, g.canLaunch, g.installed, g.last_played, g.hours, tr && tr.feitos]);
    // O fundo não: outro ecrã pode tê-lo mudado entretanto.
    fundo(b.__x.icone ? null : b.__x);
    if (ecra.centroDe === assinatura) return;
    ecra.centroDe = assinatura;
    desenharCentroDoJogo(ecra, b.__x);
    guardarSitio();
  }

  function logotipo(i) {
    var caixa = semTraduzir(no('div', 'tv-logo'));
    caixa.append(no('h1', i.nome.length > 28 ? 'comprido' : '', i.nome));
    if (!/^\d+$/.test(i.appid)) return caixa;
    var img = no('img'), tentativas = [
      'https://cdn.cloudflare.steamstatic.com/steam/apps/' + i.appid + '/logo.png',
      '/api/img?appid=' + i.appid + '&type=logo&nocdn=1'
    ];
    img.alt = i.nome;
    img.onload = function () { caixa.classList.add('com-logo'); };
    img.onerror = function () { if (tentativas.length) img.src = tentativas.shift(); else img.remove(); };
    img.src = tentativas.shift();
    caixa.append(img);
    return caixa;
  }

  function pilulaPrincipal(i) {
    var r = rotuloPrincipal(i);
    var b = botao('tv-botao principal', [desenho(r === 'Download' || i.tipo === 'retro' ? 'transferir' : 'jogar'), no('span', '', t(r))], function () { principal(i); }, function () { opcoesDoJogo(i); });
    b.dataset.chave = 'principal';
    return b;
  }

  function desenharCentroDoJogo(ecra, x) {
    if (x.icone) {
      trocar(ecra.centro, [
        no('div', 'tv-logo', [no('h1', '', t(x.nome))]), no('p', 'tv-estado', t(x.texto)),
        grupo('linha', 'tv-botoes', [botao('tv-botao principal', [no('span', '', t('Open'))], x.fazer)])
      ]);
      return;
    }
    var mais = botao('tv-botao so-icone', [desenho('mais')], function () { opcoesDoJogo(x); });
    mais.setAttribute('aria-label', t('Options'));
    mais.dataset.chave = 'mais';
    var g = x.jogo, estado = estadoDe(x), partes = [t(estado || 'Ready to play')];
    if (x.tipo === 'consola') partes.push(g.systemName);
    else if (x.tipo === 'retro') partes.push(TV.gamebase.consola(g.platform));
    else if (g.last_played && !g.playing) partes.push(t('Played') + ' ' + TV.haQuanto(g.last_played));
    var cartoes = grupo('linha', 'tv-cartoes', [], true);
    cartoes.dataset.rola = '';
    trocar(ecra.centro, [logotipo(x), semTraduzir(no('p', 'tv-estado' + (!estado ? ' pronto' : g.playing ? ' a-jogar' : ''), partes.join(' · '))),
      grupo('linha', 'tv-botoes', [pilulaPrincipal(x), mais], true), cartoes]);
    encherCartoes(cartoes, x);
  }

  function cartao(titulo, dentro, fazer, classe) {
    return botao('tv-cartao ' + (classe || ''), [no('small', '', t(titulo))].concat(dentro), fazer);
  }

  function encherCartoes(alvo, i) {
    var saem = [], tr = TV.trofeus[i.appid], g = i.jogo;
    if (tr) {
      var anel = semTraduzir(no('span', 'tv-anel', tr.parte + '%'));
      anel.style.setProperty('--parte', tr.parte);
      saem.push(cartao('Achievements', [anel, semTraduzir(no('span', '', tr.feitos + ' / ' + tr.total))], function () { abrir('conquistas-jogo', { appid: i.appid }); }, 'com-anel'));
    }
    if (i.tipo === 'pc' && Number(g.hours) > 0) {
      saem.push(cartao('Time played', [semTraduzir(no('b', '', TV.numero(g.hours) + ' h')),
        semTraduzir(no('span', '', g.sessions ? t('Sessions') + ': ' + TV.numero(g.sessions) : ''))], function () { opcoesDoJogo(i); }));
    }
    var doComando = i.tipo === 'pc' && g.canLaunch ? cartao('Controller', [desenho('jogo'), no('span', '', '…')], function () { abrirComandoDoJogo(i); }) : null;
    if (doComando) saem.push(doComando);
    alvo.replaceChildren.apply(alvo, saem);
    if (i.tipo === 'consola' || i.tipo === 'retro') return;
    // A apresentação vem da internet: só a pede quem parou mesmo neste jogo.
    setTimeout(function () {
      if (!alvo.isConnected) return;
      if (doComando) dizerComando(i, doComando.lastChild);
      TV.apresentacao(i).then(function (a) {
        if (!alvo.isConnected) return;
        if (a.description) alvo.append(cartao('About the game', [semTraduzir(no('p', '', a.description))], function () { abrirFicha(i); }, 'largo'));
        juntarImagens(alvo, a.screenshots || []);
      });
    }, 450);
  }

  // O que acontece ao comando neste jogo, em três palavras. O resto está no
  // painel que o cartão abre.
  var COMANDO = { steam: 'Ready', direto: 'Ready', ligar: 'Set up when you play', reiniciar: 'Set up when you play', 'sem-steam': 'Needs Steam' };
  async function dizerComando(i, onde) {
    var d;
    try { d = await planoDoComando(i); } catch (e) { d = {}; }
    onde.textContent = t(COMANDO[d.via] || 'See options');
  }


  function juntarImagens(alvo, urls) {
    urls.forEach(function (url, p) {
      var img = no('img');
      img.alt = '';
      img.decoding = 'async';
      img.src = url.replace('.1920x1080.', '.600x338.');
      var b = botao('tv-cartao de-imagem', [img], function () { abrirVisor(urls, p); });
      b.setAttribute('aria-label', t('Image') + ' ' + (p + 1));
      alvo.append(b);
    });
  }

  // ── Biblioteca ──────────────────────────────────────────────────────────

  var ORDENS = [
    { id: 'nome', nome: 'Name', f: TV.porNome },
    { id: 'recentes', nome: 'Recently played', f: function (a, b) { return (b.jogo.last_played || 0) - (a.jogo.last_played || 0) || TV.porNome(a, b); } },
    { id: 'horas', nome: 'Most played', f: function (a, b) { return (b.jogo.hours || 0) - (a.jogo.hours || 0) || TV.porNome(a, b); } }
  ];
  var ABAS_DA_BIBLIOTECA = [{ id: 'instalados', nome: 'On this PC' }, { id: 'todos', nome: 'Your collection' }, { id: 'consolas', nome: 'Consoles' }];

  ECRAS.biblioteca = {
    nome: 'Library',
    montar: function (el, ecra) {
      ecra.dados.aba = ecra.dados.aba || (TV.jogos.some(function (i) { return i.jogo.installed; }) ? 'instalados' : 'todos');
      ecra.dados.ordem = ecra.dados.ordem || 0;
      ecra.abas = separadores(ABAS_DA_BIBLIOTECA, ecra.dados.aba, function (id) { abaDaBiblioteca(ecra, id); });
      ecra.ordem = botao('tv-ordem', '', function () { ordenarBiblioteca(ecra); });
      ecra.daConsola = [botao('tv-ordem', 'GameBase', function () { abrir('gamebase'); }),
        botao('tv-ordem', t('Emulator'), function () { abrir('emuladores'); })];
      ecra.grelha = grupo('grelha', 'tv-grelha', [], true);
      var rolo = no('div', 'tv-rolo', [ecra.grelha]);
      rolo.dataset.rolo = '';
      el.append(cabecalho('biblioteca'), no('div', 'tv-filtros', [ecra.abas, grupo('linha', 'tv-ordens', [ecra.ordem].concat(ecra.daConsola))]), rolo);
      encherBiblioteca(ecra);
      var primeiro = ecra.grelha.querySelector('[data-foco]');
      if (primeiro) primeiro.dataset.focoInicial = '';
    },
    voltou: encherBiblioteca,
    focou: function (el) { if (el.__item) fundo(el.__item); },
    accao: function (nome, ecra) {
      if (nome === 'seccaoAnterior' || nome === 'seccaoSeguinte') {
        var ids = ABAS_DA_BIBLIOTECA.map(function (a) { return a.id; });
        abaDaBiblioteca(ecra, ids[(ids.indexOf(ecra.dados.aba) + (nome === 'seccaoSeguinte' ? 1 : -1) + ids.length) % ids.length]);
        return true;
      }
      if (nome === 'ordenar') { ordenarBiblioteca(ecra); return true; }
      if (nome === 'saltarAtras' || nome === 'saltarFrente') { saltarDeLetra(ecra.grelha, nome === 'saltarFrente' ? 1 : -1); return true; }
    },
    dicas: [['ordenar', 'Sort'], ['seccao', 'Change tab']]
  };

  function abaDaBiblioteca(ecra, id) {
    ecra.dados.aba = id;
    [].forEach.call(ecra.abas.children, function (b) { b.setAttribute('aria-pressed', b.dataset.chave === id ? 'true' : 'false'); });
    var naGrelha = ecra.grelha.contains(document.activeElement) || document.activeElement === document.body;
    ecra.grelha.__ultimo = null;
    ecra.grelha.parentNode.scrollTop = 0;
    som('navegar');
    encherBiblioteca(ecra);
    if (naGrelha) Foco.focar(ecra.grelha.querySelector('[data-foco]') || ecra.abas.querySelector('[aria-pressed="true"]'));
    guardarSitio();
  }

  function ordenarBiblioteca(ecra) {
    ecra.dados.ordem = (ecra.dados.ordem + 1) % ORDENS.length;
    som('navegar');
    encherBiblioteca(ecra);
    guardarSitio();
  }

  function caixaDeJogo(i) {
    var b = semTraduzir(botao('tv-caixa', [arte(i, 'portrait'), semTraduzir(no('em', '', i.nome))],
      function () { if (b.__item.tipo === 'loja') abrirFicha(b.__item); else principal(b.__item); }, function () { opcoesDoJogo(b.__item); }));
    b.__item = i;
    b.dataset.chave = i.chave;
    var estado = estadoDe(i);
    if (i.tipo === 'pc' && !i.jogo.installed) b.classList.add('fora');
    if (i.tipo === 'retro') {
      b.classList.add('tv-retro-caixa', 'tv-a-descer');
      var barra = no('span', 'tv-barra', [no('span')]);
      barra.firstChild.style.width = TV.gamebase.parteDe(i) + '%';
      b.insertBefore(barra, b.lastChild);
    }
    b.setAttribute('aria-label', i.nome + (estado ? ', ' + t(estado) : ''));
    return b;
  }

  function encherBiblioteca(ecra) {
    var aba = ecra.dados.aba, ordem = ORDENS[ecra.dados.ordem];
    var lista = aba === 'consolas' ? consolasEPendentes() : TV.jogos.filter(function (i) { return aba === 'todos' || i.jogo.installed; });
    ecra.ordem.textContent = t('Sort') + ': ' + t(ordem.nome);
    ecra.ordem.hidden = aba === 'consolas';
    ecra.daConsola.forEach(function (b) { b.hidden = aba !== 'consolas'; });
    var aDescer = lista.filter(function (i) { return i.tipo === 'retro'; });
    lista = aDescer.concat(lista.filter(function (i) { return i.tipo !== 'retro'; }).sort(aba === 'consolas' ? TV.porNome : ordem.f));
    trocar(ecra.grelha, lista.length ? lista.map(caixaDeJogo) : [vazio(
      aba === 'instalados' ? 'Nothing installed on this PC' : 'No games here yet',
      aba === 'consolas' ? 'Find console games to add to your library.' : 'Games you add from the store show up here.',
      aba === 'consolas' ? 'Open GameBase' : 'Open the store',
      function () { if (aba === 'consolas') abrir('gamebase'); else irPara('loja'); })]);
  }

  function vazio(titulo, texto, rotulo, fazer) {
    return no('div', 'tv-vazio', [no('h2', '', t(titulo)), no('p', '', t(texto)),
      rotulo ? botao('tv-botao principal', [no('span', '', t(rotulo))], fazer) : null]);
  }

  function saltarDeLetra(grelha, passo) {
    var todas = [].filter.call(grelha.children, function (b) { return b.__item; });
    var p = todas.indexOf(document.activeElement);
    if (p < 0) return;
    var letra = function (k) { return (TV.simples(todas[k].__item.nome)[0] || '').replace(/[^a-z]/, '#'); };
    var desta = letra(p), de = p;
    if (passo > 0) { while (p < todas.length - 1 && letra(p) === desta) p++; }
    else {
      // Primeiro ao início desta letra, e só depois à anterior.
      if (p > 0 && letra(p - 1) !== desta) { p--; desta = letra(p); }
      while (p > 0 && letra(p - 1) === desta) p--;
    }
    if (p !== de) { som('navegar'); Foco.focar(todas[p]); }
  }

  // ── Loja ────────────────────────────────────────────────────────────────

  ECRAS.loja = {
    nome: 'Store',
    montar: function (el, ecra) {
      ecra.rolo = no('div', 'tv-rolo', [no('p', 'tv-a-carregar', t('Loading the store…'))]);
      ecra.rolo.dataset.rolo = '';
      // O que está escolhido, dito por extenso: nome, géneros e se já é teu.
      ecra.info = no('div', 'tv-loja-info');
      ecra.info.setAttribute('aria-hidden', 'true');
      el.classList.add('tv-loja');
      el.append(cabecalho('loja'), ecra.info, ecra.rolo);
      TV.lerCatalogo().then(function () {
        if (!el.isConnected) return;
        // O GTA VI não está no catálogo: vem à frente de tudo, com página própria.
        ecra.rolo.replaceChildren.apply(ecra.rolo, (TV.gta6 ? [TV.gta6.destaque()] : []).concat(TV.prateleiras().map(function (p, n) {
          var fila = grupo('linha', n ? 'tv-linha-de-jogos' : 'tv-linha-de-jogos destaques', p.itens.map(function (i) {
            var b = caixaDeJogo(i);
            if (!n) b.replaceChild(arte(i, 'landscape'), b.firstChild);
            if (jaETeu(i)) b.appendChild(no('span', 'tv-ja-tens', t('In your library')));
            return b;
          }), true);
          fila.dataset.rola = '';
          var bloco = no('section', 'tv-bloco', [no('h2', '', [no('span', '', t(p.nome)),
            semTraduzir(no('small', '', p.itens.length + ' ' + t(p.itens.length === 1 ? 'game' : 'games')))]), fila]);
          bloco.dataset.bloco = '';
          return bloco;
        })));
        var primeiro = ecra.rolo.querySelector('[data-foco]');
        if (!primeiro) return;
        primeiro.dataset.focoInicial = '';
        if (topo() === ecra && !ecra.rolo.contains(document.activeElement)) focarNoEcra();
      }).catch(function () {
        if (!el.isConnected) return;
        trocar(ecra.rolo, [grupo('coluna', '', [vazio('Could not load the store', 'Ludus did not answer. Try again.', 'Try again', function () { recuar(); abrir('loja'); })])]);
        if (topo() === ecra) Foco.focar(ecra.rolo.querySelector('[data-foco]'));
      });
    },
    focou: function (el, ecra) {
      if (el.__item) fundo(el.__item);
      infoDaLoja(ecra, el.__item);
    }
  };

  function jaETeu(i) {
    var meu = i && i.appid ? TV.porAppid(i.appid) : null;
    return !!(meu && meu.tipo !== 'loja');
  }

  function infoDaLoja(ecra, i) {
    if (!ecra || !ecra.info) return;
    if (!i) { ecra.info.classList.remove('com-jogo'); return; }
    var generos = (i.jogo.genres || []).filter(function (g) { return !/early access|free to play/i.test(g); }).slice(0, 3);
    var marcas = generos.map(function (g) { return no('span', 'genero', t(g)); });
    if (jaETeu(i)) marcas.unshift(no('span', 'teu', t('In your library')));
    else if ((i.jogo.genres || []).some(function (g) { return /free to play/i.test(g); })) marcas.unshift(no('span', 'gratis', t('Free to play')));
    ecra.info.replaceChildren(semTraduzir(no('strong', '', i.nome)), no('div', 'marcas', marcas));
    ecra.info.classList.add('com-jogo');
  }

  // ── Procurar ────────────────────────────────────────────────────────────

  ECRAS.procura = {
    nome: 'Search',
    montar: function (el, ecra) {
      ecra.dados.texto = ecra.dados.texto || '';
      ecra.escrito = semTraduzir(no('output', 'tv-escrito'));
      var teclas = 'abcdefghijklmnopqrstuvwxyz0123456789'.split('').map(function (c) {
        return semTraduzir(botao('', c.toUpperCase(), function () { escrever(ecra, c); }));
      });
      teclas.push(botao('larga', t('Space'), function () { escrever(ecra, ' '); }),
        botao('larga', t('Erase'), function () { apagar(ecra); }),
        botao('larga', t('Clear'), function () { ecra.dados.texto = ''; resultados(ecra); }));
      teclas[0].dataset.focoInicial = '';
      ecra.grelha = grupo('grelha', 'tv-grelha', [], true);
      var rolo = no('div', 'tv-rolo', [ecra.grelha]);
      rolo.dataset.rolo = '';
      el.append(cabecalho('procura'), no('div', 'tv-procura', [
        no('div', '', [ecra.escrito, grupo('grelha', 'tv-teclas', teclas, true)]), rolo]));
      resultados(ecra);
      TV.lerCatalogo().then(function () { if (el.isConnected) resultados(ecra); }).catch(function () {});
    },
    focou: function (el) { if (el.__item) fundo(el.__item); },
    accao: function (nome, ecra) { if (nome === 'ordenar') { apagar(ecra); return true; } },
    dicas: [['ordenar', 'Erase']]
  };

  function escrever(ecra, c) {
    if (ecra.dados.texto.length >= 40) return;
    ecra.dados.texto += c;
    resultados(ecra);
  }
  function apagar(ecra) {
    som('escrever');
    ecra.dados.texto = ecra.dados.texto.slice(0, -1);
    resultados(ecra);
  }
  function resultados(ecra) {
    var texto = ecra.dados.texto, achados = TV.procurar(texto);
    ecra.escrito.textContent = texto;
    ecra.escrito.dataset.dica = texto ? '' : t('Type the name of a game');
    ecra.grelha.__ultimo = null;
    ecra.grelha.parentNode.scrollTop = 0;
    trocar(ecra.grelha, achados.length || !texto ? achados.map(caixaDeJogo) : [no('p', 'tv-a-carregar', t('No results'))]);
    guardarSitio();
  }

  // ── Conquistas ──────────────────────────────────────────────────────────

  function contagem(c) {
    return semTraduzir(no('span', 'tv-contagem', Object.keys(RARIDADES).map(function (r) {
      return no('span', r, [no('b', '', TV.numeroDeTrofeus(c[r])), no('small', '', t(RARIDADES[r]))]);
    })));
  }
  var RARIDADES = { lendaria: 'Legendary', rara: 'Rare', comum: 'Common' };

  /* Os jogos escondidos das conquistas. A mesma chave do conquistas_page.js:
   * esconder aqui esconde no PC, e o que se escondeu no PC já vem escondido. */
  var CHAVE_OCULTOS = 'sl_conquistas_ocultos';
  function lerOcultos() {
    try {
      var lista = JSON.parse(localStorage.getItem(CHAVE_OCULTOS) || '[]');
      return Array.isArray(lista) ? lista.filter(function (x) { return typeof x === 'string' && x; }) : [];
    } catch (e) { return []; }
  }
  function gravarOcultos(ids) {
    try { localStorage.setItem(CHAVE_OCULTOS, JSON.stringify(ids)); return true; } catch (e) { return false; }
  }
  function ocultarTrofeus(ecra, j) {
    fecharPainel();
    var ids = lerOcultos();
    if (ids.indexOf(j.appid) < 0 && !gravarOcultos(ids.concat([j.appid]))) { avisar('Could not hide the game.', true); return; }
    encherTrofeus(ecra);
    avisar('Hidden. Bring it back from Hidden games, at the end of the list.');
  }
  function mostrarTrofeus(ecra, ids) {
    fecharPainel();
    gravarOcultos(lerOcultos().filter(function (x) { return ids.indexOf(x) < 0; }));
    encherTrofeus(ecra);
  }
  function painelDosOcultos(ecra, escondidos) {
    var opcoes = escondidos.map(function (j) {
      return { nome: j.nome, detalhe: t('Show it again'), fazer: function () { mostrarTrofeus(ecra, [j.appid]); } };
    });
    if (escondidos.length > 1) opcoes.push({ nome: 'Show all', fazer: function () { mostrarTrofeus(ecra, escondidos.map(function (j) { return j.appid; })); } });
    opcoes.push({ nome: 'Close', fazer: fecharPainel });
    abrirPainel({ titulo: t('Hidden games'), opcoes: opcoes });
  }

  ECRAS.conquistas = {
    nome: 'Achievements',
    montar: function (el, ecra) {
      ecra.resumo = no('div', 'tv-resumo');
      ecra.lista = grupo('coluna', 'tv-lista', [], true);
      var rolo = no('div', 'tv-rolo', [ecra.lista]);
      rolo.dataset.rolo = '';
      el.append(cabecalho('conquistas'), no('div', 'tv-duas', [ecra.resumo, rolo]));
      encherTrofeus(ecra);
      var voltarAEncher = function () { if (el.isConnected) encherTrofeus(ecra); };
      TV.lerTrofeus().then(voltarAEncher, voltarAEncher);
    },
    focou: function (el) { if (el.__item) fundo(el.__item); }
  };

  function encherTrofeus(ecra) {
    var ocultos = lerOcultos();
    var todos = Object.keys(TV.trofeus).map(function (k) { return TV.trofeus[k]; })
      .sort(function (a, b) { return b.ultimo - a.ultimo || b.parte - a.parte; });
    var jogos = todos.filter(function (j) { return ocultos.indexOf(j.appid) < 0; });
    var escondidos = todos.filter(function (j) { return ocultos.indexOf(j.appid) >= 0; });
    var soma = { lendaria: 0, rara: 0, comum: 0 }, total = 0;
    jogos.forEach(function (j) { Object.keys(soma).forEach(function (m) { soma[m] += j.conta[m]; }); total += j.feitos; });
    ecra.resumo.replaceChildren(semTraduzir(no('strong', '', TV.numeroDeTrofeus(total))), no('span', '', t('achievements unlocked')), contagem(soma),
      no('p', '', t('Rarity comes from how many players in the world have each one.')));
    trocar(ecra.lista, jogos.length ? jogos.map(function (j) {
      var i = TV.porAppid(j.appid) || { tipo: 'loja', chave: 'loja:' + j.appid, nome: j.nome, appid: j.appid, jogo: {} };
      var barra = no('span', 'tv-barra', [no('span')]);
      barra.firstChild.style.width = j.parte + '%';
      var b = botao('tv-item', [arte(i, 'portrait'), no('span', 'meio', [semTraduzir(no('strong', '', j.nome)), barra]),
        semTraduzir(no('b', '', j.parte + '%')), contagem(j.conta)], function () { abrir('conquistas-jogo', { appid: j.appid }); },
        function () {
          abrirPainel({ titulo: j.nome, opcoes: [
            { nome: 'Achievements', fazer: function () { fecharPainel(); abrir('conquistas-jogo', { appid: j.appid }); } },
            { nome: 'Hide this game', fazer: function () { ocultarTrofeus(ecra, j); } },
            { nome: 'Close', fazer: fecharPainel }] });
        });
      b.__item = i;
      b.dataset.chave = j.appid;
      return b;
    }).concat(escondidos.length ? [botao('tv-item tv-ocultos', [no('span', 'meio', [no('strong', '', t('Hidden games')),
        no('small', '', t('Choose which ones to show again.'))]), semTraduzir(no('b', '', String(escondidos.length)))],
        function () { painelDosOcultos(ecra, escondidos); })] : [])
    : escondidos.length ? [botao('tv-item tv-ocultos', [no('span', 'meio', [no('strong', '', t('Hidden games')),
        no('small', '', t('Choose which ones to show again.'))]), semTraduzir(no('b', '', String(escondidos.length)))],
        function () { painelDosOcultos(ecra, escondidos); })] : [TV.trofeusLidos
      ? vazio('No achievements yet', 'They show up here as you unlock achievements in your games.')
      : vazio('Could not read your achievements', 'Ludus did not answer. Try again.')]);
    if (topo() === ecra && !ecra.lista.contains(document.activeElement)) {
      var primeiro = ecra.lista.querySelector('[data-foco]');
      if (primeiro) { primeiro.dataset.focoInicial = ''; focarNoEcra(); }
    }
  }

  ECRAS['conquistas-jogo'] = {
    nome: 'Achievements',
    montar: function (el, ecra) {
      var j = TV.trofeus[ecra.dados.appid];
      el.append(cabecalho('conquistas-jogo'));
      if (!j) { el.append(grupo('coluna', '', [vazio('No achievements yet', '', 'Back', recuar)])); return; }
      var i = TV.porAppid(j.appid) || { tipo: 'loja', chave: 'loja:' + j.appid, nome: j.nome, appid: j.appid, jogo: {} };
      fundo(i);
      var anel = semTraduzir(no('span', 'tv-anel', j.parte + '%'));
      anel.style.setProperty('--parte', j.parte);
      var lista = j.lista.slice().sort(function (a, b) {
        return (b.achieved ? 1 : 0) - (a.achieved ? 1 : 0) || (b.unlocked_at || 0) - (a.unlocked_at || 0) || (b.percentagem || 0) - (a.percentagem || 0);
      });
      var coluna = grupo('coluna', 'tv-lista', lista.map(function (a) {
        var rara = TV.raridade(a), icone = a.achieved ? a.icon : (a.icon_gray || a.icon), img = null;
        if (/^(https?:\/\/|\/)/.test(icone || '')) { img = no('img'); img.alt = ''; img.loading = 'lazy'; img.src = icone; }
        var lado = [];
        if (a.achieved && a.unlocked_at) lado.push(new Date(a.unlocked_at * 1000).toLocaleDateString(TV.locale(), { day: 'numeric', month: 'short', year: 'numeric' }));
        if (a.percentagem != null) lado.push(TV.numero(a.percentagem) + '%');
        var b = botao('tv-item de-conquista ' + rara + (a.achieved ? '' : ' por-fazer'), [
          no('span', 'insignia', [img]),
          semTraduzir(no('span', 'meio', [no('strong', '', a.name || a.id), a.description ? no('small', '', a.description) : null])),
          semTraduzir(no('small', '', lado.join(' · ')))]);
        b.setAttribute('aria-label', (a.name || a.id) + ', ' + t(RARIDADES[rara]) + (a.achieved ? '' : ', ' + t('Locked')));
        return b;
      }), true);
      if (coluna.firstChild) coluna.firstChild.dataset.focoInicial = '';
      var rolo = no('div', 'tv-rolo', [coluna]);
      rolo.dataset.rolo = '';
      el.append(no('div', 'tv-duas', [no('div', 'tv-resumo', [semTraduzir(no('h2', '', j.nome)), anel,
        semTraduzir(no('span', '', j.feitos + ' / ' + j.total)), contagem(j.conta)]), rolo]));
    }
  };

  // ── Definições ──────────────────────────────────────────────────────────

  var ESPERAS = [0.5, 3, 10, 0], BOTOES_DESENHADOS = ['auto', 'playstation', 'xbox'];
  function seguinte(lista, valor) { return lista[(lista.indexOf(valor) + 1) % lista.length]; }
  function sonsLigados() { return window.__slSoundsOn !== false; }
  function alternarSons() {
    window.__slSoundsOn = !sonsLigados();
    pedir('/api/settings', { sounds_enabled: window.__slSoundsOn }).catch(function () {});
    som('confirmar');
  }

  ECRAS.definicoes = {
    nome: 'Settings',
    montar: function (el, ecra) {
      ecra.lista = grupo('coluna', 'tv-lista estreita', [], true);
      var rolo = no('div', 'tv-rolo', [ecra.lista]);
      rolo.dataset.rolo = '';
      el.append(cabecalho('definicoes'), rolo);
      fundo(null);
      encherDefinicoes(ecra);
      if (ecra.lista.firstChild) ecra.lista.firstChild.dataset.focoInicial = '';
    }
  };

  function encherDefinicoes(ecra) {
    var P = TV.preferencias, c = Comando.ligado();
    var linhas = [
      ['Interface sounds', sonsLigados() ? 'On' : 'Off', alternarSons],
      ['Controller vibration', P.vibrar ? 'On' : 'Off', function () { TV.preferir('vibrar', !P.vibrar); vibrar(0.8, 120); }],
      ['Set up games for the controller', P.preparar ? 'On' : 'Off', function () { TV.preferir('preparar', !P.preparar); }],
      ['Button icons', { auto: 'Automatic', playstation: 'PlayStation', xbox: 'Xbox' }[P.desenhos || 'auto'], function () {
        TV.preferir('desenhos', seguinte(BOTOES_DESENHADOS, P.desenhos || 'auto'));
        desenharDicas();
      }],
      ['Background music', musica.ligada() ? 'On' : 'Off', function () { musica.preferir(!musica.ligada()); }],
      ['Rest screen', P.descanso ? (P.descanso === 0.5 ? 'After 30 seconds' : P.descanso === 3 ? 'After 3 minutes' : 'After 10 minutes') : 'Never', function () { TV.preferir('descanso', seguinte(ESPERAS, P.descanso)); }],
      ['Language', NOMES_DAS_LINGUAS[(window.LudusI18n && window.LudusI18n.language) || 'en'] || 'English', function () {
        if (!window.LudusI18n) return;
        var ordem = ['pt', 'br', 'en', 'es', 'fr', 'ru'];
        var proxima = ordem[(ordem.indexOf(window.LudusI18n.language) + 1) % ordem.length];
        // Recarrega só depois de a língua (e o seu catálogo) estar guardada.
        window.LudusI18n.setLanguage(proxima).catch(function () {}).then(function () { location.reload(); });
      }],
      ['Controller', !c ? 'Not connected' : c.suportado ? c.nome.replace(/\s*\(.*$/, '') : 'Needs a gamepad profile in Steam Input', null],
      ['Test the controller', '', function () { TV.testeDoComando.abrir(); }],
      ['All Ludus settings', 'Outside TV mode', function () { sairPara('/settings'); }]
    ];
    trocar(ecra.lista, linhas.map(function (l) {
      var b = botao('tv-item', [no('span', 'meio', [no('strong', '', t(l[0]))]), semTraduzir(no('small', '', t(l[1])))], function () {
        if (!l[2]) return;
        l[2]();
        if (ecra.el.isConnected) encherDefinicoes(ecra);
      });
      b.dataset.chave = l[0];
      return b;
    }));
  }

  // ── As páginas, o menu de baixo ──────────────────────────────────────────────────

  var antesDoCentro = null;

  function abrirCentro() {
    antesDoCentro = document.activeElement;
    var aCorrer = TV.descargas.filter(D.aCorrer), emJogo = TV.jogos.filter(function (i) { return i.jogo.playing; })[0];
    var itens = [
      ['inicio', 'Home screen', irParaOInicio],
      emJogo ? ['jogar', emJogo.nome, function () { abrirSessao(emJogo, 'Playing now'); }, true] : null,
      ['biblioteca', 'Library', function () { irPara('biblioteca'); }],
      ['loja', 'Store', function () { irPara('loja'); }],
      ['consola', 'GameBase', function () { irPara('gamebase'); }],
      ['trofeu', 'Achievements', function () { irPara('conquistas'); }],
      ['comunidade', 'Community', function () { irPara('comunidade'); }],
      ['transferir', 'Downloads', function () { irPara('transferencias'); }, false, aCorrer.length],
      [sonsLigados() ? 'som' : 'mudo', sonsLigados() ? 'Sound on' : 'Sound off', null],
      ['perfil', 'Profile', abrirPerfil],
      ['energia', 'Power', abrirEnergia]
    ].filter(Boolean);
    $('tv-centro-barra').replaceChildren.apply($('tv-centro-barra'), itens.map(function (x) {
      var rotulo = no('em', '', x[3] ? x[1] : t(x[1]));
      if (x[3]) semTraduzir(rotulo);
      var b = botao('tv-do-centro', [desenho(x[0]), rotulo, x[4] ? semTraduzir(no('b', '', String(x[4]))) : null], function () {
        if (x[2]) { fecharCentro(); x[2](); return; }
        alternarSons();
        b.replaceChild(desenho(sonsLigados() ? 'som' : 'mudo'), b.firstChild);
        rotulo.textContent = t(sonsLigados() ? 'Sound on' : 'Sound off');
      });
      b.setAttribute('aria-label', x[3] ? x[1] : t(x[1]));
      return b;
    }));
    var cartaoDoCentro = $('tv-centro-cartao'), d = aCorrer[0];
    cartaoDoCentro.hidden = !d;
    if (d) {
      var barra = no('span', 'tv-barra', [no('span')]);
      barra.firstChild.style.width = D.parte(d) + '%';
      cartaoDoCentro.replaceChildren(semTraduzir(no('strong', '', d.game || 'Download')), barra, semTraduzir(no('small', '', D.texto(d))));
    }
    $('tv-centro').hidden = false;
    som('abrir');
    Foco.focar($('tv-centro-barra').firstChild);
    desenharDicas();
  }

  function fecharCentro() {
    $('tv-centro').hidden = true;
    devolverFoco(antesDoCentro);
  }

  function devolverFoco(el) {
    // O ecrã pode ter-se redesenhado por baixo: procura-se a mesma coisa.
    var chave = el && el.dataset && el.dataset.chave;
    if (el && !(el.isConnected && topo().el.contains(el))) el = chave && topo().el.querySelector('[data-chave="' + CSS.escape(chave) + '"]');
    if (camada() === 'ecra') { if (el) Foco.focar(el); else focarNoEcra(); }
    desenharDicas();
  }

  function abrirEnergia() {
    abrirPainel({ titulo: t('Power'), opcoes: [
      { nome: 'Exit TV mode', fazer: sairDoModoTV },
      janela ? { nome: 'Minimize Ludus', fazer: function () { fecharPainel(); janela.minimize(); } } : null,
      janela ? { nome: 'Close Ludus', fazer: function () { janela.close(); } } : null,
      { nome: 'Cancel', fazer: fecharPainel }
    ].filter(Boolean) });
  }

  // A cena está no js/tv_paginas.js.
  function abrirPerfil() { irPara('perfil'); }

  function sairDoModoTV() {
    try {
      sessionStorage.removeItem('ludus_tv');
      sessionStorage.removeItem('ludus_tv_sitio');
    } catch (e) {}
    if (window.LudusVoltar && window.LudusVoltar.esquecer) window.LudusVoltar.esquecer('/tv');
    if (janela && janela.setFullScreen) janela.setFullScreen(false);
    location.replace('/biblioteca');
  }

  // ── O painel e o visor ──────────────────────────────────────────────────

  var antesDoPainel = null;

  function abrirPainel(p) {
    if ($('tv-painel').hidden) antesDoPainel = document.activeElement;
    $('tv-painel-titulo').textContent = p.titulo;
    $('tv-painel-texto').textContent = p.texto || '';
    $('tv-painel-lista').replaceChildren.apply($('tv-painel-lista'), p.opcoes.map(function (o) {
      /* Com `detalhe` a opção ganha uma segunda linha a dizer quando serve, e
       * com `marca` uma pastilha à direita. Sem eles fica o rótulo sozinho,
       * como sempre. O detalhe vem do servidor e já está na língua dele: não
       * passa pelo `t`, que o deixaria meio traduzido. */
      var rico = o.detalhe || o.marca;
      var b = botao((o.perigo ? 'perigo' : '') + (o.apagada ? ' apagada' : ''), rico ? null : t(o.nome), o.fazer);
      if (rico) {
        var meio = no('span', 'meio', [semTraduzir(no('strong', '', o.nome))]);
        if (o.detalhe) meio.append(semTraduzir(no('small', '', o.detalhe)));
        b.append(meio);
        if (o.marca) b.append(no('b', '', t(o.marca)));
      }
      if (o.escolhida !== undefined) b.setAttribute('aria-pressed', o.escolhida ? 'true' : 'false');
      return b;
    }));
    $('tv-painel').hidden = false;
    som('abrir');
    var escolhida = $('tv-painel-lista').querySelector('[aria-pressed="true"]');
    Foco.focar(escolhida || $('tv-painel-lista').firstChild);
    desenharDicas();
  }

  function fecharPainel() {
    $('tv-painel').hidden = true;
    devolverFoco(antesDoPainel);
  }
  $('tv-painel').addEventListener('click', function (e) { if (e.target === this) fecharPainel(); });
  $('tv-centro').addEventListener('click', function (e) { if (e.target === this) fecharCentro(); });

  var visor = { urls: [], onde: 0 };
  function abrirVisor(urls, onde) {
    visor.urls = urls;
    visor.antes = document.activeElement;
    $('tv-visor').hidden = false;
    verImagem(onde);
    desenharDicas();
  }
  function verImagem(onde) {
    if (onde < 0 || onde >= visor.urls.length) return;
    visor.onde = onde;
    $('tv-visor').querySelector('img').src = visor.urls[onde];
    $('tv-visor').querySelector('span').textContent = (onde + 1) + ' / ' + visor.urls.length;
  }
  function fecharVisor() {
    $('tv-visor').hidden = true;
    devolverFoco(visor.antes);
  }
  $('tv-visor').addEventListener('click', fecharVisor);

  // ── Jogar ───────────────────────────────────────────────────────────────

  var avisoT = null;
  function avisar(texto, erro) { avisarJa(t(texto), erro); }
  function avisarJa(texto, erro) {
    var a = $('tv-aviso');
    a.textContent = texto;
    a.className = erro ? 'erro' : '';
    a.hidden = false;
    if (erro) { som('erro'); vibrar(1, 160); }
    clearTimeout(avisoT);
    avisoT = setTimeout(function () { a.hidden = true; }, 5000);
  }

  // ── Abrir um jogo ───────────────────────────────────────────────────────
  // Primeiro a capa, para se ver qual é; depois o preto com a marca, enquanto
  // ele carrega; e no canto, antes de sair daqui, o que o comando vai fazer lá
  // dentro. O jogo já está a abrir enquanto isto corre -- a sequência não o
  // atrasa, só acompanha.

  var ESPERA_DO_LANCAMENTO = 2000, lancarT = null;

  function pausa(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }

  /* Devolve o instante em que começou: a resposta do servidor às vezes chega
   * antes de a sequência se ver, e então espera-se por ela. */
  function abrirLancamento(i) {
    var el = $('tv-lancar'), img = el.querySelector('#tv-lancar-jogo img');
    img.removeAttribute('src');
    $('tv-lancar-nome').textContent = i.nome;
    el.dataset.fase = 'jogo';
    el.hidden = false;
    TV.arte(i, 'portrait', function () { return !el.hidden; })
      .then(function (url) { img.src = url; }).catch(function () {});
    clearTimeout(lancarT);
    lancarT = setTimeout(function () { el.dataset.fase = 'marca'; }, 950);
    desenharDicas();
    return Date.now();
  }

  function fecharLancamento() {
    clearTimeout(lancarT);
    $('tv-lancar').hidden = true;
    $('tv-aviso').hidden = true;              // o aviso do comando sai com ela
    desenharDicas();
  }

  /* O que o comando vai fazer neste jogo, dito no canto antes de sair daqui. */
  function dizerDoComando(d, c) {
    var p = (d && d.controller) || {};
    if (!c) avisar('No controller connected.');
    else if (p.uri || p.via === 'steam' || p.via === 'direto') avisar('Controller ready for this game.');
    else avisar('Could not set up the controller for this game.', true);
    return pausa(2200);
  }

  var aLancar = false;

  /* `semAjuda` abre o jogo como sempre, sem tocar no comando. */
  async function jogarPC(i, semAjuda) {
    if (aLancar) return;
    aLancar = true;
    som('abrir');
    vibrar(0.7, 180);
    musica.calar(true);             // daqui em diante o som é do jogo
    var desde = abrirLancamento(i);
    var rota = encodeURIComponent(i.jogo.id), c = Comando.ligado();
    var corpo = c && c.suportado && TV.preferencias.preparar && !semAjuda ? { controller: c.familia } : {};
    try {
      var d = await pedir('/api/biblioteca/launch/' + rota, corpo);
      if (d.needsSteamRestart) { fecharLancamento(); musica.calar(false); perguntarPeloSteam(i, corpo.controller); return; }
      if (!d.ok || !d.launched) {
        // O servidor abre a sessão antes de lançar; sem jogo, fecha-se já.
        if (d.ok) pedir('/api/biblioteca/stop/' + rota, {}).catch(function () {});
        throw new Error('lançar');
      }
      i.jogo.playing = true;
      // A sequência tem de se ver: às vezes o servidor responde num instante.
      await pausa(Math.max(0, ESPERA_DO_LANCAMENTO - (Date.now() - desde)));
      await dizerDoComando(d, c);
      fecharLancamento();
      abrirSessao(i, 'Playing now');
      vigiarSessao();
    } catch (e) {
      fecharLancamento();
      musica.calar(false);
      avisar('Could not open the game.', true);
    } finally { aLancar = false; }
  }

  /* Ligar um jogo ao comando obriga a reabrir o Steam, uma vez por jogo. É a
   * pessoa que decide: pode ter lá uma transferência a meio. */
  function perguntarPeloSteam(i, familia) {
    abrirPainel({
      titulo: i.nome, texto: t('This game needs Steam to understand your controller. Ludus sets it up once; for that, Steam closes and opens again.'),
      opcoes: [
        { nome: 'Set up the controller and play', fazer: function () { fecharPainel(); ligarComando(i, familia); } },
        { nome: 'Play without setting it up', fazer: function () { fecharPainel(); jogarPC(i, true); } },
        { nome: 'Cancel', fazer: fecharPainel }
      ]
    });
  }

  async function ligarComando(i, familia) {
    if (aLancar) return;
    aLancar = true;
    abrirSessao(i, 'Setting up the controller…');
    var d;
    try { d = await pedir('/api/biblioteca/controller/' + encodeURIComponent(i.jogo.id) + '/connect', { controller: familia }); }
    catch (e) { d = {}; }
    aLancar = false;
    fecharSessao();
    if (d.ok) jogarPC(i); else avisar(d.error || 'Could not set up the controller in Steam.', true);
  }

  var NIVEIS = {
    full: 'The store says this game fully supports controllers.', partial: 'The store says this game partly supports controllers.',
    none: 'The store says this game has no controller support.', unknown: 'The store does not say if this game supports controllers.'
  };
  var MODOS = { auto: 'Automatic (recommended)', gamepad: 'As a controller', teclado: 'As keyboard and mouse', direto: 'Leave it as it is' };
  var ESQUEMAS = {
    steam: 'Steam already takes care of the controller in this game.', direto: 'The game reads your controller by itself.',
    gamepad: 'Ludus opens it through Steam, which makes your controller work in any game.',
    teclado: 'Ludus opens it through Steam, which turns your controller into keyboard and mouse.'
  };

  function planoDoComando(i, mudar) {
    var c = Comando.ligado();
    return pedir('/api/biblioteca/controller/' + encodeURIComponent(i.jogo.id) + '?family=' + ((c && c.familia) || 'playstation'),
      mudar ? { mode: mudar } : undefined);
  }

  async function abrirComandoDoJogo(i, mudar) {
    // A primeira vez pergunta à loja e pode demorar.
    if (!mudar) abrirPainel({ titulo: i.nome, texto: t('Checking the controller…'), opcoes: [{ nome: 'Close', fazer: fecharPainel }] });
    var d;
    try { d = await planoDoComando(i, mudar); } catch (e) { d = {}; }
    if (camada() !== 'painel') return;          // fecharam-no entretanto
    if (!d.ok) { fecharPainel(); avisar(d.error || 'Ludus did not answer. Try again.', true); return; }
    var texto = d.suporte.nivel === 'full' && d.suporte.playstation ? t('The store says this game supports PlayStation controllers.') : t(NIVEIS[d.suporte.nivel]);
    texto += ' ' + t(d.via === 'sem-steam' ? 'Without Steam on this PC, Ludus cannot adapt the controller.' : ESQUEMAS[d.esquema]);
    var opcoes = d.esquema === 'steam' ? [] : Object.keys(MODOS).map(function (m) {
      return { nome: MODOS[m], escolhida: m === d.modo, fazer: function () { abrirComandoDoJogo(i, m); } };
    });
    abrirPainel({ titulo: i.nome, texto: texto, opcoes: opcoes.concat([
      { nome: 'Test the controller', fazer: function () { fecharPainel(); TV.testeDoComando.abrir(); } }, { nome: 'Close', fazer: fecharPainel }]) });
  }

  async function jogarConsola(i) {
    if (i.jogo.mode === 'ludus') { som('abrir'); sairPara('/gamebase/jogar?id=' + encodeURIComponent(i.jogo.id)); return; }
    if (i.jogo.mode !== 'externo') { avisar('This file is too large to play inside Ludus.', true); return; }
    if (aLancar) return;
    aLancar = true;
    try {
      var d = await pedir('/api/emulador/lancar/' + encodeURIComponent(i.jogo.id), {});
      if (d.ok) { som('abrir'); avisar('Opening in the emulator'); }
      else if (d.needsEmulator) {
        var chave=d.needsEmulator;
        var emu=d.suggested;
        if(emu?.auto){
          abrirPainel({titulo:i.nome,texto:emu.name+' · '+emu.autoSizeMB+' MB · Baixar a versão oficial, verificar e abrir o jogo?',
            opcoes:[{nome:'Instalar e jogar',fazer:async function(){
              fecharPainel();
              if(aLancar) return;
              aLancar=true;
              try{
                await window.LudusEmulador.instalarExterno(chave,(n,total,fase)=>avisar(emu.name+' · '+(total?Math.round(n*100/total)+'%':fase)));
              }catch(e){avisar(e.message,true);return;}
              finally{aLancar=false;}
              jogarConsola(i);
            }},{nome:'Cancel',fazer:fecharPainel}]});
          return;
        }
        abrirPainel({
          titulo: i.nome, texto: t('This console needs an external emulator. Set it up once and the game opens from here.'),
          opcoes: [{ nome: 'Set up the emulators', fazer: function () { fecharPainel(); abrir('emuladores'); } }, { nome: 'Cancel', fazer: fecharPainel }]
        });
      } else if(d.needsRuntime){
        abrirPainel({titulo:i.nome,texto:'O emulador precisa do Visual C++ da Microsoft. Baixar, verificar e instalar agora?',
          opcoes:[{nome:'Instalar e jogar',fazer:async function(){
            fecharPainel();
            if(aLancar) return;
            aLancar=true;
            try{await window.LudusEmulador.instalarRuntime(i.jogo.emulator);}
            catch(e){avisar(e.message,true);return;}
            finally{aLancar=false;}
            jogarConsola(i);
          }},{nome:'Cancel',fazer:fecharPainel}]});
      } else if (d.needsBios) {
        // A BIOS da PS2 é da Sony: copia-se da consola da pessoa, não se descarrega.
        abrirPainel({
          titulo: i.nome, texto: t('PCSX2 needs the PlayStation 2 BIOS, which you copy from your own PS2. Ludus cannot download it. Choose the BIOS file now?'),
          opcoes: [{ nome: 'Choose the BIOS file', fazer: async function () {
            fecharPainel();
            var b = await pedir('/api/emulador/externos/pcsx2/bios', {}).catch(function () { return {}; });
            if (b.cancelled) return;
            if (!b.ok) { avisar(b.error || 'Could not use that file.', true); return; }
            jogarConsola(i);
          } }, { nome: 'Cancel', fazer: fecharPainel }]
        });
      } else avisar(d.error || 'Could not open the game.', true);
    } catch (e) { avisar('Could not open the game.', true); }
    finally { aLancar = false; }
  }

  var sessao = null, vigiaDaSessao = null, minimizada = false, antesDaSessao = null;

  function abrirSessao(i, estado) {
    if (!sessao || sessao.item.chave !== i.chave) sessao = { item: i, desde: Date.now() };
    antesDaSessao = document.activeElement;
    fundo(i);
    $('tv-sessao-estado').textContent = t(estado);
    $('tv-sessao-nome').textContent = i.nome;
    $('tv-sessao-botoes').replaceChildren.apply($('tv-sessao-botoes'), [
      janela ? botao('tv-botao principal', [no('span', '', t('Go to the game'))], function () { minimizada = true; janela.minimize(); }) : null,
      botao('tv-botao', [no('span', '', t('Keep browsing'))], esconderSessao)
    ].filter(Boolean));
    $('tv-sessao').hidden = false;
    desenharTempo();
    Foco.focar($('tv-sessao-botoes').firstChild);
    desenharDicas();
    if (i.jogo.playing) vigiarSessao();
  }

  function esconderSessao() {
    if ($('tv-sessao').hidden) return;
    $('tv-sessao').hidden = true;
    actualizarEcras();
    devolverFoco(antesDaSessao);
  }

  function fecharSessao() {
    clearInterval(vigiaDaSessao);
    vigiaDaSessao = null;
    sessao = null;
    musica.calar(false);                   // o jogo fechou: a música volta
    if ($('tv-sessao').hidden) actualizarEcras(); else esconderSessao();
  }

  function desenharTempo() {
    if (!sessao) return;
    var m = Math.floor((Date.now() - sessao.desde) / 60000);
    $('tv-sessao-tempo').textContent = !m ? '' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0') + ' min';
  }

  /* O servidor é que sabe se o jogo ainda corre. Quando fecha, volta-se ao
   * ecrã de antes -- e à frente, se a pessoa tinha minimizado o Ludus. */
  function vigiarSessao() {
    if (vigiaDaSessao) return;
    vigiaDaSessao = setInterval(async function () {
      if (!sessao) return;
      desenharTempo();
      try { await TV.lerBiblioteca(); } catch (e) { return; }
      var este = sessao && TV.jogos.filter(function (i) { return i.chave === sessao.item.chave; })[0];
      if (este && este.jogo.playing) { sessao.item = este; return; }
      if (minimizada && janela) janela.show();
      minimizada = false;
      fecharSessao();
      TV.lerTrofeus().then(actualizarEcras).catch(function () {});
    }, 5000);
  }

  // ── As dicas ────────────────────────────────────────────────────────────

  var MAPAS = {
    playstation: { confirmar: ':cruz', voltar: ':circulo', procurar: ':triangulo', ordenar: ':quadrado', opcoes: ':tracos', seccao: 'L1 R1', ps: 'PS' },
    xbox:        { confirmar: 'A', voltar: 'B', procurar: 'Y', ordenar: 'X', opcoes: ':tracos', seccao: 'LB RB', ps: ':inicio' },
    nintendo:    { confirmar: 'B', voltar: 'A', procurar: 'X', ordenar: 'Y', opcoes: '+', seccao: 'L R', ps: ':inicio' },
    teclado:     { confirmar: 'Enter', voltar: 'Esc', procurar: '/', ordenar: 'Q', opcoes: 'O', seccao: 'PgDn', ps: 'P' }
  };
  var entrada = 'playstation';

  function desenharDicas() {
    var onde = camada(), el = document.activeElement, dicas = [];
    var forcados = TV.preferencias.desenhos, familia = entrada !== 'teclado' && forcados && forcados !== 'auto' ? forcados : entrada;
    if (EXTRAS[onde]) dicas = EXTRAS[onde].dicas;
    else if (onde === 'visor') dicas = [['voltar', 'Back']];
    else if (onde !== 'ecra') dicas = [['confirmar', 'Select'], ['voltar', 'Back']];
    else if (pilha.length) {
      var e = topo();
      dicas.push(['confirmar', 'Select']);
      if (e.id !== 'inicio') dicas.push(['voltar', 'Back']);
      if (el && el.__opcoes && !(el.__x && el.__x.icone)) dicas.push(['opcoes', 'Options']);
      dicas = dicas.concat(ECRAS[e.id].dicas || []);
      if (e.id !== 'procura' && e.id !== 'gamebase-procura') dicas.push(['procurar', 'Search']);
      dicas.push(['ps', 'Pages']);
    }
    var alvo = $('tv-dicas'), assinatura = familia + JSON.stringify(dicas);
    if (alvo.dataset.assinatura === assinatura) return;
    alvo.dataset.assinatura = assinatura;
    alvo.replaceChildren.apply(alvo, dicas.map(function (d) {
      var como = MAPAS[familia][d[0]], tecla = semTraduzir(no('span', 'tv-tecla' + (familia === 'teclado' ? ' de-teclado' : '')));
      if (como[0] === ':') tecla.append(desenho(como.slice(1))); else tecla.textContent = como;
      var b = no('button', '', [tecla, no('span', '', t(d[1]))]);
      b.type = 'button';
      b.tabIndex = -1;
      // Sem isto o clique tirava o foco do jogo, e a dica agia sobre si própria.
      b.addEventListener('pointerdown', function (ev) { ev.preventDefault(); });
      b.addEventListener('click', function () { accao(d[0] === 'seccao' ? 'seccaoSeguinte' : d[0]); });
      return b;
    }));
  }

  function mudarEntrada(nova) {
    document.body.classList.toggle('tv-sem-rato', nova !== 'rato');
    if (nova === 'rato' || nova === entrada) return;
    entrada = nova;
    desenharDicas();
  }

  // ── As acções ───────────────────────────────────────────────────────────

  // Camadas que vivem noutros ficheiros: o trailer e o teste do comando. Cada uma
  // diz se está aberta, o que faz às acções e que dicas mostra.
  var EXTRAS = {};
  function extraAberta() {
    for (var id in EXTRAS) if (EXTRAS[id].aberta()) return id;
    return '';
  }

  function camada() {
    if (!$('tv-arranque').hidden) return 'arranque';
    if (!$('tv-descanso').hidden) return 'descanso';
    if (!$('tv-lancar').hidden) return 'lancar';
    if (extraAberta()) return extraAberta();
    if (!$('tv-painel').hidden) return 'painel';
    if (!$('tv-visor').hidden) return 'visor';
    if (!$('tv-centro').hidden) return 'centro';
    if (!$('tv-sessao').hidden) return 'sessao';
    return 'ecra';
  }
  var RAIZES = { painel: 'tv-painel', centro: 'tv-centro', sessao: 'tv-sessao' };
  var FECHAR = { painel: fecharPainel, centro: fecharCentro, sessao: esconderSessao, visor: fecharVisor };
  var SENTIDOS = { cima: 1, baixo: 1, esquerda: 1, direita: 1 };

  function accao(nome) {
    ultimoGesto = Date.now();
    musica.aoGesto();
    var onde = camada();
    if (onde === 'arranque') { avancarArranque(); return; }
    if (onde === 'lancar') return;                 // está a abrir: não se mexe
    if (onde === 'descanso') { acordar(); return; }
    if (EXTRAS[onde]) { EXTRAS[onde].accao(nome); return; }
    if (!pilha.length) return;

    if (onde === 'visor') {
      if (nome === 'esquerda' || nome === 'direita') verImagem(visor.onde + (nome === 'direita' ? 1 : -1));
      else if (!SENTIDOS[nome]) { som('voltar'); fecharVisor(); }
      return;
    }
    if (nome === 'ps' || nome === 'create' || nome === 'touchpad') {
      if (onde === 'centro') { som('fechar'); fecharCentro(); } else if (onde === 'ecra') abrirCentro();
      return;
    }
    var raiz = onde === 'ecra' ? topo().el : $(RAIZES[onde]);
    if (SENTIDOS[nome]) {
      var alvo = Foco.destino(raiz, document.activeElement, nome);
      if (alvo) { som('navegar'); vibrar(0.12, 14); Foco.focar(alvo); }
      return;
    }
    if (nome === 'confirmar') {
      var el = document.activeElement;
      if (raiz.contains(el) && el.dataset.foco !== undefined) { som('confirmar'); vibrar(0.35, 28); el.click(); }
      else Foco.focar(Foco.primeiro(raiz));
      return;
    }
    if (onde !== 'ecra') {
      if (nome === 'voltar' || nome === 'opcoes') { som('voltar'); FECHAR[onde](); }
      return;
    }
    var e = topo(), doEcra = ECRAS[e.id].accao;
    if (doEcra && doEcra(nome, e)) return;
    if (nome === 'voltar') { som('voltar'); recuar(); }
    else if (nome === 'opcoes') { var f = document.activeElement; if (f && f.__opcoes) f.__opcoes(); }
    else if (nome === 'procurar' && e.id !== 'procura') abrir('procura');
  }

  Foco.aoMudar = function (el) {
    if (camada() === 'ecra' && pilha.length && topo().el.contains(el)) {
      var f = ECRAS[topo().id].focou;
      if (f) f(el, topo());
    }
    desenharDicas();
  };

  // ── Teclado, comando e rato ─────────────────────────────────────────────

  var TECLAS = {
    ArrowUp: 'cima', ArrowDown: 'baixo', ArrowLeft: 'esquerda', ArrowRight: 'direita',
    Enter: 'confirmar', Escape: 'voltar', PageUp: 'seccaoAnterior', PageDown: 'seccaoSeguinte',
    Home: 'saltarAtras', End: 'saltarFrente', '/': 'procurar'
  };
  var LETRAS = { o: 'opcoes', p: 'ps', q: 'ordenar', ' ': 'confirmar' };

  // Na captura, e a travar: a extensão de atalhos muda de página com uma letra
  // solta, e o Esc da app (js/voltar.js) sairia do modo TV.
  window.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    // Escrevem a procura e os ecrãs que tragam `escrever` (o do GameBase).
    var aqui = camada() === 'ecra' && pilha.length && topo();
    var aEscrever = !!aqui && (aqui.id === 'procura' || !!ECRAS[aqui.id].escrever);
    var nome = TECLAS[e.key] || (!aEscrever && LETRAS[e.key.toLowerCase()]);
    if (e.key === 'Tab') nome = e.shiftKey ? 'cima' : 'baixo';
    if (!nome && e.key.length !== 1 && e.key !== 'Backspace') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    mudarEntrada('teclado');
    if (nome) { if (!e.repeat || SENTIDOS[nome] || /^saltar/.test(nome)) accao(nome); return; }
    if (!aEscrever) { if (/^(arranque|descanso)$/.test(camada())) accao(''); return; }
    ultimoGesto = Date.now();
    var doEcra = ECRAS[aqui.id];
    if (e.key === 'Backspace') { (doEcra.apagar || apagar)(aqui); return; }
    som('escrever');
    (doEcra.escrever || escrever)(aqui, e.key.toLowerCase());
  }, true);

  Comando.ouvir(function (nome) {
    var c = Comando.ligado();
    mudarEntrada((c && c.familia) || 'playstation');
    accao(nome);
  });
  var tinhaComando = false;
  Comando.aoMudar(function (c) {
    if (c && !c.suportado) avisar('This controller needs a gamepad profile in Steam Input.', true);
    else if (c && !tinhaComando) {
      mudarEntrada(c.familia);
      if (camada() === 'arranque') {
        estadoDoArranque(c);
        // No aviso, deixa-se ver o «ligado» um instante antes de entrar.
        if ($('tv-arranque').dataset.fase === 'aviso') { vibrar(0.6, 140); setTimeout(avancarArranque, 750); }
        else avancarArranque();
      }
    }
    else if (!c && tinhaComando) avisar('Controller disconnected.');
    tinhaComando = !!(c && c.suportado);
    if (pilha.length && topo().id === 'definicoes') encherDefinicoes(topo());
    if (TV.montraDoComando) TV.montraDoComando.actualizar();
  });

  /* A roda, como num monitor: para baixo desce a página. Para o lado só com
   * a roda de lado (touchpad), com Shift, ou por cima da fila de jogos do
   * início, que é a única que não tem para onde descer. */
  var rodaEm = 0;
  window.addEventListener('wheel', function (e) {
    if (Date.now() - rodaEm < 90 || /^(arranque|descanso)$/.test(camada())) return;
    rodaEm = Date.now();
    var deLado = Math.abs(e.deltaX) > Math.abs(e.deltaY), frente = (deLado ? e.deltaX : e.deltaY) > 0;
    var naFilaDoInicio = !!(e.target && e.target.closest && e.target.closest('.tv-mosaicos'));
    accao(deLado || e.shiftKey || naFilaDoInicio ? (frente ? 'direita' : 'esquerda') : (frente ? 'baixo' : 'cima'));
  }, { passive: true });

  /* O foco segue o cursor. Só quando o rato se mexe de verdade, e só dentro
   * do que está à frente: um ecrã escondido ou o que está por trás do painel
   * não ficam com o foco. */
  function focoDoRato(e) {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    var el = e.target && e.target.closest && e.target.closest('[data-foco]');
    if (!el || el === document.activeElement || el.disabled) return;
    var onde = camada(), raiz = onde === 'ecra' ? (pilha.length && topo().el) : RAIZES[onde] && $(RAIZES[onde]);
    if (raiz && raiz.contains(el)) Foco.focar(el, true);
  }

  function doRato(e) {
    // O cursor «mexe-se» sozinho quando uma janela aparece por baixo dele.
    if (e.type === 'pointermove' && !e.movementX && !e.movementY) return;
    ultimoGesto = Date.now();
    musica.aoGesto();
    mudarEntrada('rato');
    if (camada() === 'descanso') acordar();
    else if (camada() === 'arranque' && e.type === 'pointerdown') avancarArranque();
    else if (e.type === 'pointermove') focoDoRato(e);
  }
  window.addEventListener('pointermove', doRato, { passive: true });
  window.addEventListener('pointerdown', doRato, { passive: true });

  // ── A música de fundo ───────────────────────────────────────────────────
  // Uma faixa só, em duas vozes: na entrada ouve-se inteira; no menu passa
  // para trás de um filtro e fica a um canto, para não disputar com o que lá
  // está para ler. A troca é um esmorecer de um segundo e meio, não um corte.
  var musica = (function () {
    var som = null, ctx = null, ganho = null, filtro = null, porTocar = false, calado = false;
    var NA_ENTRADA = { volume: 0.42, corte: 18000 }, NO_MENU = { volume: 0.10, corte: 620 }, MUDA = { volume: 0, corte: 400 };

    function ligada() { return TV.preferencias.musica !== false; }

    function montar() {
      if (som) return true;
      try {
        som = new Audio('/sons/ambient music.mp3');
        som.loop = true;
        som.preload = 'auto';
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return true;                      // sem filtro, só volume
        ctx = new AC();
        filtro = ctx.createBiquadFilter();
        filtro.type = 'lowpass';
        filtro.frequency.value = NA_ENTRADA.corte;
        ganho = ctx.createGain();
        ganho.gain.value = 0;
        ctx.createMediaElementSource(som).connect(filtro);
        filtro.connect(ganho);
        ganho.connect(ctx.destination);
      } catch (e) { som = null; return false; }
      return true;
    }

    function ir(alvo, segundos) {
      if (!som) return;
      if (!ctx) { som.volume = alvo.volume; return; }
      var agora = ctx.currentTime;
      [[ganho.gain, alvo.volume], [filtro.frequency, alvo.corte]].forEach(function (p) {
        p[0].cancelScheduledValues(agora);
        p[0].setValueAtTime(p[0].value, agora);
        p[0].linearRampToValueAtTime(p[1], agora + segundos);
      });
    }

    /* O navegador só deixa tocar depois de alguém lhe tocar. Tenta-se na
     * mesma -- dentro do Electron costuma passar -- e, se não passar, fica à
     * espera do primeiro gesto, seja ele qual for. */
    function tocar(alvo, segundos) {
      if (!ligada() || !montar()) return;
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(function () {});
      var p = som.play();
      if (p && p.catch) p.catch(function () { porTocar = true; });
      ir(alvo, segundos);
    }
    function onde() { return calado ? MUDA : camada() === 'arranque' ? NA_ENTRADA : NO_MENU; }

    return {
      entrada: function () { tocar(NA_ENTRADA, 2.2); },
      menu: function () { tocar(NO_MENU, 1.6); },
      aTocar: function () { return !!som && !som.paused; },
      /* Durante um trailer a música cala-se: são duas faixas a disputar o
       * mesmo ar. Volta ao sítio quando o trailer fecha. */
      calar: function (sim) { calado = !!sim; ir(onde(), 0.4); },
      aoGesto: function () { if (porTocar) { porTocar = false; tocar(onde(), 1.2); } },
      ligada: ligada,
      preferir: function (sim) {
        TV.preferir('musica', sim);
        if (sim) { calado = false; tocar(onde(), 1); return; }
        ir({ volume: 0, corte: 400 }, 0.4);
        setTimeout(function () { if (!ligada() && som) som.pause(); }, 500);
      }
    };
  })();

  /* Os dois toques da entrada. Vão com a música: quem a desliga quer silêncio
   * na entrada toda, e não uma marca que continua a assobiar. */
  function toque(ficheiro, volume) {
    if (!musica.ligada()) return;
    try {
      var a = new Audio('/sons/' + ficheiro);
      a.volume = volume;
      a.play().catch(function () {});
    } catch (e) {}
  }

  TV.musica = musica;

  // ── A entrada e o descanso ──────────────────────────────────────────────

  /* A entrada do modo TV, em duas fases: a marca sozinha e, a seguir, o aviso
   * com o pedido para carregar. Só aparece à primeira vez em cada sessão.
   *
   * Esperar por um toque não é só encenação: um comando só existe para o
   * navegador depois de lhe carregarem num botão. Qualquer coisa serve --
   * comando, teclado ou rato -- e a primeira fase passa sozinha, para isto
   * nunca prender quem está do outro lado.
   */
  var ESPERA_DA_MARCA = 2400, arranqueT = null;

  function arranqueFase(f) {
    var el = $('tv-arranque');
    if (el.hidden) return;
    el.dataset.fase = f;
    clearTimeout(arranqueT);
    if (f === 'aviso') estadoDoArranque(Comando.ligado());
    if (f !== 'logo') return;
    musica.entrada();
    toque('Open_logo_incial.mp3', 0.55);
    arranqueT = setTimeout(function () { arranqueFase('aviso'); }, ESPERA_DA_MARCA);
  }

  /* O comando no aviso: o que está ligado, e a pastilha da família dele acesa.
   * Um comando só aparece ao navegador depois de lhe carregarem num botão, por
   * isso, sem nenhum, o aviso pede isso mesmo. */
  function estadoDoArranque(c) {
    var caixa = $('tv-arranque-estado');
    if (!caixa) return;
    var estado = !c ? 'nenhum' : c.suportado ? 'ligado' : 'sem-perfil';
    var nome = c ? String(c.nome || '').replace(/\s*\(.*$/, '').trim() : '';
    caixa.dataset.estado = estado;
    caixa.querySelector('span').textContent = estado === 'ligado' ? t('Connected') + (nome ? ': ' + nome : '')
      : estado === 'sem-perfil' ? t('This controller needs a gamepad profile in Steam Input.')
      : t('Got a controller? Press any of its buttons.');
    var familia = c && c.suportado ? c.familia : '';
    $('tv-arranque').querySelectorAll('#tv-arranque-familias li').forEach(function (li) {
      li.classList.toggle('este', !!familia && li.dataset.familia === familia);
    });
  }

  /* Cada toque anda um passo: da marca para o aviso, e do aviso para dentro. */
  function avancarArranque() {
    var el = $('tv-arranque');
    if (el.hidden || el.classList.contains('a-sair')) return;
    if (el.dataset.fase === 'logo') { som('navegar'); arranqueFase('aviso'); return; }
    entrar();
  }

  function entrar() {
    var el = $('tv-arranque');
    if (el.hidden || el.classList.contains('a-sair')) return;
    clearTimeout(arranqueT);
    toque('Abrir menu.mp3', 0.5);
    musica.menu();
    vibrar(0.5, 120);
    // A sequência sai enquanto o início entra por baixo dela.
    el.classList.add('a-sair');
    document.body.classList.add('a-abrir');
    setTimeout(function () {
      el.hidden = true;
      el.classList.remove('a-sair');
      // Só agora: com a sequência à frente, a camada ainda era a dela.
      focarNoEcra();
      desenharDicas();
    }, 600);
    setTimeout(function () { document.body.classList.remove('a-abrir'); }, 2300);
  }

  var ultimoGesto = Date.now(), trocaT = null, voltaDoDescanso = 0;

  function descansar() {
    $('tv-descanso').hidden = false;
    voltaDoDescanso = 0;
    trocarDescanso();
    trocaT = setInterval(trocarDescanso, 9000);
  }

  // "terça-feira, 10 de dezembro", na língua escolhida.
  function dataDeHoje() {
    try { return new Date().toLocaleDateString(TV.locale(), { weekday: 'long', day: 'numeric', month: 'long' }); }
    catch (e) { return ''; }
  }

  function trocarDescanso() {
    // Os jogados há pouco: são os que a sala já espera ver no ecrã.
    var fonte = TV.recentes().slice(0, 12);
    if (!fonte.length) fonte = TV.jogos.slice(0, 12);
    var caixa = $('tv-descanso'), img = caixa.querySelector(':scope > img');
    var i = fonte.length ? fonte[voltaDoDescanso % fonte.length] : null, esta = ++voltaDoDescanso;
    img.classList.remove('vista');
    setTimeout(function () {
      if (caixa.hidden || esta !== voltaDoDescanso) return;
      // O lado da marca alterna, para nada ficar parado no mesmo sítio do ecrã.
      caixa.dataset.canto = String((esta - 1) % 2);
      caixa.querySelector('b').textContent = TV.hora();
      caixa.querySelector('.tv-descanso-data').textContent = dataDeHoje();
      caixa.querySelector('.tv-descanso-jogo span').textContent = i ? i.nome : '';
      caixa.querySelector('.tv-descanso-jogo').hidden = !i;
      if (!i) return;
      TV.arte(i, 'hero', function () { return esta === voltaDoDescanso; }).then(function (url) {
        img.onload = function () { img.classList.add('vista'); };
        img.src = url;
      }).catch(function () {});
    }, esta === 1 ? 0 : 1600);
  }

  function acordar() {
    clearInterval(trocaT);
    $('tv-descanso').hidden = true;
    $('tv-descanso').querySelector(':scope > img').classList.remove('vista');
  }

  // ── Manter em dia ───────────────────────────────────────────────────────

  function actualizarEcras() {
    var e = topo();
    if (!e) return;
    if (ECRAS[e.id].voltou) ECRAS[e.id].voltou(e);
    desenharDicas();
  }

  var prontas = null;
  function actualizarDescargas() {
    return TV.lerDescargas().then(function () {
      contarDescargas();
      // Uma transferência que acabou diz-se onde a pessoa estiver.
      var agora = TV.descargas.filter(D.acabada), antes = prontas;
      prontas = agora.map(function (d) { return String(d.id); });
      if (antes) agora.forEach(function (d) { if (antes.indexOf(String(d.id)) < 0) { som('sucesso'); avisarJa((d.game || t('Download')) + ' · ' + t('Download finished')); } });
      if (pilha.length && ECRAS[topo().id].encher) ECRAS[topo().id].encher(topo());
    }).catch(function () {});      // fica a lista anterior
  }

  setInterval(function () {
    if (document.hidden) return;
    var agora = TV.hora();
    document.querySelectorAll('.tv-relogio').forEach(function (r) { if (r.textContent !== agora) r.textContent = agora; });
    // A hora do descanso também anda, e não só quando a imagem muda.
    var horaDoDescanso = $('tv-descanso').hidden ? null : $('tv-descanso').querySelector('b');
    if (horaDoDescanso && horaDoDescanso.textContent !== agora) horaDoDescanso.textContent = agora;
    var espera = TV.preferencias.descanso * 60000;
    if (espera && !sessao && !extraAberta() && document.hasFocus() && Date.now() - ultimoGesto > espera
        && !/^(descanso|arranque)$/.test(camada())) descansar();
  }, 1000);
  var voltaDasDescargas = 0;
  setInterval(function () {
    if (document.hidden || !pilha.length) return;
    // Nos ecrãs que mostram progresso, de 2 em 2 segundos; fora deles, sete vezes menos.
    if (ECRAS[topo().id].encher || ++voltaDasDescargas % 7 === 0) actualizarDescargas();
  }, 2000);

  // Ao voltar de um jogo ou de outra janela, a biblioteca pode ter mudado.
  window.addEventListener('focus', function () {
    ultimoGesto = Date.now();
    minimizada = false;
    if (!pilha.length || sessao) return;
    TV.lerBiblioteca().then(actualizarEcras).catch(function () {});
    // Os de consola também: podem ter chegado pela página do GameBase.
    TV.lerConsolas().then(actualizarEcras).catch(function () {});
    if (TV.gamebase) TV.gamebase.ver();
  });

  // ── Arranque ────────────────────────────────────────────────────────────

  async function arrancar() {
    var sitio = null, jaEstava = false, jaViu = false;
    try {
      sitio = JSON.parse(sessionStorage.getItem('ludus_tv_sitio') || 'null');
      jaEstava = sessionStorage.getItem('ludus_tv') === '1';
      sessionStorage.setItem('ludus_tv', '1');
      // A sequência é uma vez por arranque do Ludus, e não por separador: o
      // id vem do servidor e muda sempre que a app abre. Guardado só no
      // sessionStorage, fechar e abrir o Ludus não a trazia de volta.
      var daApp = String(window.__ludusArranque || '');
      jaViu = !!daApp && sessionStorage.getItem('ludus_tv_arranque') === daApp;
      sessionStorage.setItem('ludus_tv_arranque', daApp);
    } catch (e) {}
    if (sitio) { inicio.aba = ABAS.some(function (a) { return a.id === sitio.aba; }) ? sitio.aba : 'jogos'; inicio.chave = String(sitio.inicio || ''); }
    $('tv-arranque').hidden = jaViu;
    if (jaViu) musica.menu(); else arranqueFase('logo');

    try { await TV.lerBiblioteca(); } catch (e) { avisar('Could not load your library', true); }
    var consolas = TV.lerConsolas().catch(function () {});
    if (inicio.aba === 'consolas') await consolas;
    abrir('inicio');
    if (sitio && Array.isArray(sitio.pilha)) {
      sitio.pilha.slice(1).forEach(function (e) { if (ECRAS[e.id] && e.id !== 'inicio') abrir(e.id, e.dados); });
    }
    document.body.classList.add('pronto');
    consolas.then(function () { if (topo().id === 'biblioteca') actualizarEcras(); });
    TV.lerTrofeus().then(actualizarEcras).catch(function () {});
    actualizarDescargas();
    // As malhas do comando fazem-se já, à parte: o separador dele abre sem espera.
    if (window.LudusComando3D) setTimeout(function () { window.LudusComando3D.preparar().catch(function () {}); }, 2500);
  }

  if (janela && janela.setFullScreen) {
    var marcar = function (inteiro) { document.documentElement.classList.toggle('tv-inteiro', inteiro); };
    janela.onFullScreen(marcar);
    janela.isFullScreen().then(marcar).catch(function () {});
    janela.setFullScreen(true);
  }
  document.body.classList.add('tv-sem-rato');

  // O que os outros ficheiros do modo TV usam para desenhar como este.
  TV.ui = {
    ECRAS: ECRAS, no: no, botao: botao, grupo: grupo, semTraduzir: semTraduzir, desenho: desenho, trocar: trocar, cartao: cartao,
    cabecalho: cabecalho, logotipo: logotipo, caixaDeJogo: caixaDeJogo, juntarImagens: juntarImagens, pilulaPrincipal: pilulaPrincipal,
    arte: arte, vazio: vazio, retrato: retrato, separadores: separadores, seguinte: seguinte, desenharDicas: desenharDicas,
    fundo: fundo, som: som, vibrar: vibrar, avisar: avisar, abrirPainel: abrirPainel, fecharPainel: fecharPainel, devolverFoco: devolverFoco,
    abrir: abrir, recuar: recuar, irPara: irPara, sairPara: sairPara, topo: topo, focarNoEcra: focarNoEcra, abrirFicha: abrirFicha,
    transferir: transferir, principal: principal, opcoesDoJogo: opcoesDoJogo, abrirComandoDoJogo: abrirComandoDoJogo, actualizarDescargas: actualizarDescargas,
    mexeu: function () { ultimoGesto = Date.now(); },
    camada: function (id, c) { EXTRAS[id] = c; }
  };
  // Só depois de todos os ecrãs estarem declarados.
  document.addEventListener('DOMContentLoaded', arrancar);
})();
