// O Recap do ano: cartões em sequência, como histórias, por cima de uma peça
// que fica sempre no ecrã -- o ano em quadrados (#ano), um por dia. Cada
// cartão diz ao ano o que mostrar (acender, apontar dias, recuar, ondular) e
// traz o seu texto. As contas vêm feitas da /api/recap (recap.py).
//
// O que se pode fazer com ele, além de ver:
//   - passar por cima de um dia para saber o que se jogou nesse dia;
//   - responder a duas perguntas (o jogo do ano, o dia da semana) antes de
//     a resposta aparecer -- a pergunta segura o cartão até se responder;
//   - guardar o resumo final como imagem.
//
// Os textos são desta página e não passam pelo idioma.js (o <main> tem
// data-no-translate): as frases levam números e nomes no meio, e um
// dicionário de frases inteiras não as apanhava.

(function(){
  'use strict';

  // ── língua ─────────────────────────────────────────────────────────────
  var LINGUA = (function(){
    var ok = { en: 1, pt: 1, br: 1 };
    try {
      var s = localStorage.getItem('ludus_language');
      if (ok[s]) return s;
      var v = JSON.parse(localStorage.getItem('sl_settings') || '{}').language;
      if (ok[v]) return v;
    } catch (_) {}
    return 'en';
  })();
  var LOCALE = { en: 'en-GB', pt: 'pt-PT', br: 'pt-BR' }[LINGUA];

  var TXT = {
    en: {
      abrir: 'Ludus Recap',
      abrirFrase: 'Every square is a day of your year. Here is what you did with them.',
      inicioRot: 'Where it started',
      inicioTitulo: function(d){ return d; },
      inicioFrase: function(j){ return 'Your first game of the year was <strong>' + j + '</strong>.'; },
      tempoRot: 'Time played',
      tempoFrase: function(d){ return 'Spread across <strong>' + d + '</strong> days with a game.'; },
      perspRot: 'In perspective',
      persp: [
        function(n){ return n === 1 ? 'day non-stop, without sleeping' : 'days non-stop, without sleeping'; },
        function(n){ return n === 1 ? 'two-hour film' : 'two-hour films back to back'; },
        function(n){ return n === 1 ? 'flight around the world' : 'flights around the world'; }
      ],
      seqRot: 'Your longest run',
      seqUn: 'days',
      seqFrase: function(a, b){ return 'In a row, from <strong>' + a + '</strong> to <strong>' + b + '</strong>. Not a single day off.'; },
      diaRot: 'Your biggest day',
      diaFrase: function(t, j){ return '<strong>' + t + '</strong> in one day, most of it in <strong>' + j + '</strong>.'; },
      perguntaSemana: 'Which day of the week do you play the most?',
      semRot: 'Your favourite day',
      semTitulo: function(dia){ return dia + 's were yours'; },
      semFrase: function(t){ return 'You played <strong>' + t + '</strong> on that day of the week.'; },
      mesRot: 'Your busiest month',
      mesFrase: function(t){ return '<strong>' + t + '</strong> in a single month.'; },
      perguntaJogo: 'Which one was your game of the year?',
      certo: 'Spot on.',
      errado: function(c){ return 'Close, but it was ' + c + '.'; },
      escolhe: 'Pick one to find out.',
      jogoRot: 'Your game of the year',
      jogoFrase: function(t, d, p){ return '<strong>' + t + '</strong> over ' + d + ' days. That is <strong>' + p + '%</strong> of all your time.'; },
      topRot: 'Most played',
      descRot: 'New to you',
      descUn: 'games',
      descFrase: 'Games you played for the first time this year.',
      conqRot: 'Achievements',
      conqFrase: 'Unlocked this year, one by one.',
      perfilRot: 'Your player type',
      perfis: {
        fiel: ['The loyal one', function(d){ return 'One game took more than half your time. You know what you like.'; }],
        maratonista: ['The marathoner', function(d){ return 'When you sit down to play, you stay: <strong>' + d.media + '</strong> per day on average.'; }],
        constante: ['The regular', function(d){ return 'You played on <strong>' + d.dias + '</strong> of the ' + d.decorridos + ' days so far. Hardly a gap.'; }],
        explorador: ['The explorer', function(d){ return '<strong>' + d.jogos + '</strong> different games. A bit of everything, always.'; }],
        casual: ['The easygoing player', function(d){ return 'You play when you feel like it, and Ludus keeps the count.'; }]
      },
      fimRot: function(a){ return 'Your ' + a + ' on Ludus'; },
      pista: 'Point at any square to see that day.',
      resumo: { tempo: 'played', dias: 'days with a game', seq: 'longest run', jogos: 'games', conq: 'achievements', jogo: 'game of the year', semana: 'favourite day' },
      outraVez: 'Watch again',
      guardar: 'Save as image',
      guardado: 'Saved',
      actividade: 'Open activity',
      semJogo: 'No games this day',
      vazioTitulo: 'Nothing to recap yet',
      vazioFrase: 'Play something from your library and Ludus counts the time. Your Recap fills in as you go.',
      biblioteca: 'Open library',
      erro: 'Could not load your Recap.',
      tentar: 'Try again',
      dias: 'days', ano: 'Year', tipo: 'Player type',
      notaFonte: 'Includes the total time your library kept from before daily tracking began.',
      tempoFraseSessoes: function(s, d){ return 'Over <strong>' + s + '</strong> sessions, on <strong>' + d + '</strong> active days.'; },
      diaFraseConq: function(n, j){ return '<strong>' + n + ' achievements</strong> in a single day, in <strong>' + j + '</strong>.'; },
      semFraseDias: function(n){ return 'You were active on <strong>' + n + '</strong> of them.'; },
      mesFraseDias: function(n){ return '<strong>' + n + '</strong> active days in a single month.'; },
      dicaConq: function(n){ return n === 1 ? '1 achievement' : n + ' achievements'; },
      dicaInstalado: 'installed', dicaJogado: 'played',
      cacaRot: 'Your achievement hunt',
      cacaFrase: function(n, j){ return '<strong>' + n + '</strong> achievements this year in <strong>' + j + '</strong> alone.'; },
      conqCurto: function(n){ return n === 1 ? '1 achievement' : n + ' achievements'; },
      instaladosFrase: function(n){ return 'And <strong>' + n + '</strong> games installed this year.'; },
      mais: function(n){ return '+' + n; },
      cartaoTopo: function(a){ return 'Ludus Recap ' + a; },
      portaRot: 'Ludus Recap', portaTitulo: function(a){ return 'Your ' + a + ' is ready'; },
      portaBotao: 'Start', portaNota: 'Best with sound on.', som: 'Sound'
    },
    pt: {
      abrir: 'Recap Ludus',
      abrirFrase: 'Cada quadrado é um dia do teu ano. Vê o que fizeste com eles.',
      inicioRot: 'Onde tudo começou',
      inicioTitulo: function(d){ return d; },
      inicioFrase: function(j){ return 'O teu primeiro jogo do ano foi <strong>' + j + '</strong>.'; },
      tempoRot: 'Tempo de jogo',
      tempoFrase: function(d){ return 'Repartido por <strong>' + d + '</strong> dias com jogo.'; },
      perspRot: 'Em perspectiva',
      persp: [
        function(n){ return n === 1 ? 'dia seguido, sem dormir' : 'dias seguidos, sem dormir'; },
        function(n){ return n === 1 ? 'filme de duas horas' : 'filmes de duas horas, uns atrás dos outros'; },
        function(n){ return n === 1 ? 'volta ao mundo de avião' : 'voltas ao mundo de avião'; }
      ],
      seqRot: 'A tua maior sequência',
      seqUn: 'dias',
      seqFrase: function(a, b){ return 'Seguidos, de <strong>' + a + '</strong> a <strong>' + b + '</strong>. Sem falhar um.'; },
      diaRot: 'O teu maior dia',
      diaFrase: function(t, j){ return '<strong>' + t + '</strong> num só dia, quase tudo em <strong>' + j + '</strong>.'; },
      perguntaSemana: 'Em que dia da semana jogas mais?',
      semRot: 'O teu dia preferido',
      semTitulo: function(dia){ return dia + ' é o teu dia'; },
      semFrase: function(t){ return 'Jogaste <strong>' + t + '</strong> nesse dia da semana.'; },
      mesRot: 'O teu mês mais cheio',
      mesFrase: function(t){ return '<strong>' + t + '</strong> num só mês.'; },
      perguntaJogo: 'Qual destes foi o teu jogo do ano?',
      certo: 'Em cheio.',
      errado: function(c){ return 'Quase. Foi ' + c + '.'; },
      escolhe: 'Escolhe um para descobrir.',
      jogoRot: 'O teu jogo do ano',
      jogoFrase: function(t, d, p){ return '<strong>' + t + '</strong> em ' + d + ' dias. É <strong>' + p + '%</strong> de todo o teu tempo.'; },
      topRot: 'Os mais jogados',
      descRot: 'Novidades para ti',
      descUn: 'jogos',
      descFrase: 'Jogos que jogaste pela primeira vez este ano.',
      conqRot: 'Conquistas',
      conqFrase: 'Desbloqueadas este ano, uma a uma.',
      perfilRot: 'O teu tipo de jogador',
      perfis: {
        fiel: ['O fiel', function(d){ return 'Um só jogo levou mais de metade do teu tempo. Sabes do que gostas.'; }],
        maratonista: ['O maratonista', function(d){ return 'Quando te sentas a jogar, ficas: <strong>' + d.media + '</strong> por dia, em média.'; }],
        constante: ['O habitual', function(d){ return 'Jogaste em <strong>' + d.dias + '</strong> dos ' + d.decorridos + ' dias que já passaram. Quase sem pausas.'; }],
        explorador: ['O explorador', function(d){ return '<strong>' + d.jogos + '</strong> jogos diferentes. Um pouco de tudo, sempre.'; }],
        casual: ['O descontraído', function(d){ return 'Jogas quando te apetece, e o Ludus vai contando.'; }]
      },
      fimRot: function(a){ return 'O teu ' + a + ' no Ludus'; },
      pista: 'Passa por cima de um quadrado para veres esse dia.',
      resumo: { tempo: 'de jogo', dias: 'dias com jogo', seq: 'maior sequência', jogos: 'jogos', conq: 'conquistas', jogo: 'jogo do ano', semana: 'dia preferido' },
      outraVez: 'Ver outra vez',
      guardar: 'Guardar imagem',
      guardado: 'Guardada',
      actividade: 'Abrir actividade',
      semJogo: 'Nenhum jogo neste dia',
      vazioTitulo: 'Ainda não há nada para contar',
      vazioFrase: 'Joga alguma coisa da tua biblioteca e o Ludus conta o tempo. O teu Recap vai-se enchendo.',
      biblioteca: 'Abrir biblioteca',
      erro: 'Não foi possível carregar o teu Recap.',
      tentar: 'Tentar de novo',
      dias: 'dias', ano: 'Ano', tipo: 'Tipo de jogador',
      notaFonte: 'Inclui o tempo total que a biblioteca já guardava antes do registo diário.',
      tempoFraseSessoes: function(s, d){ return 'Em <strong>' + s + '</strong> sessões, ao longo de <strong>' + d + '</strong> dias com actividade.'; },
      diaFraseConq: function(n, j){ return '<strong>' + n + ' conquistas</strong> num só dia, em <strong>' + j + '</strong>.'; },
      semFraseDias: function(n){ return 'Estiveste activo em <strong>' + n + '</strong> deles.'; },
      mesFraseDias: function(n){ return '<strong>' + n + '</strong> dias com actividade num só mês.'; },
      dicaConq: function(n){ return n === 1 ? '1 conquista' : n + ' conquistas'; },
      dicaInstalado: 'instalado', dicaJogado: 'jogado',
      cacaRot: 'A tua caça às conquistas',
      cacaFrase: function(n, j){ return '<strong>' + n + '</strong> conquistas este ano só em <strong>' + j + '</strong>.'; },
      conqCurto: function(n){ return n === 1 ? '1 conquista' : n + ' conquistas'; },
      instaladosFrase: function(n){ return 'E <strong>' + n + '</strong> jogos instalados este ano.'; },
      mais: function(n){ return '+' + n; },
      cartaoTopo: function(a){ return 'Recap Ludus ' + a; },
      portaRot: 'Recap Ludus', portaTitulo: function(a){ return 'O teu ' + a + ' está pronto'; },
      portaBotao: 'Começar', portaNota: 'Fica melhor com som.', som: 'Som'
    },
    br: {
      abrir: 'Recap Ludus',
      abrirFrase: 'Cada quadrado é um dia do seu ano. Veja o que você fez com eles.',
      inicioRot: 'Onde tudo começou',
      inicioTitulo: function(d){ return d; },
      inicioFrase: function(j){ return 'Seu primeiro jogo do ano foi <strong>' + j + '</strong>.'; },
      tempoRot: 'Tempo de jogo',
      tempoFrase: function(d){ return 'Distribuído em <strong>' + d + '</strong> dias com jogo.'; },
      perspRot: 'Em perspectiva',
      persp: [
        function(n){ return n === 1 ? 'dia seguido, sem dormir' : 'dias seguidos, sem dormir'; },
        function(n){ return n === 1 ? 'filme de duas horas' : 'filmes de duas horas, um atrás do outro'; },
        function(n){ return n === 1 ? 'volta ao mundo de avião' : 'voltas ao mundo de avião'; }
      ],
      seqRot: 'Sua maior sequência',
      seqUn: 'dias',
      seqFrase: function(a, b){ return 'Seguidos, de <strong>' + a + '</strong> a <strong>' + b + '</strong>. Sem falhar nenhum.'; },
      diaRot: 'Seu maior dia',
      diaFrase: function(t, j){ return '<strong>' + t + '</strong> em um dia só, quase tudo em <strong>' + j + '</strong>.'; },
      perguntaSemana: 'Em que dia da semana você mais joga?',
      semRot: 'Seu dia favorito',
      semTitulo: function(dia){ return dia + ' é o seu dia'; },
      semFrase: function(t){ return 'Você jogou <strong>' + t + '</strong> nesse dia da semana.'; },
      mesRot: 'Seu mês mais cheio',
      mesFrase: function(t){ return '<strong>' + t + '</strong> em um mês só.'; },
      perguntaJogo: 'Qual destes foi o seu jogo do ano?',
      certo: 'Na mosca.',
      errado: function(c){ return 'Quase. Foi ' + c + '.'; },
      escolhe: 'Escolha um pra descobrir.',
      jogoRot: 'Seu jogo do ano',
      jogoFrase: function(t, d, p){ return '<strong>' + t + '</strong> em ' + d + ' dias. São <strong>' + p + '%</strong> de todo o seu tempo.'; },
      topRot: 'Os mais jogados',
      descRot: 'Novidades pra você',
      descUn: 'jogos',
      descFrase: 'Jogos que você jogou pela primeira vez este ano.',
      conqRot: 'Conquistas',
      conqFrase: 'Desbloqueadas este ano, uma por uma.',
      perfilRot: 'Seu tipo de jogador',
      perfis: {
        fiel: ['O fiel', function(d){ return 'Um único jogo levou mais da metade do seu tempo. Você sabe do que gosta.'; }],
        maratonista: ['O maratonista', function(d){ return 'Quando você senta pra jogar, fica: <strong>' + d.media + '</strong> por dia, em média.'; }],
        constante: ['O assíduo', function(d){ return 'Você jogou em <strong>' + d.dias + '</strong> dos ' + d.decorridos + ' dias até agora. Quase sem pausa.'; }],
        explorador: ['O explorador', function(d){ return '<strong>' + d.jogos + '</strong> jogos diferentes. Um pouco de tudo, sempre.'; }],
        casual: ['O tranquilo', function(d){ return 'Você joga quando dá vontade, e o Ludus vai contando.'; }]
      },
      fimRot: function(a){ return 'Seu ' + a + ' no Ludus'; },
      pista: 'Passe o mouse em um quadrado para ver aquele dia.',
      resumo: { tempo: 'de jogo', dias: 'dias com jogo', seq: 'maior sequência', jogos: 'jogos', conq: 'conquistas', jogo: 'jogo do ano', semana: 'dia favorito' },
      outraVez: 'Ver de novo',
      guardar: 'Salvar imagem',
      guardado: 'Salva',
      actividade: 'Abrir atividade',
      semJogo: 'Nenhum jogo neste dia',
      vazioTitulo: 'Ainda não há nada pra contar',
      vazioFrase: 'Jogue algo da sua biblioteca e o Ludus conta o tempo. Seu Recap vai enchendo.',
      biblioteca: 'Abrir biblioteca',
      erro: 'Não foi possível carregar seu Recap.',
      tentar: 'Tentar de novo',
      dias: 'dias', ano: 'Ano', tipo: 'Tipo de jogador',
      notaFonte: 'Inclui o tempo total que a biblioteca já guardava antes do registro diário.',
      tempoFraseSessoes: function(s, d){ return 'Em <strong>' + s + '</strong> sessões, ao longo de <strong>' + d + '</strong> dias com atividade.'; },
      diaFraseConq: function(n, j){ return '<strong>' + n + ' conquistas</strong> em um dia só, em <strong>' + j + '</strong>.'; },
      semFraseDias: function(n){ return 'Você esteve ativo em <strong>' + n + '</strong> deles.'; },
      mesFraseDias: function(n){ return '<strong>' + n + '</strong> dias com atividade em um mês só.'; },
      dicaConq: function(n){ return n === 1 ? '1 conquista' : n + ' conquistas'; },
      dicaInstalado: 'instalado', dicaJogado: 'jogado',
      cacaRot: 'Sua caça às conquistas',
      cacaFrase: function(n, j){ return '<strong>' + n + '</strong> conquistas este ano só em <strong>' + j + '</strong>.'; },
      conqCurto: function(n){ return n === 1 ? '1 conquista' : n + ' conquistas'; },
      instaladosFrase: function(n){ return 'E <strong>' + n + '</strong> jogos instalados este ano.'; },
      mais: function(n){ return '+' + n; },
      cartaoTopo: function(a){ return 'Recap Ludus ' + a; },
      portaRot: 'Recap Ludus', portaTitulo: function(a){ return 'Seu ' + a + ' está pronto'; },
      portaBotao: 'Começar', portaNota: 'Fica melhor com som.', som: 'Som'
    }
  }[LINGUA];

  // O som: o motor está no js/recap_sons.js. Sem ele, tudo isto é silêncio.
  var SOM = window.RecapSom || { iniciar: function(){}, ligado: function(){ return false; }, definir: function(){},
    suspender: function(){}, efeito: function(){ return 0; },
    musica: { comecar: function(){}, acorde: function(){}, nivel: function(){}, parar: function(){} } };
  function fx(){ return SOM.efeito.apply(null, arguments); }

  // Os temporizadores de um cartão: cancelados todos quando se muda de
  // cartão, para um rufar a meio não acabar por cima do cartão seguinte.
  var timers = [];
  function depois(ms, fn){ timers.push(setTimeout(fn, ms)); }
  function cancelarTimers(){ timers.forEach(clearTimeout); timers = []; }

  // Onde se tocou pela última vez: é de lá que a cor do cartão seguinte
  // se espalha.
  var ultimoToque = null;

  var SEM_MOVIMENTO = window.matchMedia && (window.ludusReduzMovimento ? window.ludusReduzMovimento() : window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // ── utilitários ────────────────────────────────────────────────────────
  function el(id){ return document.getElementById(id); }
  function cria(tag, classe, html){
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    if (html !== undefined) e.innerHTML = html;
    return e;
  }
  function esc(s){
    return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function tempo(s){
    s = Math.max(0, Math.round(s || 0));
    var h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
    if (m === 60) { h += 1; m = 0; }
    if (h >= 10) return Math.round(s / 3600) + ' h';
    if (h >= 1) return h + ' h' + (m ? ' ' + m + ' min' : '');
    return Math.max(1, m) + ' min';
  }
  function dataDe(ano, indice){ return new Date(ano, 0, 1 + indice); }
  function dataLonga(iso, comSemana){
    var p = iso.split('-');
    return dataLongaDe(new Date(+p[0], +p[1] - 1, +p[2]), comSemana);
  }
  function dataLongaDe(d, comSemana){
    var o = comSemana ? { weekday: 'long', day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long' };
    return new Intl.DateTimeFormat(LOCALE, o).format(d);
  }
  function nomeDiaSemana(i, curto){
    // 2024-01-01 foi uma segunda-feira
    return new Intl.DateTimeFormat(LOCALE, { weekday: curto ? 'narrow' : 'long' }).format(new Date(2024, 0, 1 + i));
  }
  function diaSemanaCurto(i){
    return new Intl.DateTimeFormat(LOCALE, { weekday: 'short' }).format(new Date(2024, 0, 1 + i)).replace('.', '');
  }
  function nomeMes(i, curto){
    return new Intl.DateTimeFormat(LOCALE, { month: curto ? 'narrow' : 'long' }).format(new Date(2024, i, 1));
  }
  function maiuscula(s){ return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function indiceDoDia(ano, iso){
    var p = iso.split('-');
    return Math.round((Date.UTC(+p[0], +p[1] - 1, +p[2]) - Date.UTC(ano, 0, 1)) / 864e5);
  }
  function inteiro(v){ return new Intl.NumberFormat(LOCALE).format(Math.round(v)); }
  function decimal(v){ return new Intl.NumberFormat(LOCALE, { maximumFractionDigits: v < 10 ? 1 : 0 }).format(v); }
  function baralhar(lista){
    var a = lista.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function capa(caixa, jogo){
    var ini = cria('span', 'inicial');
    ini.textContent = (jogo.nome || '?').charAt(0).toUpperCase();
    caixa.appendChild(ini);
    if (!jogo.steamId && !jogo.capa) return;
    var img = document.createElement('img');
    img.alt = '';
    img.style.opacity = '0';
    img.addEventListener('load', function(){ img.style.transition = 'opacity .4s'; img.style.opacity = '1'; });
    caixa.appendChild(img); // no documento antes do apply (ver actividade_page.js)
    if (window.LudusImg && jogo.steamId) {
      window.LudusImg.apply(img, jogo.steamId, { shape: 'portrait', name: jogo.nome, first: jogo.capa || undefined })
        .catch(function(){});
    } else if (jogo.capa) {
      img.src = jogo.capa;
    }
  }

  // Um número que sobe até ao valor, a abrandar no fim.
  function contar(alvo, ate, formatar, duracao, atraso){
    if (SEM_MOVIMENTO) { alvo.textContent = formatar(ate); return; }
    var t0 = null;
    duracao = duracao || 1500;
    function passo(t){
      if (t0 === null) t0 = t + (atraso || 0);
      var k = Math.max(0, Math.min(1, (t - t0) / duracao));
      var suave = k === 1 ? 1 : 1 - Math.pow(2, -10 * k);
      alvo.textContent = formatar(ate * suave);
      if (k < 1) requestAnimationFrame(passo);
    }
    requestAnimationFrame(passo);
  }

  // ── o ano em quadrados ─────────────────────────────────────────────────
  var celulas = [];
  var dados = null;

  function montarAno(d){
    var ano = el('ano');
    ano.textContent = '';
    ano.className = 'ano';
    celulas = [];
    var max = Math.max.apply(null, d.calendario.concat([1]));
    var colunas = Math.ceil((d.inicioDaSemana + d.calendario.length) / 7);
    d.calendario.forEach(function(s, i){
      var pos = d.inicioDaSemana + i;
      var linha = pos % 7, coluna = Math.floor(pos / 7);
      var c = document.createElement('i');
      c.style.gridRow = String(linha + 1);
      c.style.gridColumn = String(coluna + 1);
      // A onda de entrada vai na diagonal, da primeira semana para a última;
      // a do tipo de jogador parte do centro.
      c.style.setProperty('--atraso', (coluna * 16 + linha * 24) + 'ms');
      c.style.setProperty('--dist', Math.round(Math.hypot(coluna - colunas / 2, (linha - 3) * 2)));
      // De onde cada dia chega na primeira vez: espalhados pelo ecrã.
      c.style.setProperty('--sx', Math.round((Math.random() - .5) * 900) + 'px');
      c.style.setProperty('--sy', Math.round((Math.random() - .3) * 500) + 'px');
      c.style.setProperty('--sr', Math.round((Math.random() - .5) * 180) + 'deg');
      c.style.setProperty('--dia', i);
      var nivel = 0;
      if (d.intensidade) nivel = d.intensidade[i] || 0;
      else if (s > 0) {
        var r = Math.sqrt(s / max);
        nivel = r > .75 ? 4 : r > .5 ? 3 : r > .25 ? 2 : 1;
      }
      c.className = 'n' + nivel + (i >= d.diasDecorridos ? ' futuro' : '');
      c.dataset.linha = linha;
      c.dataset.mes = dataDe(d.ano, i).getMonth();
      c.dataset.i = i;
      ano.appendChild(c);
      celulas.push(c);
    });
  }

  // O que o ano mostra neste cartão.
  function estadoDoAno(e){
    var ano = el('ano');
    e = e || {};
    ano.classList.toggle('aceso', e.aceso !== false);
    ano.classList.toggle('recuado', !!e.recuado);
    ano.classList.toggle('escondido', !!e.escondido);
    ano.classList.toggle('interactivo', !e.recuado && !e.escondido && e.aceso !== false);
    var foco = e.foco || null;
    ano.classList.toggle('focado', !!foco);
    celulas.forEach(function(c, i){
      c.classList.toggle('foco', !!(foco && foco(c, i)));
      c.classList.toggle('destaque', e.destaque === i);
    });
    if (foco && e.atrasoFoco) {
      var n = 0;
      celulas.forEach(function(c){
        if (c.classList.contains('foco')) c.style.setProperty('--atraso-foco', (n++ * e.atrasoFoco) + 'ms');
      });
    } else {
      celulas.forEach(function(c){ c.style.removeProperty('--atraso-foco'); });
    }
    celulas.forEach(function(c, i){ c.classList.toggle('anel', e.anel === i); });
    // A câmara aproxima-se de um dia: a origem da escala é o próprio dia.
    if (e.zoom != null && celulas[e.zoom] && !SEM_MOVIMENTO) {
      var alvo = celulas[e.zoom];
      ano.style.transformOrigin = (alvo.offsetLeft + alvo.offsetWidth / 2) + 'px ' + (alvo.offsetTop + alvo.offsetHeight / 2) + 'px';
      ano.style.transform = 'scale(' + (e.escala || 2.6) + ')';
    } else {
      ano.style.transform = ''; ano.style.transformOrigin = '';
    }
    ano.classList.remove('varrer');
    if (e.varrer && !SEM_MOVIMENTO) { void ano.offsetWidth; ano.classList.add('varrer'); }
    ano.classList.remove('onda');
    if (e.onda && !SEM_MOVIMENTO) {
      void ano.offsetWidth;
      ano.classList.add('onda');
      setTimeout(function(){ ano.classList.remove('onda'); }, 2600);
    }
    esconderDica();
  }

  // A capa do jogo do ano é uma carta: chega de costas e vira-se quando o
  // cartão a revela (virarCapa).
  function mostrarCapa(jogo){
    var f = el('capa-grande');
    f.classList.remove('virada');
    if (!jogo) { f.classList.remove('visivel'); return; }
    if (f.dataset.jogo !== jogo.id) {
      f.textContent = '';
      f.dataset.jogo = jogo.id;
      var raios = cria('span', 'raios');
      var carta = cria('div', 'carta');
      var face = cria('div', 'face'); capa(face, jogo);
      var verso = cria('div', 'verso'); verso.textContent = 'Ludus';
      carta.appendChild(face); carta.appendChild(verso);
      f.appendChild(raios); f.appendChild(carta);
    }
    requestAnimationFrame(function(){ f.classList.add('visivel'); });
  }
  // A capa desfocada por trás de tudo, no cartaz e na caça às conquistas.
  function mostrarFundoCapa(jogo){
    var f = el('fundo-capa'); if (!f) return;
    if (!jogo) { f.classList.remove('visivel'); return; }
    if (f.dataset.jogo !== jogo.id) { f.textContent = ''; f.dataset.jogo = jogo.id; capa(f, jogo); }
    requestAnimationFrame(function(){ f.classList.add('visivel'); });
  }
  function virarCapa(){
    var f = el('capa-grande');
    f.classList.add('virada');
    var r = f.getBoundingClientRect();
    confetes.lancar(r.left + r.width / 2, r.top + r.height / 3, 110);
  }

  // ── confetes ───────────────────────────────────────────────────────────
  // Quadrados pequenos, o motivo do Ludus, com as cores do tema. As cores
  // resolvem-se num elemento de teste: o --sl-accent-2 é um color-mix, e o
  // canvas não sabe ler isso directamente.
  var confetes = (function(){
    var cv = null, g = null, parts = [], raf = null, cores = null;
    function resolver(v){
      var t = document.createElement('i'); t.style.color = v; t.style.display = 'none';
      document.body.appendChild(t); var c = getComputedStyle(t).color; t.remove(); return c;
    }
    function preparar(){
      cv = el('confetes'); if (!cv) return false;
      var dpr = window.devicePixelRatio || 1;
      var w = cv.clientWidth, h = cv.clientHeight;
      if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
      g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!cores) cores = [resolver('var(--sl-accent)'), resolver('var(--sl-accent-2)'), '#ffffff', resolver('var(--sl-accent)')];
      return true;
    }
    function passo(){
      g.clearRect(0, 0, cv.clientWidth, cv.clientHeight);
      parts.forEach(function(p){
        p.vy += 0.32; p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        g.save(); g.translate(p.x, p.y); g.rotate(p.r);
        g.fillStyle = p.c; g.globalAlpha = Math.max(0, Math.min(1, p.vida));
        g.fillRect(-p.s / 2, -p.s / 2, p.s, p.s * (0.6 + 0.4 * Math.abs(Math.cos(p.r * 2))));
        g.restore();
        if (p.y > cv.clientHeight * .75) p.vida -= 0.03;
      });
      parts = parts.filter(function(p){ return p.y < cv.clientHeight + 30 && p.vida > 0; });
      raf = parts.length ? requestAnimationFrame(passo) : null;
      if (!raf) g.clearRect(0, 0, cv.clientWidth, cv.clientHeight);
    }
    return { lancar: function(x, y, n){
      if (SEM_MOVIMENTO || !preparar()) return;
      for (var i = 0; i < (n || 80); i++) {
        var a = Math.random() * Math.PI * 2, v = 4 + Math.random() * 11;
        parts.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 7, s: 4 + Math.random() * 6,
                     r: Math.random() * 6, vr: (Math.random() - .5) * .35, c: cores[i % cores.length], vida: 1.4 });
      }
      fx('confetes');
      if (!raf) raf = requestAnimationFrame(passo);
    }};
  })();

  // ── a cor de fundo de cada cartão ──────────────────────────────────────
  function mudarFundo(cor, imediato){
    var f = el('fundo'); if (!f) return;
    el('recap').dataset.cor = cor;
    var atual = f.lastElementChild;
    if (atual && atual.dataset.cor === cor) return;
    var camada = document.createElement('i');
    camada.dataset.cor = cor;
    camada.style.setProperty('--x', ultimoToque ? ultimoToque[0] + 'px' : '82%');
    camada.style.setProperty('--y', ultimoToque ? ultimoToque[1] + 'px' : '45%');
    f.appendChild(camada);
    if (imediato || SEM_MOVIMENTO) camada.classList.add('cheia');
    else requestAnimationFrame(function(){ requestAnimationFrame(function(){ camada.classList.add('cheia'); }); });
    setTimeout(function(){
      while (f.firstElementChild && f.firstElementChild !== f.lastElementChild && f.firstElementChild !== camada) f.removeChild(f.firstElementChild);
    }, 1150);
  }

  // ── a etiqueta de um dia ───────────────────────────────────────────────
  function esconderDica(){ var d = el('dica'); if (d) d.hidden = true; }

  function mostrarDica(c){
    if (!dados || !el('ano').classList.contains('interactivo')) return;
    if (c.classList.contains('futuro')) { esconderDica(); return; }
    var i = +c.dataset.i;
    var dica = el('dica');
    dica.textContent = '';
    var t = cria('strong'); t.textContent = maiuscula(dataLongaDe(dataDe(dados.ano, i), true));
    dica.appendChild(t);
    var jogos = (dados.jogosDoDia || [])[i] || [];
    var total = cria('span', 'dica-total');
    total.textContent = dados.calendario[i] ? tempo(dados.calendario[i]) : (jogos.length ? '' : TXT.semJogo);
    if (total.textContent) dica.appendChild(total);
    if (jogos.length) {
      var ul = cria('ul');
      jogos.forEach(function(l){
        // Uma linha por jogo: o tempo, se o dia foi registado; senão o que se
        // sabe dele -- conquistas, a instalação, «jogado».
        if (Array.isArray(l)) l = { nome: l[0], segundos: l[1] };
        var li = cria('li');
        var n = cria('span'); n.textContent = l.nome;
        var h = cria('span');
        h.textContent = l.segundos ? tempo(l.segundos)
          : l.conquistas ? TXT.dicaConq(l.conquistas)
          : l.instalado ? TXT.dicaInstalado : TXT.dicaJogado;
        li.appendChild(n); li.appendChild(h); ul.appendChild(li);
      });
      dica.appendChild(ul);
    }
    var caixa = el('palco').getBoundingClientRect();
    var r = c.getBoundingClientRect();
    var x = r.left + r.width / 2 - caixa.left;
    x = Math.max(100, Math.min(caixa.width - 100, x));
    dica.style.left = x + 'px';
    var y = r.top - caixa.top;
    // Sem espaço por cima, a etiqueta passa para baixo do quadrado.
    if (y < 120) { dica.style.top = (r.bottom - caixa.top + 12) + 'px'; dica.style.transform = 'translate(-50%, 0)'; }
    else { dica.style.top = y + 'px'; dica.style.transform = ''; }
    dica.hidden = false;
  }

  // ── os cartões ─────────────────────────────────────────────────────────
  function bloco(partes){
    var frag = document.createDocumentFragment();
    partes.forEach(function(p, i){
      if (!p) return;
      p.classList.add('entra');
      p.style.setProperty('--d', i);
      frag.appendChild(p);
    });
    return frag;
  }
  function rotulo(t){ var e = cria('p', 'rotulo'); e.textContent = t; return e; }
  function frase(html){ return cria('p', 'frase', html); }
  // Um número grande roda como uma slot machine: cada algarismo dá duas
  // voltas e pára no seu, da esquerda para a direita, com um tic por volta e
  // um impacto quando o último assenta.
  function numeroGrande(valor, unidade, formatar, aoAterrar){
    var e = cria('p', 'grande');
    var final = formatar(valor);
    var leitor = cria('span', 'so-leitor'); leitor.textContent = final + (unidade ? ' ' + unidade : '');
    var rolos = cria('span', 'rolos'); rolos.setAttribute('aria-hidden', 'true');
    var col = 0;
    final.split('').forEach(function(ch){
      if (/\d/.test(ch)) {
        var rolo = cria('span', 'rolo'), fita = cria('span', 'fita');
        var alvo = 20 + (+ch);
        for (var k = 0; k <= alvo; k++) { var b = cria('b'); b.textContent = String(k % 10); fita.appendChild(b); }
        fita.style.setProperty('--n', alvo);
        fita.style.setProperty('--c', col++);
        rolo.appendChild(fita); rolos.appendChild(rolo);
      } else {
        var sep = cria('span', 'sep'); sep.textContent = ch; rolos.appendChild(sep);
      }
    });
    e.appendChild(leitor); e.appendChild(rolos);
    if (unidade) { var u = cria('small'); u.setAttribute('aria-hidden', 'true'); u.textContent = unidade; e.appendChild(u); }
    var ultima = Math.max(0, col - 1);
    var dura = 150 + ultima * 60 + 1100 + ultima * 160;
    e._entrar = function(){
      if (SEM_MOVIMENTO) { if (aoAterrar) aoAterrar(e); return; }
      // Os tics abrandam como os rolos: rápidos ao início, espaçados no fim.
      var t = 150, i = 0;
      while (t < dura - 120) { (function(k){ depois(t, function(){ fx('tic', k); }); })(i++); t += 38 + Math.pow(t / dura, 2) * 190; }
      depois(dura, function(){
        e.classList.add('aterrou'); fx('impacto', col > 2);
        if (aoAterrar) aoAterrar(e);
      });
    };
    return e;
  }
  // Os títulos entram palavra a palavra, cada uma a subir de dentro de uma
  // janela sua.
  function titulo(t){
    var e = cria('p', 'medio');
    String(t).split(/(\s+)/).forEach(function(parte, i){
      if (/^\s+$/.test(parte)) { e.appendChild(document.createTextNode(' ')); return; }
      if (!parte) return;
      var caixa = cria('span', 'palavra'), dentro = cria('span');
      dentro.textContent = parte; dentro.style.setProperty('--w', Math.floor(i / 2));
      caixa.appendChild(dentro); e.appendChild(caixa);
    });
    return e;
  }

  function barras(valores, nomes, classe, rotuloDe){
    var max = Math.max.apply(null, valores.concat([1]));
    var top = valores.indexOf(Math.max.apply(null, valores));
    var caixa = cria('div', 'barras' + (classe ? ' ' + classe : ''));
    valores.forEach(function(v, i){
      var b = cria('div', 'barra' + (i === top && v > 0 ? ' top' : ''));
      b.style.setProperty('--i', i);
      var barra = cria('b');
      barra.style.setProperty('--h', Math.round(v / max * 100));
      var n = cria('span');
      n.textContent = nomes[i];
      if (rotuloDe) { var em = cria('em'); em.textContent = rotuloDe(v); b.appendChild(em); }
      b.appendChild(barra);
      b.appendChild(n);
      caixa.appendChild(b);
    });
    return caixa;
  }

  // Uma pergunta: segura o cartão até se responder, mostra a resposta e
  // passa sozinha ao cartão seguinte, que é o que a revela por inteiro.
  function pergunta(opcoes, certa, classe, desenhar, aoResponder){
    var caixa = cria('div', 'opcoes' + (classe ? ' ' + classe : ''));
    var resposta = cria('p', 'resposta');
    resposta.textContent = TXT.escolhe;
    opcoes.forEach(function(o, i){
      var b = cria('button', 'opcao');
      b.type = 'button';
      b.style.setProperty('--k', i);
      b.style.setProperty('--rr', Math.round((Math.random() - .5) * 30) + 'deg');
      desenhar(b, o);
      b.addEventListener('click', function(ev){
        ev.stopPropagation();
        if (caixa.classList.contains('respondida')) return;
        caixa.classList.add('respondida');
        var acertou = o === certa;
        b.classList.add('escolhida');
        Array.prototype.forEach.call(caixa.children, function(x, k){
          x.disabled = true;
          if (opcoes[k] === certa) x.classList.add('certa');
        });
        resposta.className = 'resposta' + (acertou ? ' certo' : '');
        aoResponder(acertou, resposta);
        if (acertou) {
          fx('certo');
          var r = b.getBoundingClientRect();
          confetes.lancar(r.left + r.width / 2, r.top + r.height / 2, 70);
        } else {
          fx('errado');
        }
        depois(SEM_MOVIMENTO ? 1600 : 2100, seguinte);
      });
      caixa.appendChild(b);
    });
    return [caixa, resposta];
  }

  var respostas = {};

  // Cada cartão: o formato (a composição do ecrã, classe f-* no #recap), o
  // que o ano mostra (ano), o texto, e a cena -- a cor do fundo (cor), o
  // acorde da música (acorde), quanto tempo fica (dur, em segundos), se o
  // texto espera por uma revelação (atrasoTexto, em ms), um elemento extra
  // no palco (extra) e o que acontece ao entrar (aoEntrar).
  function construirCartoes(d){
    var C = [];
    var horas = d.total >= 3600;
    var formatoTempo = horas
      ? function(v){ return inteiro(v / 3600); }
      : function(v){ return inteiro(v / 60); };
    var porDias = d.modo === 'dias';
    respostas = {};
    function celula(i){ return celulas[i] ? celulas[i].getBoundingClientRect() : null; }
    function notasEmEscada(n, passo, inicio){
      for (var k = 0; k < n; k++) (function(k){ depois((inicio || 0) + k * passo, function(){ fx('nota', k); }); })(k);
    }

    // 1. A abertura: o ano em quadrados junta-se, e o ano em número roda.
    C.push({ formato: 'centro', cena: 'abrir', cor: 'noite', acorde: 0, ano: { aceso: true },
      aoEntrar: function(){ fx('brilho'); },
      texto: function(){
        return [rotulo(TXT.abrir), numeroGrande(d.ano, '', function(v){ return String(Math.round(v)); }), frase(esc(TXT.abrirFrase))];
      }});

    // 2. O primeiro dia: a câmara aproxima-se dele, e cai uma folha de calendário.
    var pd = d.primeiroDia;
    if (pd) {
      var dataPd = dataDe(d.ano, pd.indice);
      C.push({ formato: 'folha', cena: 'inicio', cor: 'tinta', acorde: 1,
        ano: { foco: function(c, i){ return i === pd.indice; }, zoom: pd.indice, anel: pd.indice },
        aoEntrar: function(){ depois(350, function(){ fx('virar'); }); depois(700, function(){ fx('impacto'); }); },
        texto: function(){
          var folha = cria('div', 'folha');
          var m = cria('span', 'folha-mes'); m.textContent = nomeMes(dataPd.getMonth());
          var n = cria('b', 'folha-dia'); n.textContent = dataPd.getDate();
          var w = cria('span', 'folha-sem'); w.textContent = nomeDiaSemana((dataPd.getDay() + 6) % 7);
          folha.appendChild(m); folha.appendChild(n); folha.appendChild(w);
          return [rotulo(TXT.inicioRot), titulo(maiuscula(dataLongaDe(dataPd, true))), frase(TXT.inicioFrase(esc(pd.jogo))), folha];
        }});
    }

    // 3. O tempo: um número que enche o ecrã.
    if (d.total > 0) {
      C.push({ formato: 'gigante', cena: 'tempo', cor: 'noite', acorde: 2, ano: { escondido: true }, texto: function(){
        var partes = [rotulo(TXT.tempoRot), numeroGrande(d.total, horas ? (LINGUA === 'en' ? 'hours' : 'horas') : 'min', formatoTempo),
          frase(d.sessoes ? TXT.tempoFraseSessoes(inteiro(d.sessoes), inteiro(d.dias)) : TXT.tempoFrase(inteiro(d.dias)))];
        if (d.estimado) { var nota = cria('p', 'nota-fonte'); nota.textContent = TXT.notaFonte; partes.push(nota); }
        return partes;
      }});
    }

    // 4. Em perspectiva: faixas que entram de lados alternados.
    if (d.total >= 5 * 3600) {
      var h = d.total / 3600;
      var linhas = [[h / 24, TXT.persp[0]], [h / 2, TXT.persp[1]], [h / 45, TXT.persp[2]]]
        .filter(function(l){ return l[0] >= 0.5; });
      if (linhas.length >= 2) {
        C.push({ formato: 'faixas', cena: 'perspectiva', cor: 'tinta', acorde: 3, ano: { escondido: true },
          aoEntrar: function(){
            linhas.forEach(function(l, i){ depois(300 + i * 260, function(){ fx('passar', i % 2 ? 'tras' : 'frente'); fx('nota', i * 2 + 2, 1.2); }); });
            depois(300 + linhas.length * 260 + 900, function(){ fx('impacto'); });
          },
          texto: function(){
            var ul = cria('ul', 'perspectiva');
            var contas = [];
            linhas.forEach(function(l, i){
              var li = cria('li'); li.style.setProperty('--i', i);
              var b = cria('b'); b.textContent = '0';
              var s = cria('span'); s.textContent = l[1](Math.round(l[0]));
              li.appendChild(b); li.appendChild(s); ul.appendChild(li);
              contas.push([b, l[0], i]);
            });
            ul._contar = function(){
              contas.forEach(function(c){ contar(c[0], c[1], decimal, 1200, 300 + c[2] * 260); });
            };
            return [rotulo(TXT.perspRot), ul];
          }});
      }
    }

    // 5. A maior sequência: um comboio de dias, cada um com uma nota acima.
    if (d.sequencia && d.sequencia.dias >= 2) {
      var a = indiceDoDia(d.ano, d.sequencia.inicio), nSeq = d.sequencia.dias;
      var mostrar = Math.min(nSeq, 12);
      var passoSeq = Math.max(70, Math.min(160, Math.round(1500 / mostrar)));
      C.push({ formato: 'comboio', cena: 'sequencia', cor: 'noite', acorde: 0, ano: { escondido: true },
        aoEntrar: function(){
          notasEmEscada(mostrar, passoSeq, 350);
          depois(350 + mostrar * passoSeq + 200, function(){
            fx('certo');
            var ult = el('texto').querySelector('.comboio i:last-child');
            if (ult) { var r = ult.getBoundingClientRect(); confetes.lancar(r.left + r.width / 2, r.top, 50); }
          });
        },
        texto: function(){
          var linha = cria('div', 'comboio');
          for (var k = 0; k < mostrar; k++) {
            var dia = dataDe(d.ano, a + k);
            var q = document.createElement('i');
            q.style.setProperty('--t', (350 + k * passoSeq) + 'ms');
            var b = cria('b'); b.textContent = dia.getDate();
            var sm = cria('small'); sm.textContent = new Intl.DateTimeFormat(LOCALE, { month: 'short' }).format(dia).replace('.', '');
            q.appendChild(b); q.appendChild(sm); linha.appendChild(q);
          }
          if (nSeq > mostrar) {
            var mais = cria('i', 'mais'); mais.style.setProperty('--t', (350 + mostrar * passoSeq) + 'ms');
            mais.textContent = TXT.mais(nSeq - mostrar); linha.appendChild(mais);
          }
          return [rotulo(TXT.seqRot), numeroGrande(nSeq, TXT.seqUn, inteiro), linha,
                  frase(TXT.seqFrase(esc(dataLonga(d.sequencia.inicio)), esc(dataLonga(d.sequencia.fim))))];
        }});
    }

    // 6. O maior dia: rufar com o dia a pulsar, e a revelação ao centro.
    if (d.melhorDia) {
      var md = indiceDoDia(d.ano, d.melhorDia.dia);
      var porConquistas = d.melhorDia.tipo === 'conquistas';
      C.push({ formato: 'centro', cena: 'dia', cor: 'fundo', acorde: 1, dur: 8, atrasoTexto: 1250,
        ano: { foco: function(c, i){ return i === md; }, anel: md },
        aoEntrar: function(){
          fx('rufar', 1.2);
          depois(1200, function(){
            if (celulas[md]) { celulas[md].classList.remove('anel'); celulas[md].classList.add('destaque'); }
            fx('impacto', true);
            var r = celula(md); if (r) confetes.lancar(r.left + r.width / 2, r.top + r.height / 2, 90);
          });
        },
        texto: function(){
          return [rotulo(TXT.diaRot), titulo(maiuscula(dataLonga(d.melhorDia.dia, true))),
                  frase(porConquistas ? TXT.diaFraseConq(inteiro(d.melhorDia.conquistas), esc(d.melhorDia.jogo))
                                      : TXT.diaFrase(esc(tempo(d.melhorDia.segundos)), esc(d.melhorDia.jogo)))];
        }});
    }

    // 7-8. O dia da semana: primeiro a pergunta, depois colunas que enchem o ecrã.
    var temSemana = d.melhorDiaDaSemana !== null && d.melhorDiaDaSemana !== undefined && d.dias >= 7;
    if (temSemana) {
      var w = d.melhorDiaDaSemana;
      C.push({ formato: 'quiz', cena: 'pergunta', cor: 'tinta', acorde: 2, pergunta: true, ano: { recuado: true },
        aoEntrar: function(){ notasEmEscada(7, 70, 250); },
        texto: function(){
          var p = pergunta([0,1,2,3,4,5,6], w, 'dias', function(botao, i){
            botao.textContent = maiuscula(diaSemanaCurto(i));
          }, function(acertou, r){
            respostas.semana = acertou;
            r.textContent = acertou ? TXT.certo : TXT.errado(nomeDiaSemana(w));
          });
          return [titulo(TXT.perguntaSemana), p[0], p[1]];
        }});
      var curtos = [0,1,2,3,4,5,6].map(function(i){ return maiuscula(diaSemanaCurto(i)); });
      var rotuloSemana = porDias ? function(v){ return v ? inteiro(v) : ''; } : function(v){ return v ? tempo(v) : ''; };
      C.push({ formato: 'colunas', cena: 'semana', cor: 'noite', acorde: 3, ano: { escondido: true },
        aoEntrar: function(){ barrasComSom(d.semana); },
        texto: function(){
          return [rotulo(TXT.semRot), titulo(maiuscula(TXT.semTitulo(nomeDiaSemana(w)))),
                  frase(porDias ? TXT.semFraseDias(inteiro(d.semana[w])) : TXT.semFrase(esc(tempo(d.semana[w])))),
                  barras(d.semana, curtos, '', rotuloSemana)];
        }});
    }

    // 9. O mês: um relógio de doze raios.
    if (d.melhorMes !== null && d.melhorMes !== undefined && d.dias >= 5) {
      var mm = d.melhorMes;
      C.push({ formato: 'relogio', cena: 'mes', cor: 'tinta', acorde: 0, ano: { escondido: true },
        aoEntrar: function(){ barrasComSom(d.meses, 70, 250); },
        texto: function(){
          var rel = cria('div', 'relogio');
          var max = Math.max.apply(null, d.meses.concat([1]));
          d.meses.forEach(function(v, i){
            // Cada raio é um quadrado do tamanho do relógio, rodado; a barra
            // nasce a meio caminho do centro e cresce para fora.
            var r = cria('div', 'raio' + (i === mm ? ' top' : '') + (v ? '' : ' vazio'));
            r.style.setProperty('--i', i); r.style.setProperty('--h', Math.round(v / max * 100));
            var b = cria('b'); r.appendChild(b);
            var s = cria('span'); s.textContent = nomeMes(i, true).replace('.', ''); r.appendChild(s);
            rel.appendChild(r);
          });
          return [rotulo(TXT.mesRot), titulo(maiuscula(nomeMes(mm))),
                  frase(porDias ? TXT.mesFraseDias(inteiro(d.meses[mm])) : TXT.mesFrase(esc(tempo(d.meses[mm])))), rel];
        }});
    }

    // 10-11. O jogo do ano: a pergunta, e depois o cartaz.
    if (d.top && d.top.length) {
      var j = d.top[0];
      if (d.top.length >= 3) {
        var opcoes = baralhar(d.top.slice(0, 3));
        C.push({ formato: 'quiz', cena: 'pergunta', cor: 'fundo', acorde: 1, pergunta: true, ano: { escondido: true },
          aoEntrar: function(){ [0, 1, 2].forEach(function(k){ depois(250 + k * 70, function(){ fx('virar'); fx('nota', k * 2 + 3); }); }); },
          texto: function(){
            var p = pergunta(opcoes, j, '', function(botao, g){
              var mini = cria('span', 'mini'); capa(mini, g);
              var n = cria('span', 'opcao-nome'); n.textContent = g.nome;
              botao.appendChild(mini); botao.appendChild(n);
            }, function(acertou, r){
              respostas.jogo = acertou;
              r.textContent = acertou ? TXT.certo : TXT.errado(j.nome);
            });
            return [titulo(TXT.perguntaJogo), p[0], p[1]];
          }});
      }
      C.push({ formato: 'poster', cena: 'jogo', cor: 'fundo', acorde: 2, dur: 8.5, atrasoTexto: 1350,
        ano: { escondido: true }, capa: j, fundoCapa: j,
        aoEntrar: function(){
          fx('rufar', 1.25);
          depois(1250, function(){ virarCapa(); fx('virar'); fx('impacto', true); });
        },
        texto: function(){
          var f = j.segundos
            ? TXT.jogoFrase(esc(tempo(j.segundos)), inteiro(j.dias), Math.round(d.quotaDoPrimeiro * 100))
            : esc(TXT.conqCurto(j.conquistas || 0));
          return [rotulo(TXT.jogoRot), titulo(j.nome), frase(f)];
        }});
    }

    // 12. O top: ranking em contagem decrescente, números enormes em contorno.
    if (d.top && d.top.length >= 3) {
      var n5 = d.top.length;
      C.push({ formato: 'ranking', cena: 'top', cor: 'noite', acorde: 3, dur: 9, ano: { escondido: true },
        aoEntrar: function(){
          for (var r = n5 - 1; r >= 0; r--) (function(r){
            var t = (n5 - 1 - r) * 520 + 300;
            depois(t, function(){
              if (r === 0) {
                fx('impacto', true);
                var li = el('texto').querySelector('.top5 li');
                if (li) { var q = li.getBoundingClientRect(); confetes.lancar(q.left + 60, q.top + q.height / 2, 80); }
              } else {
                fx('nota', (n5 - 1 - r) * 2);
              }
            });
          })(r);
        },
        texto: function(){
          var lista = cria('ol', 'top5');
          var max = Math.max(1, d.top[0].segundos || 0);
          var maxC = Math.max(1, d.top.reduce(function(m, g){ return Math.max(m, g.conquistas || 0); }, 0));
          d.top.forEach(function(g, i){
            var li = cria('li');
            li.style.setProperty('--i', i);
            li.style.setProperty('--t', ((n5 - 1 - i) * 520 + 300) + 'ms');
            var pos = cria('span', 'pos'); pos.textContent = i + 1;
            var mini = cria('span', 'mini'); capa(mini, g);
            var nome = cria('span', 'nome');
            var forte = cria('strong'); forte.textContent = g.nome;
            var peso = g.segundos ? g.segundos / max : (g.conquistas || 0) / maxC;
            var linha = cria('span', 'linha'); linha.style.setProperty('--w', Math.max(4, Math.round(peso * 100)));
            nome.appendChild(forte); nome.appendChild(linha);
            var hh = cria('span', 'horas');
            hh.textContent = g.segundos ? tempo(g.segundos) : g.conquistas ? TXT.conqCurto(g.conquistas) : TXT.dicaInstalado;
            li.appendChild(pos); li.appendChild(mini); li.appendChild(nome); li.appendChild(hh);
            lista.appendChild(li);
          });
          return [rotulo(TXT.topRot), lista];
        }});
    }

    // 13. A caça às conquistas: o jogo com mais, a capa a virar e um número.
    var caca = d.cacador;
    if (caca && caca.conquistas >= 3) {
      C.push({ formato: 'trofeu', cena: 'caca', cor: 'azul', acorde: 1, classe: 'cartao-capa',
        ano: { escondido: true }, capa: caca, fundoCapa: caca,
        aoEntrar: function(){ depois(500, function(){ virarCapa(); fx('virar'); }); },
        texto: function(){
          return [rotulo(TXT.cacaRot), numeroGrande(caca.conquistas, '', inteiro, function(){ fx('certo'); }),
                  frase(TXT.cacaFrase(inteiro(caca.conquistas), esc(caca.nome)))];
        }});
    }

    // 14. Descobertas: uma parede de capas novas por trás do número.
    if (d.descobertas > 0) {
      var lista = d.descobertasLista || [];
      C.push({ formato: 'parede', cena: 'descobertas', cor: 'tinta', acorde: 0, ano: { escondido: true },
        extra: function(){
          var p = cria('div', 'parede');
          var n = 0;
          while (lista.length && n < 36) { lista.forEach(function(g){ if (n >= 36) return;
            var s = cria('span'); s.style.setProperty('--i', n++); capa(s, g); p.appendChild(s); }); }
          return p;
        },
        aoEntrar: function(){ for (var i = 0; i < Math.min(8, lista.length); i++) (function(i){ depois(200 + i * 110, function(){ fx('virar'); fx('nota', i, .7); }); })(i); },
        texto: function(){
          var partes = [rotulo(TXT.descRot), numeroGrande(d.descobertas, TXT.descUn, inteiro), frase(esc(TXT.descFrase))];
          if (d.instalados) partes.push(frase(TXT.instaladosFrase(inteiro(d.instalados))));
          return partes;
        }});
    }

    // 15. Conquistas: o número no azul, e confetes.
    if (d.conquistas > 0) {
      C.push({ formato: 'gigante', cena: 'conquistas', cor: 'azul', acorde: 1, ano: { escondido: true }, texto: function(){
        return [rotulo(TXT.conqRot), numeroGrande(d.conquistas, '', inteiro, function(e){
          fx('certo');
          var r = e.getBoundingClientRect();
          confetes.lancar(r.left + r.width / 2, r.top + r.height / 2, 130);
        }), frase(esc(TXT.conqFrase))];
      }});
    }

    // 16. O tipo de jogador: um cartão de jogador, que se inclina com o rato.
    if (d.perfil && TXT.perfis[d.perfil]) {
      var p = TXT.perfis[d.perfil];
      C.push({ formato: 'cartao', cena: 'perfil', cor: 'fundo', acorde: 2, dur: 8, ano: { recuado: true, onda: true },
        aoEntrar: function(){
          depois(250, function(){ fx('impacto', true); });
          depois(700, function(){
            fx('certo');
            var c = el('texto').querySelector('.cartao-jogador');
            if (c) { var r = c.getBoundingClientRect(); confetes.lancar(r.left + r.width / 2, r.top + 30, 120); }
          });
        },
        texto: function(){
          var cartao = cria('div', 'cartao-jogador');
          var topo = cria('div', 'cj-topo');
          var t1 = cria('span'); t1.textContent = TXT.cartaoTopo(d.ano);
          var t2 = cria('span'); t2.textContent = TXT.tipo;
          topo.appendChild(t1); topo.appendChild(t2);
          var tipo = cria('div', 'cj-tipo'); tipo.textContent = p[0];
          var fr = cria('div', 'cj-frase', p[1]({ media: esc(tempo(d.total / Math.max(1, d.dias))), dias: inteiro(d.dias),
                               decorridos: inteiro(d.diasDecorridos), jogos: inteiro(d.jogosDistintos) }));
          var nums = cria('div', 'cj-numeros');
          [[d.total ? tempo(d.total) : '—', TXT.resumo.tempo], [inteiro(d.dias), TXT.resumo.dias], [inteiro(d.conquistas), TXT.resumo.conq]]
            .forEach(function(par){ var c = cria('div'); var s = cria('strong'); s.textContent = par[0];
              var l = cria('span'); l.textContent = par[1]; c.appendChild(s); c.appendChild(l); nums.appendChild(c); });
          cartao.appendChild(topo); cartao.appendChild(tipo); cartao.appendChild(fr); cartao.appendChild(nums);
          return [rotulo(TXT.perfilRot), cartao];
        }});
    }

    // 17. O resumo.
    C.push({ formato: 'fim', cena: 'fim', cor: 'noite', acorde: 0, fixo: true, ano: { aceso: true }, texto: function(){
      var grelha = cria('div', 'resumo');
      function caixa(valor, legenda, largo){
        var c = cria('div', largo ? 'largo' : ''); var s = cria('strong'); s.textContent = valor;
        var l = cria('span'); l.textContent = legenda; c.appendChild(s); c.appendChild(l); grelha.appendChild(c);
      }
      if (d.top && d.top[0]) caixa(d.top[0].nome, TXT.resumo.jogo, true);
      caixa(d.total ? tempo(d.total) : '—', TXT.resumo.tempo);
      caixa(inteiro(d.dias), TXT.resumo.dias);
      caixa(d.sequencia ? d.sequencia.dias + ' ' + TXT.dias : '—', TXT.resumo.seq);
      caixa(inteiro(d.jogosDistintos), TXT.resumo.jogos);
      caixa(inteiro(d.conquistas), TXT.resumo.conq);
      caixa(d.melhorDiaDaSemana != null ? maiuscula(nomeDiaSemana(d.melhorDiaDaSemana)) : '—', TXT.resumo.semana);
      var pista = cria('p', 'pista'); pista.textContent = TXT.pista;
      return [rotulo(TXT.fimRot(d.ano)), grelha, accoesDoFim(d), pista];
    }});
    return C;
  }

  // As barras crescem em sequência; cada uma toca uma nota mais alta quanto
  // mais alta for, e a maior acaba com um impacto. O gráfico ouve-se.
  function barrasComSom(valores, passo, inicio){
    passo = passo || 90; inicio = inicio || 300;
    var ordem = valores.map(function(v, i){ return [v, i]; }).sort(function(x, y){ return x[0] - y[0]; });
    var grauDe = {};
    ordem.forEach(function(par, r){ grauDe[par[1]] = r; });
    var max = Math.max.apply(null, valores);
    valores.forEach(function(v, i){
      depois(inicio + i * passo, function(){
        if (v === max && v > 0) fx('impacto'); else fx('nota', grauDe[i], .8);
      });
    });
  }

  function accoesDoFim(d){
    var caixa = cria('div', 'accoes');
    var outra = cria('button', 'sl-btn primary'); outra.type = 'button'; outra.textContent = TXT.outraVez;
    outra.addEventListener('click', function(ev){ ev.stopPropagation(); ir(0); });
    caixa.appendChild(outra);
    var img = cria('button', 'sl-btn'); img.type = 'button'; img.textContent = TXT.guardar;
    img.addEventListener('click', function(ev){
      ev.stopPropagation();
      guardarImagem(d);
      img.textContent = TXT.guardado;
      setTimeout(function(){ img.textContent = TXT.guardar; }, 2200);
    });
    caixa.appendChild(img);
    (d.anos || []).slice(0, 3).forEach(function(a){
      var b = cria('button', 'sl-btn'); b.type = 'button'; b.textContent = String(a);
      b.setAttribute('aria-label', TXT.ano + ' ' + a);
      b.setAttribute('aria-pressed', String(a === d.ano));
      b.addEventListener('click', function(ev){ ev.stopPropagation(); if (a !== d.ano) carregar(a); });
      caixa.appendChild(b);
    });
    var act = cria('a', 'sl-btn'); act.href = '/actividade'; act.textContent = TXT.actividade;
    act.addEventListener('click', function(ev){ ev.stopPropagation(); });
    caixa.appendChild(act);
    return caixa;
  }

  // ── guardar como imagem ────────────────────────────────────────────────
  // Desenhado num canvas com as cores do tema actual. As capas ficam de
  // fora: vêm de outros domínios e sujavam o canvas (não deixava exportar).
  function guardarImagem(d){
    var css = getComputedStyle(document.documentElement);
    function cor(nome, alt){ return (css.getPropertyValue(nome) || '').trim() || alt; }
    var fundo = cor('--sl-bg', '#0d0d0f'), texto = cor('--sl-fg', '#f2f3f6');
    var destaque = cor('--sl-accent', '#0A60D6');
    var W = 1080, H = 1350, P = 84;
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var g = cv.getContext('2d');
    g.fillStyle = fundo; g.fillRect(0, 0, W, H);
    var brilho = g.createRadialGradient(W * .85, 0, 0, W * .85, 0, W * .9);
    brilho.addColorStop(0, destaque); brilho.addColorStop(1, 'transparent');
    g.globalAlpha = .22; g.fillStyle = brilho; g.fillRect(0, 0, W, H); g.globalAlpha = 1;

    var display = "'Space Grotesk', 'Inter', sans-serif", corpo = "'Inter', sans-serif";
    g.fillStyle = texto; g.globalAlpha = .65; g.font = '500 30px ' + corpo;
    g.fillText(TXT.abrir, P, P + 20); g.globalAlpha = 1;
    g.font = '300 170px ' + display; g.fillText(String(d.ano), P - 6, P + 190);

    // o ano em quadrados
    var colunas = Math.ceil((d.inicioDaSemana + d.calendario.length) / 7);
    var lado = (W - 2 * P) / (colunas * 1.2), vao = lado * .2, topo = P + 250;
    var max = Math.max.apply(null, d.calendario.concat([1]));
    d.calendario.forEach(function(s, i){
      var pos = d.inicioDaSemana + i, x = P + Math.floor(pos / 7) * (lado + vao), y = topo + (pos % 7) * (lado + vao);
      var nv = d.intensidade ? d.intensidade[i] : (s > 0 ? Math.ceil(Math.sqrt(s / max) * 4) : 0);
      if (nv > 0) { g.fillStyle = destaque; g.globalAlpha = .25 + .75 * nv / 4; }
      else { g.fillStyle = texto; g.globalAlpha = i >= d.diasDecorridos ? .03 : .08; }
      g.fillRect(x, y, lado, lado);
    });
    g.globalAlpha = 1;

    var linhas = [];
    if (d.top && d.top[0]) linhas.push([d.top[0].nome, TXT.resumo.jogo]);
    linhas.push([tempo(d.total), TXT.resumo.tempo], [inteiro(d.dias), TXT.resumo.dias]);
    if (d.sequencia) linhas.push([d.sequencia.dias + ' ' + TXT.dias, TXT.resumo.seq]);
    if (d.perfil && TXT.perfis[d.perfil]) linhas.push([TXT.perfis[d.perfil][0], TXT.tipo]);
    var y0 = topo + 7 * (lado + vao) + 90;
    linhas.slice(0, 5).forEach(function(l, i){
      var y = y0 + i * 128;
      g.fillStyle = texto; g.font = '300 ' + (i === 0 ? 64 : 56) + 'px ' + display;
      var valor = l[0];
      while (g.measureText(valor).width > W - 2 * P && valor.length > 4) valor = valor.slice(0, -2);
      if (valor !== l[0]) valor = valor.replace(/\s*$/, '') + '…';
      g.fillText(valor, P, y);
      g.globalAlpha = .55; g.font = '400 26px ' + corpo; g.fillText(l[1], P, y + 38); g.globalAlpha = 1;
    });
    g.globalAlpha = .4; g.font = '500 24px ' + corpo; g.fillText('Ludus', P, H - P + 20); g.globalAlpha = 1;

    cv.toBlob(function(blob){
      if (!blob) return;
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = 'ludus-recap-' + d.ano + '.png';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function(){ URL.revokeObjectURL(url); }, 4000);
    }, 'image/png');
  }

  // ── navegação ──────────────────────────────────────────────────────────
  var cartoes = [];
  var atual = -1;
  var trocaPendente = null;

  function desenharProgresso(){
    var ol = el('progresso');
    ol.textContent = '';
    cartoes.forEach(function(_, i){
      var li = cria('li');
      li.addEventListener('animationend', function(){ if (i === atual) seguinte(); });
      ol.appendChild(li);
    });
  }

  function marcarProgresso(){
    var lis = el('progresso').children;
    for (var i = 0; i < lis.length; i++) {
      var li = lis[i];
      li.classList.remove('agora', 'fixo');
      li.classList.toggle('visto', i < atual);
    }
    var agora = lis[atual];
    if (!agora) return;
    void agora.offsetWidth; // recomeça a animação da barra
    agora.classList.add('agora');
    var c = cartoes[atual];
    if (c.fixo || c.pergunta || SEM_MOVIMENTO) agora.classList.add('fixo');
    el('contador').textContent = (atual + 1) + ' / ' + cartoes.length;
    el('anterior').disabled = atual === 0;
    el('seguinte').disabled = atual === cartoes.length - 1;
  }

  function ir(n){
    if (!cartoes.length) return;
    n = Math.max(0, Math.min(cartoes.length - 1, n));
    var primeiro = atual === -1;
    var paraTras = n < atual;
    atual = n;
    var c = cartoes[n];
    var main = el('recap');
    cancelarTimers();
    main.classList.remove('cartao-capa', 'cartao-lista');
    main.classList.toggle('tras', paraTras);
    if (c.classe) main.classList.add(c.classe);
    main.dataset.cena = c.cena || '';
    main.className = main.className.replace(/\bf-[a-z]+\b/g, '').trim();
    main.classList.add('f-' + (c.formato || 'base'));
    mostrarFundoCapa(c.fundoCapa || null);
    Array.prototype.forEach.call(el('palco').querySelectorAll('.extra-cartao'), function(x){ x.remove(); });
    if (c.extra) {
      var extra = c.extra();
      extra.classList.add('extra-cartao');
      el('palco').insertBefore(extra, el('palco').firstChild);
      requestAnimationFrame(function(){ requestAnimationFrame(function(){ extra.classList.add('dentro'); }); });
    }
    main.style.setProperty('--dur', (c.dur || 6.5) + 's');
    mudarFundo(c.cor || 'noite', primeiro);
    if (!primeiro) fx('passar', paraTras ? 'tras' : 'frente');
    if (c.acorde != null) SOM.musica.acorde(c.acorde);
    SOM.musica.nivel(c.cena === 'fim' ? .55 : 1);
    estadoDoAno(c.ano);
    mostrarCapa(c.capa || null);
    marcarProgresso();

    var texto = el('texto');
    clearTimeout(trocaPendente);
    function pintar(){
      texto.classList.remove('fora', 'dentro');
      texto.textContent = '';
      var partes = c.texto();
      texto.appendChild(bloco(partes));
      requestAnimationFrame(function(){ requestAnimationFrame(function(){
        texto.classList.add('dentro');
        partes.forEach(function(p){
          if (p && p._contar) p._contar();
          if (p && p._entrar) p._entrar();
        });
      }); });
    }
    if (c.aoEntrar) c.aoEntrar();
    // Uma revelação (o maior dia, o jogo do ano) segura o texto até ao fim
    // do rufar. Sai o texto anterior, e o novo só entra depois.
    var espera = SEM_MOVIMENTO ? 0 : (c.atrasoTexto || 0);
    if (primeiro && !espera) pintar();
    else if (SEM_MOVIMENTO) pintar();
    else { texto.classList.add('fora'); trocaPendente = setTimeout(pintar, Math.max(260, espera)); }
  }
  function seguinte(){ if (atual < cartoes.length - 1) ir(atual + 1); }
  function anterior(){ if (atual > 0) ir(atual - 1); }

  function pausar(sim){ el('recap').classList.toggle('parado', !!sim); }

  // ── carregar ───────────────────────────────────────────────────────────
  function cartaoSo(tituloTxt, fraseTxt, botoes){
    return { fixo: true, ano: { aceso: false }, texto: function(){
      var c = cria('div', 'accoes');
      botoes.forEach(function(b){ c.appendChild(b); });
      return [tituloTxt ? titulo(tituloTxt) : null, frase(esc(fraseTxt)), c];
    }};
  }

  // ── a porta ────────────────────────────────────────────────────────────
  // O primeiro ecrã: o clique em «Começar» é o gesto que o browser exige
  // para haver som, e é também a pausa antes do espectáculo.
  var comecou = false;
  function mostrarPorta(d, depoisDeComecar){
    var porta = el('porta');
    if (comecou || !porta) { depoisDeComecar(); return; }
    var grade = el('porta-grade');
    grade.textContent = '';
    for (var k = 0; k < 70; k++) {
      var i = document.createElement('i');
      var r = Math.random();
      if (r > .72) i.className = 'on'; else if (r > .6) i.className = 'on2';
      i.style.setProperty('--k', (k % 14) + Math.floor(k / 14) * 3);
      grade.appendChild(i);
    }
    el('porta-rotulo').textContent = TXT.portaRot;
    el('porta-titulo').textContent = TXT.portaTitulo(d.ano);
    el('porta-nota').textContent = SOM.ligado() ? TXT.portaNota : '';
    var botao = el('porta-botao');
    botao.textContent = TXT.portaBotao;
    porta.hidden = false;
    setTimeout(function(){ try { botao.focus({ preventScroll: true }); } catch (_) {} }, 50);
    botao.onclick = function(ev){
      ev.stopPropagation();
      comecou = true;
      if (SOM.ligado()) { SOM.iniciar(); SOM.musica.comecar(); fx('abertura'); }
      porta.classList.add('vai');
      setTimeout(function(){ porta.hidden = true; porta.classList.remove('vai'); }, 750);
      setTimeout(depoisDeComecar, SEM_MOVIMENTO ? 0 : 450);
    };
  }

  function carregar(ano){
    var url = '/api/recap' + (ano ? '?ano=' + encodeURIComponent(ano) : '');
    fetch(url).then(function(r){
      return r.json().then(function(j){ if (!r.ok || j.ok === false) throw new Error(j.error || r.status); return j; });
    }).then(function(d){
      dados = d;
      // O menu deixa de pôr o ponto na pílula «Pages» depois de se ver o Recap.
      try { localStorage.setItem('ludus_recap_visto', String(d.ano)); } catch (_) {}
      montarAno(d);
      if (!d.total) {
        var bib = cria('a', 'sl-btn primary'); bib.href = '/biblioteca'; bib.textContent = TXT.biblioteca;
        var botoes = [bib];
        (d.anos || []).filter(function(a){ return a !== d.ano; }).slice(0, 2).forEach(function(a){
          var b = cria('button', 'sl-btn'); b.type = 'button'; b.textContent = String(a);
          b.addEventListener('click', function(ev){ ev.stopPropagation(); carregar(a); });
          botoes.push(b);
        });
        cartoes = [cartaoSo(TXT.vazioTitulo, TXT.vazioFrase, botoes)];
        cartoes[0].ano = { aceso: true };
      } else {
        cartoes = construirCartoes(d);
      }
      atual = -1;
      desenharProgresso();
      // O ano acende-se no primeiro cartão: os dias chegam espalhados e
      // juntam-se. Com dados, antes disso, a porta.
      if (d.total) mostrarPorta(d, function(){ requestAnimationFrame(function(){ ir(0); }); });
      else requestAnimationFrame(function(){ ir(0); });
    }).catch(function(){
      var b = cria('button', 'sl-btn primary'); b.type = 'button'; b.textContent = TXT.tentar;
      b.addEventListener('click', function(ev){ ev.stopPropagation(); carregar(ano); });
      cartoes = [cartaoSo('', TXT.erro, [b])];
      atual = -1;
      desenharProgresso();
      ir(0);
    });
  }

  // ── eventos ────────────────────────────────────────────────────────────
  function iniciar(){
    var palco = el('palco');
    var t0 = 0;
    // Onde se toca fica guardado: a cor do próximo cartão nasce aí.
    el('recap').addEventListener('pointerdown', function(ev){ ultimoToque = [ev.clientX, ev.clientY]; }, true);
    palco.addEventListener('pointerdown', function(ev){
      if (ev.target.closest('button, a')) return;
      t0 = Date.now(); pausar(true);
    });
    palco.addEventListener('pointerup', function(ev){
      if (!t0) return;
      var segurou = Date.now() - t0 > 280;
      t0 = 0; pausar(false);
      if (segurou || ev.target.closest('button, a')) return;
      // Um toque num dia (no ecrã táctil) mostra o dia em vez de avançar.
      if (ev.pointerType !== 'mouse' && ev.target.matches && ev.target.matches('.ano.interactivo i')) {
        mostrarDica(ev.target); return;
      }
      var caixa = palco.getBoundingClientRect();
      if (ev.clientX - caixa.left < caixa.width * 0.3) anterior(); else seguinte();
    });
    palco.addEventListener('pointerleave', function(){ if (t0) { t0 = 0; pausar(false); } esconderDica(); });

    // Passar por cima de um dia: a etiqueta, e o cartão pára enquanto se lê.
    var ano = el('ano');
    ano.addEventListener('pointerover', function(ev){
      if (ev.pointerType !== 'mouse' || ev.target.tagName !== 'I') return;
      mostrarDica(ev.target);
      if (!el('dica').hidden) pausar(true);
    });
    ano.addEventListener('pointerleave', function(ev){
      if (ev.pointerType !== 'mouse') return;
      esconderDica(); if (!t0) pausar(false);
    });

    // A grelha inclina-se um pouco para o lado do rato.
    if (!SEM_MOVIMENTO) {
      var caixaAno = el('ano-caixa');
      el('recap').addEventListener('pointermove', function(ev){
        if (ev.pointerType !== 'mouse') return;
        var x = ev.clientX / window.innerWidth - .5, y = ev.clientY / window.innerHeight - .5;
        caixaAno.style.setProperty('--ry', (x * 7).toFixed(2) + 'deg');
        caixaAno.style.setProperty('--rx', (-y * 6).toFixed(2) + 'deg');
        var cj = el('texto').querySelector('.cartao-jogador');
        if (cj) {
          cj.style.setProperty('--cy', (x * 22).toFixed(2) + 'deg');
          cj.style.setProperty('--cx', (-y * 16).toFixed(2) + 'deg');
          cj.style.setProperty('--brilho', (x * 120).toFixed(0) + '%');
        }
      });
    }

    el('anterior').addEventListener('click', anterior);
    el('seguinte').addEventListener('click', seguinte);
    el('fechar').addEventListener('click', function(){
      if (history.length > 1) history.back(); else location.href = '/actividade';
    });
    // As setas são apanhadas na janela, antes do js/sons.js: aqui quem toca
    // é o Recap (o sopro de passar de cartão), e os dois sons por cima um do
    // outro soavam a erro.
    window.addEventListener('keydown', function(e){
      if (!comecou && !el('porta').hidden) return;
      if (e.target.closest && e.target.closest('button, a, input')) {
        if (e.key === ' ' || e.key === 'Enter') return;
      }
      if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); ultimoToque = null; seguinte(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); ultimoToque = null; anterior(); }
    }, true);
    document.addEventListener('visibilitychange', function(){ pausar(document.hidden); SOM.suspender(document.hidden); });

    // O botão do som: liga e desliga só o Recap, e fica lembrado.
    var botaoSom = el('som');
    function marcarSom(){
      botaoSom.setAttribute('aria-pressed', String(SOM.ligado()));
      botaoSom.setAttribute('aria-label', TXT.som);
      botaoSom.title = TXT.som;
    }
    marcarSom();
    botaoSom.addEventListener('click', function(ev){
      ev.stopPropagation();
      var sim = !SOM.ligado();
      SOM.definir(sim);
      if (sim && comecou) { SOM.iniciar(); SOM.musica.comecar(); }
      marcarSom();
    });

    var pedido = null;
    try { pedido = parseInt(new URLSearchParams(location.search).get('ano'), 10) || null; } catch (_) {}
    carregar(pedido);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
