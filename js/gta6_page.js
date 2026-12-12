/* Ludus · a página do GTA VI na loja normal (ver gta6_page.py)
 *
 * O aviso guarda-se no mesmo sítio que o do modo TV: pedi-lo aqui ou lá é o
 * mesmo pedido, e quem o vê primeiro é quem avisa.
 */
(function () {
  'use strict';

  var QUERO = 'ludus_gta6_avisar', DITO = 'ludus_gta6_avisado';
  function t(x) { try { return window.LudusI18n ? window.LudusI18n.t(x) : x; } catch (e) { return x; } }
  function guardado(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function guardar(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) {} }
  function $(id) { return document.getElementById(id); }

  var pc = null;

  /* ── Download direto pelas fontes do Ludus ────────────────────────────
   *
   * O mesmo caminho da janela de instalar do jogo: /api/sources/custom dá
   * as fontes ligadas, /api/search-versions procura o título nelas e
   * /api/download arranca o motor escolhido. O assinador de pedidos
   * (injectado em todas as páginas) trata do token.
   */
  var JOGO = 'Grand Theft Auto VI';
  var LANÇAMENTO = '2026-11-19';
  var MAX_VERSOES = 12;
  var _aProcurar = false;
  var _motorEscolhido = null;
  var _versaoAtual = null;
  var _urlTerceiro = null;

  function postJson(path, body) {
    return fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {})
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
        return d;
      });
    });
  }

  function notaVersoes(texto) { $('g6-versoes-nota').textContent = t(texto); }

  function pintarVersoes(versoes) {
    var caixa = $('g6-versoes');
    caixa.innerHTML = '';
    caixa.hidden = !versoes.length;
    versoes.slice(0, MAX_VERSOES).forEach(function (v) {
      var linha = document.createElement('div');
      linha.className = 'g6-versao';
      var info = document.createElement('div');
      info.className = 'g6-versao-info';
      var titulo = document.createElement('div');
      titulo.className = 'g6-versao-titulo';
      titulo.textContent = v.title || JOGO;
      var meta = [v.source, v.fileSize, v.date].filter(Boolean).join(' · ');
      var metaEl = document.createElement('div');
      metaEl.className = 'g6-versao-meta';
      metaEl.textContent = meta;
      info.appendChild(titulo);
      info.appendChild(metaEl);
      var botao = document.createElement('button');
      botao.className = 'g6-botao';
      botao.type = 'button';
      botao.textContent = t('Download');
      botao.addEventListener('click', function () { descarregar(v, botao); });
      linha.appendChild(info);
      linha.appendChild(botao);
      caixa.appendChild(linha);
    });
  }

  function procurarFontes(tentativa) {
    if (_aProcurar) return;
    _aProcurar = true;
    var botao = $('g6-procurar');
    botao.disabled = true;
    notaVersoes(t('Searching Ludus sources…'));
    $('g6-versoes').hidden = true;
    fetch('/api/sources/custom').then(function (r) { return r.json(); }).then(function (fontes) {
      var ids = (Array.isArray(fontes) ? fontes : []).filter(function (s) { return s.active; }).map(function (s) { return s.id; });
      if (!ids.length) throw new Error('NO_SOURCES');
      return postJson('/api/search-versions', {
        gameName: JOGO,
        releaseDate: LANÇAMENTO,
        activeSources: ids
      });
    }).then(function (d) {
      var versoes = (d && d.versions) || [];
      // Uma fonte ainda a carregar volta a responder vazia; uma segunda
      // tentativa daqui a pouco apanha o que entretanto chegou.
      if (!versoes.length && d && Array.isArray(d.loading) && d.loading.length && (tentativa || 0) < 2) {
        notaVersoes(t('Some sources are still loading…'));
        setTimeout(function () { _aProcurar = false; procurarFontes((tentativa || 0) + 1); }, 3000);
        return;
      }
      pintarVersoes(versoes);
      notaVersoes(versoes.length
        ? t('Found ') + versoes.length + t(' result(s) in the Ludus sources.')
        : t('No downloads found in the Ludus sources yet.'));
    }).catch(function (e) {
      notaVersoes(e && e.message === 'NO_SOURCES'
        ? t('No active sources. Add some in the Sources page first.')
        : t('Could not search the sources. Try again in a moment.'));
    }).finally(function () {
      _aProcurar = false;
      botao.disabled = false;
    });
  }

  function descarregar(v, botao) {
    var magnet = v.magnet || '';
    if (!magnet) return;
    _versaoAtual = v;
    mostrarMotores(magnet, v.title || JOGO);
  }

  /* ── Modal de seleção de motores ────────────────────────────────────── */
  function mostrarMotores(magnet, titulo) {
    var modal = $('g6-modal-motores');
    var lista = $('g6-motores-lista');
    var sub = $('g6-modal-motores-sub');
    var pasta = $('g6-modal-pasta');
    _motorEscolhido = null;
    pasta.value = '';
    modal.hidden = false;
    modal.setAttribute('aria-hidden', 'false');
    sub.textContent = titulo;
    lista.innerHTML = '<p style="padding:20px;text-align:center;color:rgba(255,255,255,.6);">' + t('Loading engines…') + '</p>';

    fetch('/api/download/engines?uri=' + encodeURIComponent(magnet)).then(function (r) { return r.json(); }).then(function (d) {
      var motores = ((d && d.engines) || []).filter(function (m) { return m.oferecer !== false; });
      lista.innerHTML = '';
      if (!motores.length) {
        lista.innerHTML = '<p style="padding:20px;text-align:center;color:rgba(255,255,255,.6);">' + t('No engines available.') + '</p>';
        return;
      }
      motores.forEach(function (m) {
        var item = document.createElement('div');
        item.className = 'g6-motor' + (m.available === false ? ' disabled' : '');
        if (m.available !== false) {
          item.addEventListener('click', function () {
            document.querySelectorAll('.g6-motor').forEach(function (el) { el.classList.remove('selected'); });
            item.classList.add('selected');
            _motorEscolhido = m.id;
          });
        }
        var header = document.createElement('div');
        header.className = 'g6-motor-header';
        var nome = document.createElement('span');
        nome.className = 'g6-motor-nome';
        nome.textContent = m.name;
        var dispo = document.createElement('span');
        dispo.className = 'g6-motor-dispo';
        dispo.textContent = m.available === false ? t('not available') : t('available');
        header.appendChild(nome);
        header.appendChild(dispo);
        var tagline = document.createElement('div');
        tagline.className = 'g6-motor-tagline';
        tagline.textContent = m.tagline || '';
        var quando = document.createElement('div');
        quando.className = 'g6-motor-quando';
        quando.textContent = m.quando || '';
        item.appendChild(header);
        item.appendChild(tagline);
        item.appendChild(quando);
        if (m.recommendationReason) {
          var rec = document.createElement('div');
          rec.className = 'g6-motor-recomendado';
          rec.textContent = '★ ' + m.recommendationReason;
          item.appendChild(rec);
        }
        if (m.reason) {
          var motivo = document.createElement('div');
          motivo.className = 'g6-motor-quando';
          motivo.style.color = '#ff6b6b';
          motivo.textContent = m.reason;
          item.appendChild(motivo);
        }
        lista.appendChild(item);
        if (m.recommended && m.available !== false) {
          _motorEscolhido = m.id;
          item.classList.add('selected');
        }
      });
    }).catch(function () {
      lista.innerHTML = '<p style="padding:20px;text-align:center;color:#ff6b6b;">' + t('Could not load engines.') + '</p>';
    });
  }

  function fecharMotores() {
    var modal = $('g6-modal-motores');
    modal.hidden = true;
    modal.setAttribute('aria-hidden', 'true');
    _motorEscolhido = null;
    _versaoAtual = null;
  }

  function iniciarTransferencia() {
    if (!_motorEscolhido || !_versaoAtual) return;
    var magnet = _versaoAtual.magnet || '';
    var pasta = $('g6-modal-pasta').value || '';
    $('g6-modal-iniciar').disabled = true;
    $('g6-modal-iniciar').textContent = t('Starting…');
    postJson('/api/download', {
      magnet: magnet,
      gameName: _versaoAtual.title || JOGO,
      source: _versaoAtual.sourceId || _versaoAtual.source || '',
      method: _motorEscolhido,
      downloadDir: pasta
    }).then(function (d) {
      if (d && d.ok === false) throw new Error(d.error || 'error');
      fecharMotores();
      notaVersoes(t('Download started. Follow it in the Downloads page.'));
    }).catch(function (e) {
      $('g6-modal-iniciar').disabled = false;
      $('g6-modal-iniciar').textContent = t('Start transfer');
      alert(e && e.message ? e.message : t('Could not start the download.'));
    });
  }

  /* ── Modal de confirmação de terceiros ───────────────────────────────── */
  function mostrarModalTerceiros(url) {
    _urlTerceiro = url;
    var modal = $('g6-modal-terceiros');
    modal.hidden = false;
    modal.setAttribute('aria-hidden', 'false');
  }

  function fecharModalTerceiros() {
    var modal = $('g6-modal-terceiros');
    modal.hidden = true;
    modal.setAttribute('aria-hidden', 'true');
    _urlTerceiro = null;
  }

  function abrirSiteTerceiro() {
    if (_urlTerceiro) {
      window.open(_urlTerceiro, '_blank', 'noopener,noreferrer');
    }
    fecharModalTerceiros();
  }

  function baixarPeloLudus() {
    fecharModalTerceiros();
    procurarFontes(0);
  }

  function pintar() {
    var sim = guardado(QUERO) === '1', aviso = $('g6-aviso');
    aviso.hidden = !!pc;
    aviso.textContent = t(sim ? 'You will be notified' : 'Notify me when it comes to PC');
    aviso.setAttribute('aria-pressed', String(sim));
    aviso.classList.toggle('principal', !sim);
    $('g6-steam').hidden = !pc;
    $('g6-pc').textContent = t(pc ? 'On Steam' : 'No date announced');
    $('g6-estado').textContent = pc ? t('Now on Steam') : 'PS5 · Xbox Series X|S';
  }

  function nota(texto) { $('g6-nota').textContent = t(texto); }

  document.addEventListener('DOMContentLoaded', function () {
    var locale = (window.LudusI18n && window.LudusI18n.locale) || 'en-GB';
    $('g6-data').textContent = new Date(2026, 10, 19).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });

    $('g6-aviso').addEventListener('click', function () {
      var sim = guardado(QUERO) !== '1';
      guardar(QUERO, sim ? '1' : '');
      if (sim) guardar(DITO, '');
      nota(sim ? 'Done. Ludus will tell you when it comes to PC.' : 'You will not be notified.');
      pintar();
    });
    $('g6-procurar').addEventListener('click', function () { procurarFontes(0); });

    // Botões de terceiros - abrem modal de confirmação
    document.querySelectorAll('[data-site]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var url = this.getAttribute('data-url');
        if (url) mostrarModalTerceiros(url);
      });
    });

    // Modal de terceiros
    $('g6-modal-ludus').addEventListener('click', baixarPeloLudus);
    $('g6-modal-site').addEventListener('click', abrirSiteTerceiro);
    $('g6-modal-cancelar').addEventListener('click', fecharModalTerceiros);

    // Modal de motores
    $('g6-modal-iniciar').addEventListener('click', iniciarTransferencia);
    $('g6-modal-fechar').addEventListener('click', fecharMotores);
    $('g6-modal-pasta-btn').addEventListener('click', function () {
      // Placeholder para seleção de pasta - pode ser implementado depois
      alert('Folder selection not implemented yet. Type the path manually.');
    });

    // Fechar modais ao clicar no backdrop
    $('g6-modal-terceiros').querySelector('.g6-modal-backdrop').addEventListener('click', fecharModalTerceiros);
    $('g6-modal-motores').querySelector('.g6-modal-backdrop').addEventListener('click', fecharMotores);

    $('g6-steam').addEventListener('click', async function () {
      try {
        var r = await fetch('/api/steam/open', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ what: 'store', appid: pc }) });
        var d = await r.json().catch(function () { return {}; });
        if (!d.ok) nota(d.error || 'Could not open Steam.');
      } catch (e) { nota('Could not open Steam.'); }
    });
    pintar();

    fetch('/api/gta6').then(function (r) { return r.ok ? r.json() : {}; }).then(function (d) {
      if (!d || !d.pc) return;
      pc = d.pc;
      if (guardado(QUERO) === '1' && !guardado(DITO)) { guardar(DITO, '1'); guardar(QUERO, ''); nota('Grand Theft Auto VI is now on Steam.'); }
      pintar();
    }).catch(function () {});
  });
})();
