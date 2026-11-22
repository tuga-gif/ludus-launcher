/* Ludus · pesquisa com vista de resultados (Loja e GameBase)
 *
 * Enquanto a caixa de pesquisa tem texto, a página troca o que mostra por uma
 * lista de resultados à maneira da loja da Steam: uma linha por jogo, com a
 * imagem, o nome e as categorias, e ao lado os filtros com quantos jogos há
 * em cada um. Sem texto, a página volta a ser o que era.
 *
 * A tecla Esc (sem botão no ecrã, de propósito) sai da pesquisa e devolve a
 * página tal como estava, no mesmo sítio do scroll. Apagar o texto da caixa
 * faz o mesmo. Ao abrir um jogo a partir dos resultados, a
 * pesquisa fica guardada na sessão: ao voltar do jogo a página reabre nos
 * mesmos resultados, e o Esc a seguir devolve a página de antes da pesquisa.
 *
 * Cada página dá só o que é dela: onde procurar, como desenhar a imagem e o
 * que acontece ao abrir um jogo. Tudo o resto vive aqui.
 */
(function () {
  'use strict';
  if (window.PesquisaSteam) return;

  var POR_PAGINA = 40;
  var OPCOES_A_VISTA = 12;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* Relevância de um nome para o texto pesquisado: menor é melhor.
   * Nome igual, depois a começar pelo texto, depois uma palavra a começar
   * pelo texto, e por fim o texto em qualquer sítio. */
  function relevancia(nome, q) {
    var n = String(nome || '').toLowerCase();
    q = String(q || '').toLowerCase().trim();
    if (!q) return 3;
    if (n === q) return 0;
    if (n.indexOf(q) === 0) return 1;
    if ((' ' + n.replace(/[^a-z0-9]+/g, ' ')).indexOf(' ' + q.split(/\s+/)[0]) >= 0) return 2;
    return 3;
  }

  function porRelevancia(lista, q, nomeDe) {
    return lista.map(function (item, i) {
      var nome = nomeDe(item);
      return { item: item, r: relevancia(nome, q), len: nome.length, nome: nome.toLowerCase(), i: i };
    }).sort(function (a, b) {
      return a.r - b.r || a.len - b.len || (a.nome < b.nome ? -1 : a.nome > b.nome ? 1 : 0) || a.i - b.i;
    }).map(function (x) { return x.item; });
  }

  function criar(op) {
    var pagina = op.pagina;
    var input = op.input;
    if (!pagina || !input) return null;

    var grupos = op.grupos || [];
    var ordens = op.ordens || [{ id: 'rel', nome: 'Relevance' }];
    var estado = {
      ativa: false,
      q: '',
      resultados: [],      // o que a pesquisa devolveu, antes dos filtros
      total: 0,
      filtros: {},         // id do grupo -> lista de valores escolhidos
      abertos: {},         // grupos com a lista toda à vista
      ordem: ordens[0].id,
      mostrados: POR_PAGINA,
      scrollAntes: 0,
      pedido: 0
    };

    // ── a vista ────────────────────────────────────────────────────────────
    var vista = document.createElement('section');
    vista.className = 'lp-vista' + (op.retrato ? ' is-retrato' : '');
    vista.hidden = true;
    vista.setAttribute('aria-label', 'Search results');
    vista.innerHTML =
      '<div class="lp-cabeca">'
      + '<div class="lp-titulo"><span>Results for</span> <q class="lp-q" translate="no"></q></div>'
      + '<div class="lp-conta"><span class="lp-n">0</span> <span>results</span></div>'
      + '<div class="lp-espaco"></div>'
      + '<label class="lp-ordem"><span>Sort by</span><select class="lp-ordem-sel">'
      + ordens.map(function (o) { return '<option value="' + esc(o.id) + '">' + esc(o.nome) + '</option>'; }).join('')
      + '</select></label>'
      + '</div>'
      + '<div class="lp-corpo">'
      + '<div class="lp-coluna">'
      + '<div class="lp-lista" role="list"></div>'
      + '<div class="lp-procurar" hidden>Searching…</div>'
      + '<div class="lp-vazio" hidden><div class="lp-vazio-titulo">No games match this search.</div>'
      + '<div class="lp-vazio-sub">Try other words or remove a filter.</div></div>'
      + '<div class="lp-mais" hidden><button type="button" class="lp-botao">Show more</button></div>'
      + '</div>'
      + '<aside class="lp-filtros"></aside>'
      + '</div>';
    pagina.insertBefore(vista, pagina.firstChild);

    var elLista = vista.querySelector('.lp-lista');
    var elVazio = vista.querySelector('.lp-vazio');
    var elProcurar = vista.querySelector('.lp-procurar');
    var elConta = vista.querySelector('.lp-conta');
    var elMais = vista.querySelector('.lp-mais');
    var elFiltros = vista.querySelector('.lp-filtros');
    var elQ = vista.querySelector('.lp-q');
    var elN = vista.querySelector('.lp-n');
    var elOrdem = vista.querySelector('.lp-ordem-sel');

    elMais.querySelector('button').addEventListener('click', function () {
      estado.mostrados += POR_PAGINA;
      desenharLista(false);
    });
    elOrdem.addEventListener('change', function () {
      estado.ordem = elOrdem.value;
      estado.mostrados = POR_PAGINA;
      desenharLista(true);
    });

    // A tecla Esc. Na fase de captura, para decidir antes dos outros ouvintes
    // da página: se houver uma janela aberta por cima (`bloqueado`), é ela que
    // fecha, e a pesquisa fica.
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || !estado.ativa) return;
      if (op.bloqueado && op.bloqueado()) return;
      e.preventDefault();
      sair();
    }, true);

    // ── entrar e sair ──────────────────────────────────────────────────────
    function entrar() {
      if (estado.ativa) return;
      estado.ativa = true;
      estado.scrollAntes = pagina.scrollTop;
      pagina.classList.add('lp-ativa');
      vista.hidden = false;
      pagina.scrollTop = 0;
    }

    function sair() {
      if (!estado.ativa) return;
      estado.ativa = false;
      estado.q = '';
      estado.pedido++;
      estado.filtros = {};
      estado.abertos = {};
      estado.mostrados = POR_PAGINA;
      estado.ordem = ordens[0].id;
      elOrdem.value = estado.ordem;
      input.value = '';
      if (document.activeElement === input) input.blur();
      vista.hidden = true;
      elLista.innerHTML = '';
      elProcurar.hidden = true;
      elConta.style.visibility = '';
      pagina.classList.remove('lp-ativa');
      pagina.scrollTop = estado.scrollAntes;
      try { sessionStorage.removeItem(op.chave); } catch (e) {}
      if (op.aoSair) op.aoSair();
    }

    /* Chamado pela página a cada alteração da caixa (já com o atraso dela). */
    function pesquisar(texto) {
      var q = String(texto || '').trim();
      if (!q) { sair(); return Promise.resolve(); }
      var mudou = q.toLowerCase() !== estado.q.toLowerCase();
      estado.q = q;
      entrar();
      elQ.textContent = q;
      if (mudou) estado.mostrados = POR_PAGINA;
      var meu = ++estado.pedido;
      vista.classList.add('is-a-carregar');
      // Na primeira pesquisa ainda não há linhas para mostrar: em vez de um
      // "0 results" que parece resposta, diz que está à procura.
      if (!elLista.children.length) {
        elProcurar.hidden = false;
        elVazio.hidden = true;
        elConta.style.visibility = 'hidden';
      }
      return Promise.resolve(op.procurar(q)).then(function (r) {
        if (meu !== estado.pedido) return;
        elProcurar.hidden = true;
        elConta.style.visibility = '';
        var itens = Array.isArray(r) ? r : ((r && r.itens) || []);
        estado.resultados = itens;
        estado.total = (r && !Array.isArray(r) && r.total) || itens.length;
        // Valores escolhidos que já não existem nos resultados deixam de contar.
        grupos.forEach(function (g) {
          var tem = {};
          itens.forEach(function (it) { (g.valores(it) || []).forEach(function (v) { tem[v] = 1; }); });
          estado.filtros[g.id] = (estado.filtros[g.id] || []).filter(function (v) { return tem[v]; });
        });
        vista.classList.remove('is-a-carregar');
        desenharTudo(mudou);
      }, function () {
        if (meu !== estado.pedido) return;
        elProcurar.hidden = true;
        elConta.style.visibility = '';
        vista.classList.remove('is-a-carregar');
        estado.resultados = [];
        estado.total = 0;
        desenharTudo(true);
      });
    }

    // ── filtros ────────────────────────────────────────────────────────────
    function passa(item, ignorar) {
      for (var k = 0; k < grupos.length; k++) {
        var g = grupos[k];
        if (g.id === ignorar) continue;
        var escolhidos = estado.filtros[g.id] || [];
        if (!escolhidos.length) continue;
        var vals = g.valores(item) || [];
        if (g.modo === 'ou') {
          if (!escolhidos.some(function (v) { return vals.indexOf(v) >= 0; })) return false;
        } else if (!escolhidos.every(function (v) { return vals.indexOf(v) >= 0; })) {
          return false;
        }
      }
      return true;
    }

    function filtrados() {
      return estado.resultados.filter(function (it) { return passa(it, null); });
    }

    function desenharFiltros() {
      var html = '';
      var algum = false;
      grupos.forEach(function (g) {
        var conta = {};
        estado.resultados.forEach(function (it) {
          if (!passa(it, g.id)) return;
          var vistos = {};
          (g.valores(it) || []).forEach(function (v) {
            if (!v || vistos[v]) return;
            vistos[v] = 1;
            conta[v] = (conta[v] || 0) + 1;
          });
        });
        var escolhidos = estado.filtros[g.id] || [];
        if (escolhidos.length) algum = true;
        var valores = Object.keys(conta).sort(function (a, b) {
          return conta[b] - conta[a] || a.localeCompare(b);
        });
        escolhidos.forEach(function (v) { if (valores.indexOf(v) < 0) valores.unshift(v); });
        if (!valores.length) return;
        var todos = estado.abertos[g.id] || valores.length <= OPCOES_A_VISTA + 2;
        var visiveis = todos ? valores : valores.slice(0, OPCOES_A_VISTA);
        escolhidos.forEach(function (v) { if (visiveis.indexOf(v) < 0) visiveis.push(v); });
        html += '<div class="lp-filtro"><h3>' + esc(g.titulo) + '</h3>'
          + visiveis.map(function (v) {
            var on = escolhidos.indexOf(v) >= 0;
            return '<label class="lp-op' + (on ? ' is-on' : '') + '">'
              + '<input type="checkbox" data-grupo="' + esc(g.id) + '" data-valor="' + esc(v) + '"' + (on ? ' checked' : '') + '>'
              + '<span class="lp-op-nome">' + esc(g.rotulo ? g.rotulo(v) : v) + '</span>'
              + '<span class="lp-op-n">' + (conta[v] || 0) + '</span></label>';
          }).join('')
          + (todos ? '' : '<button type="button" class="lp-ver-todos" data-grupo="' + esc(g.id) + '">Show all (' + valores.length + ')</button>')
          + '</div>';
      });
      if (algum) html = '<button type="button" class="lp-limpar">Clear filters</button>' + html;
      elFiltros.innerHTML = html;
    }

    elFiltros.addEventListener('change', function (e) {
      var cb = e.target;
      if (!cb || !cb.dataset || !cb.dataset.grupo) return;
      var lista = estado.filtros[cb.dataset.grupo] = (estado.filtros[cb.dataset.grupo] || []).slice();
      var i = lista.indexOf(cb.dataset.valor);
      if (cb.checked && i < 0) lista.push(cb.dataset.valor);
      if (!cb.checked && i >= 0) lista.splice(i, 1);
      estado.mostrados = POR_PAGINA;
      desenharTudo(true);
    });
    elFiltros.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('button');
      if (!b) return;
      if (b.classList.contains('lp-ver-todos')) {
        estado.abertos[b.dataset.grupo] = true;
        desenharFiltros();
      } else if (b.classList.contains('lp-limpar')) {
        estado.filtros = {};
        estado.mostrados = POR_PAGINA;
        desenharTudo(true);
      }
    });

    // ── resultados ─────────────────────────────────────────────────────────
    var ordenados = [];

    function ordenar(lista) {
      if (op.ordenar) {
        var r = op.ordenar(lista, estado.ordem, estado.q);
        if (r) return r;
      }
      return porRelevancia(lista, estado.q, op.nome);
    }

    function desenharTudo(doZero) {
      desenharFiltros();
      desenharLista(doZero);
    }

    function desenharLista(doZero) {
      if (doZero) {
        ordenados = ordenar(filtrados());
        elLista.innerHTML = '';
      }
      var algumFiltro = grupos.some(function (g) { return (estado.filtros[g.id] || []).length; });
      var n = algumFiltro ? ordenados.length : Math.max(estado.total, ordenados.length);
      elN.textContent = String(n);
      elVazio.hidden = ordenados.length > 0;

      var feitos = elLista.children.length;
      var ate = Math.min(estado.mostrados, ordenados.length);
      var frag = document.createDocumentFragment();
      var novas = [];
      for (var i = feitos; i < ate; i++) {
        var linha = criarLinha(ordenados[i], i);
        frag.appendChild(linha);
        novas.push(linha);
      }
      elLista.appendChild(frag);
      // As imagens só depois de as linhas estarem na página.
      novas.forEach(function (l) {
        if (op.capa) op.capa(l.querySelector('.lp-capa'), l._item);
      });
      elMais.hidden = ate >= ordenados.length;
    }

    function criarLinha(item, i) {
      var d = op.linha(item) || {};
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'lp-linha';
      b.setAttribute('role', 'listitem');
      b._item = item;
      b.innerHTML =
        '<span class="lp-capa"></span>'
        + '<span class="lp-info">'
        + '<span class="lp-nome" translate="no">' + esc(d.nome) + '</span>'
        + '<span class="lp-tags">' + (d.tags || []).slice(0, 4).map(function (t) {
          return '<span class="lp-tag">' + esc(t) + '</span>';
        }).join('') + '</span>'
        + '</span>'
        + '<span class="lp-lado">' + (d.lado || '') + '</span>';
      b.addEventListener('click', function () { abrir(item); });
      return b;
    }

    // ── abrir um jogo e voltar ─────────────────────────────────────────────
    function guardar() {
      try {
        sessionStorage.setItem(op.chave, JSON.stringify({
          q: estado.q,
          filtros: estado.filtros,
          ordem: estado.ordem,
          mostrados: estado.mostrados,
          scrollAntes: estado.scrollAntes,
          scrollVista: pagina.scrollTop
        }));
      } catch (e) {}
    }

    function abrir(item) {
      guardar();
      op.abrir(item);
    }

    /* Ao voltar de um jogo: reabre os resultados onde estavam. */
    function restaurar() {
      var s = null;
      try { s = JSON.parse(sessionStorage.getItem(op.chave) || 'null'); } catch (e) {}
      try { sessionStorage.removeItem(op.chave); } catch (e) {}
      if (!s || !s.q) return false;
      input.value = s.q;
      estado.filtros = s.filtros || {};
      if (ordens.some(function (o) { return o.id === s.ordem; })) estado.ordem = s.ordem;
      elOrdem.value = estado.ordem;
      pesquisar(s.q).then(function () {
        estado.scrollAntes = s.scrollAntes || 0;
        if (s.mostrados > estado.mostrados) {
          estado.mostrados = s.mostrados;
          desenharLista(false);
        }
        pagina.scrollTop = s.scrollVista || 0;
      });
      return true;
    }

    /* Volta a ordenar e a desenhar os mesmos resultados -- para quando chega
     * informação que muda a ordem ou as etiquetas (a página ainda a carregar). */
    function redesenhar() {
      if (estado.ativa && estado.resultados.length) desenharTudo(true);
    }

    return {
      pesquisar: pesquisar,
      sair: sair,
      restaurar: restaurar,
      redesenhar: redesenhar,
      ativa: function () { return estado.ativa; }
    };
  }

  window.PesquisaSteam = { criar: criar, relevancia: relevancia, porRelevancia: porRelevancia };
})();
