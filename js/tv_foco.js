/* Ludus · o foco no modo TV
 *
 * Um ecrã é feito de grupos (`data-grupo`) e cada grupo de coisas onde se pode
 * parar (`data-foco`). Esquerda e direita andam dentro do grupo; cima e baixo
 * passam ao grupo mais perto. Um grupo com `data-lembra` devolve o foco ao
 * sítio onde ele estava: descer ao botão Jogar e voltar a subir não pode
 * mudar de jogo.
 *
 *   linha   uma fila, que rola para o lado
 *   coluna  uma lista
 *   grelha  várias linhas; anda-se pela posição no ecrã
 */
(function () {
  'use strict';
  if (window.LudusFoco) return;

  function visivel(el) { return !el.closest('[hidden]') && el.getClientRects().length > 0; }
  function paragens(grupo) { return [].filter.call(grupo.querySelectorAll('[data-foco]'), visivel); }
  function grupos(raiz) {
    return [].filter.call(raiz.querySelectorAll('[data-grupo]'), function (g) { return visivel(g) && paragens(g).length; });
  }
  function meio(r) { return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }

  /* O mais perto numa direcção. O desvio para o lado pesa mais do que a
   * distância em frente, para não saltar de coluna. */
  function maisPerto(de, candidatos, sentido) {
    var a = de.getBoundingClientRect(), ca = meio(a), melhor = null, menor = Infinity;
    var deitado = sentido === 'esquerda' || sentido === 'direita';
    var sinal = sentido === 'esquerda' || sentido === 'cima' ? -1 : 1;
    candidatos.forEach(function (el) {
      if (el === de) return;
      var c = meio(el.getBoundingClientRect());
      var frente = (deitado ? c.x - ca.x : c.y - ca.y) * sinal;
      var lado = Math.abs(deitado ? c.y - ca.y : c.x - ca.x);
      // Na mesma linha (ou coluna) não é andar para a frente.
      if (frente <= (deitado ? a.width : a.height) * 0.3) return;
      if (deitado && lado > a.height * 0.6) return;
      var custo = frente + lado * 2;
      if (custo < menor) { menor = custo; melhor = el; }
    });
    return melhor;
  }

  function outroGrupo(raiz, deste, de, sentido) {
    var a = de.getBoundingClientRect(), g = deste.getBoundingClientRect(), melhor = null, menor = Infinity;
    grupos(raiz).forEach(function (alvo) {
      if (alvo === deste) return;
      var r = alvo.getBoundingClientRect(), longe;
      if (sentido === 'baixo') longe = r.top - a.bottom;
      else if (sentido === 'cima') longe = a.top - r.bottom;
      else {
        longe = sentido === 'direita' ? r.left - g.right : g.left - r.right;
        if (r.bottom < a.top || r.top > a.bottom) return;
      }
      // Um pouco de sobreposição é normal: as caixas em foco crescem.
      if (longe < -a.height * 0.6) return;
      if (longe < menor) { menor = longe; melhor = alvo; }
    });
    return melhor;
  }

  function entrar(grupo, de) {
    var todas = paragens(grupo);
    var lembrada = grupo.hasAttribute('data-lembra') && todas.indexOf(grupo.__ultimo) >= 0 && grupo.__ultimo;
    if (lembrada) return lembrada;
    // Aos separadores chega-se pelo que está escolhido; a uma fila de botões,
    // pelo primeiro, que é o principal.
    var escolhida = todas.filter(function (el) { return el.getAttribute('aria-pressed') === 'true'; })[0];
    if (escolhida) return escolhida;
    if (!de || grupo.hasAttribute('data-do-inicio')) return todas[0];
    var c = meio(de.getBoundingClientRect()), melhor = todas[0], menor = Infinity;
    todas.forEach(function (el) {
      var q = meio(el.getBoundingClientRect()), longe = Math.hypot(q.x - c.x, q.y - c.y);
      if (longe < menor) { menor = longe; melhor = el; }
    });
    return melhor;
  }

  /* Para onde vai o foco, ou null se não houver mais nada nesse sentido. */
  function destino(raiz, de, sentido) {
    var grupo = de && de.closest('[data-grupo]');
    if (!grupo || !raiz.contains(de)) {
      var primeiro = grupos(raiz)[0];
      return primeiro ? entrar(primeiro) : null;
    }
    var todas = paragens(grupo), onde = todas.indexOf(de), tipo = grupo.dataset.grupo;
    var passo = sentido === 'esquerda' || sentido === 'cima' ? -1 : 1;
    var deitado = sentido === 'esquerda' || sentido === 'direita';
    var dentro = null;
    if (tipo === 'grelha') dentro = maisPerto(de, todas, sentido);
    else if ((tipo === 'linha') === deitado) dentro = todas[onde + passo] || null;
    if (dentro) return dentro;
    var alvo = outroGrupo(raiz, grupo, de, sentido);
    return alvo ? entrar(alvo, de) : null;
  }

  /* Traz o elemento à vista, com folga: vê-se sempre que há mais a seguir. */
  function mostrar(el, soNaLinha) {
    var linha = el.closest('[data-grupo="linha"][data-rola]');
    if (linha) {
      var l = linha.getBoundingClientRect(), r = el.getBoundingClientRect(), borda = parseFloat(getComputedStyle(linha).paddingLeft) || 0;
      var x = linha.scrollLeft;
      if (r.right > l.right - borda - r.width * 0.5) x += r.right - (l.right - borda - r.width * 0.5);
      if (r.left < l.left + borda) x += r.left - (l.left + borda);
      linha.scrollTo({ left: x, behavior: 'smooth' });
    }
    // Com o rato a página não anda: ia mexer-se por baixo do cursor.
    var rolo = !soNaLinha && el.closest('[data-rolo]');
    if (!rolo) return;
    // O que está na abertura de uma página mostra-se com a página no cimo.
    if (el.closest('[data-topo]')) { rolo.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    var v = rolo.getBoundingClientRect(), bloco = (el.closest('[data-bloco]') || el).getBoundingClientRect();
    var folga = v.height * 0.12, y = rolo.scrollTop;
    if (bloco.height > v.height - folga * 2) bloco = el.getBoundingClientRect();
    if (bloco.bottom > v.bottom - folga) y += bloco.bottom - (v.bottom - folga);
    else if (bloco.top < v.top + folga) y += bloco.top - (v.top + folga);
    rolo.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
  }

  /* O contorno vem de uma classe e não do `:focus`: com um jogo à frente a
   * janela perde o foco, e ao espreitar o Ludus tem de se ver onde se está. */
  var actual = null;
  function marcar(el) {
    if (actual === el) return;
    if (actual) actual.classList.remove('em-foco');
    actual = el;
    el.classList.add('em-foco');
    var grupo = el.closest('[data-grupo]');
    if (grupo) grupo.__ultimo = el;
    if (window.LudusFoco.aoMudar) window.LudusFoco.aoMudar(el);
  }
  document.addEventListener('focusin', function (e) {
    if (e.target.dataset && e.target.dataset.foco !== undefined) marcar(e.target);
  });

  /* `comRato`: o foco veio do cursor. Só a fila anda, para mostrar o resto
   * dela; a página fica onde está, que é onde a pessoa está a olhar. */
  function focar(el, comRato) {
    if (!el) return false;
    el.focus({ preventScroll: true });
    marcar(el);
    mostrar(el, !!comRato);
    return true;
  }

  window.LudusFoco = {
    destino: destino, focar: focar, aoMudar: null,
    primeiro: function (raiz) { var g = grupos(raiz)[0]; return g ? entrar(g) : null; }
  };
})();
