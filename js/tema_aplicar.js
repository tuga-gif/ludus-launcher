/* Aplica o tema activo. Corre em todas as páginas, no <head>.
 *
 * ## Porque no <head>, e três vezes
 *
 * No <head> porque é antes da primeira pintura: se corresse no fim do <body>,
 * via-se a app escura durante um instante e só depois o tema -- o piscar que
 * toda a gente reconhece e ninguém quer.
 *
 * Três vezes porque há nove cópias de um bloco antigo espalhadas pelas
 * páginas, cada uma a escrever `--bg` a partir do `sl_settings`, e não estão
 * todas no mesmo sítio do documento. Em vez de perseguir a ordem de nove
 * ficheiros -- e de a voltar a perseguir sempre que um deles mudasse --,
 * reaplica-se no DOMContentLoaded e no load. São dois ciclos de sessenta
 * `setProperty`, que não custam nada e tornam a ordem irrelevante.
 *
 * ## Porque este ficheiro é burro
 *
 * Quem valida e deriva é o `temas.py`. Aqui só se percorre um mapa. A
 * verificação que existe é a segunda linha de defesa: o mapa vem do
 * localStorage, e o que vive no localStorage já não passou pelo servidor.
 * Custa quase nada e fecha o caso de um tema gravado por uma versão anterior
 * com regras mais frouxas.
 */
(function () {
  'use strict';

  var CHAVE = 'sl_tema';
  var CHAVE_DEFINICOES = 'sl_settings';
  var ID_ESTILO = 'sl-tema-estilo';
  var ID_FUNDO = 'sl-fundo';

  // Um nome de variável é letras, números e traços. Mais nada: um nome com um
  // `;` ou um `}` sairia da declaração ao ser escrito numa folha de estilos.
  var NOME_OK = /^[a-z][a-z0-9-]{0,40}$/;

  // O que nunca pode aparecer num valor. `url(` é o que interessa mesmo: numa
  // variável que acaba em `background:`, faz o browser ir buscar a imagem e
  // entrega o IP de quem só abriu a app. Os outros são pela mesma razão ou
  // porque abrem a porta a outra coisa qualquer.
  var PROIBIDO = /url\s*\(|image-set|element\s*\(|expression|javascript:|@import|<\/?\w/i;

  function limparVariaveis(variaveis) {
    var limpo = {};
    if (!variaveis || typeof variaveis !== 'object') return limpo;
    for (var nome in variaveis) {
      if (!Object.prototype.hasOwnProperty.call(variaveis, nome)) continue;
      var valor = variaveis[nome];
      if (typeof valor !== 'string' || !valor) continue;
      if (!NOME_OK.test(nome)) continue;
      if (valor.length > 240) continue;
      if (PROIBIDO.test(valor)) continue;
      limpo[nome] = valor;
    }
    return limpo;
  }

  function limparCss(css) {
    if (typeof css !== 'string' || !css) return '';
    if (css.length > 8000) return '';
    // Um `</style>` no meio fechava o bloco e o resto virava HTML.
    if (/<\/?\s*(style|script)/i.test(css)) return '';
    // O CSS do fundo é montado pelo `temas.py` a partir de valores validados.
    // A única excepção legítima a `url(` é a imagem de fundo, e essa aponta
    // sempre à rota local -- qualquer outro endereço é recusado.
    var enderecos = css.match(/url\((['"]?)([^'")]*)\1\)/gi) || [];
    for (var i = 0; i < enderecos.length; i++) {
      if (enderecos[i].indexOf('/api/') === -1) return '';
    }
    return css;
  }

  function ler() {
    try {
      var cru = localStorage.getItem(CHAVE);
      return cru ? JSON.parse(cru) : null;
    } catch (e) {
      return null;
    }
  }

  function aplicar(tema, doc) {
    doc = doc || document;
    var raiz = doc.documentElement;
    if (!raiz) return false;
    if (!tema) return false;

    var variaveis = limparVariaveis(tema.variaveis);
    for (var nome in variaveis) {
      if (Object.prototype.hasOwnProperty.call(variaveis, nome)) {
        // `important`, e não por gosto. O `/sl-theme.js` -- o selector de cor
        // de destaque que já existia -- escreve uma folha com
        // `--sl-accent: X !important`, e uma folha com `!important` ganha a um
        // `style` inline sem ele. Sem isto, um tema aplicava tudo menos a cor
        // que mais se ve, e ficava com o destaque azul de origem.
        raiz.style.setProperty('--' + nome, variaveis[nome], 'important');
      }
    }

    var escala = parseFloat(tema.escala);
    if (escala >= 0.85 && escala <= 1.35) {
      raiz.style.setProperty('--sl-font-scale', String(escala), 'important');
    }

    // Classes em vez de variáveis: a densidade e a claridade mudam regras
    // inteiras, não valores soltos.
    raiz.classList.toggle('sl-claro', !!tema.claro);
    raiz.classList.toggle('theme-light', !!tema.claro);
    raiz.classList.remove('sl-compacta', 'sl-folgada');
    if (tema.densidade === 'compacta') raiz.classList.add('sl-compacta');
    if (tema.densidade === 'folgada') raiz.classList.add('sl-folgada');
    raiz.setAttribute('data-sl-tema', String(tema.nome || '').slice(0, 60));

    var css = limparCss(tema.css);
    var estilo = doc.getElementById(ID_ESTILO);
    if (css) {
      if (!estilo) {
        estilo = doc.createElement('style');
        estilo.id = ID_ESTILO;
        (doc.head || raiz).appendChild(estilo);
      }
      // textContent e não innerHTML: aqui é texto de folha de estilos, e o
      // browser nunca o deve ler como marcação.
      if (estilo.textContent !== css) estilo.textContent = css;
    } else if (estilo) {
      estilo.remove();
    }

    return true;
  }

  // Os ícones de origem, para se poder voltar atrás. Um WeakMap e não um
  // atributo: guarda-se o no, não uma copia dele em texto.
  var ORIGINAIS = new WeakMap();

  var IMAGEM_OK = /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/i;

  /* Os ícones do dock.
   *
   * Um `data:` não faz pedido nenhum à rede, e por isso não entrega o IP de
   * ninguém -- que é a razão de o `url(` ser proibido nas variáveis. Aqui
   * aceita-se, mas só imagem, e só o que o servidor gravou de novo a partir
   * dos pixels.
   */

  /* O logótipo e o nome «Ludus» não mudam com nenhum tema.
   *
   * Um tema já instalado antes desta regra ainda pode trazer `marca` no
   * `localStorage`; é ignorada. E se alguma coisa tiver trocado o nome nesta
   * página, volta ao original.
   */
  function protegerMarca(doc) {
    doc.querySelectorAll('#brand, .ps5-brand, [data-sl-marca]').forEach(function (el) {
      el.setAttribute('translate', 'no');
      if (!el.hasAttribute('data-sl-marca-original')) {
        el.setAttribute('data-sl-marca-original', el.textContent || '');
      }
      var original = el.getAttribute('data-sl-marca-original');
      if (el.querySelector('img[data-sl-logo]') || el.textContent !== original) {
        el.textContent = original;
      }
    });
  }

  function aplicarIcones(tema, doc) {
    var icones = (tema && tema.icones) || {};
    doc.querySelectorAll('.ps5-tile[data-path]').forEach(function (tile) {
      var caixa = tile.querySelector('.ps5-tile-ic');
      if (!caixa) return;
      var fonte = icones[tile.getAttribute('data-path')];
      var posto = caixa.querySelector('img[data-sl-icone]');
      if (!fonte || !IMAGEM_OK.test(fonte)) {
        // Volta ao desenho de origem. Trocar de tema tem de conseguir desfazer
        // o anterior, portanto os nos originais ficam guardados -- os nos, e
        // não o HTML deles: assim não ha nenhuma passagem por `innerHTML`, que
        // nesta base de código e uma regra e não um gosto.
        var guardados = ORIGINAIS.get(caixa);
        if (posto && guardados) {
          caixa.replaceChildren.apply(caixa, guardados);
          ORIGINAIS.delete(caixa);
        }
        return;
      }
      if (!ORIGINAIS.has(caixa)) {
        ORIGINAIS.set(caixa, Array.prototype.slice.call(caixa.childNodes));
      }
      if (!posto) {
        caixa.replaceChildren();
        posto = doc.createElement('img');
        posto.setAttribute('data-sl-icone', '');
        posto.alt = '';
        posto.style.width = '100%';
        posto.style.height = '100%';
        posto.style.objectFit = 'contain';
        caixa.appendChild(posto);
      }
      if (posto.src !== fonte) posto.src = fonte;
    });
  }

  function camadaDeFundo(tema, doc) {
    doc = doc || document;
    if (!doc.body) return;
    var precisa = tema && tema.fundo &&
      (tema.fundo.tipo === 'aurora' || tema.fundo.tipo === 'malha');
    var camada = doc.getElementById(ID_FUNDO);
    if (!precisa) {
      if (camada) camada.remove();
      return;
    }
    if (!camada) {
      camada = doc.createElement('div');
      camada.id = ID_FUNDO;
      camada.setAttribute('aria-hidden', 'true');
      doc.body.insertBefore(camada, doc.body.firstChild);
    }
  }

  /* Voltar tudo ao normal.
   *
   * `tudo` a falso tira só o tema. A verdadeiro limpa também as preferências,
   * que é o que se quer quando a app ficou estranha e já não se sabe o que se
   * mexeu. Não toca em nada fora do aspecto: a sessão, a biblioteca e os
   * saves ficam onde estão -- um botão de emergência que apagasse a conta
   * seria pior do que o problema.
   */
  function redefinir(tudo) {
    try { localStorage.removeItem(CHAVE); } catch (e) {}
    if (tudo) {
      try { localStorage.removeItem(CHAVE_DEFINICOES); } catch (e) {}
      try { localStorage.removeItem('sl_tema_experimentar'); } catch (e) {}
    }
    try {
      var raiz = document.documentElement;
      // Limpar o `style` inteiro apagaria variáveis que outra coisa qualquer
      // tenha posto; tiram-se só as que este ficheiro escreve.
      var nomes = [];
      for (var i = 0; i < raiz.style.length; i++) {
        var n = raiz.style[i];
        if (n.indexOf('--') === 0) nomes.push(n);
      }
      nomes.forEach(function (n) { raiz.style.removeProperty(n); });
      raiz.classList.remove('sl-claro', 'theme-light', 'sl-compacta', 'sl-folgada');
      raiz.removeAttribute('data-sl-tema');
      var estilo = document.getElementById(ID_ESTILO);
      if (estilo) estilo.remove();
      var camada = document.getElementById(ID_FUNDO);
      if (camada) camada.remove();
      if (document.body) document.body.style.background = '';
    } catch (e) {}
    return true;
  }

  /* ── Fundo claro vindo das Definições ────────────────────────────────────
   *
   * Cada página ainda carrega um bloco antigo -- o `js/login_page.js` e mais
   * nove -- que escreve `--sl-bg` a partir do `sl_settings.bgColor`, e mais
   * nada. O `--sl-fg` fica o do `theme.css`, que é quase branco, porque por
   * esta via ninguém previu um fundo claro.
   *
   * Com um `bgColor` claro dá texto branco sobre fundo branco. No login e no
   * registo desaparece o painel inteiro: sobra um rectângulo claro com o
   * botão de destaque a flutuar, porque o `--sl-accent` também não passa por
   * aqui. O `auth.css` não tem regras `theme-light` nenhumas para amparar.
   *
   * Um tema a sério não precisa disto: o `temas.py` deriva o texto e as
   * superfícies a partir do fundo e o `aplicar()` escreve o conjunto todo.
   * Por isso aqui só se trata de quem tem `bgColor` sem tema nenhum.
   *
   * O limiar é o do `temas.py` (`luminancia > 0.55`), para os dois lados
   * chamarem "clara" à mesma cor.
   */
  function corParaRGB(valor) {
    if (typeof valor !== 'string' || !valor) return null;
    // Quem valida e normaliza é o browser: uma cor que ele não entenda deixa
    // a propriedade vazia. Poupa escrever um analisador de #rgb, rgb() e
    // nomes -- e nunca discorda dele, que é quem depois vai pintar.
    var sonda = document.createElement('span');
    sonda.style.color = valor;
    var m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(sonda.style.color);
    if (!m) return null;
    return [Number(m[1]), Number(m[2]), Number(m[3])];
  }

  function eClara(rgb) {
    // A fórmula da percepção e não a média: o verde pesa cinco vezes mais do
    // que o azul para o olho.
    return (rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114) / 255 > 0.55;
  }

  // O texto e as superfícies para um fundo claro. São os mesmos papéis que o
  // `theme.css` define para o escuro, com o preto no lugar do branco.
  var LEGIVEL_NO_CLARO = {
    'sl-fg':        'rgba(17,17,19,0.92)',
    'sl-fg-2':      'rgba(17,17,19,0.68)',
    'sl-fg-3':      'rgba(17,17,19,0.42)',
    'sl-fg-4':      'rgba(17,17,19,0.22)',
    'sl-surface':   'rgba(17,17,19,0.04)',
    'sl-surface-h': 'rgba(17,17,19,0.07)',
    'sl-surface-a': 'rgba(17,17,19,0.10)',
    'sl-line':      'rgba(17,17,19,0.10)',
    'sl-line-h':    'rgba(17,17,19,0.18)',
    'sl-line-a':    'rgba(17,17,19,0.28)'
  };

  function contrasteDoFundo() {
    var raiz = document.documentElement;
    if (!raiz) return false;
    // Com tema activo não se toca: ele já traz o conjunto coerente.
    if (ler()) return false;

    var escolhida = null;
    try {
      var cru = localStorage.getItem(CHAVE_DEFINICOES);
      if (cru) escolhida = JSON.parse(cru).bgColor;
    } catch (e) { escolhida = null; }

    var rgb = corParaRGB(escolhida);

    // Sem `bgColor`, ou com um valor que o browser não entende, o bloco antigo
    // escreveu lixo no `--sl-bg` -- e um `background` inválido não é o fundo
    // anterior, é branco. Tirar a variável devolve o fundo do `theme.css`.
    if (!rgb) {
      raiz.style.removeProperty('--sl-bg');
      raiz.classList.remove('sl-claro', 'theme-light');
      for (var limpo in LEGIVEL_NO_CLARO) {
        if (Object.prototype.hasOwnProperty.call(LEGIVEL_NO_CLARO, limpo)) {
          raiz.style.removeProperty('--' + limpo);
        }
      }
      return true;
    }

    var claro = eClara(rgb);
    raiz.classList.toggle('sl-claro', claro);
    raiz.classList.toggle('theme-light', claro);
    for (var nome in LEGIVEL_NO_CLARO) {
      if (!Object.prototype.hasOwnProperty.call(LEGIVEL_NO_CLARO, nome)) continue;
      // `important` pela mesma razão do `aplicar()`: o bloco antigo escreve
      // `--sl-surface` inline, e sem isto ganhava ele.
      if (claro) raiz.style.setProperty('--' + nome, LEGIVEL_NO_CLARO[nome], 'important');
      else raiz.style.removeProperty('--' + nome);
    }
    return true;
  }

  /* ── Guarda de contraste ─────────────────────────────────────────────────
   *
   * O `contrasteDoFundo()` acima trata do caso que se conhece: o `bgColor`
   * das Definições. Esta guarda não pergunta a causa nenhuma -- mede as cores
   * que o browser realmente pintou e, se o texto não se ler contra o fundo,
   * arranja-o.
   *
   * Existe porque a lista de coisas que podem clarear o fundo é aberta: uma
   * extensão que injecta CSS, uma folha que não chegou, um tema gravado por
   * uma versão antiga, um `--sl-bg` inválido (e um `background` inválido não
   * é o fundo anterior -- é branco). Perseguir cada uma à vez é um jogo que
   * não acaba; medir o resultado acaba.
   *
   * O limiar é 3:1. Abaixo disso não é "pouco bonito", é ilegível: o painel
   * do login desaparece por completo e fica só o botão a flutuar.
   */
  function corComputada(valor) {
    var m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec(valor || '');
    if (!m) return null;
    return [Number(m[1]), Number(m[2]), Number(m[3]),
            m[4] === undefined ? 1 : Number(m[4])];
  }

  function luminanciaRelativa(rgb) {
    function canal(v) {
      v = v / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    }
    return 0.2126 * canal(rgb[0]) + 0.7152 * canal(rgb[1]) + 0.0722 * canal(rgb[2]);
  }

  function razaoDeContraste(a, b) {
    var la = luminanciaRelativa(a), lb = luminanciaRelativa(b);
    var claro = Math.max(la, lb), escuro = Math.min(la, lb);
    return (claro + 0.05) / (escuro + 0.05);
  }

  // O fundo que o olho ve. Um `background` invalido ou transparente não deixa
  // o fundo anterior: deixa a tela do browser, que e branca. E essa que conta.
  //
  // Devolve `null` quando não se sabe. Um gradiente ou uma imagem pintam, mas
  // com que cor e coisa que só olhando para os pixeis se diria -- e a página
  // de entrada usa exactamente isso: um `radial-gradient` escuro no `body`,
  // com `background-color` transparente por baixo. Ler só a cor dava branco,
  // e a guarda "corrigia" um ecra que estava bem. Perante duvida, não mexer.
  // O `getComputedStyle` e a única coisa neste ficheiro que só existe num
  // browser -- e a guarda e a única parte que precisa dele. Quando falta, ou
  // quando rebenta (acontece com nos que já sairam do documento), não ha como
  // medir nada, e vale a regra do costume: perante duvida, não mexer.
  //
  // O que não pode acontecer e a rede de segurança levar o tema atrás dela.
  // Sem isto, uma excepção aqui subia ate ao `arrancar()` e a página ficava
  // sem tema nenhum -- a guarda contra o ecra ilegivel a causar exactamente
  // o problema que existe para evitar.
  function estiloDe(no) {
    if (typeof getComputedStyle !== 'function') return null;
    try { return getComputedStyle(no); } catch (e) { return null; }
  }

  function fundoPintado() {
    var no = document.body || document.documentElement;
    while (no) {
      var cs = estiloDe(no);
      if (!cs) return null;
      if (cs.backgroundImage && cs.backgroundImage !== 'none') return null;
      var cor = corComputada(cs.backgroundColor);
      if (cor && cor[3] > 0.5) return cor;
      no = no.parentElement;
    }
    return [255, 255, 255, 1];
  }

  var ESCURO_LEGIVEL = {
    'sl-fg': 'rgba(17,17,19,0.92)', 'sl-fg-2': 'rgba(17,17,19,0.68)',
    'sl-fg-3': 'rgba(17,17,19,0.42)', 'sl-fg-4': 'rgba(17,17,19,0.22)',
    'sl-surface': 'rgba(17,17,19,0.04)', 'sl-surface-h': 'rgba(17,17,19,0.07)',
    'sl-surface-a': 'rgba(17,17,19,0.10)', 'sl-line': 'rgba(17,17,19,0.10)',
    'sl-line-h': 'rgba(17,17,19,0.18)', 'sl-line-a': 'rgba(17,17,19,0.28)'
  };
  var CLARO_LEGIVEL = {
    'sl-fg': '#f2f3f6', 'sl-fg-2': 'rgba(242,243,246,0.68)',
    'sl-fg-3': 'rgba(242,243,246,0.40)', 'sl-fg-4': 'rgba(242,243,246,0.20)',
    'sl-surface': 'rgba(255,255,255,0.04)', 'sl-surface-h': 'rgba(255,255,255,0.07)',
    'sl-surface-a': 'rgba(255,255,255,0.10)', 'sl-line': 'rgba(255,255,255,0.06)',
    'sl-line-h': 'rgba(255,255,255,0.12)', 'sl-line-a': 'rgba(255,255,255,0.22)'
  };

  function aplicarMapa(raiz, mapa) {
    for (var nome in mapa) {
      if (Object.prototype.hasOwnProperty.call(mapa, nome)) {
        raiz.style.setProperty('--' + nome, mapa[nome], 'important');
      }
    }
  }

  function bgColorPedido() {
    try {
      var cru = localStorage.getItem(CHAVE_DEFINICOES);
      if (cru) return corParaRGB(JSON.parse(cru).bgColor);
    } catch (e) {}
    return null;
  }

  function guardaDeContraste() {
    var raiz = document.documentElement;
    if (!raiz || !document.body) return false;

    var estiloDoCorpo = estiloDe(document.body);
    if (!estiloDoCorpo) return false;

    var fundo = fundoPintado();
    var texto = corComputada(estiloDoCorpo.color);
    if (!fundo || !texto) return false;
    if (razaoDeContraste(fundo, texto) >= 3) return false;

    // Primeiro palpite: o fundo esta claro porque o `--sl-bg` não resolveu, e
    // um `background` invalido da a tela branca do browser. Repoe-se o escuro
    // de origem -- mas só quando ninguem pediu um fundo claro, que seria
    // desfazer uma escolha do utilizador.
    if (luminanciaRelativa(fundo) > 0.4 && !ler() && !bgColorPedido()) {
      raiz.style.setProperty('--sl-bg', '#0d0d0f', 'important');
      // Voltar a medir, e não assumir que resultou. Se a cor clara vier de uma
      // folha com `!important` -- uma extensao, por exemplo -- a variavel não
      // lhe toca, e insistir deixava o texto claro sobre claro outra vez.
      // Foi exactamente assim que esta guarda falhou da primeira vez.
      var remedido = fundoPintado();
      if (remedido && luminanciaRelativa(remedido) <= 0.4) {
        aplicarMapa(raiz, CLARO_LEGIVEL);
        raiz.classList.remove('sl-claro', 'theme-light');
        return true;
      }
      raiz.style.removeProperty('--sl-bg');
      fundo = remedido || fundo;
    }

    // O fundo claro fica onde esta: e o texto que tem de o acompanhar.
    var fundoClaro = luminanciaRelativa(fundo) > 0.4;
    aplicarMapa(raiz, fundoClaro ? ESCURO_LEGIVEL : CLARO_LEGIVEL);
    raiz.classList.toggle('sl-claro', fundoClaro);
    raiz.classList.toggle('theme-light', fundoClaro);
    return true;
  }

  /* ── A cor de destaque das Definições ───────────────────────────────────
   *
   * Uma camada por cima do tema: quem escolhe Esmeralda nas Definições quer
   * os botões verdes seja qual for o tema. O mapa vem do `/sl-theme.js`, que
   * o grava em `sl_destaque`; sem mapa, o destaque é o do próprio tema.
   *
   * Tem de ser escrito aqui e depois do tema. O tema vai em linha com
   * `!important`, e era por isso que a escolha nas Definições não fazia nada:
   * a folha do `/sl-theme.js` perdia sempre.
   */
  var CHAVE_DESTAQUE = 'sl_destaque';
  var NOMES_DO_DESTAQUE = [
    'sl-accent', 'sl-accent-2', 'sl-accent-soft', 'sl-accent-line',
    'sl-accent-glow', 'sl-on-accent', 'accent-glow', 'accent-dim',
    'accent', 'accent-blue', 'accent-color', 'accent-play', 'apple-blue',
    'blue', 'primary', 'brand', 'highlight', 'roms-green'
  ];

  function lerDestaque() {
    try {
      var cru = localStorage.getItem(CHAVE_DESTAQUE);
      return cru ? limparVariaveis(JSON.parse(cru)) : null;
    } catch (e) {
      return null;
    }
  }

  function aplicarComDestaque(tema, doc) {
    var raiz = doc.documentElement;
    if (!raiz) return;
    // Primeiro sai o destaque anterior, depois entra o tema (que repõe o
    // destaque dele), e só no fim o das Definições, se houver. Sem o
    // primeiro passo, voltar a "Do tema" deixava para trás as variáveis que
    // o tema não define.
    NOMES_DO_DESTAQUE.forEach(function (n) { raiz.style.removeProperty('--' + n); });
    aplicar(tema, doc);
    var destaque = lerDestaque();
    if (!destaque) return;
    for (var nome in destaque) {
      if (Object.prototype.hasOwnProperty.call(destaque, nome) &&
          NOMES_DO_DESTAQUE.indexOf(nome) !== -1) {
        raiz.style.setProperty('--' + nome, destaque[nome], 'important');
      }
    }
  }

  function arrancar() {
    var tema = ler();
    aplicarComDestaque(tema, document);
    camadaDeFundo(tema, document);
    contrasteDoFundo();
    guardaDeContraste();
    // O dock e injectado no fim do <body> pelo servidor, e o logótipo existe em
    // páginas que carregam tarde. Por isso estas duas correm nas três
    // passagens, e não só na primeira.
    if (document.body) { protegerMarca(document); aplicarIcones(tema, document); }
  }

  // Exposto para a página dos temas poder pré-visualizar sem gravar nada, e
  // para o botão de redefinir funcionar em qualquer página.
  window.ludusTema = {
    aplicar: function (tema) {
      aplicarComDestaque(tema, document);
      camadaDeFundo(tema, document);
      protegerMarca(document);
      aplicarIcones(tema, document);
    },
    // Para o `/sl-theme.js` voltar a pintar depois de mudar a cor de destaque.
    reaplicar: arrancar,
    redefinir: redefinir,
    activo: ler,
    _limparVariaveis: limparVariaveis,
    _limparCss: limparCss,
    // Exposta para o teste a poder chamar depois de montar um fundo: o
    // `arrancar()` corre no carregamento, quando ainda não ha cenario nenhum.
    _guardaDeContraste: guardaDeContraste
  };
  window.ludusRedefinir = redefinir;

  arrancar();

  /* A saída de emergência.
   *
   * Um tema pode deixar a app ilegível -- texto da cor do fundo é o caso
   * óbvio, e é fácil de fazer sem querer. Se a única forma de o desfazer
   * fosse um botão dentro da app, esse botão estaria tão ilegível como o
   * resto. Daí um atalho, que funciona em qualquer página e não depende de se
   * ver seja o que for.
   */
  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey && e.altKey && (e.key === '0' || e.code === 'Digit0')) {
      e.preventDefault();
      redefinir(false);
      location.reload();
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', arrancar);
  } else {
    arrancar();
  }
  window.addEventListener('load', arrancar);
})();
