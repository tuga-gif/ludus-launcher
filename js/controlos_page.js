// O mapa dos atalhos e as trocas vivem no `js/atalhos_locais.js`, que as
// definicoes tambem carregam. Daqui usam-se o `CONTROLOS`, o
// `descricaoDaTecla` e o `teclasDoDesenho` que ele define.
// ---- inicio das regras do tour ----
// Quando o ecra abre, os atalhos apresentam-se sozinhos: a tecla acende-se, o
// painel escreve-se, passa a seguinte. E o que a PlayStation faz quando revela
// um comando -- ve-se a coisa toda sem ter de a procurar.
//
// A regra que interessa e a da paragem. Assim que o utilizador da sinal de
// vida o passeio para, e NAO volta. Um tour que retoma sozinho tira a tecla
// debaixo do dedo a meio de uma leitura; num ecra que existe para se
// experimentarem teclas, era o defeito pior que podia ter.
//
// Por isso nao ha `retomarTour`. O estado so anda num sentido, e o
// tests/test_controlos.py falha se alguem lhe acrescentar a volta.
//
// O `jaHouveIntervencao` existe por causa de uma corrida real, apanhada no
// browser: quem carrega numa tecla enquanto a pagina ainda esta a carregar
// interrompe um tour que ainda nao existe -- a interrupcao nao encontra nada
// para parar, e a seguir o tour arranca por cima da tecla que a pessoa acabou
// de escolher. Um tour que ja nasce interrompido resolve-o na origem.
function criarTour(total, jaHouveIntervencao){
  return {
    indice: 0,
    total: total,
    activo: !jaHouveIntervencao,
    interrompido: !!jaHouveIntervencao
  };
}

function avancarTour(estado){
  if (!estado.activo) return estado.indice;
  estado.indice = (estado.indice + 1) % estado.total;
  return estado.indice;
}

function interromperTour(estado){
  estado.activo = false;
  estado.interrompido = true;
  return estado;
}
// ---- fim das regras do tour ----

// Quem prefere menos movimento nao leva tour nenhum, nem inclinacao: as teclas
// acendem-se na mesma e o painel escreve-se na mesma.
var SEM_MOVIMENTO = window.matchMedia &&
  (window.ludusReduzMovimento ? window.ludusReduzMovimento() : window.matchMedia('(prefers-reduced-motion: reduce)').matches);

// As teclas acesas neste momento. E uma lista, e nao uma so: o Ctrl+K
// acende duas.
var _acesas = [];
var _tour = null;
var _relogio = null;
// Marcado assim que o utilizador da qualquer sinal de vida, mesmo antes de o
// tour existir. E o que impede o tour de arrancar por cima de uma tecla que a
// pessoa escolheu enquanto a pagina carregava.
var _houveIntervencao = false;

// O punho que o `LudusTeclado.desenhar` devolve. Enquanto nao se desenhou
// nada nao ha teclas para acender, e por isso as buscas devolvem null em vez
// de estoirarem.
var _teclado = null;

function _elementoDaTecla(codigo){
  return _teclado ? _teclado.elementoDa(codigo) : null;
}

function _entradaPeloCodigo(codigo){
  for (var i = 0; i < CONTROLOS.length; i++) {
    if (CONTROLOS[i].codigo === codigo) return CONTROLOS[i];
  }
  return null;
}

// O desenho em si e a planta das teclas vivem no `js/teclado_3d.js`, que as
// definicoes tambem usam. Daqui so sai o que este ecra sabe: quais estao
// activas, como se chamam e o que fazer quando se carrega numa.
function desenharTeclado(){
  var alvo = document.getElementById('teclado');
  if (!alvo) return;
  _teclado = window.LudusTeclado.desenhar(alvo, {
    activas: teclasDoDesenho(),
    rotulo: function(codigo){
      var entrada = _entradaPeloCodigo(codigo);
      return entrada ? entrada.simbolo + ': ' + entrada.descricao : '';
    },
    aoEscolher: function(codigo){ mostrar(_entradaPeloCodigo(codigo)); }
  });
}

// O Ctrl+K sao duas teclas, e o teclado tem de o mostrar como duas.
//
// Antes acendia so o K, e o painel ao lado dizia "Ctrl K". Quem olhasse para
// o teclado -- que e o que este ecra pede que se faca -- via uma tecla acesa
// e concluia que o K sozinho abre a paleta. Nao abre. Era o ecra a mentir
// sobre uma tecla, que e exactamente o que ele existe para nao fazer.
var MODIFICADOR_DO_CTRL = 'Control';

function _teclasQueSeAcendem(entrada){
  if (!entrada) return [];
  return entrada.ctrl ? [MODIFICADOR_DO_CTRL, entrada.codigo] : [entrada.codigo];
}

function mostrar(entrada){
  if (!entrada) return;
  // Apagar TODAS as que estavam acesas, e nao so a ultima escolhida: com o
  // Ctrl+K sao duas, e apagar so uma deixava o Ctrl aceso por cima do atalho
  // seguinte, a dizer que ele tambem precisava de Ctrl.
  _acesas.forEach(function(codigo){
    var antiga = _elementoDaTecla(codigo);
    if (antiga) antiga.classList.remove('acesa');
  });

  _acesas = _teclasQueSeAcendem(entrada);
  _acesas.forEach(function(codigo){
    var tecla = _elementoDaTecla(codigo);
    if (tecla) tecla.classList.add('acesa');
  });

  var painel = document.getElementById('painel');
  if (!painel) return;
  // textContent e nao innerHTML: nada aqui vem do utilizador, mas a regra da
  // casa e nao abrir o habito.
  painel.innerHTML = '';

  // A mesma keycap do teclado, em grande e de lado, a servir de emblema. E o
  // que estava aqui antes era um rectangulo azul chapado.
  var emblema = document.createElement('div');
  emblema.className = 'painel-cap';
  window.LudusTeclado.construirFaces(emblema, entrada.simbolo);

  var descricao = document.createElement('p');
  descricao.className = 'painel-descricao';
  descricao.textContent = entrada.descricao;
  var onde = document.createElement('p');
  onde.className = 'painel-onde';
  onde.textContent = entrada.onde;
  painel.appendChild(emblema);
  painel.appendChild(descricao);
  painel.appendChild(onde);
}

// ── O tour ─────────────────────────────────────────────────────────────────
// A ordem nao e a do mapa: comeca pelas que mudam de pagina, que sao as que
// ninguem descobre sozinho, e so depois vai as que se aprendem por habito
// (Esc, Enter, setas).
//
// Ja esteve escrita a mao -- `['b','l','d','c',...]`. Deixou de poder estar
// no dia em que os atalhos passaram a trocar-se: uma tecla trocada saia do
// mapa e a ordem ficava a apontar para uma que ja nao existia, e o passo do
// tour passava em branco sem ninguem perceber porque.
var ORDEM_DO_TOUR = CONTROLOS.filter(function(c){ return c.rota; })
  .concat(CONTROLOS.filter(function(c){ return !c.rota; }))
  .map(function(c){ return c.codigo; });

function arrancarTour(){
  _tour = criarTour(ORDEM_DO_TOUR.length, _houveIntervencao || SEM_MOVIMENTO);
  // Se o utilizador ja escolheu uma tecla, o painel e dele: nao se lhe escreve
  // nada por cima. Sem movimento, mostra-se o primeiro atalho e fica quieto.
  if (!_tour.activo) {
    if (!_houveIntervencao) mostrar(_entradaPeloCodigo(ORDEM_DO_TOUR[0]));
    return;
  }
  mostrar(_entradaPeloCodigo(ORDEM_DO_TOUR[0]));
  document.body.classList.add('em-tour');
  _relogio = setInterval(function(){
    mostrar(_entradaPeloCodigo(ORDEM_DO_TOUR[avancarTour(_tour)]));
  }, 2400);
}

// Chamada por qualquer sinal de intencao. Tem de ser inofensiva a repeticao:
// um clique dispara-a, e o focusin e o keydown que vem a seguir disparam-na
// outra vez.
function pararTour(){
  // Primeiro isto, e sempre: vale mesmo quando o tour ainda nao existe.
  _houveIntervencao = true;
  if (!_tour || _tour.interrompido) return;
  interromperTour(_tour);
  if (_relogio) { clearInterval(_relogio); _relogio = null; }
  document.body.classList.remove('em-tour');
}

// O pointerdown apanha o rato e o toque, o keydown apanha o teclado. O click
// parece redundante ao lado do pointerdown -- num rato vem sempre depois dele
// -- mas nao e: uma tecnologia de apoio que active o botao dispara o click sem
// nunca disparar um pointerdown. Sem esta linha, quem navega assim ficava com
// o tour a mudar-lhe a tecla debaixo dos dedos.
//
// O focusin ficou de fora de proposito: nao acrescentava nada -- o Tab e o
// clique ja passam por aqui antes de mudarem o foco -- e trazia o risco de um
// foco dado pelo browser ao carregar a pagina matar o tour antes de comecar.
document.addEventListener('pointerdown', pararTour, true);
document.addEventListener('keydown', pararTour, true);
document.addEventListener('click', pararTour, true);

// Fase de captura, e com stopPropagation. Sem isto a extensao "Atalhos" --
// injectada em todas as paginas -- apanha o B, o L, o D, o C, o R, o E e o S
// primeiro e navega para fora deste ecra. Num ecra que existe para demonstrar
// teclas, as teclas tem de ficar aqui.
document.addEventListener('keydown', function(e){
  // O Tab NAO e interceptado: e a tecla de mover o foco, e sequestra-la era o
  // defeito que se corrigiu no assistente de perfil. Deixa-se funcionar -- o
  // focusin abaixo acende-a porque ela fez o que devia.
  if (e.key === 'Tab') return;
  var entrada = descricaoDaTecla(e.key, e.ctrlKey);
  if (entrada) {
    e.preventDefault();
    e.stopPropagation();
    mostrar(entrada);
  }
}, true);

// O Tab demonstra-se a fazer: o foco muda, e a tecla acende-se por causa disso.
document.addEventListener('focusin', function(){
  mostrar(_entradaPeloCodigo('Tab'));
});

document.addEventListener('DOMContentLoaded', function(){
  desenharTeclado();

  var palco = document.getElementById('palco');
  var mundo = document.getElementById('mundo');
  if (palco && mundo) window.LudusTeclado.ligarPalco(palco, mundo,
    { semMovimento: SEM_MOVIMENTO });

  arrancarTour();

  var saltar = document.getElementById('btn-saltar');
  if (saltar) saltar.addEventListener('click', function(){
    window.location.href = '/perfil';
  });
});
