/* O ecrã de espera, à maneira da Switch.
 *
 * O desenho e o porquê dos números estão no `css/carregar.css`. Aqui está
 * só o que o monta e o que o mostra.
 *
 * A app já tinha meia dúzia de indicadores de espera, todos diferentes: um
 * `<div class="dm-spinner">` na loja, um `A carregar…` em texto na página
 * dos temas, três pontos animados no perfil, e o arranque do Electron tinha
 * o seu. Cada um foi escrito no dia em que fez falta. Isto é um só, para
 * quando fizer falta o próximo.
 */
(function () {
  'use strict';

  // ---- inicio das regras do ecra de espera ----
  // Puras: contas e cadeias, sem DOM. E o que o tests/test_carregar.py corre.

  var PONTOS = 12;
  var VOLTA_MS = 1200;

  /* Onde fica cada ponto e quando acende.
   *
   * O angulo e a fase saem do mesmo indice, e e por isso que a luz parece
   * andar a volta: o ponto que esta 30 graus a frente acende 100 ms depois.
   *
   * O atraso e negativo de proposito. Com atrasos positivos, o anel comeca
   * apagado e so ao fim de uma volta inteira e que fica com todos os pontos
   * no sitio certo -- ve-se um arranque estranho de 1,2 s de cada vez que
   * um ecra de espera aparece. Negativo, a animacao arranca ja a meio, e o
   * anel esta correcto no primeiro fotograma.
   */
  function pontos(quantos, voltaMs) {
    quantos = quantos || PONTOS;
    voltaMs = voltaMs || VOLTA_MS;
    var saida = [];
    for (var i = 0; i < quantos; i++) {
      saida.push({
        angulo: (360 / quantos) * i,
        atrasoMs: -(voltaMs / quantos) * (quantos - i)
      });
    }
    return saida;
  }

  /* A legenda, em maiusculas e sem ponto final.
   *
   * Sem isto cada sitio escrevia a sua -- "A carregar...", "Loading…",
   * "Searching sources" -- e o ecra de espera mudava de voz conforme a
   * pagina. O ponto final sai porque a legenda nao e uma frase: e uma
   * etiqueta, e o CSS ja a poe em maiusculas.
   */
  function legenda(texto) {
    var t = String(texto == null ? '' : texto).trim();
    return t.replace(/[.…]+$/, '');
  }
  // ---- fim das regras do ecra de espera ----

  function montar(dentroDe, texto) {
    var raiz = document.createElement('div');
    raiz.className = 'lx-carregar' + (dentroDe ? ' lx-dentro' : '');

    var marca = document.createElement('img');
    marca.className = 'lx-carregar-marca';
    marca.src = '/img/logo_ludus.png';
    marca.alt = '';
    raiz.appendChild(marca);

    var anel = document.createElement('div');
    anel.className = 'lx-carregar-anel';
    pontos().forEach(function (p) {
      var ponto = document.createElement('i');
      ponto.style.setProperty('--a', p.angulo + 'deg');
      ponto.style.setProperty('--d', p.atrasoMs + 'ms');
      anel.appendChild(ponto);
    });
    raiz.appendChild(anel);

    var nota = document.createElement('div');
    nota.className = 'lx-carregar-nota';
    nota.textContent = legenda(texto);
    raiz.appendChild(nota);

    return raiz;
  }

  var porCimaDeTudo = null;

  function mostrar(texto) {
    if (porCimaDeTudo) {
      var n = porCimaDeTudo.querySelector('.lx-carregar-nota');
      if (n) n.textContent = legenda(texto);
      return porCimaDeTudo;
    }
    porCimaDeTudo = montar(false, texto);
    document.body.appendChild(porCimaDeTudo);
    return porCimaDeTudo;
  }

  function esconder() {
    if (!porCimaDeTudo) return;
    var indo = porCimaDeTudo;
    porCimaDeTudo = null;
    indo.classList.add('a-sair');
    // Esperar o fim da transicao para tirar do DOM. Tirar ja fazia o ecra
    // desaparecer de um golpe, que e o oposto do que a transicao existe
    // para fazer.
    setTimeout(function () { if (indo.parentNode) indo.remove(); }, 320);
  }

  /* Poe o ecra de espera dentro de um elemento, no lugar do que la estiver.
   *
   * Devolve uma funcao que o tira e repoe o conteudo original -- assim quem
   * chama nao tem de guardar nada.
   */
  function dentro(elemento, texto) {
    if (!elemento) return function () {};
    // Guardam-se os nos, e nao o `innerHTML`.
    //
    // Passar por texto e voltar a construir o HTML perde tudo o que nao
    // esteja escrito na marca: os ouvintes de eventos ligados por
    // `addEventListener`, o estado dos campos, o que quer que outro guiao
    // tenha pendurado nos elementos. Ficava um painel com o aspecto certo
    // e os botoes mortos.
    var antes = Array.prototype.slice.call(elemento.childNodes);
    var estilo = getComputedStyle(elemento).position;
    if (estilo === 'static') elemento.style.position = 'relative';
    elemento.replaceChildren(montar(true, texto));
    return function () {
      elemento.replaceChildren.apply(elemento, antes);
    };
  }

  /* Os que estao escritos no HTML da pagina.
   *
   * `<div data-lx-carregar="Searching sources"></div>` chega. Escrever os
   * doze pontos a mao no HTML de cada pagina era copiar doze linhas iguais
   * por cinco sitios, e no dia em que fossem catorze pontos ficavam cinco
   * sitios desalinhados.
   */
  function preencherOsDoHtml(raiz) {
    var alvos = (raiz || document).querySelectorAll('[data-lx-carregar]');
    Array.prototype.forEach.call(alvos, function (el) {
      if (el.__lxFeito) return;
      el.__lxFeito = true;
      var dentroDe = el.getAttribute('data-lx-carregar-ecra') === null;
      var pronto = montar(dentroDe, el.getAttribute('data-lx-carregar'));
      // O elemento do HTML ja e o contentor: passa-se-lhe as classes e o
      // conteudo, em vez de meter outro por dentro.
      el.className = (el.className + ' ' + pronto.className).trim();
      el.replaceChildren.apply(el, Array.prototype.slice.call(pronto.childNodes));
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { preencherOsDoHtml(); });
  } else {
    preencherOsDoHtml();
  }

  window.LudusCarregar = {
    mostrar: mostrar,
    esconder: esconder,
    dentro: dentro,
    montar: montar,
    preencherOsDoHtml: preencherOsDoHtml,
    pontos: pontos,
    legenda: legenda
  };
})();
