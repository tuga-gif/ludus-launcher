// O separador Controlos das definicoes.
//
// O teclado 3D existia so no ecra que aparece depois de se criar o perfil:
// via-se uma vez, trinta segundos, e nunca mais. Era a melhor coisa da app a
// ser deitada fora. Aqui volta, e desta vez tambem serve para alguma coisa --
// e onde se trocam as teclas.
//
// O desenho vem do `js/teclado_3d.js` e a lista do `js/atalhos_locais.js`,
// os mesmos que o `/controlos` usa. Este ficheiro so sabe de trocas.
(function(){
  'use strict';

  var SEM_MOVIMENTO = window.matchMedia &&
    (window.ludusReduzMovimento ? window.ludusReduzMovimento() : window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  var _teclado = null;      // o punho devolvido pelo LudusTeclado.desenhar
  var _aEscutar = null;     // a rota que esta a espera de uma tecla nova

  function _elemento(id){ return document.getElementById(id); }

  // ---- inicio das regras de troca ----
  // Separadas do DOM de proposito: sao as unicas partes com decisoes la
  // dentro, e assim o tests/test_definicoes_controlos.py pode corre-las.

  // Uma tecla so serve se o teclado a souber desenhar. Nao e uma limitacao
  // tecnica -- o `_JS_SHORTCUTS` aceitava qualquer letra -- e uma promessa:
  // deixar escolher uma tecla que o teclado nao mostra dava um atalho que
  // funciona e que nao se ve em lado nenhum, e este ecra existe precisamente
  // para se ver o que esta atribuido.
  function podeSerAtribuida(tecla, planta){
    return planta.indexOf(tecla) !== -1;
  }

  // Quem ja esta a usar esta tecla, ou null. Conta tambem as fixas: dar o
  // Escape a Biblioteca nao parte o nosso codigo, parte a expectativa de quem
  // carrega no Escape para fechar uma janela.
  function quemUsa(tecla, atalhos, excepto){
    for (var i = 0; i < atalhos.length; i++) {
      var a = atalhos[i];
      if (a.rota && a.rota === excepto) continue;
      if (a.ctrl) continue;               // o Ctrl+K nao ocupa o K solto
      if (a.codigo === tecla) return a;
    }
    return null;
  }

  // Devolve `{ok:true, trocas}` ou `{ok:false, porque}`. Nao toca no
  // localStorage: quem chama e que guarda, e assim isto testa-se sem browser.
  function tentarTrocar(rota, tecla, atalhos, planta, trocas){
    if (!podeSerAtribuida(tecla, planta)) {
      return { ok: false, porque: 'That key is not on the Ludus keyboard.' };
    }
    var dono = quemUsa(tecla, atalhos, rota);
    if (dono) {
      return { ok: false, porque: 'That key is already: ' + dono.descricao };
    }
    var novas = {};
    for (var chave in trocas) novas[chave] = trocas[chave];
    novas[rota] = tecla;
    return { ok: true, trocas: novas };
  }
  // ---- fim das regras de troca ----

  function _atalhos(){ return window.LudusAtalhos.actuais(); }

  function desenharTeclado(){
    var alvo = _elemento('ct-teclado');
    if (!alvo) return;
    var atalhos = _atalhos();
    _teclado = window.LudusTeclado.desenhar(alvo, {
      activas: atalhos.map(function(a){ return a.codigo; }),
      rotulo: function(codigo){
        for (var i = 0; i < atalhos.length; i++) {
          if (atalhos[i].codigo === codigo) {
            return atalhos[i].simbolo + ': ' + atalhos[i].descricao;
          }
        }
        return '';
      }
    });
  }

  function _cap(simbolo){
    var cap = document.createElement('span');
    cap.className = 'ct-cap';
    if(simbolo !== 'Space' && cap.setAttribute) cap.setAttribute('translate', 'no');
    cap.textContent = simbolo;
    return cap;
  }

  function desenharLista(){
    var alvo = _elemento('ct-lista');
    if (!alvo) return;
    alvo.innerHTML = '';
    _atalhos().filter(function(a){ return a.rota; }).forEach(function(a){
      var linha = document.createElement('div');
      linha.className = 'row ct-linha';
      if (_aEscutar === a.rota) linha.classList.add('a-escutar');

      var info = document.createElement('div');
      info.className = 'row-info';
      var nome = document.createElement('div');
      nome.className = 'row-name';
      nome.textContent = a.descricao;
      var desc = document.createElement('div');
      desc.className = 'row-desc';
      desc.textContent = (_aEscutar === a.rota)
        ? 'Press the key you want. Esc to give up.'
        : a.rota;
      info.appendChild(nome);
      info.appendChild(desc);

      var botao = document.createElement('button');
      botao.className = 'mini-btn';
      botao.type = 'button';
      botao.textContent = (_aEscutar === a.rota) ? 'A escutar...' : 'Alterar';
      botao.addEventListener('click', function(){ escutar(a.rota); });

      linha.appendChild(_cap(a.simbolo));
      linha.appendChild(info);
      linha.appendChild(botao);
      alvo.appendChild(linha);
    });
  }

  function desenharFixas(){
    var alvo = _elemento('ct-fixas');
    if (!alvo) return;
    alvo.innerHTML = '';
    _atalhos().filter(function(a){ return !a.rota; }).forEach(function(a){
      var linha = document.createElement('div');
      linha.className = 'row ct-linha';
      var info = document.createElement('div');
      info.className = 'row-info';
      var nome = document.createElement('div');
      nome.className = 'row-name';
      nome.textContent = a.descricao;
      var desc = document.createElement('div');
      desc.className = 'row-desc';
      desc.textContent = a.onde;
      info.appendChild(nome);
      info.appendChild(desc);
      linha.appendChild(_cap(a.simbolo));
      linha.appendChild(info);
      alvo.appendChild(linha);
    });
  }

  function redesenhar(){
    desenharTeclado();
    desenharLista();
    desenharFixas();
  }

  function escutar(rota){
    _aEscutar = rota;
    desenharLista();
  }

  function desistir(){
    if (!_aEscutar) return;
    _aEscutar = null;
    desenharLista();
  }

  // Fase de captura, e com stopPropagation: a extensao "Atalhos" e injectada
  // tambem nas definicoes, e sem isto carregar no L a escolher uma tecla
  // levava a pessoa para a Loja a meio de a estar a escolher.
  document.addEventListener('keydown', function(e){
    if (!_aEscutar) return;
    e.preventDefault();
    e.stopPropagation();

    if (e.key === 'Escape') { desistir(); return; }

    var tecla = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    var resultado = tentarTrocar(_aEscutar, tecla, _atalhos(),
                                 window.LudusTeclado.teclasDaPlanta(),
                                 window.LudusAtalhos.lerTrocas());
    if (!resultado.ok) { toast(resultado.porque); return; }

    if (!window.LudusAtalhos.guardarTrocas(resultado.trocas)) {
      toast('Could not save the key on this computer.');
      return;
    }
    _aEscutar = null;
    redesenhar();
    toast('Atalho alterado.');
  }, true);

  function repor(){
    if (!window.LudusAtalhos.guardarTrocas({})) {
      toast('Could not restore the keys.');
      return;
    }
    _aEscutar = null;
    redesenhar();
    toast('Teclas de origem repostas.');
  }

  document.addEventListener('DOMContentLoaded', function(){
    if (!_elemento('ct-teclado')) return;   // nao estamos nas definicoes
    redesenhar();

    var palco = _elemento('ct-palco'), mundo = _elemento('ct-mundo');
    if (palco && mundo) {
      // Mais deitado do que no ecra a cheio: aqui o teclado vive dentro de um
      // cartao com `overflow:hidden`, e a 38 graus os cantos saiam-lhe fora.
      window.LudusTeclado.ligarPalco(palco, mundo, {
        semMovimento: SEM_MOVIMENTO,
        inclinacao: { x: 32, z: -5 }
      });
    }

    var botaoRepor = _elemento('ct-repor');
    if (botaoRepor) botaoRepor.addEventListener('click', repor);

    // Carregar fora de uma linha a escutar desiste, como fechar um menu.
    document.addEventListener('pointerdown', function(e){
      if (_aEscutar && !e.target.closest('.ct-linha')) desistir();
    });
  });

  // Para os testes: sao as regras, sem DOM nenhum a volta.
  window.LudusControlosDefinicoes = {
    podeSerAtribuida: podeSerAtribuida,
    quemUsa: quemUsa,
    tentarTrocar: tentarTrocar
  };
})();
