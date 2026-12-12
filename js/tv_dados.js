/* Ludus · os dados do modo TV
 *
 * Tudo o que vem do servidor passa por aqui e sai com a mesma forma, para os
 * ecrãs não terem de saber se um jogo é do PC, de uma consola ou da loja:
 *
 *   { tipo: 'pc' | 'consola' | 'loja', chave, nome, appid, jogo }
 */
(function () {
  'use strict';
  if (window.LudusTV) return;

  var TV = window.LudusTV = { jogos: [], consolas: [], descargas: [], trofeus: {}, trofeusLidos: false, catalogo: [] };

  TV.t = function (texto) {
    try { return window.LudusI18n ? window.LudusI18n.t(texto) : texto; } catch (e) { return texto; }
  };
  TV.locale = function () { return (window.LudusI18n && window.LudusI18n.locale) || 'en-GB'; };

  TV.pedir = async function (url, corpo) {
    var opcoes;
    if (corpo !== undefined) {
      opcoes = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) };
    }
    var r = await fetch(url, opcoes);
    var d = await r.json().catch(function () { return {}; });
    if (Array.isArray(d)) return d;
    d.__ok = r.ok;
    return d;
  };

  // Sem acentos, marcas nem espaços: o teclado do ecrã só tem letras e números.
  TV.simples = function (texto) {
    return String(texto).normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  };
  TV.porNome = function (a, b) {
    return a.nome.localeCompare(b.nome, undefined, { sensitivity: 'base', numeric: true });
  };

  // ── Biblioteca e consolas ───────────────────────────────────────────────

  TV.lerBiblioteca = async function () {
    var d = await TV.pedir('/api/biblioteca/games');
    if (!d.__ok || !Array.isArray(d.games)) throw new Error('biblioteca');
    TV.jogos = d.games.filter(function (g) { return !g.hidden; }).map(function (g) {
      return { tipo: 'pc', chave: 'pc:' + g.id, nome: String(g.name || ''), appid: String(g.steamId || g.id || ''), jogo: g };
    });
  };

  var capasDeConsola = {};
  TV.lerConsolas = async function () {
    var d = await TV.pedir('/api/emulador/jogos');
    if (!d.ok) return;
    TV.consolas = (d.games || []).map(function (g) {
      return { tipo: 'consola', chave: 'consola:' + g.id, nome: String(g.name || ''), appid: '', jogo: g };
    }).sort(TV.porNome);
    var pedidas = TV.consolas.slice(0, 200).map(function (i) { return { name: i.nome, platform: i.jogo.system }; });
    if (!pedidas.length) return;
    var r = await TV.pedir('/api/gamebase/artwork-batch', { items: pedidas }).catch(function () { return {}; });
    Object.keys(r.art || {}).forEach(function (k) { capasDeConsola[k] = r.art[k] || ''; });
  };

  TV.recentes = function () {
    return TV.jogos.filter(function (i) { return i.jogo.playing || i.jogo.last_played || i.jogo.installed; })
      .sort(function (a, b) {
        return (b.jogo.playing ? 1 : 0) - (a.jogo.playing ? 1 : 0)
          || (b.jogo.last_played || 0) - (a.jogo.last_played || 0) || TV.porNome(a, b);
      });
  };
  TV.porAppid = function (appid) {
    return TV.jogos.filter(function (i) { return i.appid === String(appid); })[0] || null;
  };

  // ── A loja ──────────────────────────────────────────────────────────────

  var leituraDoCatalogo = null;
  TV.lerCatalogo = function () {
    if (!leituraDoCatalogo) {
      leituraDoCatalogo = TV.pedir('/api/games').then(function (d) {
        if (!Array.isArray(d)) throw new Error('catálogo');
        TV.catalogo = d.filter(function (g) { return g && g.name && g.id; }).map(function (g) {
          return { tipo: 'loja', chave: 'loja:' + g.id, nome: String(g.name), appid: String(g.id), jogo: g };
        });
      });
      leituraDoCatalogo.catch(function () { leituraDoCatalogo = null; });
    }
    return leituraDoCatalogo;
  };

  // O ecrã é o da sala: as prateleiras que ninguém escolheu ver não mostram
  // jogos marcados com nudez. Na pesquisa aparecem, que aí foi pedido.
  var daSala = TV.daSala = function (i) {
    return !(i.jogo.genres || []).some(function (g) { return /nudity|sexual/i.test(g); });
  };
  TV.prateleiras = function () {
    var fonte = TV.catalogo.slice(0, 5000).filter(daSala);
    var saem = [{ nome: 'Highlights', itens: fonte.slice(0, 8) }], vistos = {};
    saem[0].itens.forEach(function (i) { vistos[i.chave] = true; });
    ['Action', 'Adventure', 'RPG', 'Racing', 'Sports', 'Simulation', 'Strategy', 'Indie'].forEach(function (genero) {
      var itens = fonte.filter(function (i) { return !vistos[i.chave] && (i.jogo.genres || []).indexOf(genero) >= 0; }).slice(0, 18);
      itens.forEach(function (i) { vistos[i.chave] = true; });
      if (itens.length) saem.push({ nome: genero === 'Sports' ? 'Sports games' : genero, itens: itens });
    });
    return saem;
  };

  var apresentacoes = {};
  TV.apresentacao = function (i) {
    if (!/^\d+$/.test(i.appid)) return Promise.resolve({});
    if (!apresentacoes[i.appid]) {
      apresentacoes[i.appid] = TV.pedir('/api/game/' + i.appid + '/preview').catch(function () {
        delete apresentacoes[i.appid];
        return {};
      });
    }
    return apresentacoes[i.appid];
  };

  TV.procurar = function (texto) {
    var q = TV.simples(texto);
    if (!q) return [];
    var meus = {};
    function achar(lista, limite) {
      var comeca = [], contem = [];
      for (var p = 0; p < lista.length && comeca.length < limite; p++) {
        var i = lista[p];
        if (i.__s === undefined) i.__s = TV.simples(i.nome);
        var onde = i.__s.indexOf(q);
        if (onde < 0 || (i.tipo === 'loja' && meus[i.appid])) continue;
        (onde === 0 ? comeca : contem).push(i);
      }
      return comeca.concat(contem).slice(0, limite);
    }
    var daCasa = achar(TV.jogos.concat(TV.consolas), 24);
    TV.jogos.forEach(function (i) { meus[i.appid] = true; });
    return daCasa.concat(achar(TV.catalogo, 40 - Math.min(24, daCasa.length)));
  };

  // ── Conquistas ──────────────────────────────────────────────────────────
  // Os degraus são os do conquistas_raridade.py, juntos em três: à distância a
  // que isto se lê, cinco cores diferentes não se distinguem.

  TV.raridade = function (a) {
    if (a.raridade === 'legendary') return 'lendaria';
    return a.raridade === 'rare' || a.raridade === 'very rare' ? 'rara' : 'comum';
  };

  // Um zero diz «nenhum troféu»; um traço (—) diz «não sei».
  TV.numeroDeTrofeus = function (n) { return TV.trofeusLidos ? TV.numero(n) : '—'; };

  TV.lerTrofeus = async function () {
    var d = await TV.pedir('/api/ach-watcher/all-games').catch(function () { return {}; });
    // Sem resposta os números passam a traço (—), e não a zero.
    TV.trofeusLidos = !!d.__ok;
    if (!d.__ok) throw new Error('troféus');
    var novos = {};
    (d.games || []).forEach(function (g) {
      if (!(g.total > 0)) return;
      var conta = { lendaria: 0, rara: 0, comum: 0 };
      (g.achievements || []).forEach(function (a) { if (a.achieved) conta[TV.raridade(a)]++; });
      novos[String(g.steamId)] = {
        appid: String(g.steamId), nome: g.name, feitos: g.unlocked, total: g.total,
        parte: Math.round(g.unlocked / g.total * 100), ultimo: g.lastUnlock || 0, conta: conta, lista: g.achievements || []
      };
    });
    TV.trofeus = novos;
  };

  // ── Transferências ──────────────────────────────────────────────────────

  // As do Ludus e as do Steam na mesma lista. As do Steam vêm com `via: 'steam'`,
  // e nelas só o Steam mexe.
  var emVoo = null, ritmos = {};
  TV.discos = [];
  TV.lerDescargas = function () {
    if (!emVoo) {
      emVoo = Promise.all([TV.pedir('/api/downloads'), TV.pedir('/api/tv/transferencias').catch(function () { return {}; })]).then(function (r) {
        if (!r[0].__ok) return;
        var doSteam = r[1].__ok ? r[1].downloads || [] : TV.descargas.filter(function (d) { return d.via === 'steam'; });
        if (r[1].__ok) { TV.discos = r[1].disks || []; TV.temSteam = !!r[1].steam; }
        TV.descargas = (r[0].downloads || []).concat(doSteam);
        var novos = {};
        TV.descargas.forEach(function (d) {
          var linha = ritmos[d.id] || [];
          linha.push(D.aCorrer(d) ? Number(d.speedBps) || 0 : 0);
          novos[d.id] = linha.slice(-60);
        });
        ritmos = novos;
      }).finally(function () { emVoo = null; });
    }
    return emVoo;
  };
  // A velocidade das últimas leituras, para o gráfico.
  TV.ritmoDe = function (d) { return ritmos[d.id] || []; };

  function fase(d) { return String(d.status || '').toLowerCase(); }
  // Antes dos metadados do torrent a percentagem é a deles e não a do jogo.
  function aPreparar(d) { return /^(a-medir-o-enxame|metadata|connecting)$/.test(d.torrentPhase || ''); }
  var D = TV.descarga = {
    aCorrer: function (d) { return /^(starting|downloading|metadata|connecting|extracting|queued|resolving)$/.test(fase(d)); },
    acabada: function (d) { return /^(downloaded|completed|done)$/.test(fase(d)); },
    parou: function (d) { return /^(error|cancelled)$/.test(fase(d)); },
    emPausa: function (d) { return fase(d) === 'paused'; },
    doSteam: function (d) { return d.via === 'steam'; },
    // As que andam primeiro, depois as paradas, as prontas e as que falharam.
    ordem: function (d) { return D.aCorrer(d) ? 0 : D.emPausa(d) ? 1 : D.acabada(d) ? 2 : 3; },
    parte: function (d) {
      if (D.acabada(d)) return 100;
      if (fase(d) === 'extracting' && typeof d.extractProgress === 'number') return Math.max(0, Math.min(100, d.extractProgress));
      return aPreparar(d) ? 0 : Math.max(0, Math.min(100, Number(d.percent) || 0));
    },
    texto: function (d) {
      return D.estado(d) + (fase(d) === 'downloading' && !aPreparar(d) ? [''].concat([d.speed, d.eta].filter(Boolean)).join(' · ') : '');
    },
    estado: function (d) {
      if (D.acabada(d)) return TV.t('Downloaded');
      var nomes = { error: 'Failed', cancelled: 'Cancelled', paused: 'Paused', queued: 'Queued', extracting: 'Extracting' };
      if (nomes[fase(d)]) return TV.t(nomes[fase(d)]);
      if (aPreparar(d) || fase(d) !== 'downloading') return TV.t('Preparing');
      return TV.t(d.update ? 'Updating' : 'Downloading');
    }
  };

  // ── Imagens ─────────────────────────────────────────────────────────────

  /* As capas do GameBase. Muitas já vêm no jogo; as outras pedem-se aos
   * lotes, como faz a loja /gamebase: uma caixa de cada vez eram dezenas de
   * pedidos, e cada um pode ir a cinco sítios. */
  var capasRetro = {}, filaRetro = [], esperaRetro = null;
  function capaRetro(i) {
    var g = i.jogo, plat = String(g.platform || ''), chave = (i.nome + '|' + plat).toLowerCase();
    if (g.cover && /^https?:\/\//.test(g.cover)) return Promise.resolve(g.cover);
    if (chave in capasRetro) return capasRetro[chave] ? Promise.resolve(capasRetro[chave]) : Promise.reject(new Error('sem capa'));
    return new Promise(function (ok, falha) {
      filaRetro.push({ chave: chave, name: i.nome, platform: plat, ok: ok, falha: falha });
      if (!esperaRetro) esperaRetro = setTimeout(despacharRetro, 120);
    });
  }
  function despacharRetro() {
    esperaRetro = null;
    var lote = filaRetro.splice(0, 40);
    if (!lote.length) return;
    TV.pedir('/api/gamebase/artwork-batch', { items: lote.map(function (p) { return { name: p.name, platform: p.platform }; }) })
      .catch(function () { return {}; })
      .then(function (r) {
        var art = r.art || {};
        lote.forEach(function (p) {
          // Só se guarda o que o servidor respondeu: o que ficou pendente
          // pede-se outra vez da próxima.
          if (p.chave in art) capasRetro[p.chave] = art[p.chave] || '';
          if (art[p.chave]) p.ok(art[p.chave]); else p.falha(new Error('sem capa'));
        });
        if (filaRetro.length) esperaRetro = setTimeout(despacharRetro, 60);
      });
  }

  TV.arte = function (i, forma, aindaInteressa) {
    // Um jogo de fora do catálogo traz a arte consigo (o GTA VI).
    if (i.arte) return i.arte[forma] ? Promise.resolve(i.arte[forma]) : Promise.reject(new Error('sem arte'));
    if (i.tipo === 'retro') return capaRetro(i);
    if (i.tipo === 'consola') {
      var url = capasDeConsola[(i.nome + '|' + i.jogo.system).toLowerCase()];
      return url ? Promise.resolve(url) : Promise.reject(new Error('sem capa'));
    }
    if (!i.appid) return Promise.reject(new Error('sem id'));
    return window.LudusImg.resolve(i.appid, {
      shape: forma, name: i.nome, isCurrent: aindaInteressa,
      first: (forma === 'portrait' ? i.jogo && i.jogo.cover : forma === 'hero' ? i.jogo && i.jogo.hero : '') || undefined
    }).then(function (r) { return r.url; });
  };

  // ── Texto ───────────────────────────────────────────────────────────────

  TV.haQuanto = function (segundos) {
    var passou = Date.now() / 1000 - Number(segundos);
    var escala = [[31536000, 'year'], [2592000, 'month'], [604800, 'week'], [86400, 'day'], [3600, 'hour'], [60, 'minute']];
    var formato = new Intl.RelativeTimeFormat(TV.locale(), { numeric: 'auto' });
    for (var k = 0; k < escala.length; k++) {
      if (passou >= escala[k][0]) return formato.format(-Math.floor(passou / escala[k][0]), escala[k][1]);
    }
    return formato.format(0, 'minute');
  };
  TV.tamanho = function (bytes) {
    var n = Number(bytes) || 0, p = 0, nomes = ['B', 'KB', 'MB', 'GB', 'TB'];
    while (n >= 1000 && p < 4) { n /= 1024; p++; }
    return new Intl.NumberFormat(TV.locale(), { maximumFractionDigits: p > 2 && n < 100 ? 1 : 0 }).format(n) + ' ' + nomes[p];
  };
  TV.numero = function (n) { return new Intl.NumberFormat(TV.locale(), { maximumFractionDigits: 1 }).format(n); };
  TV.hora = function () { return new Date().toLocaleTimeString(TV.locale(), { hour: '2-digit', minute: '2-digit' }); };

  // ── Preferências deste ecrã ─────────────────────────────────────────────

  var CHAVE = 'ludus_tv_preferencias';
  // `descanso` em minutos: 0.5 é meio minuto.
  TV.preferencias = { vibrar: true, descanso: 0.5, preparar: true };
  try { Object.assign(TV.preferencias, JSON.parse(localStorage.getItem(CHAVE) || '{}')); } catch (e) {}
  // Os 3 minutos eram a omissão antiga e ficaram gravados com as outras
  // preferências. Passam uma vez a 30 segundos; o que se escolher depois fica.
  if (!TV.preferencias.descansoRevisto) {
    if (TV.preferencias.descanso === 3) TV.preferencias.descanso = 0.5;
    TV.preferencias.descansoRevisto = true;
  }
  TV.preferir = function (nome, valor) {
    TV.preferencias[nome] = valor;
    try { localStorage.setItem(CHAVE, JSON.stringify(TV.preferencias)); } catch (e) {}
  };

  TV.perfil = function () {
    var p = null;
    try { p = JSON.parse(localStorage.getItem('sl_active_profile') || 'null'); } catch (e) {}
    var avatar = p && String(p.avatar_url || '');
    return { nome: (p && p.username) || '', avatar: /^(https?:\/\/|\/|data:image\/)/.test(avatar || '') ? avatar : '' };
  };
})();
