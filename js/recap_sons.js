/* O som do Recap: efeitos e uma música de fundo, sintetizados aqui.
 *
 * Não usa ficheiros, como o js/sons.js, e fala a mesma língua dele: senos,
 * ataques suaves, caudas filtradas. A diferença é que o Recap é um espectáculo
 * e não uma ferramenta -- tem direito a uma música por baixo, a um rufar de
 * tambor antes de uma revelação e a um número que faz tic-tic enquanto sobe.
 *
 * A música é gerada: um acorde de fundo, um baixo e um arpejo. Cada cartão
 * pode mudar de acorde, e é isso que faz a música andar com a história em vez
 * de ser um loop que se repete por cima dela.
 *
 * Obedece às Definicoes: sem efeitos sonoros (sfxEnabled = false) ou com o
 * som geral desligado, começa calado. O botão do Recap liga e desliga só
 * aqui, e fica lembrado (ludus_recap_som).
 *
 * Nada toca antes de um gesto da pessoa: o AudioContext nasce no iniciar(),
 * que o Recap chama no clique de «Começar».
 */
(function () {
  'use strict';

  var ctx = null, saida = null, efeitos = null, musica = null, eco = null;
  var ligado = preferencia();

  function preferencia() {
    try {
      var p = localStorage.getItem('ludus_recap_som');
      if (p === '0') return false;
      if (p === '1') return true;
      var s = JSON.parse(localStorage.getItem('sl_settings') || '{}') || {};
      if (s.sfxEnabled === false) return false;
    } catch (e) {}
    return window.__slSoundsOn !== false;
  }

  // O volume dos efeitos das Definicoes (0-100, 35 por omissão). O Recap
  // toca um pouco acima dele: é um momento, não um clique.
  function volume() {
    var v = 35;
    try {
      var s = JSON.parse(localStorage.getItem('sl_settings') || '{}') || {};
      if (s.sfxVolume !== undefined && s.sfxVolume !== null) v = Number(s.sfxVolume) || 0;
    } catch (e) {}
    v = Math.max(0, Math.min(100, v)) / 100;
    return Math.min(1, 0.2 + v * 1.1);
  }

  function iniciar() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try {
      ctx = new AC();
      // Um compressor no fim: a música e um impacto ao mesmo tempo não
      // podem saturar.
      var comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.25;
      saida = ctx.createGain();
      saida.gain.value = ligado ? volume() : 0;
      saida.connect(comp); comp.connect(ctx.destination);
      efeitos = ctx.createGain(); efeitos.gain.value = 1; efeitos.connect(saida);
      musica = ctx.createGain(); musica.gain.value = 0; musica.connect(saida);
      // Um eco curto e escuro dá o espaço que os senos sozinhos não têm.
      eco = ctx.createDelay(1); eco.delayTime.value = 0.27;
      var volta = ctx.createGain(); volta.gain.value = 0.28;
      var escuro = ctx.createBiquadFilter(); escuro.type = 'lowpass'; escuro.frequency.value = 1800;
      eco.connect(escuro); escuro.connect(volta); volta.connect(eco); escuro.connect(saida);
    } catch (e) { ctx = null; return false; }
    return true;
  }

  function definir(sim) {
    ligado = !!sim;
    try { localStorage.setItem('ludus_recap_som', ligado ? '1' : '0'); } catch (e) {}
    if (ctx && saida) {
      var t = ctx.currentTime;
      saida.gain.cancelScheduledValues(t);
      saida.gain.setTargetAtTime(ligado ? volume() : 0, t, 0.08);
    }
  }

  function suspender(sim) {
    if (!ctx) return;
    try { if (sim) ctx.suspend(); else ctx.resume(); } catch (e) {}
  }

  // ── peças ─────────────────────────────────────────────────────────────
  var bufRuido = null;
  function bufferDeRuido() {
    if (bufRuido) return bufRuido;
    var n = Math.floor(ctx.sampleRate * 1.5);
    bufRuido = ctx.createBuffer(1, n, ctx.sampleRate);
    var d = bufRuido.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return bufRuido;
  }

  // Uma nota: oscilador (ou ruído) com envelope, filtro opcional, deslize
  // opcional, e um pouco dela para o eco.
  function som(o) {
    if (!ctx || !ligado) return;
    var t0 = ctx.currentTime + 0.01 + (o.atraso || 0);
    var ataque = o.ataque || 0.006, queda = o.queda || 0.3;
    var env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(o.ganho || 0.1, t0 + ataque);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + ataque + queda);
    var fonte;
    if (o.tipo === 'ruido') {
      fonte = ctx.createBufferSource();
      fonte.buffer = bufferDeRuido();
    } else {
      fonte = ctx.createOscillator();
      fonte.type = o.tipo || 'sine';
      fonte.frequency.setValueAtTime(o.f, t0);
      if (o.f2) fonte.frequency.exponentialRampToValueAtTime(o.f2, t0 + ataque + queda * (o.deslize || 0.8));
    }
    var ultimo = fonte;
    if (o.filtro) {
      var f = ctx.createBiquadFilter();
      f.type = o.filtro[0]; f.frequency.setValueAtTime(o.filtro[1], t0); f.Q.value = o.filtro[2] || 1;
      if (o.filtro[3]) f.frequency.exponentialRampToValueAtTime(o.filtro[3], t0 + ataque + queda);
      ultimo.connect(f); ultimo = f;
    }
    ultimo.connect(env);
    env.connect(o.destino || efeitos);
    if (o.eco && eco) {
      var e = ctx.createGain(); e.gain.value = o.eco; env.connect(e); e.connect(eco);
    }
    fonte.start(t0);
    fonte.stop(t0 + ataque + queda + 0.05);
  }

  // A escala de tudo o que é melódico: pentatónica, para que qualquer
  // sequência de notas -- uma por dia da sequência, uma por barra -- soe bem
  // por cima de qualquer acorde da música.
  var PENTA = [0, 2, 4, 7, 9];
  var TONICA = 440 * Math.pow(2, -9 / 12); // C4 (≈ 261.6 Hz)
  function grau(i, oitava) {
    var o = Math.floor(i / 5), g = ((i % 5) + 5) % 5;
    return TONICA * Math.pow(2, (oitava || 0) + o + PENTA[g] / 12);
  }

  var EFEITOS = {
    // Passar de cartão: um sopro filtrado que atravessa o espectro.
    passar: function (para) {
      var a = para === 'tras' ? 3200 : 380, b = para === 'tras' ? 380 : 3200;
      som({ tipo: 'ruido', ganho: 0.09, ataque: 0.09, queda: 0.32, filtro: ['bandpass', a, 1.4, b] });
      som({ tipo: 'sine', f: para === 'tras' ? 520 : 300, f2: para === 'tras' ? 300 : 520, ganho: 0.035, ataque: 0.05, queda: 0.25 });
    },
    // A abertura: um crescendo que acaba num acorde.
    abertura: function () {
      som({ tipo: 'ruido', ganho: 0.07, ataque: 1.1, queda: 0.5, filtro: ['lowpass', 300, 1, 5000] });
      [0, 2, 4, 7].forEach(function (k, i) {
        som({ tipo: 'sine', f: grau(k, 0), ganho: 0.07, ataque: 0.01, queda: 1.6, atraso: 1.05 + i * 0.07, eco: 0.4 });
      });
      som({ tipo: 'sine', f: 65.4, f2: 55, ganho: 0.22, ataque: 0.01, queda: 0.9, atraso: 1.05 });
    },
    // Uma nota da escala, como uma marimba. `i` sobe na escala.
    nota: function (i, forca) {
      var f = grau(i, 1);
      var g = 0.075 * (forca || 1);
      som({ tipo: 'sine', f: f, ganho: g, ataque: 0.003, queda: 0.42, eco: 0.25 });
      som({ tipo: 'sine', f: f * 4, ganho: g * 0.18, ataque: 0.002, queda: 0.09 });
    },
    // O tic de um número a rodar.
    tic: function (i) {
      som({ tipo: 'ruido', ganho: 0.035, ataque: 0.001, queda: 0.025, filtro: ['bandpass', 2600 + (i || 0) * 40, 6] });
      som({ tipo: 'sine', f: 1500 + (i || 0) * 25, ganho: 0.012, ataque: 0.001, queda: 0.02 });
    },
    // Um número que aterra, uma capa que se revela.
    impacto: function (forte) {
      var g = forte ? 1 : 0.7;
      som({ tipo: 'sine', f: 120, f2: 44, ganho: 0.34 * g, ataque: 0.004, queda: 0.55 });
      som({ tipo: 'ruido', ganho: 0.09 * g, ataque: 0.002, queda: 0.22, filtro: ['lowpass', 2600, 0.8, 300] });
      [0, 4, 7].forEach(function (k) {
        som({ tipo: 'sine', f: grau(k, 1), ganho: 0.05 * g, ataque: 0.004, queda: 1.3, eco: 0.5 });
      });
    },
    // O rufar antes de uma revelação: toques de ruído cada vez mais juntos
    // e mais fortes. Devolve quanto tempo dura, para o ecrã esperar por ele.
    rufar: function (segundos) {
      segundos = segundos || 1.1;
      var t = 0, n = 0;
      while (t < segundos) {
        var k = t / segundos;
        som({ tipo: 'ruido', ganho: 0.02 + 0.07 * k, ataque: 0.002, queda: 0.06, atraso: t,
              filtro: ['bandpass', 900 + 900 * k, 1.2] });
        t += 0.085 - 0.05 * k; n++;
      }
      som({ tipo: 'sine', f: 90, f2: 140, ganho: 0.06, ataque: segundos * 0.9, queda: 0.1 });
      return segundos;
    },
    certo: function () {
      [0, 2, 4, 7].forEach(function (k, i) {
        som({ tipo: 'sine', f: grau(k + 5, 0), ganho: 0.08, ataque: 0.003, queda: 0.5, atraso: i * 0.07, eco: 0.35 });
      });
    },
    errado: function () {
      som({ tipo: 'sine', f: 196, ganho: 0.12, ataque: 0.008, queda: 0.16, filtro: ['lowpass', 700, 1] });
      som({ tipo: 'sine', f: 185, ganho: 0.10, ataque: 0.008, queda: 0.22, atraso: 0.14, filtro: ['lowpass', 700, 1] });
    },
    // Os confetes: uma chuva de notas altas, ao acaso na escala.
    confetes: function () {
      for (var i = 0; i < 14; i++) {
        som({ tipo: 'sine', f: grau(5 + Math.floor(Math.random() * 7), 1), ganho: 0.03, ataque: 0.002,
              queda: 0.25, atraso: i * 0.045 + Math.random() * 0.03, eco: 0.3 });
      }
    },
    // Uma carta a virar.
    virar: function () {
      som({ tipo: 'ruido', ganho: 0.06, ataque: 0.02, queda: 0.18, filtro: ['highpass', 1800, 1, 5000] });
    },
    // A grelha a juntar-se, no início: um brilho de muitas notas pequenas.
    brilho: function () {
      for (var i = 0; i < 18; i++) {
        som({ tipo: 'sine', f: grau(i % 10, 1), ganho: 0.018, ataque: 0.002, queda: 0.2, atraso: i * 0.05 });
      }
    }
  };

  function efeito(nome) {
    if (!ctx || !ligado || !EFEITOS[nome]) return 0;
    try { return EFEITOS[nome].apply(null, Array.prototype.slice.call(arguments, 1)) || 0; }
    catch (e) { return 0; }
  }

  // ── a música ──────────────────────────────────────────────────────────
  // C Am F G, em loop, e cada cartão pode saltar para um deles. 84 bpm.
  var ACORDES = [
    [0, 4, 7],      // C
    [-3, 0, 4],     // Am
    [-7, -3, 0],    // F
    [-5, -1, 2]     // G
  ];
  var BATIDA = 60 / 84 / 2; // colcheia
  var acorde = 0, passo = 0, proximo = 0, relogio = null, pad = [];
  var tocar = false;

  function semitom(s, oitava) { return TONICA * Math.pow(2, oitava + s / 12); }

  function mudarPad(t) {
    pad.forEach(function (v) {
      v.g.gain.cancelScheduledValues(t);
      v.g.gain.setTargetAtTime(0.0001, t, 0.5);
      v.o.stop(t + 3);
    });
    pad = [];
    ACORDES[acorde].forEach(function (s, i) {
      [0, 7].forEach(function (desafino) {
        var o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.value = semitom(s, -1);
        o.detune.value = desafino * (i % 2 ? 1 : -1);
        var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700;
        var g = ctx.createGain(); g.gain.value = 0.0001;
        g.gain.setTargetAtTime(0.022, t, 0.8);
        o.connect(f); f.connect(g); g.connect(musica);
        o.start(t);
        pad.push({ o: o, g: g });
      });
    });
  }

  function agendar() {
    if (!ctx || !tocar) return;
    while (proximo < ctx.currentTime + 0.2) {
      var t = proximo, c = ACORDES[acorde];
      var nota = passo % 8;
      // Baixo no primeiro tempo de cada compasso.
      if (nota === 0) {
        som({ tipo: 'sine', f: semitom(c[0], -2), ganho: 0.09, ataque: 0.02, queda: 1.6, destino: musica, atraso: t - ctx.currentTime - 0.01 });
      }
      // O arpejo: sobe e desce o acorde, com uma nota ao lado de vez em quando.
      var ordem = [0, 1, 2, 1, 0, 2, 1, 2];
      var s = c[ordem[nota]] + (nota === 6 ? 12 : 0);
      som({ tipo: 'sine', f: semitom(s, 1), ganho: nota % 2 ? 0.022 : 0.032, ataque: 0.004, queda: 0.34,
            destino: musica, atraso: t - ctx.currentTime - 0.01, eco: 0.3 });
      passo++;
      proximo += BATIDA;
      // De quatro em quatro compassos, o acorde anda sozinho.
      if (passo % 32 === 0) { acorde = (acorde + 1) % ACORDES.length; mudarPad(proximo); }
    }
  }

  var MUSICA = {
    comecar: function () {
      if (!ctx || tocar) return;
      tocar = true;
      proximo = ctx.currentTime + 0.1; passo = 0;
      musica.gain.cancelScheduledValues(ctx.currentTime);
      musica.gain.setTargetAtTime(0.9, ctx.currentTime, 1.2);
      mudarPad(ctx.currentTime);
      relogio = setInterval(agendar, 60);
    },
    // Salta para um acorde no próximo compasso: cada cartão tem a sua cor.
    acorde: function (i) {
      if (!ctx || !tocar) return;
      var novo = ((i % ACORDES.length) + ACORDES.length) % ACORDES.length;
      if (novo === acorde) return;
      acorde = novo;
      // Recomeça o compasso já, para o baixo cair com a mudança.
      passo = 0;
      mudarPad(ctx.currentTime + 0.05);
    },
    // Mais baixo (fim) ou normal.
    nivel: function (x) {
      if (!ctx) return;
      musica.gain.setTargetAtTime(0.9 * x, ctx.currentTime, 0.6);
    },
    parar: function () {
      if (!ctx || !tocar) return;
      tocar = false;
      clearInterval(relogio);
      var t = ctx.currentTime;
      musica.gain.setTargetAtTime(0.0001, t, 0.4);
      pad.forEach(function (v) { v.g.gain.setTargetAtTime(0.0001, t, 0.3); v.o.stop(t + 2); });
      pad = [];
    }
  };

  window.RecapSom = {
    iniciar: iniciar,
    ligado: function () { return ligado; },
    definir: definir,
    suspender: suspender,
    efeito: efeito,
    musica: MUSICA
  };
})();
