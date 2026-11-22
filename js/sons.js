/* Os sons da interface, feitos aqui e não gravados.
 *
 * Estavam na pasta `sons/` dezassete mp3, metade deles com nomes como
 * `interface-14-204782.mp3` — ficheiros de banco de sons, escolhidos um a um
 * por pessoas diferentes. Ouvidos em sequência não soavam à mesma app: cada
 * um tinha o seu volume, a sua cauda e o seu brilho.
 *
 * Estes são sintetizados no momento, com osciladores. Não é uma proeza
 * técnica — é como estes sons são feitos de origem, na PS5 e na Switch. O que
 * se ganha é poder afiná-los ao milissegundo, terem todos o mesmo carácter
 * por construção, e não pesarem um único byte no instalador.
 *
 * ## As duas linguagens, e porquê duas
 *
 * O grosso da app fala PS5: fundamentais graves (300–500 Hz), ataque suave
 * de 6 a 10 ms — nunca um estalido —, quase só seno sem harmónicos, e uma
 * cauda longa e filtrada que dá a sensação de espaço. É um som que se pode
 * ouvir mil vezes numa tarde sem irritar, e é para isso que ele é assim.
 *
 * Os momentos de recompensa falam Switch: sino claro por volta dos 900 Hz
 * com uma quinta e uma oitava por cima, ataque instantâneo, decaimento de
 * marimba. Desbloquear uma conquista tem de soar diferente de carregar num
 * botão — se soar igual, deixa de ser uma recompensa e passa a ser mais um
 * clique.
 *
 * ## O que este ficheiro não faz
 *
 * Não toca nada sem uma acção da pessoa. Os browsers proíbem-no, e ainda bem:
 * uma app que faz barulho antes de lhe tocarem é uma app que se desliga.
 */
(function () {
  'use strict';

  // ---- inicio das regras dos sons ----
  // Puras: recebem numeros e definicoes, devolvem numeros e decisoes. Sem
  // AudioContext nenhum. E o que o tests/test_sons.py corre em Node.

  /* O cataloga dos sons.
   *
   * Cada som e uma lista de camadas, e cada camada e um oscilador (ou ruido)
   * com o seu envelope. Os numeros nao sao arbitrarios; os comentarios dizem
   * de onde vem cada um.
   *
   *   tipo      'sine' | 'triangle' | 'ruido'
   *   f         frequencia inicial, em Hz
   *   f2        para onde desliza (opcional). O deslize e o que da a estes
   *             sons a sensacao de movimento sem precisar de duas notas.
   *   ganho     pico da camada. A soma dos picos de um som nunca passa 1,
   *             senao satura -- ha um teste so para isso.
   *   ataque    segundos ate ao pico. Abaixo de 5 ms ouve-se um estalido;
   *             e por isso que os sons da PS5 tem todos 6 ms ou mais.
   *   queda     segundos ate ao silencio.
   *   atraso    quando esta camada entra, contado do inicio do som.
   *   filtro    ['lowpass'|'highpass'|'bandpass', frequencia, Q]
   */
  var RECEITAS = {

    // ── PS5: o dia-a-dia ──────────────────────────────────────────────────

    // Mover o foco de um cartao para o outro. E o som que mais toca na app
    // inteira, e por isso e o mais discreto de todos: se este cansar, cansa
    // tudo.
    navegar: [
      { tipo: 'sine',  f: 420, f2: 402, ganho: 0.048, ataque: 0.008, queda: 0.13 },
      { tipo: 'ruido', ganho: 0.009, ataque: 0.004, queda: 0.070,
        filtro: ['bandpass', 1200, 2] }
    ],

    // Carregar num botao que faz alguma coisa. O sub aos 160 Hz e o que lhe
    // da corpo -- sem ele o som fica fino e parece um erro.
    confirmar: [
      { tipo: 'sine',  f: 320, f2: 480, ganho: 0.150, ataque: 0.006, queda: 0.26 },
      { tipo: 'sine',  f: 160, f2: 200, ganho: 0.085, ataque: 0.010, queda: 0.21 },
      { tipo: 'ruido', ganho: 0.022, ataque: 0.002, queda: 0.065,
        filtro: ['highpass', 2000, 1] }
    ],

    // Voltar atras, fechar, cancelar. O mesmo desenho do confirmar mas a
    // descer: e a descida que diz "para tras" sem precisar de mais nada.
    voltar: [
      { tipo: 'sine', f: 480, f2: 300, ganho: 0.125, ataque: 0.006, queda: 0.22 },
      { tipo: 'sine', f: 240, f2: 150, ganho: 0.060, ataque: 0.010, queda: 0.18 }
    ],

    // Ligar um interruptor.
    alternarLiga: [
      { tipo: 'triangle', f: 520, f2: 660, ganho: 0.100, ataque: 0.005, queda: 0.13 },
      { tipo: 'sine',     f: 260, ganho: 0.045, ataque: 0.008, queda: 0.11 }
    ],

    // Desliga-lo. A mesma nota, para o outro lado.
    alternarDesliga: [
      { tipo: 'triangle', f: 520, f2: 400, ganho: 0.100, ataque: 0.005, queda: 0.13 },
      { tipo: 'sine',     f: 260, f2: 200, ganho: 0.045, ataque: 0.008, queda: 0.11 }
    ],

    // Abrir um painel ou uma janela. Ataque de 30 ms -- lento de proposito,
    // e o que faz isto soar a uma coisa a abrir e nao a um botao.
    abrir: [
      { tipo: 'sine',  f: 300, f2: 460, ganho: 0.095, ataque: 0.030, queda: 0.28 },
      { tipo: 'ruido', ganho: 0.020, ataque: 0.040, queda: 0.16,
        filtro: ['lowpass', 900, 1] }
    ],

    // Fecha-la.
    fechar: [
      { tipo: 'sine',  f: 460, f2: 300, ganho: 0.090, ataque: 0.010, queda: 0.20 },
      { tipo: 'ruido', ganho: 0.016, ataque: 0.006, queda: 0.11,
        filtro: ['lowpass', 700, 1] }
    ],

    // Alguma coisa correu mal. Grave e abafado, dois toques.
    //
    // Nao leva nada agudo de proposito: um erro ja e uma ma noticia, e um som
    // aspero por cima transforma um aviso num sobressalto. O `error.mp3` que
    // aqui estava fazia exactamente isso.
    erro: [
      { tipo: 'sine', f: 180, ganho: 0.130, ataque: 0.008, queda: 0.15,
        filtro: ['lowpass', 700, 1] },
      { tipo: 'sine', f: 170, ganho: 0.110, ataque: 0.008, queda: 0.18,
        atraso: 0.135, filtro: ['lowpass', 700, 1] }
    ],

    // Uma tecla. Tao curto que quase nao e um som -- e o suficiente para o
    // teclado nao parecer morto.
    escrever: [
      { tipo: 'ruido', ganho: 0.028, ataque: 0.001, queda: 0.028,
        filtro: ['bandpass', 2400, 4] },
      { tipo: 'sine',  f: 900, ganho: 0.018, ataque: 0.001, queda: 0.022 }
    ],

    // ── Switch: as recompensas ────────────────────────────────────────────

    // Assinatura Ludus: três sinos suaves ascendentes, sem áudio externo.
    conquista: [
      { tipo: 'sine', f: 659.25, ganho: 0.11, ataque: 0.006, queda: 0.42 },
      { tipo: 'sine', f: 1318.5, ganho: 0.025, ataque: 0.004, queda: 0.28 },
      { tipo: 'sine', f: 830.61, ganho: 0.10, ataque: 0.005, queda: 0.48, atraso: 0.11 },
      { tipo: 'sine', f: 987.77, ganho: 0.12, ataque: 0.005, queda: 0.68, atraso: 0.23 },
      { tipo: 'sine', f: 1975.54, ganho: 0.024, ataque: 0.004, queda: 0.45, atraso: 0.23 }
    ],

    // Um download que acabou. Duas notas a subir, G5 e depois C6.
    concluido: [
      { tipo: 'sine', f: 784,  ganho: 0.110, ataque: 0.002, queda: 0.36 },
      { tipo: 'sine', f: 1176, ganho: 0.050, ataque: 0.002, queda: 0.28 },
      { tipo: 'sine', f: 1046, ganho: 0.105, ataque: 0.002, queda: 0.42, atraso: 0.13 },
      { tipo: 'sine', f: 1568, ganho: 0.048, ataque: 0.002, queda: 0.32, atraso: 0.13 }
    ],

    // Guardado, criado, enviado. Uma nota so -- e uma boa noticia pequena, e
    // nao merece a fanfarra da conquista.
    sucesso: [
      { tipo: 'sine', f: 1046, ganho: 0.105, ataque: 0.002, queda: 0.30 },
      { tipo: 'sine', f: 523,  ganho: 0.055, ataque: 0.003, queda: 0.26 }
    ]
  };

  // Quais sons obedecem a que interruptor.
  //
  // As definicoes ja distinguiam `hoverSfx` de `pressSfx` -- quem desliga o
  // som do rato a passar quer continuar a ouvir os cliques. Sem este mapa,
  // desligar uma coisa desligava a outra.
  var FAMILIA = {
    navegar: 'passar',
    escrever: 'teclado',
    confirmar: 'carregar', voltar: 'carregar',
    alternarLiga: 'carregar', alternarDesliga: 'carregar',
    abrir: 'carregar', fechar: 'carregar',
    // Um aviso e uma recompensa nao sao efeitos de interface: sao a app a
    // dizer alguma coisa. Quem desliga os cliques nao esta a pedir para
    // deixar de saber que o download acabou.
    erro: 'sempre', conquista: 'sempre', concluido: 'sempre', sucesso: 'sempre'
  };

  /* Se este som toca, e o volume com que toca. Devolve 0 para nao tocar.
   *
   * O interruptor geral das Definicoes (`sounds_enabled`) chega aqui pelo
   * `__slSoundsOn`, que o `settings.py` poe em todas as paginas. Ele mete
   * `muted` em todos os `<audio>` da pagina -- e isto nao e um `<audio>`,
   * portanto tem de ser perguntado a mao. Sem esta linha, desligar o som nas
   * Definicoes calava os mp3 e deixava estes a tocar.
   */
  function volumeDe(nome, definicoes, geralLigado) {
    if (geralLigado === false) return 0;
    if (!RECEITAS[nome]) return 0;
    var d = definicoes || {};
    if (d.sfxEnabled === false) return 0;

    var familia = FAMILIA[nome] || 'carregar';
    if (familia === 'passar'  && d.hoverSfx    === false) return 0;
    if (familia === 'carregar' && d.pressSfx   === false) return 0;
    if (familia === 'teclado'  && d.keyboardSfx === false) return 0;

    var v = d.sfxVolume;
    if (v === undefined || v === null) v = 35;
    v = Math.max(0, Math.min(100, Number(v) || 0)) / 100;
    return v;
  }

  /* Quanto tempo dura um som, do inicio ao ultimo silencio. */
  function duracaoDe(nome) {
    var camadas = RECEITAS[nome];
    if (!camadas) return 0;
    var fim = 0;
    for (var i = 0; i < camadas.length; i++) {
      var c = camadas[i];
      fim = Math.max(fim, (c.atraso || 0) + (c.ataque || 0) + (c.queda || 0));
    }
    return fim;
  }

  /* O pico somado de um som. Acima de 1 satura, e um som saturado nao se
   * arranja com o volume -- ja saiu distorcido. */
  function picoDe(nome) {
    var camadas = RECEITAS[nome] || [];
    var total = 0;
    for (var i = 0; i < camadas.length; i++) total += camadas[i].ganho || 0;
    return total;
  }

  /* ── Que dois toques nunca sejam o mesmo toque ──────────────────────
   *
   * Ate aqui cada som era identico a si proprio, amostra a amostra. Nao e
   * uma questao de gosto: um som exactamente igual repetido cinquenta vezes
   * deixa de se ouvir como um som e passa a ouvir-se como um mecanismo. O
   * `navegar` dispara dezenas de vezes por minuto e era sempre o mesmo
   * ficheiro; o `escrever`, seis vezes por segundo.
   *
   * Tres coisas mudam a cada toque, todas pequenas de propósito -- o que se
   * quer e que a repeticao nao se note, e nao que se note a variacao.
   *
   *   1. A afinacao. Um pouco acima ou abaixo, dentro dos limites do
   *      `VARIACAO`. Todas as camadas do som andam **na mesma proporcao**:
   *      desafinar cada uma por seu lado desmancharia os acordes das
   *      recompensas, que sao quintas e oitavas.
   *   2. O volume, muito pouco, e a acompanhar a afinacao. Bater com mais
   *      forca num sino da uma nota mais alta e mais brilhante ao mesmo
   *      tempo; separar as duas coisas soa a erro.
   *   3. Onde o ruido comeca a ser lido. Esta era a pior: o ruido e gerado
   *      uma vez e era sempre tocado a partir da primeira amostra, portanto
   *      o sopro de cada clique era literalmente o mesmo sopro.
   */

  /* Quanto cada som pode desafinar, em cents (um cent e 1/100 de semitom).
   *
   * Nao e o mesmo numero para todos, e a razao e o que cada som e:
   *
   *   * os mais repetidos levam mais -- e neles que a igualdade cansa;
   *   * o `escrever` leva o dobro de tudo. E um tique de ruido, quase sem
   *     altura definida, e ninguem lhe ouve a afinacao -- ouve-lhe a
   *     repeticao;
   *   * as recompensas levam quase nada. Sao acordes, e um acorde 40 cents
   *     ao lado nao soa variado, soa desafinado;
   *   * o `erro` tambem leva pouco: e um sinal, e um sinal tem de se
   *     reconhecer sempre igual.
   */
  var VARIACAO = {
    navegar: 45, escrever: 70,
    confirmar: 30, voltar: 30,
    alternarLiga: 26, alternarDesliga: 26,
    abrir: 24, fechar: 24,
    erro: 10,
    conquista: 8, concluido: 8, sucesso: 12
  };

  /* Os degraus da variacao, de -1 a 1.
   *
   * Sao sete e estao espacados de forma irregular. Regulares, o ciclo
   * ouvia-se como uma escala a subir e a descer -- que e outra especie de
   * repeticao, so que mais irritante do que a primeira.
   */
  var DEGRAUS = [-1, -0.62, -0.27, 0, 0.31, 0.68, 1];

  function baralhar(lista, sorte) {
    for (var i = lista.length - 1; i > 0; i--) {
      var j = Math.floor(sorte() * (i + 1));
      var t = lista[i]; lista[i] = lista[j]; lista[j] = t;
    }
    return lista;
  }

  /* Um saco baralhado, sem o degrau que acabou de sair.
   *
   * Sortear ao calhas de cada vez parece a coisa obvia e da pior resultado:
   * o acaso repete-se, e duas ou tres vezes o mesmo valor seguido ouve-se
   * exactamente como nao ter variacao nenhuma. Tirar de um saco garante que
   * os sete degraus saem todos antes de qualquer um se repetir.
   *
   * O `evitar` trata da costura entre dois sacos, que e o unico sitio onde
   * ainda podia sair o mesmo valor duas vezes seguidas.
   */
  function novoSaco(sorte, evitar) {
    var saco = baralhar(DEGRAUS.slice(), sorte);
    if (evitar !== null && evitar !== undefined && saco[0] === evitar
        && saco.length > 1) {
      var t = saco[0]; saco[0] = saco[1]; saco[1] = t;
    }
    return saco;
  }

  /* De cents para o factor que multiplica a frequencia. */
  function razaoDeCents(cents) {
    return Math.pow(2, (Number(cents) || 0) / 1200);
  }

  /* Quanto tempo a frente do relogio se agenda um som.
   *
   * Agendar em `ctx.currentTime` -- o instante em que o pedido e feito --
   * parece a coisa obvia e nao toca nada. O motor de audio rende em blocos
   * de 128 amostras e tem uma latencia propria por cima disso; quando ele
   * chega ao bloco, o instante pedido ja passou.
   *
   * E o que se perde nao e o comeco do som, e o som todo. O ganho arranca em
   * 0.0001, sobe ao pico em 6 ms e desce ao longo de 260 ms. Com os tres
   * pontos no passado, o motor le o valor actual da curva -- o do fim,
   * 0.0001. Silencio.
   *
   * Medido com um analisador a ler o que sai mesmo:
   *
   *     agendado em currentTime, 1.a vez  ->  pico 0.00000
   *     agendado em currentTime, 2.a vez  ->  pico 0.14607
   *     agendado 20 ms a frente           ->  pico 0.14608, sempre
   *
   * Os limites de baixo e de cima nao sao do mesmo tipo. O de baixo e
   * fisico: tem de cobrir a latencia do aparelho ou o instante continua no
   * passado. O de cima e humano: acima de uns 50 ms entre carregar e ouvir,
   * o som deixa de pertencer ao clique. Numa placa com latencia enorme e
   * melhor um som cortado do que um som que chega tarde para o gesto.
   *
   * Uma nota para quem for tentado a tirar isto. Com o motor ja a andar,
   * medi doze disparos em cada uma destas antecipacoes -- 0, 5, 10, 15 e
   * 20 ms -- e sairam os sessenta, todos ao mesmo nivel. Ou seja: com o
   * contexto quente, isto nao faz falta nenhuma.
   *
   * Faz falta no arranque a frio, e ai faz toda. E disso que e a rede: o
   * `aquecerAoPrimeiroGesto` cobre o caminho normal, e esta margem cobre o
   * que ele nao apanhar -- trocar de auscultadores a meio, o aparelho a
   * reinicializar, uma placa que anuncie uma latencia maior do que esta.
   * Custa 20 dos 30 ms que vao do clique ao som; os outros 10 sao da placa
   * e nao ha como os tirar.
   */
  function antecipacao(latenciaDoAparelho) {
    var l = Number(latenciaDoAparelho);
    if (!isFinite(l) || l < 0) l = 0;      // nem todos os browsers a dizem
    return Math.min(0.05, Math.max(0.02, l + 0.01));
  }

  /* O travao do som de navegar.
   *
   * Percorrer uma grelha com a seta para baixo manda dez eventos por segundo,
   * e dez caudas de 170 ms sobrepostas nao sao dez sons: sao um zumbido. A
   * PS5 tem o mesmo travao, e e por isso que passar depressa por uma fila la
   * soa a um som so.
   */
  var ESPACO_MINIMO = { navegar: 0.045, escrever: 0.020 };


  function podeTocar(nome, agora, ultimaVez) {
    var minimo = ESPACO_MINIMO[nome];
    if (!minimo) return true;
    if (ultimaVez === undefined || ultimaVez === null) return true;
    return (agora - ultimaVez) >= minimo;
  }
  // ---- fim das regras dos sons ----

  // ── Daqui para baixo precisa de browser ────────────────────────────────

  var ctx = null;
  var mestre = null;
  var ultimas = {};

  /* Um saco de degraus por som, e o ultimo que saiu de cada um.
   *
   * Por som, e nao um saco para todos: se o `navegar` e o `confirmar`
   * partilhassem o saco, tocar um gastava o degrau do outro e nenhum dos
   * dois chegava a percorrer os sete.
   */
  var sacos = {};
  var ultimoDegrau = {};

  function proximoDegrau(nome) {
    if (!sacos[nome] || !sacos[nome].length) {
      sacos[nome] = novoSaco(Math.random, ultimoDegrau[nome]);
    }
    var d = sacos[nome].shift();
    ultimoDegrau[nome] = d;
    return d;
  }
  var vozes = 0;
  var MAX_VOZES = 8;   // acima disto a soma satura e ouve-se um rugido

  /* As definicoes de som, lidas do que esta guardado e nao do `window.SL`.
   *
   * O `window.SL` de cada pagina e o `sl_settings` guardado por cima de uma
   * lista de omissoes escrita nessa pagina -- e essas listas nao concordam
   * entre si. O `catalogue_page.js` e o `manifest_loja.js` assumem
   * `sfxEnabled:false`; o `perfil_page.js` e o `fontes_page.js` assumem
   * `true`. Lendo o `window.SL`, a loja ficava muda e o perfil nao, sem
   * ninguem ter escolhido isso.
   *
   * Aqui le-se so o que a pessoa guardou mesmo. Chave ausente quer dizer
   * "nunca mexeu nisto", e ai a resposta e a nossa, igual em todo o lado.
   */
  function definicoes() {
    var guardado = {};
    try { guardado = JSON.parse(localStorage.getItem('sl_settings') || '{}') || {}; }
    catch (e) { guardado = {}; }
    return {
      sfxEnabled:  guardado.sfxEnabled,
      hoverSfx:    guardado.hoverSfx,
      pressSfx:    guardado.pressSfx,
      keyboardSfx: guardado.keyboardSfx,
      sfxVolume:   guardado.sfxVolume
    };
  }

  /* O AudioContext so nasce ao primeiro toque.
   *
   * Cria-lo no arranque da pagina da um contexto suspenso que o Chromium
   * conta como tentativa de tocar sem permissao -- escreve um aviso na
   * consola em cada pagina e nao serve para nada.
   */
  function contexto() {
    if (ctx) return ctx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      mestre = ctx.createGain();
      mestre.gain.value = 1;
      mestre.connect(ctx.destination);
    } catch (e) { ctx = null; }
    return ctx;
  }

  /* Ruido branco, um buffer de meio segundo reaproveitado.
   *
   * Gerar ruido novo a cada som custava mais do que o som todo -- e passar
   * duas vezes pelo mesmo meio segundo de ruido nao se ouve. */
  var bufferRuido = null;
  function ruido(c) {
    if (bufferRuido) return bufferRuido;
    var n = Math.floor(c.sampleRate * 0.5);
    bufferRuido = c.createBuffer(1, n, c.sampleRate);
    var dados = bufferRuido.getChannelData(0);
    for (var i = 0; i < n; i++) dados[i] = Math.random() * 2 - 1;
    return bufferRuido;
  }

  /* Monta uma camada num contexto qualquer.
   *
   * O `destino` e um argumento e nao o `mestre` fixo por uma razao pratica:
   * assim o mesmo codigo serve para tocar ao vivo e para renderizar num
   * `OfflineAudioContext`. Uma pre-escuta feita por codigo parecido mas nao
   * igual nao prova nada sobre o que se vai ouvir.
   */
  function tocarCamada(c, camada, t0, volume, destino, razao) {
    destino = destino || mestre;
    razao = razao || 1;
    var inicio = t0 + (camada.atraso || 0);
    var ataque = camada.ataque || 0.005;
    var queda = camada.queda || 0.1;
    var pico = (camada.ganho || 0.1) * volume;

    var fonte;
    var desvio = 0;
    if (camada.tipo === 'ruido') {
      fonte = c.createBufferSource();
      fonte.buffer = ruido(c);
      // Comeca a ler o ruido num sitio ao calhas.
      //
      // O buffer e gerado uma vez e antes lia-se sempre da primeira amostra,
      // portanto o sopro de cada clique era o mesmo sopro. Nem e preciso ser
      // atento para dar por isso ao fim de vinte cliques -- e como uma
      // gravacao a repetir, porque era exactamente isso.
      //
      // Meio segundo de buffer para caudas de 30 a 90 ms da margem de sobra:
      // deixa-se a duracao da camada de fora para nao ler para la do fim.
      var espaco = fonte.buffer.duration - (ataque + queda) - 0.01;
      if (espaco > 0) desvio = Math.random() * espaco;
    } else {
      fonte = c.createOscillator();
      fonte.type = camada.tipo || 'sine';
      // A `razao` chega de fora e e a mesma para todas as camadas do som.
      // Por camada desmanchava os acordes das recompensas.
      fonte.frequency.setValueAtTime(camada.f * razao, inicio);
      if (camada.f2) {
        // Exponencial e nao linear: o ouvido ouve frequencia em oitavas, e um
        // deslize linear soa a acelerar no fim.
        fonte.frequency.exponentialRampToValueAtTime(
          camada.f2 * razao, inicio + ataque + queda * 0.6);
      }
    }

    var g = c.createGain();
    g.gain.setValueAtTime(0.0001, inicio);
    g.gain.exponentialRampToValueAtTime(Math.max(pico, 0.0002), inicio + ataque);
    // Ate 0.0001 e nao ate 0: o ramp exponencial nao chega a zero, e pedir-lhe
    // zero levanta excepcao em vez de fazer silencio.
    g.gain.exponentialRampToValueAtTime(0.0001, inicio + ataque + queda);

    var ultimo = g;
    if (camada.filtro) {
      var f = c.createBiquadFilter();
      f.type = camada.filtro[0];
      f.frequency.value = camada.filtro[1];
      f.Q.value = camada.filtro[2] || 1;
      g.connect(f);
      ultimo = f;
    }
    ultimo.connect(destino);
    fonte.connect(g);

    // O terceiro argumento do `start` de um buffer e o sitio de onde comeca
    // a ler. Nos osciladores nao existe, e por isso o desvio fica em zero.
    if (desvio > 0) fonte.start(inicio, desvio);
    else fonte.start(inicio);
    fonte.stop(inicio + ataque + queda + 0.02);
    vozes++;
    fonte.onended = function () { vozes = Math.max(0, vozes - 1); };
  }

  /* Tocar um som pelo nome. Nunca levanta excepcao: um som que falha nao pode
   * levar a interface atras. */
  function tocar(nome) {
    try {
      var geral = (window.__slSoundsOn === false) ? false : true;
      var volume = volumeDe(nome, definicoes(), geral);
      if (!volume) return;

      var c = contexto();
      if (!c) return;
      if (c.state === 'suspended') { c.resume(); }
      if (vozes >= MAX_VOZES) return;

      // A frente do relogio, e nao em cima dele: ver a `antecipacao`.
      var agora = c.currentTime + antecipacao(c.baseLatency);
      if (!podeTocar(nome, agora, ultimas[nome])) return;
      ultimas[nome] = agora;

      // Um degrau novo a cada toque, tirado de um saco baralhado -- ver o
      // `novoSaco`. Cada som tem o seu saco: variar o `navegar` nao pode
      // gastar o degrau que ia sair a seguir no `confirmar`.
      var degrau = proximoDegrau(nome);
      var razao = razaoDeCents(degrau * (VARIACAO[nome] || 0));
      // O volume acompanha a afinacao, e de leve. Bater com mais forca num
      // sino da uma nota mais alta e mais brilhante ao mesmo tempo; separar
      // as duas coisas soa a erro em vez de soar a variacao.
      var volumeDoToque = volume * (1 + degrau * 0.07);

      var camadas = RECEITAS[nome];
      for (var i = 0; i < camadas.length; i++) {
        tocarCamada(c, camadas[i], agora, volumeDoToque, mestre, razao);
      }
    } catch (e) { /* um som e um extra; nunca uma avaria */ }
  }

  // ── Ligar os sons ao que a pessoa faz ─────────────────────────────────
  //
  // Por delegacao no `document`, e nao com um `addEventListener` por botao.
  // Sao doze paginas e algumas desenham os cartoes a cada filtro: ligar isto
  // botao a botao dava centenas de sitios para alguem se esquecer de um, e
  // um botao mudo no meio de vinte com som nota-se mais do que se nao
  // houvesse som nenhum.
  //
  // E tambem como a consola faz: quem toca o som e o sistema, nao cada ecra.

  // ---- inicio das regras de que som para que elemento ----

  /* O que conta como clicavel.
   *
   * Isto era uma lista de nomes de classe escrita a mao -- `.game-card`,
   * `.ls-card`, `.tile`, mais uma duzia. Parecia suficiente e nao era: a app
   * tem quarenta e tal elementos com `onclick` cuja classe nao estava la.
   * `.ls-retro-card`, `.ls-tile`, `.similar-card`, `.feat-card`,
   * `.store-card`, `.genre-card`, `.dl-cover`... Passar o rato por cima de
   * qualquer um deles nao dava som nenhum, e nao havia como saber quais sem
   * os contar um a um.
   *
   * Uma lista de nomes de classe numa app de doze paginas fica velha na
   * semana em que se escreve. A pergunta certa nao e "como e que isto se
   * chama" mas "isto comporta-se como uma coisa em que se carrega".
   *
   * Tres sinais, do mais fiavel para o menos:
   *
   *   1. E um elemento interactivo por natureza, ou tem `data-som`.
   *   2. Tem um `onclick`. Neste projecto e o que quase toda a gente usa.
   *   3. Tem `cursor: pointer`. Este e o melhor de todos, na verdade: quem
   *      desenhou a pagina ja declarou ali que aquilo se carrega. Nao ha
   *      lista para manter -- a folha de estilo e a lista.
   */
  var INTERACTIVO = 'button, a[href], [role="button"], [role="switch"], ' +
                    '[role="tab"], [role="menuitem"], summary, select, ' +
                    'input:not([type="hidden"]), textarea, [data-som]';

  var ALTERNAVEL = '.toggle, [role="switch"], input[type="checkbox"]';

  /* Se este elemento -- ele proprio, sem olhar aos pais -- e clicavel.
   *
   * O `cursorDe` e injectado para isto se poder testar sem DOM nenhum, e
   * porque `getComputedStyle` e a parte cara: assim quem chama decide
   * quantas vezes a paga.
   */
  function eClicavel(el, cursorDe) {
    if (!el || el.nodeType !== 1) return false;
    try {
      if (el.matches && el.matches(INTERACTIVO)) return true;
    } catch (e) { /* selector recusado por um browser antigo */ }
    if (el.getAttribute && el.getAttribute('onclick')) return true;
    return cursorDe ? cursorDe(el) === 'pointer' : false;
  }

  /* O clicavel mais proximo, a subir. Para no `body`.
   *
   * O limite de saltos nao e por medo de ciclos -- e porque o `body` e o
   * `html` de algumas paginas levam `cursor: pointer` de arrasto, e sem
   * limite qualquer clique no vazio soava.
   */
  function alvoClicavel(el, cursorDe, paiDe) {
    var saltos = 0;
    while (el && saltos < 8) {
      if (el.tagName === 'BODY' || el.tagName === 'HTML') return null;
      if (eClicavel(el, cursorDe)) return el;
      el = paiDe(el);
      saltos++;
    }
    return null;
  }

  // O que soa a "para tras". Ha tres maneiras de dizer isto no projecto --
  // classe, id e texto -- porque as paginas foram escritas em alturas
  // diferentes; e mais barato conhecer as tres do que uniformizar 40 ecras.
  var VOLTAR_CLASSES = /(^|\s)(back-btn|tb-back|voltar|m-btn-cancel|blq-sair|cs-cand-x|src-del|ap-repo-x)(\s|$)/;
  var VOLTAR_TEXTO = /^(back|cancel|close|decline|dismiss|not now|skip|sign out|remove|delete|disconnect)\b/i;

  /* O nome do som para um elemento, ou null para nao tocar nada.
   *
   * A ordem importa e e esta: o que estiver escrito no HTML ganha sempre a
   * qualquer adivinhacao. Um `data-som` e a saida de emergencia para os casos
   * em que a heuristica erra -- e ela vai errar nalgum sitio.
   */
  function somDoElemento(el, procurar) {
    if (!el) return null;

    // `data-som="nao"` cala um elemento. `data-som="conquista"` escolhe.
    var alvo = procurar ? procurar(el, '[data-som]') : null;
    if (alvo) {
      var escolhido = alvo.getAttribute('data-som');
      if (escolhido === 'nao') return null;
      if (RECEITAS[escolhido]) return escolhido;
    }

    if (procurar && procurar(el, ALTERNAVEL)) return 'alternar';

    // Quem encontra o clicavel e o `alvoClicavel`, que olha ao comportamento
    // e nao ao nome da classe. Chega aqui ja resolvido.
    var clicavel = procurar(el, ':clicavel');
    if (!clicavel) return null;

    var classes = clicavel.className;
    if (typeof classes !== 'string') classes = '';
    var texto = (clicavel.textContent || '').trim();

    if (VOLTAR_CLASSES.test(classes) || VOLTAR_TEXTO.test(texto)) return 'voltar';
    return 'confirmar';
  }

  // ---- fim das regras de que som para que elemento ----

  function cursorDe(el) {
    try { return getComputedStyle(el).cursor; } catch (e) { return ''; }
  }

  /* O ascendente mais proximo que corresponda.
   *
   * O `:clicavel` nao e um selector de CSS -- e o nosso, e resolve-se pelo
   * `alvoClicavel`, que olha ao comportamento do elemento em vez do nome da
   * classe. Fica com a mesma forma do `closest` para o `somDoElemento` nao
   * ter de saber a diferenca.
   */
  function maisProximo(el, selector) {
    if (selector === ':clicavel') {
      return alvoClicavel(el, cursorDe, function (n) { return n.parentElement; });
    }
    try { return el.closest ? el.closest(selector) : null; }
    catch (e) { return null; }
  }

  /* Acorda o motor de audio ao primeiro gesto, antes de ser preciso um som.
   *
   * Sem isto, o primeiro som de cada sessao chegava tarde -- e nao por causa
   * do som. Medido aqui: o relogio do contexto demora 39 ms a comecar a andar
   * depois do `resume()`, e a esses juntam-se os 20 ms de antecipacao e os 10
   * de latencia do aparelho. Setenta milissegundos entre carregar e ouvir sao
   * suficientes para o som deixar de pertencer ao clique -- e era esse o
   * sintoma: "o som so vem depois".
   *
   * Aquecer no primeiro `pointerdown` resolve porque o motor ja esta a andar
   * quando o primeiro som e pedido. Tem de ser um gesto a serio: os browsers
   * so deixam sair audio depois de um, e passar o rato nao conta.
   *
   * Corre uma vez e desliga-se. Um `resume()` por clique, durante horas, nao
   * faz mal nenhum -- mas tambem nao faz nada.
   */
  function aquecerAoPrimeiroGesto() {
    var feito = false;
    function aquecer() {
      if (feito) return;
      feito = true;
      ['pointerdown', 'keydown'].forEach(function (evento) {
        document.removeEventListener(evento, aquecer, true);
      });
      var c = contexto();
      if (c && c.state === 'suspended') { try { c.resume(); } catch (e) {} }
    }
    ['pointerdown', 'keydown'].forEach(function (evento) {
      document.addEventListener(evento, aquecer, true);
    });
  }

  function ligar() {
    aquecerAoPrimeiroGesto();
    var jaSoouNoCarregar = false;

    function tocarPeloElemento(alvoDoEvento) {
      var nome = somDoElemento(alvoDoEvento, maisProximo);
      if (!nome) return false;
      if (nome === 'alternar') {
        var caixa = maisProximo(alvoDoEvento, ALTERNAVEL);
        var ligado = caixa && (caixa.checked === true
                     || (caixa.classList && caixa.classList.contains('on'))
                     || caixa.getAttribute('aria-checked') === 'true');
        // O estado ainda nao mudou quando isto corre, por isso o som e o do
        // estado para onde vai.
        tocar(ligado ? 'alternarDesliga' : 'alternarLiga');
        return true;
      }
      tocar(nome);
      return true;
    }

    /* Passar o rato por cima nao faz som nenhum, de proposito.
     *
     * Houve aqui um `pointerover` que tocava o `navegar`. Tentou-se travado
     * a 45 ms, e depois com uma espera de 90 ms para so tocar onde o rato
     * ficasse -- e continuou a nao servir. A queixa foi clara: "super
     * irritante e repetitivo", e depois "prefiro sem nada".
     *
     * E o que faz sentido. Um comando tem um foco de cada vez e move-se de
     * um sitio para outro por escolha; o rato atravessa tudo o que esta pelo
     * caminho sem escolher nada. O mesmo som que na consola confirma uma
     * decisao, aqui comenta um acidente.
     *
     * O `navegar` fica, e continua a tocar onde ha mesmo uma escolha: as
     * setas do teclado e a troca de perfil. O que saiu foi o rato.
     */

    /* O som sai ao carregar, e nao ao largar.
     *
     * Estava no `click`, que so acontece quando o botao e largado. Metade
     * dos botoes desta app navegam nessa altura -- o carrinho de cada capa
     * faz `location.href` ali mesmo --, e uma pagina que comeca a ser
     * demolida leva com ela o som que estava agendado para dai a 20 ms. O
     * botao ficava mudo, sempre, e nao havia nada de errado com o som.
     *
     * No `pointerdown` ha os cem e tal milissegundos que uma pessoa demora a
     * largar o botao, e isso chega e sobra. E e tambem o que as consolas
     * fazem: o som e a confirmacao de que o gesto foi recebido, portanto
     * pertence ao carregar.
     */
    document.addEventListener('pointerdown', function (e) {
      jaSoouNoCarregar = tocarPeloElemento(e.target);
    }, true);

    /* O `click` fica para quem chega la sem rato.
     *
     * Carregar Enter num botao com foco dispara `click` sem `pointerdown`
     * nenhum. Sem isto, quem anda pela app pelo teclado deixava de ouvir os
     * botoes -- e essas sao as pessoas para quem o som faz mais falta.
     */
    document.addEventListener('click', function (e) {
      if (jaSoouNoCarregar) { jaSoouNoCarregar = false; return; }
      tocarPeloElemento(e.target);
    }, true);

    // Escrever. So teclas que produzem texto: as setas e o Tab ja tem o som
    // de navegar, e o Enter ja vai levar o do botao.
    document.addEventListener('keydown', function (e) {
      var t = e.target;
      var campo = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA'
                        || t.isContentEditable);
      if (!campo) return;
      if (e.key && e.key.length === 1) { tocar('escrever'); return; }
      if (e.key === 'Backspace' || e.key === 'Delete') tocar('escrever');
    }, true);

    // Andar pelo teclado. E o caso em que estes sons mais valem: sem ver o
    // rato, o som e a confirmacao de que o foco se mexeu mesmo.
    document.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown'
          || e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Tab') {
        var t = e.target;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
        tocar('navegar');
      }
      if (e.key === 'Escape') tocar('voltar');
    }, true);
  }

  /* Carregar o modulo sem os sons de interface.
   *
   * Serve o HUD que se desenha por cima do jogo. Essa janela precisa da
   * fanfarra da conquista -- e o que a Steam faz, e e o aviso em si -- mas
   * nao pode ter os sons de carregar e de passar o rato: um som da app a
   * tocar por cima do jogo de alguem, por um gesto que a pessoa fez no jogo
   * e nao na app, e uma interrupcao e nao um remate.
   *
   * Com o atributo, o `window.LudusSons` fica disponivel e nada se liga
   * sozinho: quem quiser um som pede-o pelo nome.
   */
  function semInterface() {
    try {
      return !!document.querySelector('script[data-sons-sem-interface]');
    } catch (e) {
      return false;
    }
  }

  if (semInterface()) {
    /* nada a ligar */
  } else if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', ligar);
  } else {
    ligar();
  }

  window.LudusSons = {
    tocar: tocar,

    // Atalhos para os momentos que a app tem de anunciar ela propria -- a
    // heuristica de cima nao tem como saber que um download acabou.
    erro:      function () { tocar('erro'); },
    conquista: function () { tocar('conquista'); },
    concluido: function () { tocar('concluido'); },
    sucesso:   function () { tocar('sucesso'); },
    abrir:     function () { tocar('abrir'); },
    fechar:    function () { tocar('fechar'); },

    // Expostas para os testes e para quem quiser afinar sem abrir o ficheiro.
    RECEITAS: RECEITAS,
    FAMILIA: FAMILIA,
    volumeDe: volumeDe,
    duracaoDe: duracaoDe,
    picoDe: picoDe,
    podeTocar: podeTocar,
    antecipacao: antecipacao,
    VARIACAO: VARIACAO,
    DEGRAUS: DEGRAUS,
    novoSaco: novoSaco,
    razaoDeCents: razaoDeCents,
    somDoElemento: somDoElemento,

    /* Renderiza um som para um buffer, sem o tocar.
     *
     * Serve para o ouvir antes de o ligar a app, e serve para um teste medir
     * o que sai em vez de acreditar nos numeros das receitas. Usa as mesmas
     * `tocarCamada` de quem toca a serio -- e essa a razao de existir.
     */
    renderizar: function (nome, volume, degrau) {
      // O `degrau` e o mesmo -1..1 que o `proximoDegrau` sorteia. Passa-se
      // a mao para a pre-escuta poder mostrar a variacao: sem ele, o
      // ficheiro que se ouve seria sempre a versao central, que e
      // precisamente a que nunca se ouve duas vezes seguidas na app.
      var camadas = RECEITAS[nome];
      if (!camadas) return Promise.reject(new Error('som desconhecido: ' + nome));
      var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (!OAC) return Promise.reject(new Error('sem OfflineAudioContext'));
      var taxa = 48000;
      var segundos = duracaoDe(nome) + 0.15;
      var offline = new OAC(1, Math.ceil(taxa * segundos), taxa);
      var saida = offline.createGain();
      saida.gain.value = 1;
      saida.connect(offline.destination);
      var d = degrau || 0;
      var razao = razaoDeCents(d * (VARIACAO[nome] || 0));
      var vol = (volume === undefined ? 1 : volume) * (1 + d * 0.07);
      for (var i = 0; i < camadas.length; i++) {
        tocarCamada(offline, camadas[i], 0, vol, saida, razao);
      }
      return offline.startRendering();
    }
  };
})();
