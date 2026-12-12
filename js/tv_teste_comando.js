/* Ludus · o comando no modo TV: o separador dele, e o teste
 *
 * O separador «Comando» do início mostra o comando em 3D a responder ao que se
 * faz com o verdadeiro, e tem à mão o que lhe diz respeito.
 *
 * No teste carrega-se em tudo, roda-se os analógicos, e o ecrã diz o que
 * respondeu. Só abre quando a pessoa pede.
 *
 * Enquanto está aberto, o comando não manda em mais nada: todos os botões estão
 * a ser testados, o de voltar também. Sai-se a **segurar** o círculo, ou com o
 * Esc do teclado.
 *
 *   botões      ficam certos à primeira vez que respondem
 *   gatilhos    têm de chegar ao fundo, e mostram quanto
 *   analógicos  têm de dar a volta toda; parados, mede-se a folga
 *   vibração    o L2 faz tremer a mão esquerda e o R2 a direita
 */
(function () {
  'use strict';

  var TV = window.LudusTV, UI = TV.ui, Comando = window.LudusComando, t = TV.t, no = UI.no, botao = UI.botao;

  // [número na Gamepad API, PlayStation, Xbox, Nintendo, o que é]
  var ESQUERDA = [
    [6, 'L2', 'LT', 'ZL', 'Left trigger'], [4, 'L1', 'LB', 'L', 'Left shoulder'],
    [12, '', '', '', 'Up'], [14, '', '', '', 'Left'], [13, '', '', '', 'Down'], [15, '', '', '', 'Right'],
    [10, 'L3', 'LS', 'LS', 'Press the stick'], [8, 'Create', 'View', '−', 'Left button']];
  var DIREITA = [
    [7, 'R2', 'RT', 'ZR', 'Right trigger'], [5, 'R1', 'RB', 'R', 'Right shoulder'],
    [3, ':triangulo', 'Y', 'X', 'Top button'], [1, ':circulo', 'B', 'A', 'Right-hand button'],
    [0, ':cruz', 'A', 'B', 'Bottom button'], [2, ':quadrado', 'X', 'Y', 'Left-hand button'],
    [11, 'R3', 'RS', 'RS', 'Press the stick'], [9, 'Options', 'Menu', '+', 'Right button']];
  var MEIO = [[16, 'PS', 'Xbox', 'Home', ''], [17, 'Touchpad', '', '', '']];
  var SETAS = { 12: '↑', 13: '↓', 14: '←', 15: '→' };

  var FUNDO = 0.95;         // o gatilho chegou ao fim
  var SECTORES = 24;        // em quantas fatias se parte a volta do analógico
  var SEGURAR = 1400;
  var FOLGA_BOA = 0.08;

  // ── As contas, sem ecrã: os testes correm-nas sozinhas ──────────────────

  function novoTeste() {
    return { botoes: {}, gatilhos: { 6: 0, 7: 0 }, sticks: [novoStick(), novoStick()], armado: false, saida: 0 };
  }
  function novoStick() { return { x: 0, y: 0, sectores: {}, raios: {}, folga: null, paradoDesde: 0, px: 0, py: 0 }; }

  function lerStick(s, x, y, agora) {
    var r = Math.hypot(x, y);
    s.x = x; s.y = y;
    var fatia = Math.floor((Math.atan2(y, x) / (2 * Math.PI) + 1) * SECTORES) % SECTORES;
    if (r > 0.3) s.raios[fatia] = Math.max(s.raios[fatia] || 0, r);
    if (r > 0.82) s.sectores[fatia] = true;
    // Folga é o que ele marca largado: perto do meio e sem mexer há um bocado.
    if (r > 0.3 || Math.hypot(x - s.px, y - s.py) > 0.015) { s.paradoDesde = agora; s.px = x; s.py = y; }
    else if (agora - s.paradoDesde > 600) s.folga = s.folga === null ? r : Math.max(s.folga * 0.995, r);
  }

  /* Um instante do comando. Devolve os botões que acabaram de ficar certos. */
  function ler(teste, pad, agora) {
    var carregado = function (i) { return !!(pad.buttons[i] && pad.buttons[i].pressed); };
    // O botão com que se abriu o teste ainda vem carregado.
    if (!teste.armado) {
      teste.armado = !pad.buttons.some(function (b) { return b.pressed; });
      return [];
    }
    var novos = [];
    pad.buttons.forEach(function (b, i) {
      if (i === 6 || i === 7) {
        teste.gatilhos[i] = Math.max(teste.gatilhos[i], b.value || 0);
        if (teste.gatilhos[i] < FUNDO) return;
      } else if (!b.pressed) return;
      if (!teste.botoes[i]) { teste.botoes[i] = true; novos.push(i); }
    });
    lerStick(teste.sticks[0], pad.axes[0] || 0, pad.axes[1] || 0, agora);
    lerStick(teste.sticks[1], pad.axes[2] || 0, pad.axes[3] || 0, agora);
    if (!carregado(1)) teste.saida = 0; else if (!teste.saida) teste.saida = agora;
    return novos;
  }

  function voltaDada(s) { return Object.keys(s.sectores).length / SECTORES; }

  /* Quanto falta. O botão do meio fica de fora do total: o Steam e o Windows
   * ficam muitas vezes com ele, e isso não é uma avaria do comando. */
  function balanco(teste, quantosBotoes) {
    var pedidos = ESQUERDA.concat(DIREITA, MEIO).map(function (b) { return b[0]; })
      .filter(function (b) { return b < quantosBotoes && b !== 16; });
    var certos = pedidos.filter(function (b) { return teste.botoes[b]; }).length;
    var voltas = teste.sticks.filter(function (s) { return voltaDada(s) >= 1; }).length;
    return { certos: certos + voltas, total: pedidos.length + 2, completo: certos === pedidos.length && voltas === 2 };
  }

  // ── O ecrã ──────────────────────────────────────────────────────────────

  var aberto = null;

  function linha(b, familia) {
    var como = SETAS[b[0]] || b[familia === 'xbox' ? 2 : familia === 'nintendo' ? 3 : 1];
    if (!como) return null;
    var tecla = no('span', 'tv-tecla');
    tecla.setAttribute('translate', 'no');
    if (como[0] === ':') tecla.append(UI.desenho(como.slice(1))); else tecla.textContent = como;
    var el = no('div', 'tv-prova', [tecla, b[4] ? no('span', '', t(b[4])) : null, no('i')]);
    el.dataset.botao = b[0];
    return el;
  }

  function mira(nome) {
    var ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '-110 -110 220 220');
    ['circle', 'path', 'circle'].forEach(function (tag) { svg.append(document.createElementNS(ns, tag)); });
    svg.children[0].setAttribute('r', '100');
    svg.children[2].setAttribute('r', '11');
    var el = no('div', 'tv-mira', [svg, no('strong', '', t(nome)), no('span')]);
    el.lastChild.setAttribute('translate', 'no');
    return el;
  }

  function abrir() {
    if (aberto) return;
    if (montra) desligarModelo();
    var c = Comando.ligado(), familia = (c && c.familia) || 'playstation';
    var el = no('section');
    el.id = 'tv-teste';
    el.setAttribute('aria-label', t('Test the controller'));
    var tela = no('canvas'), a = aberto = {
      el: el, familia: familia, nome: nomeDe(c), botoes: 0, antes: document.activeElement, teste: novoTeste(), sujo: true, pad: null, ultimaVibracao: 0, festejado: false,
      conta: no('strong', 'tv-teste-conta'), texto: no('p'), saida: no('div', 'tv-teste-saida', [no('i'), no('span', '', t('Hold to leave'))]),
      miras: [mira('Left stick'), mira('Right stick')]
    };
    a.conta.setAttribute('translate', 'no');
    var tecla = no('span', 'tv-tecla');
    if (familia === 'playstation') tecla.append(UI.desenho('circulo')); else tecla.textContent = familia === 'xbox' ? 'B' : 'A';
    a.saida.insertBefore(tecla, a.saida.lastChild);
    var fila = function (lista) { return lista.map(function (b) { return linha(b, familia); }).filter(Boolean); };
    el.append(
      no('header', '', [no('div', '', [no('h1', '', t('Test the controller')), a.texto]), a.conta]),
      no('div', 'tv-provas', fila(ESQUERDA)), no('div', 'tv-palco3d', [tela, no('p', '', t('Preparing the controller…'))]), no('div', 'tv-provas direita', fila(DIREITA)),
      no('footer', '', [a.miras[0], no('div', 'tv-teste-meio', [no('div', 'tv-provas deitadas', fila(MEIO)), a.saida]), a.miras[1]]));
    document.body.append(el);
    document.body.classList.add('a-testar');

    try { a.modelo = window.LudusComando3D && window.LudusComando3D.criar(tela, familia); } catch (e) { a.modelo = null; }
    var aviso = tela.nextSibling;
    if (a.modelo) a.modelo.pronto.then(function () { aviso.remove(); }, function () { aviso.textContent = t('The 3D controller could not be drawn. The test works all the same.'); });
    else aviso.textContent = t('The 3D controller could not be drawn. The test works all the same.');

    Comando.capturar(instante);
    requestAnimationFrame(desenhar);
  }

  function fechar() {
    var a = aberto;
    if (!a) return;
    aberto = null;
    Comando.capturar(null);
    if (a.modelo) a.modelo.fechar();
    a.el.remove();
    document.body.classList.remove('a-testar');
    guardarResultado(a);
    if (montra) { montra.modelo = null; ligarModelo(); actualizarMontra(); }
    UI.som('voltar');
    UI.devolverFoco(a.antes);
  }

  // ── O último resultado, por comando ─────────────────────────────────────

  var CHAVE = 'ludus_tv_teste_comando';
  function resultados() { try { return JSON.parse(localStorage.getItem(CHAVE) || '{}') || {}; } catch (e) { return {}; } }
  function nomeDe(c) { return c ? c.nome.replace(/\s*\((?:STANDARD|XInput|Vendor).*$/i, '').trim() || c.nome : ''; }
  function guardarResultado(a) {
    if (!a.nome || !a.botoes) return;
    var b = balanco(a.teste, a.botoes);
    // Quem abriu e saiu logo não testou nada.
    if (b.certos < 3) return;
    var r = resultados();
    r[a.nome] = { certos: b.certos, total: b.total, folga: folgaMa(a.teste), em: Math.round(Date.now() / 1000) };
    var nomes = Object.keys(r).sort(function (x, y) { return r[y].em - r[x].em; }).slice(0, 6), novo = {};
    nomes.forEach(function (n) { novo[n] = r[n]; });
    try { localStorage.setItem(CHAVE, JSON.stringify(novo)); } catch (e) {}
  }

  function instante(pad) {
    var a = aberto;
    if (!a) return;
    a.pad = pad;
    a.sujo = true;
    if (pad) { a.botoes = pad.buttons.length; if (!a.nome) a.nome = nomeDe(Comando.ligado()); }
    UI.mexeu();
    if (!pad) return;
    var agora = performance.now(), novos = ler(a.teste, pad, agora);
    if (novos.length) UI.som('navegar');
    if (a.teste.saida && agora - a.teste.saida > SEGURAR) { fechar(); return; }
    vibrar(a, pad, agora);
    if (!a.festejado && balanco(a.teste, pad.buttons.length).completo) { a.festejado = true; UI.som('conquista'); }
  }

  function vibrar(a, pad, agora) {
    var esq = (pad.buttons[6] || {}).value || 0, dir = (pad.buttons[7] || {}).value || 0, motor = pad.vibrationActuator;
    if (!motor || !motor.playEffect || !TV.preferencias.vibrar || agora - a.ultimaVibracao < 90 || (esq < 0.05 && dir < 0.05)) return;
    a.ultimaVibracao = agora;
    try { motor.playEffect('dual-rumble', { duration: 130, strongMagnitude: esq, weakMagnitude: dir }).catch(function () {}); } catch (e) {}
  }

  function desenhar() {
    var a = aberto;
    if (!a) return;
    requestAnimationFrame(desenhar);
    if (!a.sujo) return;
    a.sujo = false;
    var pad = a.pad, b = balanco(a.teste, pad ? pad.buttons.length : 18);
    a.conta.textContent = b.certos + ' / ' + b.total;
    a.el.classList.toggle('completo', b.completo);
    var texto = !pad ? 'Connect the controller and press any button.'
      : !b.completo ? 'Press every button, pull the triggers all the way and turn each stick full circle. L2 and R2 also test the vibration.'
      : folgaMa(a.teste) ? 'Every button works, but a stick does not rest in the middle.' : 'Everything works. This controller is in good shape.';
    if (a.dito !== texto) { a.dito = texto; a.texto.textContent = t(texto); }
    if (a.modelo) { a.modelo.pad(pad); a.modelo.marcar(a.teste.botoes); }

    a.el.querySelectorAll('.tv-prova').forEach(function (p) {
      var n = Number(p.dataset.botao), bt = pad && pad.buttons[n];
      p.hidden = !!pad && n >= pad.buttons.length;
      p.classList.toggle('certo', !!a.teste.botoes[n]);
      p.classList.toggle('carregado', !!(bt && bt.pressed));
      if (n === 6 || n === 7) p.style.setProperty('--quanto', Math.round((bt ? bt.value : 0) * 100) + '%');
    });
    a.miras.forEach(function (m, i) {
      var s = a.teste.sticks[i], svg = m.firstChild, pontos = [];
      for (var f = 0; f < SECTORES; f++) {
        var ang = (f + 0.5) / SECTORES * 2 * Math.PI, r = Math.min(1.08, s.raios[f] || 0) * 100;
        pontos.push((Math.cos(ang) * r).toFixed(1) + ' ' + (Math.sin(ang) * r).toFixed(1));
      }
      svg.children[1].setAttribute('d', 'M' + pontos.join('L') + 'Z');
      svg.children[2].setAttribute('cx', (s.x * 100).toFixed(1));
      svg.children[2].setAttribute('cy', (s.y * 100).toFixed(1));
      m.classList.toggle('certo', voltaDada(s) >= 1);
      m.classList.toggle('folga', s.folga > FOLGA_BOA);
      m.lastChild.textContent = t('Turn') + ' ' + Math.round(voltaDada(s) * 100) + '%'
        + (s.folga === null ? '' : ' · ' + t('Drift') + ' ' + Math.round(s.folga * 100) + '%');
    });
    var quanto = a.teste.saida ? Math.min(1, (performance.now() - a.teste.saida) / SEGURAR) : 0;
    a.saida.style.setProperty('--quanto', Math.round(quanto * 100) + '%');
  }

  function folgaMa(teste) { return teste.sticks.some(function (s) { return s.folga > FOLGA_BOA; }); }

  // ── O separador do início ───────────────────────────────────────────────

  var montra = null;

  function abrirMontra(onde) {
    if (montra && montra.el === onde) { actualizarMontra(); return; }
    fecharMontra();
    montra = { el: onde, modelo: null };
    montra.texto = no('div', 'tv-montra-texto');
    montra.palco = no('div', 'tv-montra-palco');
    onde.replaceChildren(montra.palco, montra.texto);
    ligarModelo();
    actualizarMontra();
  }
  function fecharMontra() {
    if (!montra) return;
    desligarModelo();
    montra.el.replaceChildren();
    montra = null;
  }
  function desligarModelo() {
    if (montra.modelo) montra.modelo.fechar();
    montra.modelo = null;
    montra.palco.replaceChildren();
  }
  function ligarModelo() {
    var tela = no('canvas'), c = Comando.ligado(), esta = montra;
    esta.familia = (c && c.familia) || 'playstation';
    esta.palco.replaceChildren(tela);
    try { esta.modelo = window.LudusComando3D && window.LudusComando3D.criar(tela, esta.familia, { lado: true, ler: Comando.emBruto }); } catch (e) { esta.modelo = null; }
    if (esta.modelo) esta.modelo.pronto.then(function () { tela.classList.add('vista'); }, function () { tela.remove(); });
    else tela.remove();
  }

  function actualizarMontra() {
    if (!montra || aberto) return;
    var c = Comando.ligado(), bom = !!(c && c.suportado), P = TV.preferencias, r = bom && resultados()[nomeDe(c)];
    if (bom && c.familia !== montra.familia) { desligarModelo(); ligarModelo(); }
    var estado = no('p', 'tv-estado' + (bom ? ' pronto' : ''), t(bom ? 'Connected' : c ? 'Needs a gamepad profile in Steam Input' : 'Not connected'));
    var botoes = [botao('tv-botao principal', [UI.desenho('jogo'), no('span', '', t('Test the controller'))], abrir)];
    if (bom) botoes.push(botao('tv-botao', [no('span', '', t('Try the vibration'))], function () {
      if (!P.vibrar) { TV.preferir('vibrar', true); actualizarMontra(); }
      UI.vibrar(1, 450);
    }));
    var cartao = function (titulo, valor, resto, fazer) {
      return UI.cartao(titulo, [no('b', 'texto', valor), resto ? no('span', '', resto) : null].filter(Boolean), function () { if (fazer) { fazer(); actualizarMontra(); UI.desenharDicas(); } });
    };
    var ultimo = cartao('Last test', r ? r.certos + ' / ' + r.total : t('Not tested yet'),
      r ? (r.folga ? t('A stick does not rest in the middle') : TV.haQuanto(r.em)) : t('It takes less than a minute'), abrir);
    var cartoes = [ultimo,
      cartao('Controller vibration', t(P.vibrar ? 'On' : 'Off'), '', function () { TV.preferir('vibrar', !P.vibrar); UI.vibrar(0.8, 120); }),
      cartao('Set up games for the controller', t(P.preparar ? 'On' : 'Off'), '', function () { TV.preferir('preparar', !P.preparar); }),
      cartao('Button icons', t({ auto: 'Automatic', playstation: 'PlayStation', xbox: 'Xbox' }[P.desenhos || 'auto']), '', function () {
        TV.preferir('desenhos', UI.seguinte(['auto', 'playstation', 'xbox'], P.desenhos || 'auto'));
      })];
    botoes.concat(cartoes).forEach(function (b, p) { b.dataset.chave = 'comando' + p; });
    botoes[0].dataset.focoInicial = '';
    var nome = no('h1', '', bom ? nomeDe(c) : t('Connect a controller'));
    if (bom) UI.semTraduzir(nome);
    UI.trocar(montra.texto, [estado, nome,
      no('p', 'tv-descricao', t(bom ? 'Press the buttons and move the sticks: the controller on the screen does the same.'
        : 'Plug it in with the cable, or pair it by Bluetooth: on a PS5 controller, hold Create and PS until the light blinks.')),
      UI.grupo('linha', 'tv-botoes', botoes, true), UI.grupo('linha', 'tv-cartoes', cartoes, true)]);
  }
  TV.montraDoComando = { abrir: abrirMontra, fechar: fecharMontra, actualizar: actualizarMontra };

  UI.camada('teste', {
    aberta: function () { return !!aberto; },
    accao: function (nome) { if (nome === 'voltar') fechar(); },
    dicas: []
  });
  Comando.aoMudar(function (c) { if (aberto && !c) instante(null); });

  TV.testeDoComando = { abrir: abrir, contas: { novoTeste: novoTeste, ler: ler, balanco: balanco, voltaDada: voltaDada } };
})();
