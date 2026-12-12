// O HUD que aparece por cima do jogo.
//
// As decisoes de aparecer/nao aparecer estao no servidor, no `overlay_hud.py`.
// Aqui trata-se de duas coisas que so existem deste lado: as palavras que se
// escrevem, e o rato.
//
// ## O rato
//
// Esta janela ocupa o ecra inteiro. Se ela agarrasse o rato, o jogo por baixo
// deixava de o receber -- nao se podia jogar. Por isso o `main.js` poe-na em
// `setIgnoreMouseEvents(true, {forward:true})`: os cliques atravessam-na toda e
// vao parar ao jogo, mas o movimento do rato continua a chegar ca dentro (e o
// que o `forward` faz), o que basta para o `mouseenter` do botao disparar.
//
// A partir dai e uma troca de duas linhas: ao entrar no botao pedimos o rato
// de volta, ao sair devolvemo-lo. E a unica altura em que esta janela tira
// alguma coisa ao jogo, e dura o tempo de um clique.

// ---- inicio das regras do hud no ecra ----
// Puras: recebem o resumo e devolvem texto. E o que o tests/test_hud_ecra.js
// corre sem DOM nenhum.

// A etiqueta pequena, em maiusculas, no topo do cartao.
function etiquetaDe(estado){
  if (estado === 'a-descarregar') return 'DOWNLOADING';
  if (estado === 'a-instalar') return 'INSTALLING';
  return 'PAUSED';
}

// A linha de baixo. E a linha que justifica o HUD existir.
//
// Quando o servico `auto_pausar_downloads` pausa tudo porque abriste um jogo,
// visto de dentro do jogo isso e igualzinho a uma avaria: puseste 80 GB a
// transferir, foste jogar, voltas e esta tudo no mesmo sitio. A frase que
// explica isso vale mais do que a velocidade e o tempo que faltam juntos.
function detalhe(r){
  if (!r) return '';
  var partes = [];
  if (r.estado === 'pausado-para-jogar') {
    partes.push('Resumes when you close the game');
  } else if (r.estado === 'pausado') {
    partes.push('Paused by you');
  } else {
    if (r.velocidade) partes.push(r.velocidade);
    if (r.eta) partes.push(r.eta + ' left');
  }
  // O "+2" responde a "e os outros?" sem gastar altura a lista-los por cima
  // de um jogo.
  if (r.outros > 0) partes.push('+' + r.outros + ' queued');
  return partes.join(' · ');
}

// Devagar quando nao ha nada, depressa quando ha.
//
// Isto corre enquanto a app estiver aberta, ou seja horas. Dois segundos para
// sempre e um pedido a cada dois segundos para dizer "continua a nao haver
// nada" -- e a maior parte do tempo nem sequer ha um jogo aberto.
function intervaloDe(aJogar, visivel, comFps){
  // Com o contador no ecra, meio segundo: e o ritmo a que o numero muda.
  if (comFps) return 500;
  if (visivel) return 2000;
  if (aJogar) return 3000;
  return 6000;
}

// Quanto tempo uma conquista fica no ecra, depois de aparecer.
//
// E do cliente, e nao do servidor, de proposito. O servidor diz "isto e
// novidade" por uma janela de tempo (o `SEGUNDOS_DA_CONQUISTA` do
// `overlay_hud.py`); quem chega ao fim dessa janela nao pode ver o cartao
// desaparecer a meio da leitura so porque a janela fechou. Cada cartao conta
// o seu proprio tempo desde que entrou.
var SEGUNDOS_NO_ECRA = 6500;

// A linha da raridade, que e a unica coisa neste cartao que a pessoa nao
// sabia ja: "ganhaste isto" ela sabe, foi ela que ganhou.
//
// Sem numero nao se escreve nada. Uma conquista sobre a qual nao se sabe a
// raridade nao e uma conquista comum -- e diferente, e inventar "comum"
// seria dizer uma coisa que ninguem sabe.
function raridadeNoCartao(percentagem, raridade){
  var n = Number(percentagem);
  if (percentagem === null || percentagem === undefined
      || isNaN(n) || n < 0 || n > 100) return '';
  // A mesma regra da pagina de conquistas: acima de 10% arredonda-se, abaixo
  // guarda-se a casa. E ai que a diferenca entre 2.4% e 0.4% quer dizer algo.
  var numero = (n < 10 ? n.toFixed(1) : Math.round(n)) + '%';
  return numero + ' of players' + (raridade ? ' · ' + raridade : '');
}

// O numero dos FPS da janela da frente, ou nada.
//
// So um inteiro entre 1 e 1000 se escreve. Tudo o resto (null quando nao ha
// medicao, lixo que venha na resposta) esconde o contador: um "0 FPS" ou um
// "NaN FPS" por cima de um jogo le-se como uma avaria que nao existe.
function textoDoFps(valor){
  if (valor === null || valor === undefined || valor === '') return '';
  var n = Number(valor);
  if (!isFinite(n) || Math.floor(n) !== n || n < 1 || n > 1000) return '';
  return n + ' FPS';
}

function textoDoIndicadorFps(estado){
  if (!estado || !estado.fpsEnabled) return '';
  var numero = textoDoFps(estado.fps);
  if (numero) return numero;
  var config = estado.fpsState || {};
  if (config.permissao === 'falta_configurar' || config.ferramenta === false)
    return 'FPS · SETUP';
  if (config.permissao === 'falta_sessao') return 'FPS · RESTART';
  return 'FPS · WAIT';
}
// ---- fim das regras do hud no ecra ----

(function(){
  'use strict';

  // Fora do Electron isto e uma pagina preta com um cartao. Deixa-se correr
  // na mesma: e assim que se ve o desenho sem ter de abrir um jogo.
  function ponte(){ return window.electronAPI || {}; }

  var cartao, etiqueta, jogo, barra, det, pct, fechar;
  var caixaDasConquistas = null;
  var dispensada = '';
  var visivel = false;
  var comRato = false;
  var relogio = null;

  // As chaves das conquistas que ja se mostraram.
  //
  // O servidor nao esvazia a lista dele -- nao pode, porque a pagina de
  // conquistas tambem a le -- por isso a mesma conquista vem em todos os
  // ciclos enquanto durar a janela de tempo. Quem se lembra do que ja
  // mostrou e este conjunto.
  var jaMostradas = Object.create(null);

  // Quantos cartoes de conquista estao no ecra agora. A janela do HUD tem de
  // estar visivel enquanto houver um, mesmo sem cartao de download nenhum.
  var conquistasNoEcra = 0;

  // O contador dos FPS. E a terceira razao para a janela estar aberta.
  var contadorFps = null;
  var fpsVisivel = false;
  var fpsLigado = false;

  // Pedir o rato de volta, e devolve-lo.
  //
  // Passa sempre por aqui, e nunca se chama a ponte directamente, porque o
  // estado tem de ser recordado: se o cartao desaparecer com o rato ainda
  // agarrado, a janela fica a comer os cliques do ecra inteiro e o jogo por
  // baixo deixa de responder. Sem sitio nenhum onde carregar para desfazer.
  function rato(agarrar){
    agarrar = !!agarrar;
    if (agarrar === comRato) return;
    comRato = agarrar;
    if (ponte().hudRato) ponte().hudRato(agarrar);
  }

  // A janela mostra-se se houver alguma coisa nela, e esconde-se quando nao
  // houver nada.
  //
  // Passou a haver duas fontes -- o cartao dos downloads e as conquistas --,
  // e nenhuma delas pode esconder a janela por sua conta: a conquista que
  // chega sem download nenhum tem de a abrir, e o download que acaba com uma
  // conquista ainda no ecra nao a pode fechar por baixo dela.
  var janelaAberta = false;
  function ajustarJanela(){
    var querida = visivel || conquistasNoEcra > 0 || fpsVisivel;
    if (querida === janelaAberta) return;
    janelaAberta = querida;
    if (querida) {
      if (ponte().hudMostrar) ponte().hudMostrar();
    } else {
      if (ponte().hudEsconder) ponte().hudEsconder();
    }
  }

  function mostrarFps(estado){
    if (!contadorFps) return;
    fpsLigado = !!(estado && estado.fpsEnabled);
    var texto = textoDoIndicadorFps(estado);
    if (texto) {
      var medido = !!textoDoFps(estado.fps);
      contadorFps.dataset.state = medido ? 'measuring' : 'waiting';
      contadorFps.replaceChildren();
      var numero = document.createElement('span');
      numero.className = 'fps-value';
      numero.textContent = medido ? estado.fps : texto;
      contadorFps.appendChild(numero);
      if (medido) {
        var unidade = document.createElement('span');
        unidade.className = 'fps-unit';
        unidade.textContent = estado.fpsState && estado.fpsState.origem === 'desktop' ? 'FPS·D' : 'FPS';
        contadorFps.appendChild(unidade);
      }
      contadorFps.hidden = false;
    } else {
      contadorFps.hidden = true;
    }
    fpsVisivel = !!texto;
    ajustarJanela();
  }

  function mostrar(r){
    cartao.className = 'cartao ' + r.estado;
    cartao.hidden = false;
    // A chave fica escrita no elemento para o clique do `x` a poder ler sem
    // haver duas copias do mesmo valor a viver em sitios diferentes.
    cartao.setAttribute('data-chave', r.chave || '');
    etiqueta.textContent = etiquetaDe(r.estado);
    jogo.textContent = r.jogo;
    jogo.title = r.jogo;
    barra.style.width = r.percentagem + '%';
    det.textContent = detalhe(r);
    pct.textContent = r.percentagem + '%';
    visivel = true;
    ajustarJanela();
  }

  function esconder(){
    if (!visivel) return;
    visivel = false;
    // Larga o rato ANTES de esconder a janela. Ao contrario, ficava uma
    // janela invisivel do tamanho do ecra a apanhar cliques.
    rato(false);
    cartao.hidden = true;
    ajustarJanela();
  }

  // ── As conquistas ──────────────────────────────────────────────────────

  function larguraDeTexto(valor){
    return String(valor === null || valor === undefined ? '' : valor);
  }

  // A etiqueta do cartao, na lingua do Ludus. O HUD e uma janela a parte e
  // nao passa pela traducao das paginas, por isso escolhe aqui.
  var ETIQUETA_CONQUISTA = (function(){
    var lingua = 'en';
    try {
      lingua = localStorage.getItem('ludus_language') ||
               JSON.parse(localStorage.getItem('sl_settings') || '{}').language || 'en';
    } catch (e) {}
    return (lingua === 'pt' || lingua === 'br') ? 'Conquista Ludus' : 'Ludus Achievement';
  })();

  // O trofeu desenhado, branco, para quando a conquista nao traz arte. Um
  // emoji vinha a cores e partia o preto e branco do cartao.
  function trofeu(){
    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'sem-arte');
    var p = document.createElementNS(NS, 'path');
    p.setAttribute('d', 'M7 4h10v4a5 5 0 0 1-10 0V4zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 13v4M8.5 20h7M10 17h4v3h-4z');
    svg.appendChild(p);
    return svg;
  }

  function desenharConquista(c){
    var el = document.createElement('div');
    el.className = 'conquista';
    el.setAttribute('role', 'status');
    el.style.setProperty('--tempo', SEGUNDOS_NO_ECRA + 'ms');

    var icone = document.createElement('div');
    icone.className = 'conquista-icone';
    if (c.icone) {
      var img = document.createElement('img');
      img.alt = '';
      // O troco pelo trofeu liga-se como ouvinte, e nao num `onerror=` no
      // HTML: ali o valor ficava em dois contextos ao mesmo tempo -- HTML por
      // fora, JavaScript por dentro -- e o browser desfaz as entidades antes
      // de o JavaScript ser lido.
      img.addEventListener('error', function aoFalhar(){
        img.removeEventListener('error', aoFalhar);
        icone.textContent = '';
        icone.appendChild(trofeu());
      });
      img.src = c.icone;
      icone.appendChild(img);
    } else {
      icone.appendChild(trofeu());
    }

    var texto = document.createElement('div');
    texto.className = 'conquista-texto';

    // A linha de cima: de quem e o aviso, e de que jogo.
    var topo = document.createElement('div');
    topo.className = 'conquista-topo';
    var marca = document.createElement('span');
    marca.className = 'conquista-etiqueta';
    marca.textContent = ETIQUETA_CONQUISTA;
    topo.appendChild(marca);
    if (c.jogo) {
      var qual = document.createElement('span');
      qual.className = 'conquista-jogo';
      qual.textContent = larguraDeTexto(c.jogo);
      qual.title = qual.textContent;
      topo.appendChild(qual);
    }
    texto.appendChild(topo);

    var nome = document.createElement('div');
    nome.className = 'conquista-nome';
    nome.textContent = larguraDeTexto(c.nome);
    nome.title = nome.textContent;
    texto.appendChild(nome);

    var rar = raridadeNoCartao(c.percentagem, c.raridade);
    if (rar) {
      var linha = document.createElement('div');
      linha.className = 'conquista-raridade';
      linha.textContent = rar;
      texto.appendChild(linha);
    }

    // O tempo que falta: uma linha que encolhe ate o cartao sair.
    var tempo = document.createElement('i');
    tempo.className = 'conquista-tempo';
    tempo.setAttribute('aria-hidden', 'true');

    // Tudo por `textContent` e `createElement`: o nome da conquista e do jogo
    // vem de ficheiros de fora (os do emulador e os do cliente Steam), e
    // nunca chega a ser lido como marcacao.
    el.appendChild(icone);
    el.appendChild(texto);
    el.appendChild(tempo);
    return el;
  }

  function sairConquista(el){
    if (el._aSair) return;
    el._aSair = true;
    el.classList.add('a-sair');
    setTimeout(function(){
      el.remove();
      conquistasNoEcra = Math.max(0, conquistasNoEcra - 1);
      ajustarJanela();
    }, 340);
  }

  function anunciar(conquistas){
    if (!caixaDasConquistas) return;
    for (var i = 0; i < (conquistas || []).length; i++) {
      var c = conquistas[i];
      if (!c || !c.chave || jaMostradas[c.chave]) continue;
      jaMostradas[c.chave] = true;

      var el = desenharConquista(c);
      caixaDasConquistas.appendChild(el);
      conquistasNoEcra++;
      ajustarJanela();
      setTimeout((function(alvo){
        return function(){ sairConquista(alvo); };
      })(el), SEGUNDOS_NO_ECRA);

      // A fanfarra. O modulo entra com os sons de interface desligados (ver
      // o `data-sons-sem-interface` no `hud_page.py`), portanto este e o
      // unico som que esta janela faz.
      if (window.LudusSons && window.LudusSons.conquista) {
        try { window.LudusSons.conquista(); } catch (e) {}
      }
    }
  }

  // SSE entrega logo; a sondagem existente recupera falhas de ligação.
  var eventosConquistas;
  function ligarConquistas(){
    eventosConquistas = new EventSource('/api/ach-watcher/events');
    eventosConquistas.addEventListener('achievement_unlocked', function(evento){
      try {
        var a = JSON.parse(evento.data);
        anunciar([{
          chave: (a.id || a.name || '?') + '@' + (a.gameId || a.game_id || '?') + '@' + Math.floor(a.unlocked_at || 0),
          nome: a.name || a.id, jogo: a.gameName || a.game_name,
          icone: a.icon, percentagem: a.percentagem, raridade: a.raridade
        }]);
      } catch (_) {}
    });
    window.addEventListener('pagehide', function(){ eventosConquistas.close(); }, {once:true});
  }

  async function ciclo(){
    var aJogar = false;
    try {
      var res = await fetch('/api/hud', { cache: 'no-store', signal: AbortSignal.timeout(4000) });
      if (!res.ok) throw new Error('HUD unavailable');
      var d = await res.json();
      aJogar = !!(d && d.aJogar);
      var r = d && d.resumo;
      // A chave dispensada so se cala a si propria: quando comecar outro
      // download ela muda, deixa de bater, e o cartao volta.
      if (r && r.chave !== dispensada) mostrar(r);
      else esconder();
      // As conquistas vem na mesma resposta e nao dependem do cartao dos
      // downloads: chegam com o HUD de downloads desligado, e chegam sem
      // download nenhum a acontecer.
      anunciar(d && d.conquistas);
      mostrarFps(d);
    } catch (e) {
      // A API cai enquanto se joga (o backend a reiniciar, por exemplo). Um
      // cartao preso no ecra a dizer numeros velhos e pior do que nenhum.
      //
      // As conquistas ja no ecra ficam: cada uma tem o seu relogio e sai
      // sozinha. Nenhuma delas diz um numero que possa envelhecer.
      esconder();
      mostrarFps({fpsEnabled: fpsLigado, fps: null});
    }
    clearTimeout(relogio);
    // Enquanto houver uma conquista no ecra pergunta-se depressa: e quando
    // podem chegar outras do mesmo capitulo.
    relogio = setTimeout(ciclo, intervaloDe(aJogar, visivel || conquistasNoEcra > 0, fpsVisivel));
  }

  document.addEventListener('DOMContentLoaded', function(){
    cartao   = document.getElementById('cartao');
    etiqueta = document.getElementById('etiqueta');
    jogo     = document.getElementById('jogo');
    barra    = document.getElementById('barra-cheia');
    det      = document.getElementById('detalhe');
    pct      = document.getElementById('percentagem');
    fechar   = document.getElementById('fechar');
    caixaDasConquistas = document.getElementById('conquistas');
    ligarConquistas();
    contadorFps = document.getElementById('fps');

    // A troca do rato. So por cima do botao, e so enquanto o rato la estiver.
    fechar.addEventListener('mouseenter', function(){ rato(true); });
    fechar.addEventListener('mouseleave', function(){ rato(false); });

    fechar.addEventListener('click', function(){
      // Guarda-se a chave DESTES downloads, e nao um "escondido: sim". Assim
      // o botao dispensa o que esta a frente sem desligar a funcionalidade --
      // e no proximo download o cartao volta sozinho.
      var actual = cartao.getAttribute('data-chave') || '';
      dispensada = actual;
      cartao.classList.add('a-sair');
      rato(false);
      setTimeout(esconder, 170);
    });

    // O rato pode sair da janela sem passar pelo mouseleave do botao (sai
    // pela borda do ecra, por exemplo). Sem isto ficava agarrado.
    document.addEventListener('mouseleave', function(){ rato(false); });

    ciclo();
  });
})();
