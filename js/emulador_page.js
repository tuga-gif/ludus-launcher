(function(){
'use strict';

// A página do emulador, no desenho da Loja: um destaque com o jogo escolhido
// e as cores da capa por trás, a prateleira com todos os jogos e o estado
// de cada emulador.
// Os textos estão em português; o js/idioma.js traduz as frases inteiras. Os
// nomes dos jogos levam translate="no" para ficarem como são.

if(window.electronAPI){
  document.getElementById('em-root').style.paddingTop = '32px';
}

var $ = function(id){ return document.getElementById(id); };
var jogos = [], emuladores = {}, sistemas = {}, instalado = false, aInstalar = false;
var filtro = '', procura = '', capas = {}, escolhido = null;
var CHAVE_DOS_RECENTES = 'ludus_emulador_recentes';

// A proporção (largura/altura) da caixa de cada consola. É o pormenor que
// faz uma estante de jogos parecer uma estante de jogos.
var PROPORCAO = {
  NES: 0.72, SNES: 1.38, N64: 1.38, GB: 1, GBC: 1, GBA: 1, NDS: 0.9,
  PS1: 1, PS2: 0.7, PSP: 0.58, GCN: 0.71, WII: 0.71, MD: 0.72, SMS: 0.72, GG: 0.9
};

function ir(href){
  var veu = $('fo');
  if(veu) veu.classList.add('go');
  setTimeout(function(){ window.location.href = href; }, 220);
}
function avisar(mensagem, tipo){
  if(window.LudusIlha && window.LudusIlha.mostrar(mensagem, {tipo: tipo || 'info'})) return;
  $('em-estado-txt').textContent = mensagem;
}
async function pedir(url, opcoes){
  var r = await fetch(url, opcoes);
  var d = await r.json().catch(function(){ return {}; });
  d.__status = r.status;
  return d;
}
function elemento(tag, classe, conteudo){
  var el = document.createElement(tag);
  if(classe) el.className = classe;
  if(conteudo != null) el.textContent = conteudo;
  return el;
}
function botao(classe, texto){
  var b = elemento('button', classe, texto);
  b.type = 'button';
  return b;
}
function nomeDeJogo(tag, classe, nome){
  var el = elemento(tag, classe, nome);
  el.setAttribute('translate', 'no');
  return el;
}
function chaveDaCapa(j){ return (j.name + '|' + j.system).toLowerCase(); }
function externoDe(j){ return emuladores[j.emulator] || {}; }
function ondeAbre(j){
  if(j.mode === 'ludus') return 'Abre no Ludus';
  if(j.mode === 'externo') return 'Abre no ' + (externoDe(j).name || 'emulador externo');
  return 'Grande de mais para o Ludus';
}
function haQuantoTempo(ms){
  var s = Math.max(1, Math.round((Date.now() - ms) / 1000));
  if(s < 3600) return 'há ' + Math.max(1, Math.round(s / 60)) + ' min';
  if(s < 86400) return 'há ' + Math.round(s / 3600) + ' h';
  var d = Math.round(s / 86400);
  return d === 1 ? 'ontem' : 'há ' + d + ' dias';
}

// ── Os jogos jogados por último ─────────────────────────────────────────────

function recentes(){
  try{
    var lista = JSON.parse(localStorage.getItem(CHAVE_DOS_RECENTES) || '[]');
    return Array.isArray(lista) ? lista : [];
  }catch(e){ return []; }
}
function lembrar(j){
  var lista = recentes().filter(function(r){ return r.id !== j.id; });
  lista.unshift({id: j.id, quando: Date.now()});
  try{ localStorage.setItem(CHAVE_DOS_RECENTES, JSON.stringify(lista.slice(0, 12))); }catch(e){}
}
function quandoJogado(j){
  var r = recentes().find(function(x){ return x.id === j.id; });
  return r ? r.quando : 0;
}
// Os jogados primeiro, pela última vez; depois o resto por nome.
function ordenados(){
  var marcas = {};
  recentes().forEach(function(r){ marcas[r.id] = r.quando; });
  return jogos.slice().sort(function(a, b){
    return (marcas[b.id] || 0) - (marcas[a.id] || 0) || a.name.localeCompare(b.name);
  });
}

// ── Estado do emulador do Ludus ─────────────────────────────────────────────

// O que falta para abrir todos os jogos deste PC: o emulador do Ludus e os
// externos que os jogos pedem e que o Ludus sabe instalar sozinho.
function emFalta(){
  var externos = [];
  jogos.forEach(function(j){
    var e = externoDe(j);
    if(j.mode === 'externo' && !e.ready && e.auto && externos.indexOf(j.emulator) === -1) externos.push(j.emulator);
  });
  var precisaInterno = !instalado && (!jogos.length || jogos.some(function(j){ return j.mode === 'ludus'; }));
  var mb = (precisaInterno ? 11 : 0) + externos.reduce(function(soma, k){ return soma + (emuladores[k].autoSizeMB || 0); }, 0);
  return {ludus: precisaInterno, externos: externos, mb: mb};
}

function pintarEstado(){
  desenharConsolas();
  if(aInstalar) return;
  var falta = emFalta();
  var nada = !falta.ludus && !falta.externos.length;
  $('em-ponto').className = 'em-ponto' + (nada ? ' pronto' : '');
  $('em-estado-txt').textContent = nada ? 'Instalações automáticas concluídas' : 'Falta instalar ' +
    [falta.ludus ? 'o emulador do Ludus' : ''].concat(falta.externos.map(function(k){ return 'o ' + emuladores[k].name; }))
      .filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' e $1');
  $('em-instalar').hidden = nada;
  $('em-instalar').textContent = 'Instalar tudo (' + falta.mb + ' MB)';
}

// Um clique e o Ludus trata de tudo, um a seguir ao outro, com o progresso
// na barra de cima. Se um falhar, os outros continuam e diz-se qual foi.
async function instalarTudo(){
  if(aInstalar) return;
  var falta = emFalta();
  var barra = $('em-progresso'), fill = $('em-progresso-fill'), txt = $('em-estado-txt');
  aInstalar = true;
  barra.hidden = false;
  $('em-instalar').hidden = true;
  var falhas = [];
  try{
    if(falta.ludus){
      txt.textContent = 'A instalar o emulador do Ludus…';
      try{
        await window.LudusEmulador.instalar(function(feitos, total){
          fill.style.width = (total ? Math.round(feitos * 100 / total) : 0) + '%';
        });
        instalado = true;
      }catch(e){ falhas.push('emulador do Ludus'); }
    }
    for(var i = 0; i < falta.externos.length; i++){
      var chave = falta.externos[i], nome = emuladores[chave].name;
      fill.style.width = '0%';
      try{
        await instalarExterno(chave, function(feitos, total, fase){
          fill.style.width = (total ? Math.round(feitos * 100 / total) : 0) + '%';
          txt.textContent = nome + ': ' + textoDoProgresso(feitos, total, fase).toLowerCase();
        });
      }catch(e){ falhas.push(nome); }
    }
  }finally{
    aInstalar = false;
    barra.hidden = true;
    pintarEstado();
    desenharInfo();
  }
  if(falhas.length) avisar('Não foi possível instalar: ' + falhas.join(', ') + '. Tenta outra vez.', 'err');
  else avisar('Tudo instalado', 'ok');
}

async function instalar(){
  if(aInstalar) return instalado;
  aInstalar = true;
  var barra = $('em-progresso'), fill = $('em-progresso-fill');
  barra.hidden = false;
  $('em-instalar').hidden = true;
  $('em-estado-txt').textContent = 'A descarregar o emulador…';
  try{
    await window.LudusEmulador.instalar(function(feitos, total){
      fill.style.width = (total ? Math.round(feitos * 100 / total) : 0) + '%';
    });
    instalado = true;
  }catch(e){
    avisar(e.message || 'Não foi possível descarregar o emulador.', 'err');
  }finally{
    aInstalar = false;
    barra.hidden = true;
    pintarEstado();
    desenharDestaque();
  }
  return instalado;
}

// ── Diálogo ─────────────────────────────────────────────────────────────────

var antesDoDialogo = null;
function abrirDialogo(titulo){
  antesDoDialogo = document.activeElement;
  $('em-dialogo-titulo').textContent = titulo;
  $('em-dialogo-corpo').textContent = '';
  $('em-dialogo').hidden = false;
  return $('em-dialogo-corpo');
}
function fecharDialogo(){
  $('em-dialogo').hidden = true;
  if(antesDoDialogo && antesDoDialogo.focus) antesDoDialogo.focus();
}
$('em-fechar').addEventListener('click', fecharDialogo);
$('em-dialogo').addEventListener('click', function(e){ if(e.target === this) fecharDialogo(); });
document.addEventListener('keydown', function(e){
  if(e.key === 'Escape' && !$('em-dialogo').hidden) fecharDialogo();
});

function barraDeProgresso(corpo){
  var barra = elemento('div', 'em-progresso'); barra.hidden = true;
  var fill = elemento('div', 'em-progresso-fill'); barra.appendChild(fill);
  corpo.appendChild(barra);
  return {barra: barra, fill: fill};
}

// Falta o emulador do Ludus: descarrega-se ali e o jogo segue.
function pedirInstalacao(depois){
  var corpo = abrirDialogo('Descarregar o emulador');
  corpo.appendChild(elemento('p', 'em-dialogo-texto',
    'Para abrir jogos de consola, o Ludus descarrega o emulador dele uma vez, cerca de 11 MB. A partir daí os jogos abrem sem internet.'));
  var progresso = barraDeProgresso(corpo);
  var erro = elemento('p', 'em-dialogo-erro'); erro.hidden = true; corpo.appendChild(erro);
  var botoes = elemento('div', 'em-dialogo-botoes');
  var sim = botao('em-botao principal', 'Descarregar e jogar');
  var nao = botao('em-botao fantasma', 'Agora não');
  botoes.appendChild(sim); botoes.appendChild(nao); corpo.appendChild(botoes);
  nao.addEventListener('click', fecharDialogo);
  sim.addEventListener('click', async function(){
    sim.disabled = true; nao.disabled = true; erro.hidden = true; progresso.barra.hidden = false;
    sim.textContent = 'A descarregar…';
    try{
      await window.LudusEmulador.instalar(function(feitos, total){
        progresso.fill.style.width = (total ? Math.round(feitos * 100 / total) : 0) + '%';
      });
      instalado = true; pintarEstado(); depois();
    }catch(e){
      erro.textContent = e.message || 'Não foi possível descarregar o emulador.';
      erro.hidden = false; progresso.barra.hidden = true;
      sim.disabled = false; nao.disabled = false; sim.textContent = 'Tentar outra vez';
    }
  });
  sim.focus();
}

async function escolherExterno(chave){
  var d = await pedir('/api/emulador/externos/' + encodeURIComponent(chave) + '/escolher', {method: 'POST'});
  if(d.cancelled) return false;
  if(!d.ok){ avisar(d.error || 'Não foi possível guardar o emulador.', 'err'); return false; }
  emuladores = d.emulators || emuladores;
  desenharTudo();
  return true;
}

// O Ludus descarrega a versão portátil oficial do emulador, confirma o
// SHA-256 e guarda o caminho. `aoAvancar(feitos, total, fase)` desenha o
// progresso de quem chamou. Resolve quando acabar; rejeita com a razão.
async function instalarExterno(chave, aoAvancar){
  emuladores = await window.LudusEmulador.instalarExterno(chave, aoAvancar);
  desenharTudo();
}

function textoDoProgresso(feitos, total, fase){
  if(fase === 'a extrair') return 'A extrair…';
  if(!total) return 'A descarregar…';
  return 'A descarregar… ' + Math.round(feitos * 100 / total) + '%';
}

// Falta o emulador externo desta consola. O caminho curto é o Ludus tratar
// de tudo; os outros dois ficam para quem preferir fazer à mão.
function pedirEmuladorExterno(chave, depois){
  var e = emuladores[chave] || {};
  var nome = e.name || 'emulador';
  var consolas = (e.systems || []).map(function(s){ return sistemas[s] || s; }).join(' e ');
  var corpo = abrirDialogo('Falta o ' + nome);
  corpo.appendChild(elemento('p', 'em-dialogo-texto',
    (consolas ? 'Os jogos de ' + consolas + ' abrem no ' + nome : 'Este jogo abre no ' + nome) +
    ', um emulador gratuito que se instala à parte. Depois de instalado, o Ludus abre o jogo nele, já carregado.'));
  if(e.auto){
    corpo.appendChild(elemento('p', 'em-dialogo-texto',
      'O Ludus pode descarregar a versão oficial (cerca de ' + e.autoSizeMB + ' MB), confirmar que é a verdadeira e deixá-la pronta.'));
    var progresso = barraDeProgresso(corpo);
    var estadoTxt = elemento('p', 'em-dialogo-texto em-dialogo-progresso'); estadoTxt.hidden = true;
    corpo.appendChild(estadoTxt);
    var erro = elemento('p', 'em-dialogo-erro'); erro.hidden = true; corpo.appendChild(erro);
    var botoesAuto = elemento('div', 'em-dialogo-botoes');
    var auto = botao('em-botao principal', 'Instalar automaticamente');
    var manual = botao('em-botao fantasma', 'Prefiro instalar à mão');
    botoesAuto.appendChild(auto); botoesAuto.appendChild(manual);
    corpo.appendChild(botoesAuto);
    auto.addEventListener('click', async function(){
      auto.disabled = true; manual.disabled = true; erro.hidden = true;
      progresso.barra.hidden = false; estadoTxt.hidden = false;
      try{
        await instalarExterno(chave, function(feitos, total, fase){
          progresso.fill.style.width = (total ? Math.round(feitos * 100 / total) : 0) + '%';
          estadoTxt.textContent = textoDoProgresso(feitos, total, fase);
        });
        fecharDialogo();
        avisar(nome + ' instalado', 'ok');
        if(depois) depois();
      }catch(x){
        erro.textContent = x.message; erro.hidden = false;
        progresso.barra.hidden = true; estadoTxt.hidden = true;
        auto.disabled = false; manual.disabled = false; auto.textContent = 'Tentar outra vez';
      }
    });
    manual.addEventListener('click', function(){ botoesAuto.remove(); passosManuais(); });
    auto.focus();
    return;
  }
  passosManuais();

  function passosManuais(){
  var passos = elemento('ol', 'em-passos');
  ['Instala o ' + nome + ' a partir do site oficial.',
   'Volta aqui e carrega em «Já instalei».',
   'Escolhe o ficheiro .exe do ' + nome + '. O Ludus guarda o caminho.'
  ].forEach(function(t){ passos.appendChild(elemento('li', '', t)); });
  corpo.appendChild(passos);
  var botoes = elemento('div', 'em-dialogo-botoes');
  var site = botao('em-botao principal', 'Abrir o site do ' + nome);
  var jaTenho = botao('em-botao', 'Já instalei');
  var nao = botao('em-botao fantasma', 'Cancelar');
  botoes.appendChild(site); botoes.appendChild(jaTenho); botoes.appendChild(nao);
  corpo.appendChild(botoes);
  // O Electron manda os endereços http(s) para o browser do sistema.
  site.addEventListener('click', function(){ if(e.download) window.open(e.download, '_blank'); });
  jaTenho.addEventListener('click', async function(){
    jaTenho.disabled = true;
    try{ if(await escolherExterno(chave)){ fecharDialogo(); if(depois) depois(); } }
    finally{ jaTenho.disabled = false; }
  });
  nao.addEventListener('click', fecharDialogo);
  site.focus();
  }
}

// O PCSX2 e o Dolphin precisam das bibliotecas do Visual C++, que num Windows
// acabado de instalar podem não estar lá. O instalador é da Microsoft e pede
// permissão de administrador. Só avançar depois da confirmação.
function pedirVisualCpp(nome, endereco, depois, chave){
  var corpo = abrirDialogo('Falta o Visual C++ da Microsoft');
  corpo.appendChild(elemento('p', 'em-dialogo-texto',
    'O ' + (nome || 'emulador') + ' precisa dele para abrir e este PC ainda não o tem. É gratuito e instala-se uma vez.'));
  var botoes = elemento('div', 'em-dialogo-botoes');
  var auto = botao('em-botao principal', 'Baixar, instalar e jogar');
  var abrir = botao('em-botao', 'Descarregar da Microsoft');
  var progresso = elemento('p','em-dialogo-texto','O Ludus verifica a assinatura da Microsoft. O Windows pode pedir autorização.');
  corpo.appendChild(progresso);
  var pronto = botao('em-botao', 'Já instalei');
  var nao = botao('em-botao fantasma', 'Cancelar');
  const opcoes=[auto, abrir, pronto, nao];
  opcoes.forEach(function(b){ botoes.appendChild(b); });
  auto.addEventListener('click',async function(){
    opcoes.forEach(b=>b.disabled=true);
    progresso.textContent='Baixando e instalando o Visual C++…';
    try {
      await window.LudusEmulador.instalarRuntime(chave);
      if(!progresso.isConnected || corpo.closest('[hidden]')) return;
      fecharDialogo();
      depois();
    }catch(e){progresso.textContent=e.message;opcoes.forEach(b=>b.disabled=false);}
  });
  corpo.appendChild(botoes);
  abrir.addEventListener('click', function(){ window.open(endereco, '_blank'); });
  pronto.addEventListener('click', function(){ fecharDialogo(); depois(); });
  nao.addEventListener('click', fecharDialogo);
  auto.focus();
}

// O PCSX2 não arranca sem a BIOS da PS2, que é da Sony: o Ludus não a pode
// dar, só pô-la no sítio certo depois de a pessoa a copiar da sua consola.
function pedirBios(guia, depois){
  var corpo = abrirDialogo('Falta a BIOS da PlayStation 2');
  corpo.appendChild(elemento('p', 'em-dialogo-texto',
    'O PCSX2 precisa da BIOS da PS2 para arrancar. Por razões legais o Ludus não a pode descarregar: '
    + 'tens de a copiar de uma PlayStation 2 que seja tua.'));
  var passos = elemento('ol', 'em-passos');
  ['Copia a BIOS da tua PS2. O guia oficial do PCSX2 explica como.',
   'Carrega em «Escolher a BIOS» e indica o ficheiro (tem entre 4 e 8 MB).',
   'O Ludus põe-no na pasta do PCSX2 e abre o jogo.'
  ].forEach(function(t){ passos.appendChild(elemento('li', '', t)); });
  corpo.appendChild(passos);
  var erro = elemento('p', 'em-dialogo-erro'); erro.hidden = true; corpo.appendChild(erro);
  var botoes = elemento('div', 'em-dialogo-botoes');
  var escolher = botao('em-botao principal', 'Escolher a BIOS');
  var ver = botao('em-botao', 'Ver o guia');
  var pasta = botao('em-botao', 'Abrir a pasta da BIOS');
  var nao = botao('em-botao fantasma', 'Cancelar');
  [escolher, ver, pasta, nao].forEach(function(b){ botoes.appendChild(b); });
  corpo.appendChild(botoes);
  escolher.addEventListener('click', async function(){
    escolher.disabled = true; erro.hidden = true;
    try{
      var d = await pedir('/api/emulador/externos/pcsx2/bios', {method: 'POST'});
      if(d.cancelled) return;
      if(!d.ok){ erro.textContent = d.error || 'Não foi possível usar esse ficheiro.'; erro.hidden = false; return; }
      fecharDialogo();
      avisar('BIOS instalada', 'ok');
      if(depois) depois();
    }finally{ escolher.disabled = false; }
  });
  // O Electron manda os endereços http(s) para o browser do sistema.
  ver.addEventListener('click', function(){ if(guia) window.open(guia, '_blank'); });
  pasta.addEventListener('click', async function(){
    var d = await pedir('/api/emulador/externos/pcsx2/pasta-da-bios', {method: 'POST'});
    if(!d.ok){ erro.textContent = d.error || 'Não foi possível abrir a pasta.'; erro.hidden = false; }
  });
  nao.addEventListener('click', fecharDialogo);
  escolher.focus();
}

var aAbrir = false;
async function lancarNoExterno(j){
  if(aAbrir) return;
  aAbrir = true;
  try{ await prepararExterno(j); }
  catch(e){ avisar(e.message || 'Não foi possível abrir o jogo.', 'err'); }
  finally{ aAbrir = false; }
}

async function prepararExterno(j){
  var e = externoDe(j);
  if(!e.ready){ pedirEmuladorExterno(j.emulator, function(){ lancarNoExterno(j); }); return; }
  // Extrair um jogo de vários GB demora: sem isto parecia que nada acontecia.
  if(/\.(zip|7z|rar)$/i.test(j.file || '')) avisar('A extrair ' + j.name + '. Pode demorar uns minutos…', 'info');
  var d = await pedir('/api/emulador/lancar/' + encodeURIComponent(j.id), {method: 'POST'});
  if(!d.ok && d.needsEmulator){ pedirEmuladorExterno(d.needsEmulator, function(){ lancarNoExterno(j); }); return; }
  if(!d.ok && d.needsRuntime){ pedirVisualCpp(e.name, d.needsRuntime, function(){ lancarNoExterno(j); },j.emulator); return; }
  if(!d.ok && d.needsBios){ pedirBios(d.biosGuide, function(){ lancarNoExterno(j); }); return; }
  if(d.ok){ fecharDialogo(); lembrar(j); desenharTudo(); avisar('A abrir ' + j.name + ' no ' + (e.name || 'emulador'), 'ok'); }
  else avisar(d.error || 'Não foi possível abrir o jogo.', 'err');
}

function jogar(j){
  if(j.mode === 'ludus'){
    var abrir = function(){ lembrar(j); ir('/gamebase/jogar?id=' + encodeURIComponent(j.id)); };
    if(!instalado){ pedirInstalacao(abrir); return; }
    abrir();
    return;
  }
  if(j.mode === 'externo'){ lancarNoExterno(j); return; }
  avisar('Este ficheiro é grande de mais para jogar no Ludus.', 'err');
}

// ── As capas ────────────────────────────────────────────────────────────────

// Sem capa fica uma caixa com o nome do jogo: continua a ler-se como uma caixa
// de jogo, em vez de um quadrado cinzento.
function pintarCapa(j, onde){
  onde.textContent = '';
  onde.classList.remove('com-capa');
  var vazia = elemento('span', 'em-capa-vazia');
  vazia.appendChild(elemento('span', 'em-capa-consola', sistemas[j.system] || j.system));
  vazia.appendChild(nomeDeJogo('span', 'em-capa-nome', j.name));
  onde.appendChild(vazia);
  var url = capas[chaveDaCapa(j)];
  if(url){
    var img = document.createElement('img');
    img.alt = ''; img.decoding = 'async';
    img.onload = function(){ onde.classList.add('com-capa'); };
    img.onerror = function(){ img.remove(); };
    img.src = url;
    onde.appendChild(img);
  }
}
function urlDeFundo(url){
  return 'url("' + url.replace(/["\\\s()']/g, encodeURIComponent) + '")';
}

// ── A prateleira ────────────────────────────────────────────────────────────

var semMovimento = window.matchMedia && (window.ludusReduzMovimento ? window.ludusReduzMovimento() : window.matchMedia('(prefers-reduced-motion: reduce)').matches);
var visiveis = [], indice = 0;
// `/emulador?jogo=<id>` abre com esse jogo escolhido (vem da página do GameBase).
var jogoPedido = (function(){
  try{ return new URLSearchParams(location.search).get('jogo') || ''; }catch(e){ return ''; }
})();

function filtrados(){
  var q = procura.toLowerCase();
  return ordenados().filter(function(j){
    return (!filtro || j.system === filtro) && (!q || j.name.toLowerCase().indexOf(q) !== -1);
  });
}

function marcarEscolhida(rolar){
  var caixas = $('em-carrossel').children;
  for(var i = 0; i < caixas.length; i++){
    caixas[i].classList.toggle('escolhida', i === indice);
    caixas[i].setAttribute('aria-selected', i === indice ? 'true' : 'false');
    caixas[i].tabIndex = -1;
  }
  var c = caixas[indice];
  if(rolar && c && c.scrollIntoView){
    c.scrollIntoView({block: 'nearest', inline: 'nearest', behavior: semMovimento ? 'auto' : 'smooth'});
  }
}

function desenharCarrossel(){
  var onde = $('em-carrossel');
  var anterior = (visiveis[indice] && visiveis[indice].id) || jogoPedido;
  visiveis = filtrados();
  onde.textContent = '';
  var achado = visiveis.findIndex(function(j){ return j.id === anterior; });
  indice = achado >= 0 ? achado : 0;
  if(achado >= 0 && anterior === jogoPedido){
    jogoPedido = '';
    setTimeout(function(){ marcarEscolhida(true); }, 60);
  }
  visiveis.forEach(function(j, i){
    var caixa = botao('em-caixa');
    caixa.setAttribute('role', 'option');
    caixa.setAttribute('aria-label', j.name + ', ' + j.systemName);
    caixa.style.setProperty('--prop', PROPORCAO[j.system] || 0.75);
    var capa = elemento('span', 'em-caixa-capa');
    pintarCapa(j, capa);
    caixa.appendChild(capa);
    caixa.appendChild(nomeDeJogo('span', 'em-caixa-nome', j.name));
    caixa.appendChild(elemento('span', 'em-caixa-sub', j.systemName));
    caixa.addEventListener('click', function(){ if(i === indice) jogar(j); else irPara(i); });
    onde.appendChild(caixa);
  });
  $('em-contagem').textContent = jogos.length ? String(visiveis.length) : '';
  $('em-sem-resultados').hidden = !jogos.length || visiveis.length > 0;
  marcarEscolhida(false);
  desenharInfo();
}

function irPara(i){
  if(!visiveis.length) return;
  indice = (i + visiveis.length) % visiveis.length;
  marcarEscolhida(true);
  desenharInfo();
}

// ── O destaque ──────────────────────────────────────────────────────────────

// O fundo do destaque é a própria capa, desfocada. Há duas camadas para que a
// troca de jogo seja um esbater e não um salto.
var fundoActual = 0, fundoUrl = null;
function mudarFundo(j){
  var url = (j && capas[chaveDaCapa(j)]) || '';
  if(url === fundoUrl) return;
  fundoUrl = url;
  var camadas = document.querySelectorAll('#em-fundo span');
  if(camadas.length < 2) return;
  fundoActual = 1 - fundoActual;
  var nova = camadas[fundoActual], velha = camadas[1 - fundoActual];
  nova.style.backgroundImage = url ? urlDeFundo(url) : '';
  nova.classList.toggle('activa', !!url);
  velha.classList.remove('activa');
}

function etiqueta(texto, classe){ return elemento('span', 'em-chip' + (classe ? ' ' + classe : ''), texto); }

function desenharInfo(){
  var j = visiveis[indice];
  var semJogos = !jogos.length;
  $('em-vazio').hidden = !semJogos;
  $('em-destaque').hidden = semJogos;
  $('em-biblioteca').hidden = semJogos;
  mudarFundo(semJogos ? null : j);
  if(semJogos) return;
  var etiquetas = $('em-etiquetas'), extra = $('em-accoes-extra'), nota = $('em-nota'), capa = $('em-capa-grande');
  etiquetas.textContent = ''; extra.textContent = ''; nota.textContent = '';
  if(!j){
    $('em-titulo').removeAttribute('translate');
    $('em-titulo').textContent = 'Nenhum jogo com esse nome';
    $('em-consola').textContent = 'Experimenta outro nome ou outra consola.';
    $('em-jogar').hidden = true;
    capa.hidden = true;
    return;
  }
  $('em-jogar').hidden = false;
  capa.hidden = false;
  capa.style.setProperty('--prop', PROPORCAO[j.system] || 0.75);
  pintarCapa(j, capa);

  etiquetas.appendChild(etiqueta(j.systemName));
  var pronto = j.mode === 'ludus' ? instalado : j.mode === 'externo' && !!externoDe(j).ready;
  etiquetas.appendChild(etiqueta(ondeAbre(j), pronto ? 'pronta' : ''));
  $('em-titulo').setAttribute('translate', 'no');
  $('em-titulo').textContent = j.name;

  var quando = quandoJogado(j);
  $('em-consola').textContent = quando ? 'Jogado ' + haQuantoTempo(quando) : 'Ainda não jogado';

  if(j.mode === 'externo' && !externoDe(j).ready){
    var e = externoDe(j);
    var b = botao('em-botao', e.auto
      ? 'Instalar o ' + (e.name || 'emulador') + (e.autoSizeMB ? ' · ' + e.autoSizeMB + ' MB' : '')
      : 'Configurar o ' + (e.name || 'emulador'));
    b.addEventListener('click', function(){ pedirEmuladorExterno(j.emulator); });
    extra.appendChild(b);
    nota.textContent = 'Este jogo abre no ' + (e.name || 'emulador') + ', que ainda não está instalado.';
  }else if(j.mode === 'ludus' && !instalado){
    nota.textContent = 'O emulador do Ludus descarrega-se na primeira vez, cerca de 11 MB.';
  }else if(j.mode !== 'ludus' && j.mode !== 'externo'){
    nota.textContent = 'Este ficheiro é grande de mais para jogar no Ludus.';
  }
  var tirar = botao('em-botao fantasma', 'Remover');
  tirar.addEventListener('click', function(){ pedirRemocao(j); });
  extra.appendChild(tirar);
}

// ── Remover e desinstalar ───────────────────────────────────────────────────

function confirmar(titulo, texto, botoes){
  var corpo = abrirDialogo(titulo);
  corpo.appendChild(elemento('p', 'em-dialogo-texto', texto));
  var erro = elemento('p', 'em-dialogo-erro'); erro.hidden = true; corpo.appendChild(erro);
  var fila = elemento('div', 'em-dialogo-botoes');
  botoes.forEach(function(b){
    var el = botao('em-botao' + (b.classe ? ' ' + b.classe : ''), b.texto);
    el.addEventListener('click', async function(){
      if(!b.accao){ fecharDialogo(); return; }
      var todos = fila.querySelectorAll('button');
      todos.forEach(function(x){ x.disabled = true; });
      erro.hidden = true;
      try{ await b.accao(); fecharDialogo(); }
      catch(e){ erro.textContent = e.message || 'Não foi possível.'; erro.hidden = false; }
      finally{ todos.forEach(function(x){ x.disabled = false; }); }
    });
    fila.appendChild(el);
  });
  corpo.appendChild(fila);
  var primeiro = fila.querySelector('button');
  if(primeiro) primeiro.focus();
}

async function removerJogo(j, apagar){
  var d = await pedir('/api/emulador/remover/' + encodeURIComponent(j.id), {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({apagar: apagar})
  });
  if(!d.ok) throw new Error(d.error || 'Não foi possível remover o jogo.');
  avisar(apagar ? j.name + ' foi para a Reciclagem' : j.name + ' saiu da lista', 'ok');
  await carregar(true);
}

function pedirRemocao(j){
  var reciclar = {texto: 'Mandar para a Reciclagem', classe: 'perigo', accao: function(){ return removerJogo(j, true); }};
  var cancelar = {texto: 'Cancelar', classe: 'fantasma'};
  if(j.source === 'meu'){
    confirmar('Remover ' + j.name,
      'Podes só tirar o jogo desta lista (o ficheiro fica onde está) ou mandar também o ficheiro para a Reciclagem.',
      [{texto: 'Tirar da lista', accao: function(){ return removerJogo(j, false); }}, reciclar, cancelar]);
  }else{
    confirmar('Remover ' + j.name,
      'O ficheiro está na pasta do GameBase e vai para a Reciclagem do Windows. Se mudares de ideias, podes restaurá-lo de lá.',
      [reciclar, cancelar]);
  }
}

async function desinstalarDoLudus(){
  var d = await pedir('/api/emulador/desinstalar', {method: 'POST'});
  if(!d.ok) throw new Error(d.error || 'Não foi possível desinstalar.');
  instalado = false;
  avisar('Emulador do Ludus desinstalado', 'ok');
  pintarEstado(); desenharInfo();
}

async function desinstalarExterno(chave){
  var d = await pedir('/api/emulador/externos/' + encodeURIComponent(chave) + '/desinstalar', {method: 'POST'});
  if(!d.ok) throw new Error(d.error || 'Não foi possível desinstalar.');
  emuladores = d.emulators || emuladores;
  var nome = (emuladores[chave] || {}).name || 'Emulador';
  avisar(d.note || (d.how === 'esquecido' ? 'O Ludus deixou de usar o ' + nome : nome + ' desinstalado'), 'ok');
  desenharTudo();
}

function pedirDesinstalacao(chave){
  var cancelar = {texto: 'Cancelar', classe: 'fantasma'};
  if(!chave){
    confirmar('Desinstalar o emulador do Ludus',
      'Apaga os ficheiros do emulador (cerca de 11 MB). Os teus jogos e os saves ficam. Para voltar a jogar, o Ludus descarrega-o outra vez.',
      [{texto: 'Desinstalar', classe: 'perigo', accao: desinstalarDoLudus}, cancelar]);
    return;
  }
  var e = emuladores[chave] || {};
  if(e.managed){
    confirmar('Desinstalar o ' + e.name,
      'Apaga o ' + e.name + ' que o Ludus instalou. Os teus jogos ficam. As definições e os saves que o ' + e.name + ' guardou na pasta dele também saem.',
      [{texto: 'Desinstalar', classe: 'perigo', accao: function(){ return desinstalarExterno(chave); }}, cancelar]);
  }else{
    confirmar('Deixar de usar o ' + e.name,
      'Escolheste este ' + e.name + ' à mão, por isso o Ludus não o apaga: só deixa de o usar. Para o tirar do PC, usa Definições › Aplicações do Windows.',
      [{texto: 'Deixar de usar', accao: function(){ return desinstalarExterno(chave); }}, cancelar]);
  }
}
// O nome que o resto do guião usa para redesenhar a informação.
var desenharDestaque = desenharInfo;

// ── Os emuladores ───────────────────────────────────────────────────────────

function cartaoDeEmulador(nome, consolas, pronto, botaoTxt, accao, tirar){
  var n = jogos.filter(function(j){ return consolas.indexOf(j.system) !== -1; }).length;
  var c = elemento('div', 'em-cartao-emu' + (pronto ? ' pronto' : ''));
  var topo = elemento('div', 'em-cartao-topo');
  topo.appendChild(elemento('span', 'em-cartao-nome', nome));
  topo.appendChild(elemento('span', 'em-cartao-estado', pronto ? 'Pronto' : 'Por instalar'));
  c.appendChild(topo);
  c.appendChild(elemento('p', 'em-cartao-consolas', consolas.map(function(s){ return sistemas[s] || s; }).join(' · ')));
  var fundo = elemento('div', 'em-cartao-fundo');
  fundo.appendChild(elemento('span', 'em-cartao-n', n === 1 ? '1 jogo' : n + ' jogos'));
  if(!pronto && botaoTxt){
    var b = botao('em-botao pequeno', botaoTxt);
    b.addEventListener('click', accao);
    fundo.appendChild(b);
  }else if(pronto && tirar){
    var t = botao('em-botao pequeno fantasma', tirar.texto);
    t.addEventListener('click', tirar.accao);
    fundo.appendChild(t);
  }else if(pronto){
    fundo.appendChild(elemento('span', 'em-cartao-n', 'Instalado no Windows'));
  }
  c.appendChild(fundo);
  return c;
}

function desenharConsolas(){
  var onde = $('em-consolas');
  if(!onde) return;
  onde.textContent = '';
  var deFora = {};
  Object.keys(emuladores).forEach(function(k){
    (emuladores[k].systems || []).forEach(function(s){ deFora[s] = k; });
  });
  var nativas = Object.keys(sistemas).filter(function(s){ return !deFora[s]; });
  onde.appendChild(cartaoDeEmulador('Emulador do Ludus', nativas, instalado,
    aInstalar ? '' : 'Instalar · 11 MB', function(){ instalar(); },
    {texto: 'Desinstalar', accao: function(){ pedirDesinstalacao(''); }}));
  Object.keys(emuladores).forEach(function(k){
    var e = emuladores[k];
    var tirar = e.managed ? {texto: 'Desinstalar', accao: function(){ pedirDesinstalacao(k); }}
      : e.chosen ? {texto: 'Deixar de usar', accao: function(){ pedirDesinstalacao(k); }} : null;
    onde.appendChild(cartaoDeEmulador(e.name || k, e.systems || [], !!e.ready,
      e.auto ? 'Instalar · ' + (e.autoSizeMB || '?') + ' MB' : 'Configurar',
      function(){ pedirEmuladorExterno(k); }, tirar));
  });
}

// Setas e Enter em qualquer sítio da página que não seja um campo.
document.addEventListener('keydown', function(e){
  if(!$('em-dialogo').hidden) return;
  if(e.target.closest && e.target.closest('input, textarea')) return;
  if(e.key === 'Enter' && e.target.closest && e.target.closest('button')) return;
  if(e.key === 'ArrowRight'){ e.preventDefault(); irPara(indice + 1); }
  else if(e.key === 'ArrowLeft'){ e.preventDefault(); irPara(indice - 1); }
  else if(e.key === 'Enter' && visiveis[indice]){ e.preventDefault(); jogar(visiveis[indice]); }
});
// A barra de cima ganha fundo quando a página rola por baixo dela.
$('em-corpo').addEventListener('scroll', function(){
  $('em-root').classList.toggle('rolado', this.scrollTop > 8);
}, {passive: true});
// A roda do rato sobre a prateleira anda para os lados.
$('em-carrossel').addEventListener('wheel', function(e){
  var el = this;
  if(el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
  e.preventDefault();
  el.scrollLeft += e.deltaY;
}, {passive: false});

// ── Os filtros ──────────────────────────────────────────────────────────────

function desenharFiltros(){
  var onde = $('em-filtros');
  onde.textContent = '';
  var presentes = [];
  jogos.forEach(function(j){ if(presentes.indexOf(j.system) === -1) presentes.push(j.system); });
  if(presentes.length < 2){ filtro = ''; return; }
  [''].concat(presentes).forEach(function(s){
    var n = s ? jogos.filter(function(j){ return j.system === s; }).length : jogos.length;
    var b = botao('em-filtro' + (s === filtro ? ' activo' : ''));
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', s === filtro ? 'true' : 'false');
    b.appendChild(elemento('span', '', s ? (sistemas[s] || s) : 'Todas'));
    b.appendChild(elemento('span', 'em-filtro-n', String(n)));
    b.addEventListener('click', function(){ filtro = s; desenharFiltros(); desenharCarrossel(); });
    onde.appendChild(b);
  });
}

function desenharTudo(){
  if(filtro && !jogos.some(function(j){ return j.system === filtro; })) filtro = '';
  desenharFiltros(); desenharCarrossel(); pintarEstado();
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
    Object.keys(d.art || {}).forEach(function(chave){ capas[chave] = d.art[chave] || ''; if(d.art[chave]) novas++; });
    if(novas) desenharCarrossel();
  }catch(e){}
}

async function carregar(actualizar){
  var d = await pedir('/api/emulador/jogos' + (actualizar ? '?actualizar=1' : ''));
  if(!d.ok) return;
  jogos = d.games || [];
  emuladores = d.emulators || {};
  sistemas = d.systems || {};
  desenharTudo();
  buscarCapas();
}

async function adicionar(){
  var botoes = [$('em-adicionar'), $('em-vazio-adicionar')];
  botoes.forEach(function(b){ b.disabled = true; });
  try{
    var d = await pedir('/api/emulador/adicionar', {method: 'POST'});
    if(d.cancelled) return;
    if(d.added) avisar(d.added === 1 ? '1 jogo acrescentado' : d.added + ' jogos acrescentados', 'ok');
    else if((d.rejected || []).length) avisar('O Ludus não sabe de que consola são esses ficheiros.', 'err');
    await carregar(true);
  }catch(e){
    avisar('Não foi possível acrescentar os jogos.', 'err');
  }finally{
    botoes.forEach(function(b){ b.disabled = false; });
  }
}

$('em-jogar').addEventListener('click', function(){ if(visiveis[indice]) jogar(visiveis[indice]); });
$('em-instalar').addEventListener('click', instalarTudo);
$('em-adicionar').addEventListener('click', adicionar);
$('em-vazio-adicionar').addEventListener('click', adicionar);
$('em-gamebase').addEventListener('click', function(){ ir('/gamebase'); });
$('em-vazio-gamebase').addEventListener('click', function(){ ir('/gamebase'); });
$('em-marca').addEventListener('click', function(){ ir('/biblioteca'); });
$('em-procurar').addEventListener('input', function(){ procura = this.value.trim(); desenharCarrossel(); });

(async function(){
  try{
    var e = await window.LudusEmulador.estado();
    instalado = !!e.installed;
    if(e.estado === 'a_descarregar') instalar();
  }catch(erro){}
  pintarEstado();
  try{ await carregar(false); }catch(erro){}
})();
})();
