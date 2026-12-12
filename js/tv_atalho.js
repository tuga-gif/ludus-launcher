/* Ludus · o caminho de e para o modo TV, em todas as páginas
 *
 * Duas coisas, e só dentro da app:
 *
 *   - Segurar Create + Options (View + Menu na Xbox) durante um segundo
 *     abre o modo TV, de qualquer página da app. A jogar no emulador só
 *     funciona para quem lá chegou pelo modo TV.
 *   - Quem saiu do modo TV para outra página (a loja, as definições) continua
 *     a poder usá-la com o comando, e tem no canto o caminho de volta.
 *
 * A marca `ludus_tv` vive na sessão: fechar a app acaba com o modo TV.
 */
(function () {
  'use strict';
  if (!window.electronAPI || window.__ludusTvAtalho || location.pathname === '/tv') return;
  window.__ludusTvAtalho = true;

  var SEGURAR = 1000;
  var naTV = false;
  try { naTV = sessionStorage.getItem('ludus_tv') === '1'; } catch (e) {}
  var aJogar = location.pathname === '/gamebase/jogar';
  var daApp = !!(window.LudusVoltar && window.LudusVoltar.naPilha);
  if (!naTV && !daApp) return;

  var pilula = null;

  function irParaATV() { location.href = '/tv'; }

  function navegarComOComando() {
    if (aJogar || document.getElementById('lx-controller-script')) return;
    var css = document.createElement('link');
    css.rel = 'stylesheet'; css.href = '/css/controller_navigation.css';
    var js = document.createElement('script');
    js.id = 'lx-controller-script'; js.src = '/js/controller_navigation.js';
    document.head.appendChild(css);
    document.head.appendChild(js);
  }

  function desenharPilula() {
    var css = document.createElement('link');
    css.rel = 'stylesheet'; css.href = '/css/tv_atalho.css';
    document.head.appendChild(css);
    pilula = document.createElement('button');
    pilula.type = 'button';
    pilula.id = 'tv-regresso';
    pilula.className = aJogar ? 'a-jogar' : '';
    var nome = document.createElement('span');
    nome.textContent = 'Back to TV mode';
    var como = document.createElement('small');
    como.textContent = 'Hold Create + Options';
    pilula.append(nome, como);
    pilula.addEventListener('click', irParaATV);
    document.body.appendChild(pilula);
  }

  if (naTV) {
    navegarComOComando();
    if (daApp || aJogar) desenharPilula();
    var janela = window.ludus && window.ludus.window;
    if (janela && janela.onFullScreen) janela.onFullScreen(function (inteiro) {
      if (inteiro) return;
      // Saiu do ecrã inteiro por fora do modo TV: já não está nele.
      naTV = false;
      try { sessionStorage.removeItem('ludus_tv'); } catch (e) {}
      if (pilula) pilula.remove();
    });
  }

  // ── segurar Create + Options ────────────────────────────────────────────────
  var desde = 0, vigia = null;

  function ver() {
    var pads = [];
    try { pads = Array.prototype.filter.call(navigator.getGamepads() || [], Boolean); } catch (e) {}
    if (!pads.length) { clearInterval(vigia); vigia = null; desde = 0; return; }
    var seguros = document.hasFocus() && !document.hidden && pads.some(function (p) {
      return p.mapping === 'standard' && p.buttons[8] && p.buttons[8].pressed
        && p.buttons[9] && p.buttons[9].pressed;
    });
    if (!seguros) { desde = 0; return; }
    if (!desde) { desde = Date.now(); return; }
    if (Date.now() - desde >= SEGURAR) { clearInterval(vigia); irParaATV(); }
  }

  function vigiar() { if (!vigia) vigia = setInterval(ver, 120); }
  window.addEventListener('gamepadconnected', vigiar);
  vigiar();
})();
