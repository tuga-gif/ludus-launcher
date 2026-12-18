// O teclado 3D, desenhado a partir de uma lista de teclas activas.
//
// Esteve dentro do `controlos_page.js`, que era o unico sitio a mostra-lo.
// Saiu de la quando as definicoes passaram a mostrar o mesmo teclado para se
// trocarem atalhos: um segundo desenhador era a mesma armadilha das duas
// listas de atalhos que este projecto ja teve -- duas copias que so nao
// divergem enquanto ninguem lhes mexe.
//
// Este ficheiro nao sabe o que os atalhos fazem. Recebe os codigos que estao
// activos e o que fazer quando se carrega num; quem sabe o resto e quem o
// chama.

// ---- inicio da planta do teclado ----
// Nao sao as 104 teclas -- e uma planta estilizada que se le como um teclado.
// Mas tem o alfabeto e os digitos todos, e isso nao e estetica: desde que os
// atalhos se podem trocar, uma tecla que faltasse aqui era uma tecla que a
// pessoa podia escolher e depois nunca ver acender.
//
// Cada entrada e [codigo, simbolo, largura]. O `codigo` e o valor de
// KeyboardEvent.key da tecla fisica; `null` seria uma tecla so de enfeite,
// que neste momento nao existe nenhuma.
var FILAS = [
  [['Escape','Esc',1.5], ['F1','F1',1], ['F2','F2',1], ['F3','F3',1],
   ['F4','F4',1], ['F5','F5',1], ['F6','F6',1]],
  [['1','1',1], ['2','2',1], ['3','3',1], ['4','4',1], ['5','5',1],
   ['6','6',1], ['7','7',1], ['8','8',1], ['9','9',1], ['0','0',1]],
  [['Tab','Tab',1.5], ['q','Q',1], ['w','W',1], ['e','E',1], ['r','R',1],
   ['t','T',1], ['y','Y',1], ['u','U',1], ['i','I',1], ['o','O',1], ['p','P',1]],
  [['a','A',1], ['s','S',1], ['d','D',1], ['f','F',1], ['g','G',1],
   ['h','H',1], ['j','J',1], ['k','K',1], ['l','L',1]],
  [['z','Z',1], ['x','X',1], ['c','C',1], ['v','V',1], ['b','B',1],
   ['n','N',1], ['m','M',1]],
  [['Control','Ctrl',1.3], [' ','Space',4], ['ArrowLeft','←',1],
   ['ArrowRight','→',1], ['Enter','Enter',1.8]],
];

// Os modificadores estao na planta para poderem acender ao lado da tecla que
// acompanham -- o Ctrl acende com o K, porque o atalho e Ctrl+K e nao K. Mas
// nao sao atribuiveis: um modificador sozinho nao e um atalho, e deixar
// escolhe-lo dava um atalho que nunca dispara.
var MODIFICADORES = ['Control'];

// As teclas que se podem atribuir a um atalho. E contra esta lista que o
// remapeamento decide se aceita uma tecla.
function teclasDaPlanta(){
  var todas = [];
  FILAS.forEach(function(fila){
    fila.forEach(function(t){
      if (t[0] === null) return;
      if (MODIFICADORES.indexOf(t[0]) !== -1) return;
      todas.push(t[0]);
    });
  });
  return todas;
}
// ---- fim da planta do teclado ----

// Uma keycap nao e um rectangulo: e uma caixa. O topo e onde esta a letra, e
// as duas paredes que se veem deste angulo -- a da frente e a da direita --
// dao-lhe a espessura. Sao tres <span> dentro do elemento que ja existia; se
// for um <button>, continua a ser um botao, portanto o foco, o Enter e o
// leitor de ecra continuam a funcionar sem nada acrescentado a mao.
function construirFaces(elemento, simbolo){
  var topo = document.createElement('span');
  topo.className = 'topo';
  // «Tab» e «Enter» são o que está escrito na tecla; só a barra de espaço se traduz.
  if(simbolo !== 'Space' && topo.setAttribute) topo.setAttribute('translate', 'no');
  topo.textContent = simbolo;
  var sul = document.createElement('span');
  sul.className = 'sul';
  var este = document.createElement('span');
  este.className = 'este';
  elemento.appendChild(topo);
  elemento.appendChild(sul);
  elemento.appendChild(este);
}

// `opcoes.activas`    -- os codigos que se acendem e em que se pode carregar
// `opcoes.aoEscolher` -- chamada com o codigo quando se carrega numa
// `opcoes.rotulo`     -- texto para o leitor de ecra, dado o codigo
//
// Devolve um punho com `elementoDa(codigo)`, para quem chama nao ter de
// procurar no documento inteiro: em definicoes com mais do que um teclado na
// pagina, procurar no documento apanhava a tecla errada.
function desenhar(alvo, opcoes){
  opcoes = opcoes || {};
  var activas = opcoes.activas || [];
  alvo.innerHTML = '';

  FILAS.forEach(function(fila){
    var linha = document.createElement('div');
    linha.className = 'fila';
    fila.forEach(function(t){
      var codigo = t[0], simbolo = t[1], largura = t[2];
      var activa = codigo !== null && activas.indexOf(codigo) !== -1;
      var tecla = document.createElement(activa ? 'button' : 'span');
      tecla.className = 'tecla' + (activa ? ' activa' : ' esbatida');
      tecla.style.setProperty('--larg', String(largura));
      construirFaces(tecla, simbolo);
      // O `data-codigo` vai em todas as que tem codigo, e nao so nas
      // activas: e por ele que se encontra o Ctrl para o acender ao lado do
      // K, e o Ctrl nunca e uma tecla activa -- ninguem lhe carrega sozinho.
      if (codigo !== null) tecla.setAttribute('data-codigo', codigo);
      if (activa) {
        tecla.type = 'button';
        if (opcoes.rotulo) {
          var texto = opcoes.rotulo(codigo);
          if (texto) tecla.setAttribute('aria-label', texto);
        }
        if (opcoes.aoEscolher) {
          tecla.addEventListener('click', function(){ opcoes.aoEscolher(codigo); });
        }
      } else {
        tecla.setAttribute('aria-hidden', 'true');
      }
      linha.appendChild(tecla);
    });
    alvo.appendChild(linha);
  });

  return {
    elementoDa: function(codigo){
      if (typeof codigo !== 'string') return null;
      return alvo.querySelector('[data-codigo="' + CSS.escape(codigo) + '"]');
    }
  };
}

// ── O palco ────────────────────────────────────────────────────────────────
// A inclinacao e modesta de proposito. Um teclado deitado a 60 graus e bonito
// e ilegivel, e estes ecras existem para se lerem as letras das teclas. Quem
// quiser espreitar de outro angulo arrasta.
//
// Quem chama escolhe o angulo de partida porque os dois sitios nao sao o
// mesmo: no `/controlos` o teclado tem o ecra todo e aguenta os 38 graus, e
// dentro de um cartao das definicoes esses mesmos 38 punham-lhe os cantos
// fora do cartao, que corta o que sai.
var INCLINACAO_POR_OMISSAO = { x: 38, z: -7 };

// Os limites do que se pode rodar. O X ja estava travado; o Z nao estava, e
// ficava a girar sem fim -- meia duzia de arrastos punham o teclado de
// esguelha, com as filas em diagonal e as letras a virar ao contrario. Nao ha
// nada a ganhar nesse angulo, e nao havia maneira nenhuma de voltar atras.
var LIMITES = { x: [12, 74], z: [-26, 26] };

function _entre(valor, limites){
  return Math.max(limites[0], Math.min(limites[1], valor));
}

function ligarPalco(palco, mundo, opcoes){
  opcoes = opcoes || {};
  var origem = opcoes.inclinacao || INCLINACAO_POR_OMISSAO;
  var semMovimento = opcoes.semMovimento;
  var inclinacao = { x: origem.x, z: origem.z };

  function pintar(){
    mundo.style.transform =
      'rotateX(' + inclinacao.x + 'deg) rotateZ(' + inclinacao.z + 'deg)';
  }
  pintar();
  if (semMovimento) return;

  var arrastar = false, ultimoX = 0, ultimoY = 0;
  palco.addEventListener('pointerdown', function(e){
    arrastar = true; ultimoX = e.clientX; ultimoY = e.clientY;
    palco.classList.add('a-arrastar');
  });
  palco.addEventListener('pointermove', function(e){
    if (!arrastar) return;
    // Fora destes angulos o teclado ou desaparece de perfil, ou fica de
    // frente, ou vira de lado -- e em qualquer deles deixa de se ler, que e a
    // unica coisa para que este ecra serve.
    inclinacao.z = _entre(inclinacao.z + (e.clientX - ultimoX) * 0.3, LIMITES.z);
    inclinacao.x = _entre(inclinacao.x - (e.clientY - ultimoY) * 0.25, LIMITES.x);
    ultimoX = e.clientX; ultimoY = e.clientY;
    pintar();
  });
  function largar(){ arrastar = false; palco.classList.remove('a-arrastar'); }
  palco.addEventListener('pointerup', largar);
  palco.addEventListener('pointerleave', largar);

  // Duplo clique volta ao angulo de origem. Mesmo com os limites, dar vinte
  // arrastos e nao conseguir repor o que estava e uma armadilha pequena mas
  // real -- e a saida esperada num objecto que se roda e sempre esta.
  palco.addEventListener('dblclick', function(){
    inclinacao.x = origem.x;
    inclinacao.z = origem.z;
    pintar();
  });
}

window.LudusTeclado = {
  FILAS: FILAS,
  LIMITES: LIMITES,
  teclasDaPlanta: teclasDaPlanta,
  construirFaces: construirFaces,
  desenhar: desenhar,
  ligarPalco: ligarPalco,
  _entre: _entre
};
