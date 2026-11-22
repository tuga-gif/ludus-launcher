// Os atalhos que a app tem, ja com as trocas de quem a usa por cima.
//
// Esteve dentro do `controlos_page.js`, que era o unico ecra a precisar
// disto. Saiu de la quando as definicoes passaram a deixar trocar teclas: os
// dois ecras precisam da mesma resposta a mesma pergunta -- que tecla e que
// esta a valer agora para isto -- e responde-la em dois sitios era voltar a
// ter duas listas, que foi o problema que o `atalhos.py` veio resolver.
//
// A lista de fabrica vem do `/js/atalhos.js`, gerado do `atalhos.py`. As
// trocas vivem no `localStorage`, como o resto das definicoes: sao por
// maquina, e nao por conta, porque um teclado tambem e.

// ---- inicio do mapa de controlos ----
// A lista vem do `atalhos.py`, servida em `/js/atalhos.js`. Esteve aqui
// escrita a mao durante muito tempo, a par da que corria mesmo no
// `_JS_SHORTCUTS` -- duas listas com a mesma informacao, que so nao
// divergiram porque havia um teste a segura-las.
//
// Passou a valer a pena junta-las quando os atalhos deixaram de ser fixos:
// uma lista escrita a mao nao consegue mostrar uma tecla que a pessoa trocou
// nas definicoes ha cinco segundos.
// As trocas guardam-se por rota (`{"/biblioteca": "g"}`) e nao por tecla, pela
// mesma razao que no `_JS_SHORTCUTS`: por tecla, mudar o destino de uma
// desfazia em silencio a escolha feita para outra.
//
// O `localStorage` pode estoirar so por se lhe tocar -- numa janela privada,
// ou com o armazenamento do sitio bloqueado. Ler as trocas nunca pode partir
// os atalhos, por isso o que sai daqui em caso de falha e um mapa vazio: a
// pessoa fica com as teclas de fabrica, que e a pior coisa que devia poder
// acontecer.
var CHAVE_DAS_TROCAS = 'sl_atalhos';

function lerTrocas(){
  try {
    var cru = JSON.parse(localStorage.getItem(CHAVE_DAS_TROCAS) || '{}');
    return (cru && typeof cru === 'object') ? cru : {};
  } catch (e) { return {}; }
}

function guardarTrocas(trocas){
  try {
    localStorage.setItem(CHAVE_DAS_TROCAS, JSON.stringify(trocas || {}));
    return true;
  } catch (e) { return false; }
}

function atalhosComTrocas(base){
  // O que se desenha e a tecla que a pessoa tem agora, nao a que veio de
  // fabrica. Sem isto, trocar um atalho deixava o teclado 3D a mentir.
  var trocas = lerTrocas();
  return base.map(function(entrada){
    var nova = entrada.rota && trocas[entrada.rota];
    if (!nova) return entrada;
    var copia = {};
    for (var campo in entrada) copia[campo] = entrada[campo];
    copia.codigo  = String(nova).toLowerCase();
    copia.simbolo = String(nova).toUpperCase();
    return copia;
  });
}

// Adaptar o contrato do servidor aos campos usados pelos dois teclados.
function deFabrica(){
  var base = (typeof window !== 'undefined' && window.LUDUS_SHORTCUTS) || [];
  return base.map(function(entrada){
    return {
      codigo: entrada.code,
      simbolo: entrada.symbol,
      descricao: entrada.description,
      onde: entrada.where,
      rota: entrada.route,
      ctrl: entrada.ctrl
    };
  });
}

// Recalculated on each call, on purpose: in settings the changes change while
// the page is open, and a photo taken on load would become outdated as soon
// as someone changed the first key.
function actuais(){
  return atalhosComTrocas(deFabrica());
}

// Esta e a fotografia, e chega para os ecras que so leem: o `/controlos`
// desenha-se uma vez e nao troca nada.
var CONTROLOS = actuais();


function descricaoDaTecla(codigo, comCtrl){
  if (typeof codigo !== 'string') return null;
  for (var i = 0; i < CONTROLOS.length; i++) {
    var entrada = CONTROLOS[i];
    // O Ctrl+K e o K solto sao coisas diferentes, e so uma delas existe.
    if (!!entrada.ctrl !== !!comCtrl) continue;
    if (entrada.codigo === codigo) return entrada;
    // As letras chegam em maiuscula quando o Shift esta carregado.
    if (entrada.codigo.length === 1 && codigo.length === 1 &&
        entrada.codigo.toLowerCase() === codigo.toLowerCase()) return entrada;
  }
  return null;
}

function teclasDoDesenho(){
  return CONTROLOS.map(function(c){ return c.codigo; });
}
// ---- fim do mapa de controlos ----

window.LudusAtalhos = {
  CHAVE: CHAVE_DAS_TROCAS,
  lerTrocas: lerTrocas,
  guardarTrocas: guardarTrocas,
  deFabrica: deFabrica,
  actuais: actuais,
  descricaoDaTecla: descricaoDaTecla
};
