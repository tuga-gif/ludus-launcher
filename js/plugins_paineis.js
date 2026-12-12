// Os painéis dos plugins ligados nesta página (Loja, Modo TV, Biblioteca ou
// página de um jogo). Cada painel é um iframe isolado, ligado pela ponte
// (plugins_ponte.js): não vê a página à volta, só o contexto abaixo.
(function(){
  'use strict';

  var guiao = document.currentScript;
  var pagina = guiao && guiao.getAttribute('data-pagina');
  if (!pagina || !window.LudusPonte) return;

  function contexto(){
    var c = { page: pagina };
    if (pagina === 'game') {
      var id = new URLSearchParams(location.search).get('id') || '';
      if (/^[A-Za-z0-9_.:-]{1,80}$/.test(id)) c.gameId = id;
    }
    return c;
  }

  function chave(id){ return 'ludus-painel:' + pagina + ':' + id; }

  function recolhido(id){
    try { return localStorage.getItem(chave(id)) === 'recolhido'; } catch (_) { return false; }
  }

  function guardar(id, valor){
    try {
      if (valor) localStorage.setItem(chave(id), 'recolhido');
      else localStorage.removeItem(chave(id));
    } catch (_) {}
  }

  function painel(p){
    var caixa = document.createElement('section');
    caixa.className = 'lx-painel';

    var topo = document.createElement('header');
    var nome = document.createElement('span');
    nome.textContent = p.name;
    var botao = document.createElement('button');
    botao.type = 'button';
    topo.appendChild(nome);
    topo.appendChild(botao);
    caixa.appendChild(topo);

    var ligacao = window.LudusPonte.criarQuadro(p, p.url, { contexto: contexto() });
    ligacao.quadro.style.height = p.height + 'px';
    caixa.appendChild(ligacao.quadro);

    function aplicar(fechado){
      caixa.classList.toggle('recolhido', fechado);
      botao.textContent = fechado ? '+' : '−';
      botao.setAttribute('aria-label', (fechado ? 'Show ' : 'Hide ') + p.name);
      botao.setAttribute('aria-expanded', String(!fechado));
    }
    aplicar(recolhido(p.id));
    botao.addEventListener('click', function(){
      var fechado = !caixa.classList.contains('recolhido');
      aplicar(fechado);
      guardar(p.id, fechado);
    });
    return caixa;
  }

  function montar(paineis){
    if (!paineis.length) return;
    var tabuleiro = document.createElement('aside');
    tabuleiro.className = 'lx-paineis';
    tabuleiro.setAttribute('data-pagina', pagina);
    tabuleiro.setAttribute('aria-label', 'Plugins');
    paineis.forEach(function(p){ tabuleiro.appendChild(painel(p)); });
    document.body.appendChild(tabuleiro);
  }

  fetch('/api/plugins/paineis?pagina=' + encodeURIComponent(pagina))
    .then(function(r){ return r.ok ? r.json() : { panels: [] }; })
    .then(function(d){ montar(d.panels || []); })
    .catch(function(){});
})();
