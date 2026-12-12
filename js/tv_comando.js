/* Ludus · o comando no modo TV
 *
 * Transforma um comando ligado numa sequência de acções com nome ("esquerda",
 * "confirmar"...). Quem decide o que cada uma faz é o js/tv_page.js; aqui só
 * se lê o aparelho.
 *
 * Três regras que se notam quando faltam:
 *
 *   - Sem foco não se lê nada. O Chromium continua a entregar o comando a uma
 *     janela visível por trás de um jogo, e jogar com o Ludus aberto punha-o a
 *     abrir outros jogos. Mas não se desiste: continua-se a olhar devagar, que
 *     é o que faz o comando voltar a pegar quando se regressa de um jogo.
 *   - Ao ganhar o foco espera-se que larguem tudo. O botão com que se fecha um
 *     jogo ainda vem carregado quando o Ludus volta a aparecer.
 *   - Manter uma direcção carregada acelera. Com trezentos jogos na estante,
 *     um passo de cada vez não chega.
 */
(function () {
  'use strict';
  if (window.LudusComando) return;

  // Os números da Gamepad API, com os nomes de um comando da PS5: cruz, círculo,
  // quadrado, triângulo, L1, R1, L2, R2, Create, Options, botão PS e touchpad.
  var BOTOES = {
    confirmar: 0, voltar: 1, ordenar: 2, procurar: 3,
    seccaoAnterior: 4, seccaoSeguinte: 5, saltarAtras: 6, saltarFrente: 7,
    create: 8, opcoes: 9, ps: 16, touchpad: 17
  };
  var REPETEM = { cima: 1, baixo: 1, esquerda: 1, direita: 1, saltarAtras: 1, saltarFrente: 1 };
  var EIXO = 0.55;
  var PRIMEIRA_ESPERA = 380, ESPERA = 130, ESPERA_RAPIDA = 60, PASSOS_ATE_ACELERAR = 8;

  function estadoDe(pad) {
    function carregado(i) { return !!(pad.buttons[i] && pad.buttons[i].pressed); }
    var x = pad.axes[0] || 0, y = pad.axes[1] || 0;
    // Um eixo de cada vez: na diagonal manda o que estiver mais puxado.
    var horizontal = Math.abs(x) >= Math.abs(y);
    var estado = {
      cima:     carregado(12) || (!horizontal && y < -EIXO),
      baixo:    carregado(13) || (!horizontal && y > EIXO),
      esquerda: carregado(14) || (horizontal && x < -EIXO),
      direita:  carregado(15) || (horizontal && x > EIXO)
    };
    for (var nome in BOTOES) estado[nome] = carregado(BOTOES[nome]);
    return estado;
  }

  function algumCarregado(estado) {
    for (var nome in estado) if (estado[nome]) return true;
    return false;
  }

  /* Compara dois instantes e devolve as acções a disparar. `memoria` guarda,
   * por acção, quando volta a disparar e quantas vezes já repetiu. */
  function passos(memoria, estado, agora) {
    var saem = [];
    for (var nome in estado) {
      if (!estado[nome]) { delete memoria[nome]; continue; }
      var m = memoria[nome];
      if (!m) {
        memoria[nome] = { proximo: agora + PRIMEIRA_ESPERA, vezes: 0 };
        saem.push(nome);
      } else if (REPETEM[nome] && agora >= m.proximo) {
        m.vezes++;
        m.proximo = agora + (m.vezes > PASSOS_ATE_ACELERAR ? ESPERA_RAPIDA : ESPERA);
        saem.push(nome);
      }
    }
    return saem;
  }

  /* Que desenhos estão impressos nos botões. O modo TV é feito para o comando
   * da PS5; os outros são reconhecidos pelo nome ou pelo fabricante. */
  function familiaDe(id) {
    id = String(id || '').toLowerCase();
    if (/057e|nintendo|switch|joy-con/.test(id)) return 'nintendo';
    if (/045e|xbox|xinput/.test(id)) return 'xbox';
    return 'playstation';
  }

  /* Um toque curto na mão. Nem todos os comandos têm motor, e os que têm podem
   * recusar a meio de outra vibração: nunca é um erro. */
  function vibrar(forca, duracao) {
    var pad = lista().filter(function (p) { return p.index === activo; })[0];
    var motor = pad && pad.vibrationActuator;
    if (!motor || !motor.playEffect) return;
    try {
      motor.playEffect('dual-rumble', {
        duration: duracao || 30, strongMagnitude: forca * 0.4, weakMagnitude: forca
      }).catch(function () {});
    } catch (e) {}
  }

  // Quem está a testar o comando fica com ele inteiro, em bruto.
  var captor = null;
  var ouvintes = [], mudancas = [];
  var memoria = {}, armado = false, aCorrer = false, activo = null, ligado = null;

  function lista() {
    try {
      return Array.prototype.filter.call(navigator.getGamepads() || [], Boolean);
    } catch (e) { return []; }
  }

  function escolher(pads) {
    var bons = pads.filter(function (p) { return p.mapping === 'standard'; });
    return bons.filter(function (p) { return p.buttons.some(function (b) { return b.pressed; }); })[0]
      || bons.filter(function (p) { return p.index === activo; })[0]
      || bons[0] || null;
  }

  /* Corre a cada volta do ciclo, 125 vezes por segundo com o comando na mão.
   * Comparava-se com dois `JSON.stringify`; uma chave de três campos diz o
   * mesmo sem montar texto nenhum. */
  var chaveLigado = '';
  function anunciar(estado) {
    ligado = estado;
    var chave = estado ? estado.nome + '|' + estado.suportado + '|' + (estado.familia || '') : '';
    if (chave === chaveLigado) return;
    chaveLigado = chave;
    mudancas.forEach(function (f) { f(estado); });
  }

  // Um relógio próprio e não o `requestAnimationFrame`: há televisores a 30 Hz,
  // e um toque rápido cabia inteiro entre dois quadros e perdia-se.
  var RITMO = 8, RITMO_PARADO = 250;

  function ciclo() {
    var agora = performance.now();
    var semFoco = document.hidden || !document.hasFocus();
    var pads = lista(), pad = escolher(pads);

    /* Nada para ler neste instante.
     *
     * Sem foco o Chromium não entrega comando nenhum a esta página: a lista
     * vem vazia, e isso não quer dizer que alguém o tenha desligado. Era aqui
     * que o ciclo se matava ao entrar num jogo -- e ao voltar ficava à espera
     * de um `gamepadconnected` que não torna a disparar, porque o comando
     * nunca chegou a sair da máquina. O resultado era o Ludus deixar de
     * responder ao comando depois de se sair de um jogo, mesmo com ele a
     * funcionar em tudo o resto.
     *
     * Agora olha-se devagar em vez de desistir. Só com o foco cá é que uma
     * lista vazia conta como comando desligado. */
    if (semFoco || !pads.length) {
      armado = false; memoria = {};
      if (!semFoco) { activo = null; anunciar(null); }
      setTimeout(ciclo, RITMO_PARADO);
      return;
    }
    setTimeout(ciclo, RITMO);
    if (!pad) { anunciar({ nome: pads[0].id, suportado: false }); return; }
    anunciar({ nome: pad.id, suportado: true, familia: familiaDe(pad.id) });
    if (pad.index !== activo) { activo = pad.index; memoria = {}; }

    if (captor) { armado = false; memoria = {}; captor(pad); return; }
    var estado = estadoDe(pad);
    if (!armado) { armado = !algumCarregado(estado); return; }
    passos(memoria, estado, agora).forEach(function (accao) {
      ouvintes.forEach(function (f) { f(accao); });
    });
  }

  function arrancar() {
    if (aCorrer || !lista().length) return;
    aCorrer = true;
    setTimeout(ciclo, RITMO);
  }

  window.addEventListener('gamepadconnected', function () {
    // Um comando só se anuncia depois de lhe carregarem num botão: esse
    // primeiro toque serve para o acordar, e não para abrir um jogo.
    armado = false;
    arrancar();
  });

  window.LudusComando = {
    ouvir: function (f) { ouvintes.push(f); arrancar(); },
    aoMudar: function (f) { mudancas.push(f); if (ligado) f(ligado); },
    ligado: function () { return ligado; },
    emBruto: function () { return document.hasFocus() ? escolher(lista()) : null; },
    capturar: function (f) { captor = f; armado = false; },
    vibrar: vibrar,
    familiaDe: familiaDe, estadoDe: estadoDe, passos: passos
  };
})();
