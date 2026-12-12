(function(){
'use strict';

// A prateleira «Consoles» da biblioteca: os jogos de consola que já estão no
// disco — os que o GameBase guardou e os que a pessoa acrescentou — com um
// botão para os jogar. Os que têm núcleo no EmulatorJS abrem dentro do Ludus;
// PS2, PSP, GameCube e Wii abrem no emulador externo. Ver o `emulador.py`.

var prateleira = document.getElementById('shelf-consolas');
var grelha     = document.getElementById('cs-grid');
var chips      = document.getElementById('cs-sistemas');
var contagem   = document.getElementById('cs-count');
var aviso      = document.getElementById('cs-aviso');
var adicionar  = document.getElementById('cs-adicionar');
var inicio     = document.getElementById('home-view');
if(!prateleira || !grelha) return;

var jogos = [], emuladores = {}, sistema = '', capas = {};

function texto(t){
  try{ return (window.LudusI18n && window.LudusI18n.t) ? window.LudusI18n.t(t) : t; }catch(e){ return t; }
}

function dizer(mensagem, tipo){
  if(window.LudusIlha && window.LudusIlha.mostrar(mensagem, {tipo: tipo || 'info'})) return;
  aviso.textContent = texto(mensagem);
  aviso.className = tipo === 'err' ? 'erro' : '';
  aviso.style.display = '';
  clearTimeout(dizer.t);
  dizer.t = setTimeout(function(){ aviso.style.display = 'none'; }, 6000);
}

async function pedir(url, opcoes){
  var r = await fetch(url, opcoes);
  var d = await r.json().catch(function(){ return {}; });
  d.__status = r.status;
  return d;
}

function tamanho(bytes){
  if(!bytes) return '';
  var mb = bytes / 1048576;
  return mb < 1024 ? Math.max(1, Math.round(mb)) + ' MB' : (mb / 1024).toFixed(1) + ' GB';
}

function chaveDaCapa(j){ return (j.name + '|' + j.system).toLowerCase(); }

function visiveis(){
  var procura = ((document.getElementById('search-box') || {}).value || '').trim().toLowerCase();
  return jogos.filter(function(j){
    if(sistema && j.system !== sistema) return false;
    if(!procura) return true;
    return j.name.toLowerCase().indexOf(procura) !== -1
        || j.systemName.toLowerCase().indexOf(procura) !== -1
        || j.system.toLowerCase() === procura;
  });
}

// ── As duas metades da biblioteca ──────────────────────────────────────────
// «PC games» é a biblioteca de sempre; «Consoles» mostra só os jogos do
// emulador, com os filtros e as listas dos jogos de PC fora da frente. A
// escolha vai no endereço (`?ver=consolas`) para o menu Pages e um recarregar
// abrirem no mesmo sítio.
var corpo = document.getElementById('lib-body');
var botoesDeVista = document.querySelectorAll('#lib-vista .lv-btn');
var vista = new URLSearchParams(location.search).get('ver') === 'consolas' ? 'consolas' : 'pc';

function aplicarVista(){
  if(corpo) corpo.classList.toggle('vista-consolas', vista === 'consolas');
  botoesDeVista.forEach(function(b){
    var activo = b.dataset.vista === vista;
    b.classList.toggle('active', activo);
    b.setAttribute('aria-pressed', activo ? 'true' : 'false');
  });
  var rotulo = document.getElementById('tb-label');
  if(rotulo) rotulo.textContent = texto(vista === 'consolas' ? 'Library · Consoles' : 'Library');
  var caixaDeProcura = document.getElementById('search-box');
  if(caixaDeProcura) caixaDeProcura.placeholder = texto(vista === 'consolas' ? 'Search console games' : 'Search by name');
}

function mudarVista(nova){
  if(nova === vista) return;
  vista = nova;
  // Um jogo de PC aberto em detalhe taparia a prateleira das consolas.
  if(vista === 'consolas' && typeof window.closeDetail === 'function') window.closeDetail();
  try{
    var endereco = new URL(location.href);
    if(vista === 'consolas') endereco.searchParams.set('ver', 'consolas');
    else endereco.searchParams.delete('ver');
    history.replaceState(null, '', endereco.pathname + endereco.search);
  }catch(e){}
  aplicarVista();
  desenhar();
  if(inicio) inicio.scrollTop = 0;
}

botoesDeVista.forEach(function(b){
  b.addEventListener('click', function(){ mudarVista(b.dataset.vista); });
});

function desenharEmuladores(){
  var onde = document.getElementById('cs-emu-externos');
  if(!onde) return;
  var interno = document.getElementById('cs-emu-interno');
  if(interno && window.LudusEmulador){
    window.LudusEmulador.estado().then(function(e){
      interno.textContent = texto(e.installed ? 'Ready' : 'Not installed');
      interno.classList.toggle('pronto', !!e.installed);
    }).catch(function(){});
  }
  onde.textContent = '';
  Object.keys(emuladores).forEach(function(chave){
    var e = emuladores[chave];
    var linha = document.createElement('div');
    linha.className = 'cs-emu-linha';
    var nome = document.createElement('div');
    nome.className = 'cs-emu-nome';
    nome.setAttribute('translate', 'no');
    nome.textContent = e.name;
    var sistemas = document.createElement('div');
    sistemas.className = 'cs-emu-sistemas';
    sistemas.textContent = (e.systems || []).join(' · ');
    var estado = document.createElement('div');
    estado.className = 'cs-emu-estado' + (e.ready ? ' pronto' : '');
    estado.textContent = texto(e.ready ? 'Ready' : 'Not found');
    var botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'cs-botao';
    botao.textContent = texto(e.ready ? 'Change' : 'Locate');
    botao.setAttribute('aria-label', botao.textContent + ' ' + e.name);
    botao.addEventListener('click', async function(){
      botao.disabled = true;
      try{ if(await escolherEmulador(chave)){ desenharEmuladores(); desenhar(); } }
      finally{ botao.disabled = false; }
    });
    linha.appendChild(nome); linha.appendChild(sistemas); linha.appendChild(estado); linha.appendChild(botao);
    onde.appendChild(linha);
  });
}

function desenharChips(){
  var presentes = [];
  jogos.forEach(function(j){ if(presentes.indexOf(j.system) === -1) presentes.push(j.system); });
  chips.textContent = '';
  if(presentes.length < 2){ sistema = ''; return; }
  [''].concat(presentes).forEach(function(s){
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'cs-chip' + (s === sistema ? ' active' : '');
    b.textContent = s || texto('All');
    b.setAttribute('aria-pressed', s === sistema ? 'true' : 'false');
    b.addEventListener('click', function(){ sistema = s; desenharChips(); desenhar(); });
    chips.appendChild(b);
  });
}

function cartao(j, i){
  var el = document.createElement('div');
  el.className = 'cs-card';
  el.tabIndex = 0;
  el.style.animationDelay = Math.min(i * 22, 380) + 'ms';
  el.setAttribute('role', 'button');
  el.setAttribute('aria-label', texto('Play') + ' ' + j.name + ' (' + j.systemName + ')');

  var arte = document.createElement('div');
  arte.className = 'cs-arte';
  var sigla = document.createElement('span');
  sigla.className = 'cs-sigla';
  sigla.textContent = j.system;
  arte.appendChild(sigla);
  var url = capas[chaveDaCapa(j)];
  if(url){
    var img = document.createElement('img');
    img.loading = 'lazy'; img.alt = '';
    img.onerror = function(){ img.remove(); };
    img.src = url;
    arte.appendChild(img);
  }

  var selo = document.createElement('span');
  selo.className = 'cs-selo';
  selo.textContent = j.system;

  var info = document.createElement('div');
  info.className = 'cs-info';
  var nome = document.createElement('div');
  nome.className = 'cs-nome';
  // O nome de um jogo não se traduz: o tradutor da página fazia de
  // «Jogo de Disco» um «Game de Disco».
  nome.setAttribute('translate', 'no');
  nome.textContent = j.name;
  nome.title = j.file;
  var meta = document.createElement('div');
  meta.className = 'cs-meta';
  var onde = j.mode === 'ludus' ? texto('Plays in Ludus')
           : j.mode === 'externo' ? ((emuladores[j.emulator] || {}).name || texto('External emulator'))
           : texto('Not playable yet');
  meta.textContent = [onde, tamanho(j.size)].filter(Boolean).join(' · ');
  info.appendChild(nome); info.appendChild(meta);

  el.appendChild(arte); el.appendChild(selo); el.appendChild(info);

  if(j.source === 'meu'){
    var tirar = document.createElement('button');
    tirar.type = 'button';
    tirar.className = 'cs-tirar';
    tirar.title = texto('Remove from the library (the file stays on disk)');
    tirar.setAttribute('aria-label', tirar.title);
    tirar.textContent = '×';
    tirar.addEventListener('click', function(ev){ ev.stopPropagation(); remover(j); });
    el.appendChild(tirar);
  }

  el.addEventListener('click', function(){ jogar(j, el); });
  el.addEventListener('keydown', function(e){
    if(e.target !== el) return;
    if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); jogar(j, el); }
  });
  return el;
}

function desenhar(){
  var esconder = vista !== 'consolas';
  var lista = esconder ? [] : visiveis();
  prateleira.style.display = esconder ? 'none' : '';
  var nConsolas = document.getElementById('lv-n-consolas');
  if(nConsolas) nConsolas.textContent = jogos.length ? String(jogos.length) : '';
  var nPC = document.getElementById('lv-n-pc');
  var totalPC = (document.getElementById('stat-total') || {}).textContent || '';
  if(nPC) nPC.textContent = /^\d+$/.test(totalPC) ? totalPC : '';
  var semJogos = document.getElementById('cs-inicio');
  if(semJogos) semJogos.style.display = jogos.length ? 'none' : '';
  contagem.textContent = lista.length ? '(' + lista.length + ')' : '';
  grelha.textContent = '';
  if(!lista.length){
    if(jogos.length && !esconder){
      var vazio = document.createElement('div');
      vazio.className = 'cs-vazio';
      vazio.textContent = texto('No console game matches.');
      grelha.appendChild(vazio);
    }
    return;
  }
  lista.forEach(function(j, i){ grelha.appendChild(cartao(j, i)); });
}

async function buscarCapas(){
  var faltam = jogos.filter(function(j){ return !(chaveDaCapa(j) in capas); });
  if(!faltam.length) return;
  try{
    var d = await pedir('/api/gamebase/artwork-batch', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({items: faltam.slice(0, 200).map(function(j){ return {name: j.name, platform: j.system}; })})
    });
    var novas = 0;
    Object.keys(d.art || {}).forEach(function(chave){
      capas[chave] = d.art[chave] || '';
      if(d.art[chave]) novas++;
    });
    if(novas) desenhar();
  }catch(e){}
}

async function carregar(actualizar){
  try{
    var d = await pedir('/api/emulador/jogos' + (actualizar ? '?actualizar=1' : ''));
    if(!d.ok) return;
    jogos = d.games || [];
    emuladores = d.emulators || {};
    if(sistema && !jogos.some(function(j){ return j.system === sistema; })) sistema = '';
    desenharChips();
    desenharEmuladores();
    desenhar();
    buscarCapas();
  }catch(e){}
}

async function escolherEmulador(chave){
  var d = await pedir('/api/emulador/externos/' + encodeURIComponent(chave) + '/escolher', {method: 'POST'});
  if(d.cancelled) return false;
  if(!d.ok){ dizer(d.error || 'Could not set the emulator.', 'err'); return false; }
  emuladores = d.emulators || emuladores;
  return true;
}

var aLancar = false;
async function jogar(j, el){
  if(j.mode === 'ludus'){
    if(typeof window.go === 'function') window.go('/gamebase/jogar?id=' + encodeURIComponent(j.id));
    else window.location.href = '/gamebase/jogar?id=' + encodeURIComponent(j.id);
    return;
  }
  if(j.mode !== 'externo'){
    dizer('This file is too large to play inside Ludus.', 'err');
    return;
  }
  if(aLancar) return;
  aLancar = true;
  el.classList.add('a-abrir');
  try{
    var d = await pedir('/api/emulador/lancar/' + encodeURIComponent(j.id), {method: 'POST'});
    if(!d.ok && d.needsEmulator){
      var nome = (emuladores[d.needsEmulator] || {}).name || 'emulator';
      var pergunta = texto('This console needs') + ' ' + nome + '. '
                   + texto('Show Ludus where it is installed?');
      if(window.confirm(pergunta) && await escolherEmulador(d.needsEmulator)){
        d = await pedir('/api/emulador/lancar/' + encodeURIComponent(j.id), {method: 'POST'});
      }else{
        return;
      }
    }
    // Falta a BIOS da PS2: só a pessoa a pode copiar da sua consola.
    if(!d.ok && d.needsBios){
      if(!window.confirm(texto('PCSX2 needs the PlayStation 2 BIOS, which you copy from your own PS2. Ludus cannot download it. Choose the BIOS file now?'))) return;
      var b = await pedir('/api/emulador/externos/pcsx2/bios', {method: 'POST'});
      if(b.cancelled) return;
      if(!b.ok){ dizer(b.error || 'Could not use that file.', 'err'); return; }
      d = await pedir('/api/emulador/lancar/' + encodeURIComponent(j.id), {method: 'POST'});
    }
    if(d.ok) dizer(j.name + ' — ' + texto('opening in the emulator'), 'ok');
    else dizer(d.error || 'Could not open the game.', 'err');
  }catch(e){
    dizer('Could not open the game.', 'err');
  }finally{
    aLancar = false;
    el.classList.remove('a-abrir');
  }
}

async function remover(j){
  var d = await pedir('/api/emulador/remover/' + encodeURIComponent(j.id), {method: 'POST'});
  if(!d.ok){ dizer(d.error || 'Could not remove the game.', 'err'); return; }
  carregar(true);
}

var adicionarDoInicio = document.getElementById('cs-inicio-adicionar');
if(adicionarDoInicio && adicionar){
  adicionarDoInicio.addEventListener('click', function(){ adicionar.click(); });
}

if(adicionar){
  adicionar.addEventListener('click', async function(){
    adicionar.disabled = true;
    try{
      var d = await pedir('/api/emulador/adicionar', {method: 'POST'});
      if(d.cancelled) return;
      if(d.added) dizer('+' + d.added + ' ' + texto('console games added'), 'ok');
      else if((d.rejected || []).length) dizer('Ludus does not know which console those files are for.', 'err');
      await carregar(true);
    }catch(e){
      dizer('Could not add the games.', 'err');
    }finally{
      adicionar.disabled = false;
    }
  });
}

// A procura e os filtros são da página; aqui só se ouve o que mudou.
var caixa = document.getElementById('search-box');
if(caixa) caixa.addEventListener('input', desenhar);

// ── A pergunta da primeira entrada ─────────────────────────────────────────
// Uma vez por computador: «queres o emulador de consolas?». Quem diz que sim
// fica com ele instalado sem ter de ir à procura; quem diz que não é avisado
// outra vez só quando tentar abrir um jogo de consola. A marca vai no
// localStorage, como a das novidades, e só se grava depois de a pessoa
// responder — fechar a app a meio não conta como resposta.
var CHAVE_DA_PERGUNTA = 'ludus_emulador_perguntado';

function jaRespondeu(){
  try{ return localStorage.getItem(CHAVE_DA_PERGUNTA) === '1'; }catch(e){ return true; }
}
function marcarRespondido(){
  try{ localStorage.setItem(CHAVE_DA_PERGUNTA, '1'); }catch(e){}
}

function perguntarPeloEmulador(){
  var fundo = document.createElement('div');
  fundo.id = 'cs-pergunta';
  var cartaoP = document.createElement('div');
  cartaoP.className = 'cs-pergunta-cartao';
  cartaoP.setAttribute('role', 'dialog');
  cartaoP.setAttribute('aria-modal', 'true');
  cartaoP.setAttribute('aria-labelledby', 'cs-pergunta-titulo');
  var titulo = document.createElement('div');
  titulo.id = 'cs-pergunta-titulo';
  titulo.textContent = texto('Do you want the console emulator?');
  var corpoP = document.createElement('p');
  corpoP.textContent = texto('Ludus can play NES, SNES, Game Boy, GBA, Nintendo 64, DS, PlayStation and Sega games. The emulator is a one-time download of about 11 MB; you can also get it later from the Emulator page.');
  var barraP = document.createElement('div');
  barraP.className = 'cs-pergunta-barra'; barraP.hidden = true;
  var fillP = document.createElement('div'); barraP.appendChild(fillP);
  var botoes = document.createElement('div');
  botoes.className = 'cs-pergunta-botoes';
  var sim = document.createElement('button');
  sim.type = 'button'; sim.className = 'cs-botao principal'; sim.textContent = texto('Download emulator');
  var nao = document.createElement('button');
  nao.type = 'button'; nao.className = 'cs-botao'; nao.textContent = texto('Not now');
  botoes.appendChild(sim); botoes.appendChild(nao);
  cartaoP.appendChild(titulo); cartaoP.appendChild(corpoP); cartaoP.appendChild(barraP); cartaoP.appendChild(botoes);
  fundo.appendChild(cartaoP);
  document.body.appendChild(fundo);

  function fechar(){
    document.removeEventListener('keydown', teclado);
    fundo.remove();
  }
  function teclado(e){ if(e.key === 'Escape' && !sim.disabled){ marcarRespondido(); fechar(); } }
  document.addEventListener('keydown', teclado);
  nao.addEventListener('click', function(){ marcarRespondido(); fechar(); });
  sim.addEventListener('click', async function(){
    marcarRespondido();
    sim.disabled = true; nao.disabled = true; barraP.hidden = false;
    sim.textContent = texto('Downloading…');
    try{
      await window.LudusEmulador.instalar(function(feitos, total){
        fillP.style.width = (total ? Math.round(feitos * 100 / total) : 0) + '%';
      });
      fechar();
      dizer('Emulator installed. Open the Emulator page to play.', 'ok');
    }catch(e){
      corpoP.textContent = (e && e.message) || texto('Could not download the emulator.');
      barraP.hidden = true;
      sim.disabled = false; nao.disabled = false;
      sim.textContent = texto('Try again');
    }
  });
  sim.focus();
}

async function perguntaDaPrimeiraEntrada(){
  if(jaRespondeu() || !window.LudusEmulador) return;
  try{
    var e = await window.LudusEmulador.estado();
    if(e.installed){ marcarRespondido(); return; }
  }catch(erro){ return; }
  // As boas-vindas da versão vêm primeiro; duas janelas uma por cima da
  // outra à primeira entrada era o pior começo possível.
  (function esperar(){
    var novidades = document.getElementById('upd-back');
    if(novidades && !novidades.hidden){ setTimeout(esperar, 800); return; }
    perguntarPeloEmulador();
  })();
}

aplicarVista();
desenhar();
carregar(false);
perguntaDaPrimeiraEntrada();
// A contagem dos jogos de PC só existe depois de a biblioteca carregar.
setTimeout(desenhar, 1500);
})();
