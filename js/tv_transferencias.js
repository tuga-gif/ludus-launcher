/* Ludus · as transferências e obter um jogo, no modo TV
 *
 * Duas cenas feitas para o comando:
 *
 *   transferencias  tudo o que está a descer, o do Ludus e o do Steam: uma fila
 *                   de capas em cima, e a escolhida a encher o ecrã com o que
 *                   falta, a velocidade e o que se pode fazer com ela
 *   obter           as maneiras de ter um jogo, o que ele pede, o espaço que há e,
 *                   depois de pedido ao Steam, como vai a instalação
 *
 * As do Steam só se mostram: quem as pára ou cancela é ele.
 */
(function () {
  'use strict';

  var TV = window.LudusTV, UI = TV.ui, D = TV.descarga, Foco = window.LudusFoco, t = TV.t;
  var no = UI.no, botao = UI.botao, grupo = UI.grupo, semTraduzir = UI.semTraduzir, desenho = UI.desenho;

  // ── Transferências ──────────────────────────────────────────────────────

  function jogoDe(d) {
    var appid = String(d.steamId || '');
    return (appid && TV.porAppid(appid)) || { tipo: 'loja', chave: 'loja:' + (appid || d.id), nome: d.game || t('Download'), appid: appid, jogo: {} };
  }
  function classe(d) { return D.acabada(d) ? 'feita' : D.parou(d) ? 'falhou' : D.emPausa(d) ? 'parada' : 'a-correr'; }
  var ICONES = { feita: 'certo', falhou: 'cruz', parada: 'parar', 'a-correr': 'transferir' };

  UI.ECRAS.transferencias = {
    nome: 'Downloads',
    montar: function (el, ecra) {
      ecra.resumo = semTraduzir(no('span', 'tv-resumo-de-cima'));
      ecra.fila = grupo('linha', 'tv-mosaicos', [], true);
      ecra.fila.dataset.rola = '';
      ecra.detalhe = no('div', 'tv-centro-do-jogo tv-descarga');
      el.append(UI.cabecalho('transferencias', no('div', 'tv-titulo', [no('h1', '', t('Downloads')), ecra.resumo])), no('div', 'tv-palco', [ecra.fila, ecra.detalhe]));
      encher(ecra);
      UI.actualizarDescargas();
    },
    voltou: function (ecra) { encher(ecra); fundoDe(ecra); },
    encher: function (ecra) { encher(ecra); },
    focou: function (el, ecra) { if (el.__d && ecra.escolhida !== el.dataset.chave) escolher(ecra, el); }
  };

  function encher(ecra) {
    var lista = TV.descargas.slice().sort(function (a, b) { return D.ordem(a) - D.ordem(b); });
    var ritmo = lista.reduce(function (s, d) { return s + (D.aCorrer(d) ? Number(d.speedBps) || 0 : 0); }, 0), aCorrer = lista.filter(D.aCorrer).length;
    ecra.resumo.textContent = !aCorrer ? '' : aCorrer + ' ' + t('running') + (ritmo ? '  ·  ' + TV.tamanho(ritmo) + '/s' : '');
    ecra.el.classList.toggle('sem-nada', !lista.length);

    if (!lista.length) {
      // Os discos só se sabem depois da primeira leitura.
      var nada = 'vazio|' + TV.discos.map(function (x) { return x.name + TV.tamanho(x.free); }).join('|');
      if (ecra.vazio === nada) return;
      ecra.vazio = nada;
      ecra.escolhida = ecra.feito = '';
      ecra.fila.replaceChildren();
      UI.fundo(null);
      var ir = [botao('tv-botao principal', [desenho('loja'), no('span', '', t('Open the store'))], function () { UI.irPara('loja'); }),
        botao('tv-botao', [desenho('biblioteca'), no('span', '', t('Library'))], function () { UI.irPara('biblioteca'); })];
      ir[0].dataset.focoInicial = '';
      var noFundo = ecra.detalhe.contains(document.activeElement) ? [].indexOf.call(ecra.detalhe.querySelectorAll('[data-foco]'), document.activeElement) : 0;
      ecra.detalhe.replaceChildren(no('h1', 'tv-frase', t('Nothing downloading')), no('p', 'tv-descricao', t('What you download with Ludus or with Steam shows up here, with the time left and the speed.')),
        discos(), grupo('linha', 'tv-botoes', ir));
      if (UI.topo() === ecra && !ecra.el.contains(document.activeElement)) Foco.focar(ir[noFundo] || ir[0]);
      return;
    }
    ecra.vazio = '';

    var antes = {}, comFoco = ecra.fila.contains(document.activeElement), eraDaqui = ecra.el.contains(document.activeElement);
    [].forEach.call(ecra.fila.children, function (b) { antes[b.dataset.chave] = b; });
    var caixas = lista.map(function (d) {
      var b = antes[d.id] || mosaico(d);
      b.__d = d;
      pintar(b, d);
      return b;
    });
    // Mexer nas caixas tira-lhes o foco: só quando a fila mudou mesmo.
    if (caixas.length !== ecra.fila.children.length || caixas.some(function (b, p) { return ecra.fila.children[p] !== b; })) {
      ecra.fila.replaceChildren.apply(ecra.fila, caixas);
    }
    var esta = caixas.filter(function (b) { return b.dataset.chave === ecra.escolhida; })[0] || caixas[0];
    ecra.fila.__ultimo = esta;
    escolher(ecra, esta);
    if (comFoco) { if (document.activeElement !== esta) Foco.focar(esta); }
    else if (UI.topo() === ecra && (!eraDaqui || !ecra.el.contains(document.activeElement))) UI.focarNoEcra();
  }

  function mosaico(d) {
    var b = semTraduzir(botao('tv-mosaico tv-a-descer', [UI.arte(jogoDe(d), 'portrait'), no('span', 'tv-barra', [no('span')]), no('span', 'tv-selo'), no('em', '', d.game || t('Download'))],
      function () { var p = UI.topo().detalhe.querySelector('[data-foco]'); if (p) Foco.focar(p); }));
    b.dataset.chave = String(d.id);
    return b;
  }

  function pintar(b, d) {
    var c = classe(d);
    ['feita', 'falhou', 'parada', 'a-correr'].forEach(function (x) { b.classList.toggle(x, x === c); });
    b.querySelector('.tv-barra span').style.width = D.parte(d) + '%';
    if (b.__c !== c) { b.__c = c; b.querySelector('.tv-selo').replaceChildren(desenho(ICONES[c])); }
    b.setAttribute('aria-label', (d.game || t('Download')) + ', ' + D.estado(d) + ', ' + Math.round(D.parte(d)) + '%');
  }

  function escolher(ecra, b) {
    [].forEach.call(ecra.fila.children, function (x) {
      x.classList.toggle('aberto', x === b);
      if (x === b) x.dataset.focoInicial = ''; else delete x.dataset.focoInicial;
    });
    var d = b.__d, mudou = ecra.escolhida !== b.dataset.chave;
    ecra.escolhida = b.dataset.chave;
    if (mudou) fundoDe(ecra);
    // O ecrã só se refaz quando muda o jogo ou o que se pode fazer; o resto
    // são números, que se trocam no sítio.
    var feito = [d.id, classe(d), d.gameExe ? 1 : 0].join('|');
    if (ecra.feito !== feito) { ecra.feito = feito; desenhar(ecra, d); }
    numeros(ecra, d);
  }

  function fundoDe(ecra) {
    var d = TV.descargas.filter(function (x) { return String(x.id) === ecra.escolhida; })[0];
    UI.fundo(d ? jogoDe(d) : null);
  }

  function facto(titulo) {
    var f = no('div', '', [no('small', '', t(titulo)), semTraduzir(no('b', '', '—'))]);
    return f;
  }

  function desenhar(ecra, d) {
    var ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 59 24');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    svg.append(document.createElementNS(ns, 'path'), document.createElementNS(ns, 'path'));
    var f = ecra.f = {
      estado: semTraduzir(no('p', 'tv-estado')), conta: semTraduzir(no('strong', 'tv-percentagem')), barra: no('span', 'tv-barra grossa', [no('span')]),
      ritmo: facto('Speed'), falta: facto('Time left'), fim: facto('Finishes'), feito: facto('Downloaded'), livre: facto('Free space'),
      grafico: no('div', 'tv-grafico', [svg, semTraduzir(no('small'))]), motivo: semTraduzir(no('p', 'tv-descricao'))
    };
    UI.trocar(ecra.detalhe, [
      UI.logotipo(jogoDe(d)), f.estado,
      no('div', 'tv-progresso', [f.conta, no('div', 'tv-lado', [f.grafico, f.barra])]),
      no('div', 'tv-factos', [f.ritmo, f.falta, f.fim, f.feito, f.livre]), f.motivo,
      grupo('linha', 'tv-botoes', accoes(d), true)
    ]);
  }

  function numeros(ecra, d) {
    var f = ecra.f, parte = D.parte(d), c = classe(d), corre = c === 'a-correr';
    var enxame = doEnxame(d);
    f.estado.textContent = D.estado(d) + (enxame ? ' · ' + enxame : '') + (D.doSteam(d) ? ' · Steam' : '');
    f.estado.className = 'tv-estado ' + (c === 'feita' ? 'pronto' : corre ? 'a-jogar' : c);
    f.conta.textContent = Math.floor(parte) + '%';
    f.barra.firstChild.style.width = parte + '%';
    ecra.detalhe.dataset.estado = c;
    var por = function (x, valor) { x.hidden = !valor; x.lastChild.textContent = valor || ''; };
    por(f.ritmo, corre && (Number(d.speedBps) ? TV.tamanho(d.speedBps) + '/s' : d.speed));
    por(f.falta, corre && d.eta);
    por(f.fim, corre && quandoAcaba(d));
    var total = Number(d.totalBytes) || Number(d.sourceBytes) || 0, feitos = c === 'feita' ? total : Number(d.doneBytes) || 0;
    por(f.feito, total ? (c === 'feita' ? TV.tamanho(total) : TV.tamanho(feitos) + ' / ' + TV.tamanho(total)) : '');
    var disco = discoDe(D.doSteam(d) ? 'steam' : 'ludus');
    por(f.livre, disco ? TV.tamanho(disco.free) + ' · ' + disco.name : '');
    f.livre.classList.toggle('pouco', !!disco && c !== 'feita' && total - feitos > disco.free);
    /* O `output` do servidor também conta enquanto corre: num magnet sem
     * sementes é ele que diz «à procura de seeders há 40 s», e sem isto a
     * pessoa via 0% calado durante os cinco minutos até desistir. */
    f.motivo.textContent = c === 'falhou' ? String(d.output || '').slice(0, 220)
      : D.doSteam(d) ? t('Steam does not say the speed. To pause or cancel it, open it there.')
      : corre ? String(d.output || '').slice(0, 220) : '';
    f.motivo.hidden = !f.motivo.textContent;
    desenharRitmo(f.grafico, TV.ritmoDe(d), corre);
  }

  function desenharRitmo(caixa, valores, corre) {
    var cume = Math.max.apply(null, valores.concat(0));
    caixa.classList.toggle('apagado', !corre || !cume || valores.length < 3);
    if (!cume) return;
    var de = 60 - valores.length, linha = valores.map(function (v, p) { return (de + p) + ' ' + (23 - v / cume * 21).toFixed(2); }).join('L');
    caixa.firstChild.children[0].setAttribute('d', 'M' + de + ' 24L' + linha + 'L59 24Z');
    caixa.firstChild.children[1].setAttribute('d', 'M' + linha);
    caixa.lastChild.textContent = t('Peak') + ' ' + TV.tamanho(cume) + '/s';
  }

  /* Quem está do outro lado enquanto não há metadados. A página de downloads
   * do PC já mostrava isto; na TV dizia-se só «A preparar», e não se percebia
   * se havia alguém a semear ou se o torrent estava morto. */
  function doEnxame(d) {
    if (!/^(a-medir-o-enxame|metadata|connecting)$/.test(d.torrentPhase || '')) return '';
    var e = d.enxame || {}, partes = [];
    if (typeof e.sementes === 'number') partes.push(e.sementes + ' ' + t('seeds'));
    if (typeof e.pares === 'number') partes.push(e.pares + ' ' + t('peers'));
    if (!partes.length && Number(d.connections)) partes.push(Number(d.connections) + ' ' + t('connections'));
    return partes.join(' · ');
  }

  /* A que horas acaba: «hoje às 19:40», «amanhã às 08:15», «sábado às 10:00».
   * O tempo que falta diz quanto; isto diz quando, que é o que se quer saber
   * antes de desligar o PC ou de ir dormir. Faz-se a conta com a média das
   * últimas leituras, e não com a velocidade deste instante: com a do instante
   * a hora saltava meia hora a cada pico. */
  function quandoAcaba(d, agora) {
    var total = Number(d.totalBytes) || Number(d.sourceBytes) || 0, feitos = Number(d.doneBytes) || 0;
    var lidos = TV.ritmoDe(d).slice(-15).filter(function (v) { return v > 0; });
    var ritmo = lidos.length ? lidos.reduce(function (a, b) { return a + b; }, 0) / lidos.length : Number(d.speedBps) || 0;
    if (!total || feitos >= total || !(ritmo > 0)) return '';
    var segundos = (total - feitos) / ritmo;
    // Mais de um mês é uma velocidade que ainda não assentou, não uma previsão.
    if (segundos > 30 * 86400) return '';
    var hoje = agora ? new Date(agora) : new Date(), fim = new Date(hoje.getTime() + segundos * 1000);
    var dias = Math.round((new Date(fim).setHours(0, 0, 0, 0) - new Date(hoje).setHours(0, 0, 0, 0)) / 86400000);
    var hora = fim.toLocaleTimeString(TV.locale(), { hour: '2-digit', minute: '2-digit' });
    // Frases inteiras no catálogo, com marcadores: uma chave solta como «at»
    // estragava qualquer texto começado por «at», que o idioma.js compara por
    // prefixo.
    if (dias === 0) return t('today at {h}').replace('{h}', hora);
    if (dias === 1) return t('tomorrow at {h}').replace('{h}', hora);
    var dia = fim.toLocaleDateString(TV.locale(), dias < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'short' });
    return t('{d} at {h}').replace('{d}', dia).replace('{h}', hora);
  }

  function discoDe(para) { return TV.discos.filter(function (x) { return x.for.indexOf(para) >= 0; }).sort(function (a, b) { return b.free - a.free; })[0] || null; }
  function discos() {
    return no('div', 'tv-factos', TV.discos.map(function (x) {
      return no('div', '', [semTraduzir(no('small', '', t('Free space') + ' · ' + x.name)), semTraduzir(no('b', '', TV.tamanho(x.free)))]);
    }));
  }

  // ── O que se pode fazer com cada uma ────────────────────────────────────

  function accoes(d) {
    var c = classe(d), saem = [];
    function por(icone, nome, fazer, principal) {
      var b = botao('tv-botao' + (principal ? ' principal' : ''), [desenho(icone), no('span', '', t(nome))], fazer);
      b.dataset.chave = principal ? 'principal' : nome;
      saem.push(b);
    }
    if (D.doSteam(d)) por('sair', 'Open in Steam', function () { noSteam({ what: 'downloads' }); }, true);
    else if (c === 'feita') {
      por('jogar', 'Open', function () { mandar(d, 'launch', 'Ludus found nothing to open in this download.', 'Opening…'); }, true);
      por('cruz', 'Remove from the list', function () { mandar(d, 'remove', 'Could not remove it from the list.'); });
    } else if (c === 'falhou') por('cruz', 'Remove from the list', function () { mandar(d, 'remove', 'Could not remove it from the list.'); }, true);
    else {
      if (c === 'parada') por('jogar', 'Resume', function () { mandar(d, 'resume', 'Could not resume the download.'); }, true);
      else por('parar', 'Pause', function () { mandar(d, 'pause', 'This download cannot be paused right now.'); }, true);
      por('cruz', 'Cancel download', function () { confirmar(d); });
    }
    if (/^\d+$/.test(String(d.steamId || ''))) por('loja', 'About the game', function () { UI.abrirFicha(jogoDe(d)); });
    return saem;
  }

  var aMandar = {};
  async function mandar(d, ordem, erro, certo) {
    if (aMandar[d.id]) return;
    aMandar[d.id] = true;
    try {
      var r = await TV.pedir('/api/download/' + encodeURIComponent(d.id) + '/' + ordem, {});
      // Algumas respostas trazem o erro com um 200.
      if (!r.__ok || r.error || r.ok === false) UI.avisar(erro, true); else if (certo) UI.avisar(certo);
    } catch (e) { UI.avisar('Ludus did not answer. Try again.', true); }
    delete aMandar[d.id];
    UI.actualizarDescargas();
  }

  function confirmar(d) {
    UI.abrirPainel({
      titulo: d.game || t('Download'), texto: t('Cancel this download? What was already downloaded is lost.'),
      opcoes: [{ nome: 'Keep downloading', fazer: UI.fecharPainel },
        { nome: 'Cancel download', perigo: true, fazer: function () { UI.fecharPainel(); mandar(d, 'cancel', 'Could not cancel the download.'); } }]
    });
  }

  async function noSteam(corpo) {
    try {
      var d = await TV.pedir('/api/steam/open', corpo);
      if (!d.ok) UI.avisar(d.error || 'Could not open Steam.', true);
    } catch (e) { UI.avisar('Could not open Steam.', true); }
  }

  // ── Obter um jogo ───────────────────────────────────────────────────────

  UI.ECRAS.obter = {
    nome: 'Get the game',
    montar: function (el, ecra) {
      var d = ecra.dados, i = ecra.item = TV.porAppid(d.appid) || { tipo: 'loja', chave: 'loja:' + d.appid, nome: d.nome, appid: String(d.appid), jogo: {} };
      ecra.sub = semTraduzir(no('p', 'tv-sub'));
      ecra.texto = semTraduzir(no('p', 'tv-descricao'));
      ecra.requisitos = no('aside', 'tv-requisitos');
      ecra.requisitos.hidden = true;
      ecra.factos = no('div', 'tv-factos');
      ecra.nota = no('p', 'tv-descricao');
      ecra.caminhos = grupo('linha', 'tv-caminhos', [], true);
      el.append(UI.cabecalho('obter'), no('div', 'tv-centro-do-jogo tv-obter', [
        no('div', 'tv-obter-cima', [no('div', '', [UI.logotipo(i), ecra.sub, ecra.texto]), ecra.requisitos]), ecra.factos, ecra.nota, ecra.caminhos]));
      UI.fundo(i);
      encherObter(ecra);
      lerFontes(ecra);
      Promise.all([TV.fichaDe(i), TV.lerDescargas().catch(function () {})]).then(function (r) {
        if (!el.isConnected) return;
        ecra.ficha = r[0];
        apresentar(ecra, r[0]);
        encherObter(ecra);
      });
    },
    voltou: function (ecra) { UI.fundo(ecra.item); encherObter(ecra); },
    encher: encherObter
  };

  /* "60 GB" em bytes; 0 se não der para perceber. */
  function emBytes(texto) {
    var m = /([\d.,]+)\s*(TB|GB|MB)/i.exec(String(texto || ''));
    return m ? parseFloat(m[1].replace(',', '.')) * Math.pow(1024, { MB: 2, GB: 3, TB: 4 }[m[2].toUpperCase()]) : 0;
  }

  function apresentar(ecra, f) {
    ecra.sub.textContent = [(f.developers || []).slice(0, 2).join(', '), f.release_date, (f.genres || []).slice(0, 3).join(', ')].filter(Boolean).join('  ·  ');
    ecra.texto.textContent = f.short_description || f.description || '';
    var linhas = TV.paginaDoJogo.paragrafos((f.pc_requirements || {}).minimum).map(function (p) { return p.texto; })
      .filter(function (l) { return !/^(m[ií]nimos?|minimum)\s*:?$/i.test(l); }).slice(0, 7);
    ecra.requisitos.hidden = !linhas.length;
    ecra.requisitos.replaceChildren.apply(ecra.requisitos, [no('strong', '', t('Minimum requirements'))].concat(linhas.map(function (l) { return semTraduzir(no('span', '', l)); })));
    // O que não cabe sai inteiro, em vez de ficar cortado a meio.
    var r = ecra.requisitos;
    while (r.children.length > 2 && r.scrollHeight > r.clientHeight + 1) r.lastChild.remove();
  }

  // Quanto tempo se espera que a pessoa aceite a janela do Steam.
  var ESPERA_PELO_STEAM = 120000;

  /* Em que ponto está este jogo: a descer, já instalado, pedido ao Steam ou por obter. */
  function faseDe(i, descarga, pedidoEm, agora) {
    if (descarga && !(D.acabada(descarga) && i.jogo.canLaunch)) return 'a-descer';
    if (i.tipo === 'pc' && i.jogo.canLaunch) return 'instalado';
    return pedidoEm && agora - pedidoEm < ESPERA_PELO_STEAM ? 'pedido' : 'por-obter';
  }

  function encherObter(ecra) {
    var i = ecra.item = TV.porAppid(ecra.item.appid) || ecra.item, f = ecra.ficha || { extra: {} }, x = f.extra || {}, noPC = /^\d+$/.test(i.appid);
    var pede = typeof x.storage === 'number' ? x.storage + ' GB' : String(x.storage || ''), disco = discoDe('steam') || discoDe('ludus');
    var falta = disco && emBytes(pede) > disco.free, factos = [];
    var por = function (titulo, valor, mal) { if (valor) factos.push(no('div', mal ? 'pouco' : '', [no('small', '', t(titulo)), semTraduzir(no('b', '', valor))])); };
    por('Price on Steam', f.price || '');
    por('Disk space', pede);
    por('Free space', disco ? TV.tamanho(disco.free) + ' · ' + disco.name : '', falta);
    if (x.features) por('Controller', t({ full: 'Full support', partial: 'Partial support' }[x.controller] || 'No support'));
    var votos = (f.total_positive || 0) + (f.total_negative || 0);
    if (votos > 20) por('Player reviews', Math.round(f.total_positive / votos * 100) + '%');
    if (x.portuguese && (x.languages || []).length) por('Portuguese', t(x.portuguese.audio ? 'Text and voices' : x.portuguese.text ? 'Text' : 'Not available'));
    ecra.factos.replaceChildren.apply(ecra.factos, factos);
    ecra.nota.textContent = falta ? t('This game does not fit on the disk. Free some space before you install it.') : '';
    ecra.nota.hidden = !falta;

    var aDescer = TV.descargas.filter(function (d) { return String(d.steamId) === i.appid && !D.parou(d); })[0], saem = [];
    // Quando uma transferência sai da lista, o jogo pode ter ficado instalado.
    if (ecra.descia && !aDescer) TV.lerBiblioteca().then(function () { if (ecra.el.isConnected) encherObter(ecra); }).catch(function () {});
    ecra.descia = !!aDescer;
    if (aDescer) ecra.pedidoEm = 0;
    var fase = faseDe(i, aDescer, ecra.pedidoEm, Date.now());

    var temFontes = (ecra.versoes || []).length > 0;
    // Os cartões só se refazem quando mudam; o progresso troca-se no sítio.
    var feito = [fase, i.tipo, noPC, TV.temSteam, temFontes].join('|');
    if (ecra.feito === feito) { progresso(ecra, aDescer); return; }
    ecra.feito = feito;
    var caminho = function (icone, titulo, texto, fazer, principal) {
      var b = botao('tv-caminho' + (principal ? ' principal' : ''), [desenho(icone), no('strong', '', t(titulo)), no('span', '', t(texto))], fazer);
      b.dataset.chave = principal ? 'principal' : titulo;
      if (!saem.length) b.dataset.focoInicial = '';
      saem.push(b);
      return b;
    };
    ecra.barra = null;
    if (fase === 'a-descer') {
      ecra.barra = no('div', 'tv-barra', [no('span')]);
      caminho('transferir', 'See the download', 'This game is already on the list.', function () { UI.irPara('transferencias'); }, true).append(ecra.barra);
    } else if (fase === 'instalado') caminho('jogar', 'Play', 'It is installed on this PC.', function () { UI.principal(ecra.item); }, true);
    else if (fase === 'pedido') {
      caminho('transferir', 'Waiting for Steam', 'Accept the installation in the Steam window. Select to ask again.', function () { instalar(ecra); }, true);
      if (temFontes) fontesCaminho(ecra, caminho, false);
    } else {
      // Por obter: descarregar pelo Ludus é a via principal; ter o jogo na conta
      // Steam é a excepção, e fica em segundo plano.
      if (temFontes) fontesCaminho(ecra, caminho, true);
      if (noPC && TV.temSteam !== false) caminho('disco', 'Install with Steam', 'For games in your Steam account. It shows up in Downloads.', function () { instalar(ecra); }, !temFontes);
    }
    if (noPC && TV.temSteam !== false) caminho('loja', 'See on the Steam store', 'To buy it, or to get it if it is free.', function () { noSteam({ what: 'store', appid: i.appid }); });
    if (i.tipo !== 'pc') caminho('juntar', 'Add to library', 'Keep it at hand, to install another day.', function () { juntar(ecra); });
    caminho('sair', 'Regular page', 'The other Ludus options, outside TV mode.', function () { UI.sairPara('/details?id=' + encodeURIComponent(i.appid)); });
    UI.trocar(ecra.caminhos, saem);
    progresso(ecra, aDescer);
  }

  function progresso(ecra, d) {
    if (!d || !ecra.barra) return;
    ecra.barra.firstChild.style.width = D.parte(d) + '%';
    semTraduzir(ecra.barra.previousSibling).textContent = Math.floor(D.parte(d)) + '% · ' + D.texto(d);
  }

  async function instalar(ecra) {
    try {
      var d = await TV.pedir('/api/game/' + ecra.item.appid + '/steam-install', {});
      if (d.ok) {
        ecra.pedidoEm = Date.now();
        if (ecra.el.isConnected) encherObter(ecra);
        UI.avisar('Accept the installation in Steam. After that it shows up in Downloads.');
      } else UI.avisar(d.error || 'Could not open Steam.', true);
    } catch (e) { UI.avisar('Could not open Steam.', true); }
  }

  async function juntar(ecra) {
    if (await TV.juntarABiblioteca(ecra.item) && ecra.el.isConnected) encherObter(ecra);
  }

  // ── Download pelo Ludus (as fontes da pessoa) ───────────────────────────
  // A mesma lista de fontes da página normal e da biblioteca, arrumada para o
  // comando: um toque abre as fontes, outro escolhe e a transferência começa.
  // O motor é o recomendado para o link; quem o quiser escolher tem a página
  // normal.

  function tamanhoDe(v) {
    if (v == null || v === '') return '';
    if (typeof v === 'string' && /[a-z]/i.test(v)) return v.trim();
    var n = Number(v);
    return isFinite(n) && n > 0 ? TV.tamanho(n) : '';
  }

  // O motor recomendado que corre nesta máquina; '' quando nenhum serve o link.
  function motorDe(engines, kind) {
    var usaveis = (engines || []).filter(function (e) { return (!e.kind || e.kind === kind) && e.available !== false; });
    return (usaveis.filter(function (e) { return e.recommended; })[0] || usaveis[0] || {}).id || '';
  }

  function fontesCaminho(ecra, caminho, principal) {
    caminho('transferir', 'Download with Ludus', 'Free download from the available sources.', function () { abrirFontes(ecra); }, principal);
  }

  function lerFontes(ecra, tentativa) {
    if (!ecra.el.isConnected || !/^\d+$/.test(ecra.item.appid)) return;
    TV.pedir('/api/sources/custom').then(function (fontes) {
      var ids = (Array.isArray(fontes) ? fontes : []).filter(function (s) { return s.active; }).map(function (s) { return s.id; });
      if (!ids.length) return;
      return TV.pedir('/api/search-versions', { gameName: ecra.item.nome, steamId: ecra.item.appid, activeSources: ids }).then(function (d) {
        if (!ecra.el.isConnected) return;
        ecra.versoes = (d && d.versions) || [];
        encherObter(ecra);
        // Algumas fontes respondem depois das outras: volta a perguntar enquanto
        // o servidor disser que ainda há catálogos a carregar.
        var aCarregar = (d && d.loading) || [], n = tentativa || 0;
        if (aCarregar.length && n < 6) setTimeout(function () { lerFontes(ecra, n + 1); }, 2200 + n * 600);
      });
    }).catch(function () {});
  }

  function abrirFontes(ecra) {
    var vers = (ecra.versoes || []).filter(function (v) { return v.magnet; });
    if (!vers.length) {
      UI.abrirPainel({ titulo: t('Download with Ludus'), texto: t('No download found for this game yet.'), opcoes: [{ nome: 'Close', fazer: UI.fecharPainel }] });
      return;
    }
    UI.abrirPainel({
      titulo: t('Download with Ludus'), texto: t('Pick where to download from.'),
      opcoes: vers.slice(0, 12).map(function (v) {
        var partes = [v.source || 'Download', tamanhoDe(v.fileSize), v.linkSupported === false ? t('browser only') : ''].filter(Boolean);
        return { nome: partes.join('   ·   '), fazer: function () { escolherVersao(ecra, v); } };
      }).concat([{ nome: 'Close', fazer: UI.fecharPainel }])
    });
  }

  async function escolherVersao(ecra, v) {
    UI.fecharPainel();
    if (v.linkSupported === false) { UI.avisar('This link only opens in a browser. Use the regular page.', true); return; }
    UI.avisar('Checking the download engines…');
    var kind = v.magnet.indexOf('magnet:') === 0 ? 'magnet' : 'http', engines;
    try {
      var d = await TV.pedir('/api/download/engines?uri=' + encodeURIComponent(v.magnet));
      engines = (d && d.engines) || [];
    } catch (e) { UI.avisar('Ludus did not answer. Try again.', true); return; }
    escolherMotor(ecra, v, engines, kind);
  }

  /* Qual o motor, como na página do PC: o que corre nesta máquina, qual é o
   * recomendado para este link e porquê. A TV escolhia sozinha o recomendado
   * e não dizia nada -- menos um toque, mas quem quisesse outro não tinha por
   * onde, e quem ficasse à espera não sabia sequer o que estava a correr. */
  function escolherMotor(ecra, v, engines, kind) {
    var servem = (engines || []).filter(function (e) { return (!e.kind || e.kind === kind) && e.oferecer !== false; });
    if (!servem.filter(function (e) { return e.available !== false; }).length) { semMotor(ecra, v, engines, kind); return; }
    var escolhido = motorDe(engines, kind);
    var opcoes = servem.map(function (e) {
      // Um motor que não corre aqui fica à vista com o motivo: escondê-lo dava
      // uma escolha com uma opção só, e sem se perceber porquê.
      if (e.available === false) {
        return { nome: e.name, detalhe: e.reason || e.instalarMotivo || '',
                 apagada: !e.instalavel, marca: e.instalavel ? 'Install' : '',
                 fazer: e.instalavel ? function () { instalarMotor(ecra, v, e); } : function () {} };
      }
      return { nome: e.name, detalhe: e.recommendationReason || e.quando || e.tagline || '',
               marca: e.id === escolhido ? 'Recommended' : '', escolhida: e.id === escolhido,
               fazer: function () { UI.fecharPainel(); arrancarDescarga(ecra, v, e.id); } };
    });
    opcoes.push({ nome: 'Cancel', fazer: UI.fecharPainel });
    UI.abrirPainel({
      titulo: t('Download engine'),
      texto: [v.source, tamanhoDe(v.fileSize)].filter(Boolean).join('   \u00b7   '),
      opcoes: opcoes,
    });
  }

  async function arrancarDescarga(ecra, v, motor) {
    UI.avisar('Starting the download…');
    try {
      var r = await TV.pedir('/api/download', { magnet: v.magnet, gameName: ecra.item.nome, steamId: ecra.item.appid, source: v.sourceId || v.source, method: motor });
      if (!r.__ok || r.ok === false) { UI.avisar((r && r.error) || 'Could not start the download.', true); return; }
      UI.som('sucesso');
      UI.actualizarDescargas();
      UI.irPara('transferencias');
    } catch (e) { UI.avisar('Could not start the download.', true); }
  }

  /* O que falta a um motor vem da internet, como o aria2 já vinha. */
  async function instalarMotor(ecra, v, motor) {
    UI.fecharPainel();
    UI.avisar('Getting the download engine…');
    try {
      var d = await TV.pedir(motor.id === 'swarm' ? '/api/download/engines/libtorrent'
                                                  : '/api/download/engines/aria2', {});
      if (!d.__ok || !d.ok) { UI.avisar(d.mensagem || 'Could not get the download engine.', true); return; }
      // O módulo só entra num processo que arranque depois disto.
      if (d.precisaReiniciar) { UI.avisar('Installed. Restart Ludus to use it.'); return; }
    } catch (e) { UI.avisar('Could not get the download engine.', true); return; }
    escolherVersao(ecra, v);
  }

  /* Nenhum motor serve este link. Não se fica por um aviso: o aria2 vem da
   * internet e o Ludus sabe ir buscá-lo -- de outra maneira, quem está à
   * frente do televisor só sairia daqui reiniciando a app. */
  function semMotor(ecra, v, engines, kind) {
    var apagado = engines.filter(function (e) { return (!e.kind || e.kind === kind) && e.reason; })[0];
    UI.abrirPainel({
      titulo: t('No download engine'),
      texto: (apagado && apagado.reason) || t('No download engine is available on this PC.'),
      opcoes: [{ nome: 'Get the download engine', fazer: function () { buscarMotor(ecra, v); } },
        { nome: 'Close', fazer: UI.fecharPainel }]
    });
  }

  async function buscarMotor(ecra, v) {
    UI.fecharPainel();
    UI.avisar('Getting the download engine…');
    try {
      var d = await TV.pedir('/api/download/engines/aria2', {});
      if (!d.__ok || !d.ok) { UI.avisar(d.mensagem || 'Could not get the download engine.', true); return; }
    } catch (e) { UI.avisar('Could not get the download engine.', true); return; }
    escolherVersao(ecra, v);                 // outra vez, agora com motor
  }

  TV.transferencias = { emBytes: emBytes, faseDe: faseDe, motorDe: motorDe, quandoAcaba: quandoAcaba };
})();
