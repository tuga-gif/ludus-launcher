/* Ludus · o GTA VI no modo TV
 *
 * Um jogo que não está no Steam nem no catálogo, e por isso não tem a página
 * dos outros. Saiu nas consolas; no PC a Rockstar não deu data. A página diz
 * isso, mostra os trailers oficiais (o leitor do YouTube sem cookies) e deixa
 * pedir um aviso: o Ludus pergunta ao Steam e avisa no dia em que aparecer.
 * Nesse dia o primeiro caminho passa a ser instalar pelo Steam.
 */
(function () {
  'use strict';

  var TV = window.LudusTV, UI = TV.ui, Foco = window.LudusFoco, t = TV.t;
  var no = UI.no, botao = UI.botao, grupo = UI.grupo, semTraduzir = UI.semTraduzir, desenho = UI.desenho;

  // Os dois do canal da Rockstar Games.
  var TRAILERS = [['VQRLujxTm3c', 'Trailer 2'], ['QdBZY2fkU-0', 'Trailer 1']];
  // Arte oficial da Rockstar (rockstargames.com/VI/media), guardada no Ludus.
  var ARTE = '/img/gta6_destaque.jpg';
  var SITE = 'https://www.rockstargames.com/VI';
  var NAS_CONSOLAS = new Date(2026, 10, 19);
  var ITEM = { tipo: 'especial', chave: 'especial:gta6', nome: 'Grand Theft Auto VI', appid: '', jogo: {}, arte: { hero: ARTE, landscape: ARTE, portrait: ARTE } };

  var QUERO = 'ludus_gta6_avisar', DITO = 'ludus_gta6_avisado';
  function guardado(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function guardar(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) {} }
  function querAviso() { return guardado(QUERO) === '1'; }

  var pergunta = null;
  function noPC() {
    if (!pergunta) {
      pergunta = TV.pedir('/api/gta6').then(function (d) {
        if (!d.__ok) throw new Error('gta6');
        return d;
      }).catch(function () { pergunta = null; return { pc: null, checked: false }; });
    }
    return pergunta;
  }

  // ── A página ────────────────────────────────────────────────────────────

  UI.ECRAS.gta6 = {
    nome: 'Grand Theft Auto VI',
    montar: function (el, ecra) {
      ecra.estado = semTraduzir(no('p', 'tv-estado'));
      ecra.factos = no('div', 'tv-factos');
      ecra.caminhos = grupo('linha', 'tv-caminhos', [], true);
      var titulo = semTraduzir(no('div', 'tv-gta6-titulo', [no('small', '', 'Grand Theft Auto'), no('strong', '', 'VI')]));
      titulo.setAttribute('role', 'heading');
      titulo.setAttribute('aria-label', ITEM.nome);
      el.append(UI.cabecalho('gta6'), no('div', 'tv-centro-do-jogo tv-obter tv-gta6', [titulo, ecra.estado, ecra.factos,
        no('p', 'tv-descricao', t('Rockstar Games takes the series back to Vice City, in the sunny state of Leonida, with Lucia and Jason at the centre of the story.')),
        ecra.caminhos]));
      UI.fundo(ITEM);
      encher(ecra, {});
      noPC().then(function (d) { if (el.isConnected) encher(ecra, d); });
    },
    voltou: function (ecra) { UI.fundo(ITEM); encher(ecra, ecra.sabido || {}); }
  };

  function encher(ecra, d) {
    ecra.sabido = d;
    var pc = d.pc, data = NAS_CONSOLAS.toLocaleDateString(TV.locale(), { day: 'numeric', month: 'long', year: 'numeric' });
    ecra.estado.textContent = pc ? t('Now on Steam') : 'PS5 · Xbox Series X|S';
    ecra.estado.className = 'tv-estado' + (pc ? ' pronto' : '');
    ecra.factos.replaceChildren.apply(ecra.factos, [['Studio', 'Rockstar Games'], ['On consoles since', data],
      ['On PC', pc ? t('On Steam') : t('No date announced')]].map(function (f) {
      return no('div', '', [no('small', '', t(f[0])), semTraduzir(no('b', '', f[1]))]);
    }));

    var saem = [];
    var caminho = function (chave, icone, titulo, texto, fazer, principal) {
      var b = botao('tv-caminho' + (principal ? ' principal' : ''), [desenho(icone), no('strong', '', t(titulo)), no('span', '', t(texto))], fazer);
      b.dataset.chave = chave;
      if (!saem.length) b.dataset.focoInicial = '';
      saem.push(b);
    };
    if (pc) caminho('instalar', 'transferir', 'Install with Steam', 'It is on Steam now. Buy it or install it from there.', function () { UI.abrir('obter', { appid: pc, nome: ITEM.nome }); }, true);
    caminho('trailer', 'jogar', 'Watch the trailer', 'Trailer 2, from Rockstar Games.', function () { verTrailer(TRAILERS[0]); }, !pc);
    caminho('primeiro', 'jogar', 'First trailer', 'Where it all started, in December 2023.', function () { verTrailer(TRAILERS[1]); });
    if (!pc) {
      var sim = querAviso();
      caminho('aviso', sim ? 'certo' : 'sino', sim ? 'You will be notified' : 'Notify me when it comes to PC',
        sim ? 'Ludus tells you the day it shows up on Steam. Press again to stop.' : 'Ludus checks the Steam store and tells you the day it shows up.',
        function () { pedirAviso(ecra); });
    }
    caminho('site', 'sair', 'Rockstar Games site', 'Opens in your browser, outside TV mode.', function () { window.open(SITE, '_blank', 'noopener'); });
    UI.trocar(ecra.caminhos, saem);
  }

  function pedirAviso(ecra) {
    var sim = !querAviso();
    guardar(QUERO, sim ? '1' : '');
    if (sim) guardar(DITO, '');
    UI.avisar(sim ? 'Done. Ludus will tell you when it comes to PC.' : 'You will not be notified.');
    encher(ecra, ecra.sabido || {});
  }

  // ── O destaque no início da loja ────────────────────────────────────────

  function destaque() {
    var img = no('img');
    img.alt = '';
    img.src = ARTE;
    var b = botao('tv-gta6-destaque', [img, no('span', 'meio', [
      semTraduzir(no('span', 'tv-gta6-titulo', [no('small', '', 'Grand Theft Auto'), no('strong', '', 'VI')])),
      no('span', 'tv-gta6-linha', t('Out on PS5 and Xbox Series X|S. Not on PC yet.')),
      no('span', 'tv-pilula', [desenho('jogar'), no('span', '', t('See the page'))])
    ])], function () { UI.abrir('gta6'); });
    b.setAttribute('aria-label', ITEM.nome);
    b.dataset.chave = ITEM.chave;
    b.__item = ITEM;
    var fila = grupo('linha', 'tv-linha-de-jogos tv-gta6-fila', [b], true);
    var bloco = no('section', 'tv-bloco', [fila]);
    bloco.dataset.bloco = '';
    return bloco;
  }

  // ── O trailer ───────────────────────────────────────────────────────────
  // O leitor é uma página do YouTube: fala-se com ele por mensagens, e o
  // comando continua a ser lido por esta página.

  var filme = null;

  function verTrailer(tr) {
    var f = no('iframe');
    f.src = 'https://www.youtube-nocookie.com/embed/' + tr[0] + '?autoplay=1&rel=0&playsinline=1&enablejsapi=1&origin=' + encodeURIComponent(location.origin);
    f.allow = 'autoplay; encrypted-media; picture-in-picture';
    // O Ludus não manda o endereço de onde vem; o YouTube recusa tocar sem ele.
    f.referrerPolicy = 'strict-origin-when-cross-origin';
    f.title = ITEM.nome + ' · ' + tr[1];
    f.tabIndex = -1;
    var el = no('section', '', [f]);
    el.id = 'tv-youtube';
    el.setAttribute('aria-label', t('Trailer'));
    filme = { el: el, f: f, parado: false, antes: document.activeElement };
    document.body.append(el);
    document.body.classList.add('a-ver-trailer');
    if (TV.musica) TV.musica.calar(true);
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    UI.desenharDicas();
  }

  function mandar(func, args) {
    if (filme && filme.f.contentWindow) filme.f.contentWindow.postMessage(JSON.stringify({ event: 'command', func: func, args: args || [] }), 'https://www.youtube-nocookie.com');
  }

  function fecharTrailer() {
    var c = filme;
    if (!c) return;
    filme = null;
    c.el.remove();
    document.body.classList.remove('a-ver-trailer');
    if (TV.musica) TV.musica.calar(false);
    UI.devolverFoco(c.antes);
  }

  // Ao clicar dentro do leitor o foco vai para lá; o comando tem de continuar a ser ouvido.
  window.addEventListener('blur', function () {
    setTimeout(function () { if (filme && document.activeElement === filme.f) filme.f.blur(); }, 0);
  });

  UI.camada('youtube', {
    aberta: function () { return !!filme; },
    accao: function (nome) {
      if (nome === 'voltar') { UI.som('voltar'); fecharTrailer(); }
      else if (nome === 'confirmar') { filme.parado = !filme.parado; mandar(filme.parado ? 'pauseVideo' : 'playVideo'); }
    },
    dicas: [['confirmar', 'Pause'], ['voltar', 'Back']]
  });

  // ── O aviso ─────────────────────────────────────────────────────────────
  // Uma vez só: quem pediu fica a saber ao abrir o modo TV, e o pedido acaba.

  function verAviso() {
    if (!querAviso() || guardado(DITO)) return;
    noPC().then(function (d) {
      if (!d.pc || !querAviso()) return;
      guardar(DITO, '1');
      guardar(QUERO, '');
      UI.som('sucesso');
      UI.avisar('Grand Theft Auto VI is now on Steam.');
    });
  }
  setTimeout(verAviso, 6000);

  TV.gta6 = { item: ITEM, destaque: destaque };
})();
