(function(){
'use strict';

// A página de um jogo do GameBase (ver `gamebase_details.py`). Os textos estão
// em português e a página tem translate="no".

if(window.electronAPI){
  document.getElementById('gd-root').style.paddingTop = '32px';
}

var $ = function(id){ return document.getElementById(id); };

var NOMES = {
  PSP: 'PlayStation Portable', PS2: 'PlayStation 2', PS1: 'PlayStation', GBA: 'Game Boy Advance',
  GBC: 'Game Boy Color', GB: 'Game Boy', NDS: 'Nintendo DS', N64: 'Nintendo 64', SNES: 'Super Nintendo',
  NES: 'Nintendo (NES)', GCN: 'GameCube', WII: 'Wii', MD: 'Mega Drive', SMS: 'Master System', GG: 'Game Gear'
};
// A proporção da caixa de cada consola, como na página do emulador.
var PROPORCAO = {
  NES: 0.72, SNES: 1.38, N64: 1.38, GB: 1, GBC: 1, GBA: 1, NDS: 0.9,
  PS1: 1, PS2: 0.7, PSP: 0.58, GCN: 0.71, WII: 0.71, MD: 0.72, SMS: 0.72, GG: 0.9
};
// Onde abre cada consola, quando não há resposta do servidor.
var ABRE_EM = {PSP: 'PPSSPP', PS2: 'PCSX2', GCN: 'Dolphin', WII: 'Dolphin'};

function lerJogo(){
  try{
    var bruto = new URLSearchParams(location.search).get('game');
    var g = bruto ? JSON.parse(bruto) : null;
    if(g && typeof g.name === 'string' && g.name.trim()) return g;
  }catch(e){}
  return null;
}

var jogo = lerJogo();
var consola = jogo ? String(jogo.platform || '').toUpperCase() : '';
var noDisco = null, emuladores = {}, aDescarregar = false, velocidade = 'fast', pastaActual = '';

function ir(href){
  var veu = $('fo');
  if(veu) veu.classList.add('go');
  setTimeout(function(){ window.location.href = href; }, 220);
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
function botao(classe, texto, accao){
  var b = elemento('button', classe, texto);
  b.type = 'button';
  if(accao) b.addEventListener('click', accao);
  return b;
}
function avisar(mensagem, tipo){
  if(window.LudusIlha && window.LudusIlha.mostrar(mensagem, {tipo: tipo || 'info'})) return;
  $('gd-estado-txt').textContent = mensagem;
}
// Igual ao `normRom` da loja: sem região nem etiquetas, só letras e números.
function normalizar(s){
  return String(s || '').replace(/\([^)]*\)/g, ' ').replace(/\[[^\]]*\]/g, ' ')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '');
}
function urlDeFundo(url){
  return 'url("' + url.replace(/["\\\s()']/g, encodeURIComponent) + '")';
}

// ── O destaque ──────────────────────────────────────────────────────────────

function pintarCapa(url){
  var capa = $('gd-capa');
  if(!url) return;
  var img = document.createElement('img');
  img.alt = ''; img.decoding = 'async';
  img.onload = function(){
    capa.classList.add('com-capa');
    $('gd-fundo').style.backgroundImage = urlDeFundo(url);
    $('gd-fundo').classList.add('activo');
  };
  img.src = url;
  capa.appendChild(img);
}

function etiqueta(texto, classe){ return elemento('span', 'gd-chip' + (classe ? ' ' + classe : ''), texto); }

function desenharCabecalho(){
  document.title = 'Ludus · ' + jogo.name;
  $('gd-titulo').setAttribute('translate', 'no');
  $('gd-titulo').textContent = jogo.name;
  $('gd-capa').style.setProperty('--prop', PROPORCAO[consola] || 0.75);
  $('gd-capa-consola').textContent = NOMES[consola] || consola;
  $('gd-capa-nome').textContent = jogo.name;
  desenharEtiquetas(null);
}

function desenharEtiquetas(ficha){
  var onde = $('gd-etiquetas');
  onde.textContent = '';
  onde.appendChild(etiqueta(NOMES[consola] || consola || 'GameBase'));
  if(ficha && ficha.year) onde.appendChild(etiqueta(ficha.year));
  var generos = (ficha && ficha.genres && ficha.genres.length) ? ficha.genres : (jogo.genres || []);
  // Da Wikipedia vêm frases livres («3D platform game»), que não se traduzem às metades.
  var livres = !!(ficha && ficha.genres && ficha.genres.length);
  generos.slice(0, 2).forEach(function(g){
    var e = etiqueta(g);
    if(livres) e.setAttribute('translate', 'no');
    onde.appendChild(e);
  });
  if(noDisco) onde.appendChild(etiqueta('Na biblioteca', 'verde'));
}

function ondeAbre(){
  if(noDisco){
    if(noDisco.mode === 'ludus') return 'No Ludus';
    if(noDisco.mode === 'externo') return 'No ' + ((emuladores[noDisco.emulator] || {}).name || 'emulador externo');
    return 'Grande de mais para o Ludus';
  }
  return ABRE_EM[consola] ? 'No ' + ABRE_EM[consola] : 'No Ludus';
}

// Os botões dependem de o jogo já estar no disco ou não.
function desenharAccoes(){
  var onde = $('gd-accoes');
  onde.textContent = '';
  if(aDescarregar){
    onde.appendChild(botao('gd-botao principal', 'A adicionar…')).disabled = true;
    return;
  }
  if(noDisco){
    var jogar = botao('gd-botao principal', '', async function(){
      if(noDisco.mode === 'ludus') return ir('/gamebase/jogar?id=' + encodeURIComponent(noDisco.id));
      if(noDisco.mode !== 'externo') return ir('/emulador?jogo=' + encodeURIComponent(noDisco.id));
      jogar.disabled = true;
      var texto = jogar.lastChild;
      texto.textContent = 'A preparar…';
      try{
        if(await window.LudusEmulador.jogarExterno(noDisco, emuladores, msg => { texto.textContent = msg; })){
          avisar('A abrir o jogo…', 'ok');
        }
      }catch(e){ avisar(e.message || 'Não foi possível abrir o jogo.', 'err'); }
      finally{ jogar.disabled = false; texto.textContent = 'Jogar'; }
    });
    jogar.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6,4 20,12 6,20"/></svg>';
    jogar.appendChild(document.createTextNode('Jogar'));
    onde.appendChild(jogar);
    onde.appendChild(botao('gd-botao', 'Ver na biblioteca', function(){ ir('/emulador?jogo=' + encodeURIComponent(noDisco.id)); }));
    onde.appendChild(botao('gd-botao fantasma', 'Remover', pedirRemocao));
    return;
  }
  var adicionar = botao('gd-botao principal', '', adicionarABiblioteca);
  adicionar.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  adicionar.appendChild(document.createTextNode('Adicionar à biblioteca'));
  onde.appendChild(adicionar);
  onde.appendChild(botao('gd-botao', 'Já tenho o ficheiro', jaTenho));
}

function desenharMeta(ficha){
  var partes = [];
  if(ficha && ficha.developers && ficha.developers.length) partes.push(ficha.developers[0]);
  if(ficha && ficha.publishers && ficha.publishers.length && ficha.publishers[0] !== partes[0]) partes.push(ficha.publishers[0]);
  var onde = $('gd-meta');
  onde.textContent = '';
  if(partes.length){
    var estudios = elemento('span', '', partes.join('  ·  ') + '  ·  ');
    estudios.setAttribute('translate', 'no');
    onde.appendChild(estudios);
  }
  onde.appendChild(elemento('span', '', ondeAbre()));
}

// ── A ficha ─────────────────────────────────────────────────────────────────

var ficha = null;

function linha(chave, valor){
  if(!valor || (Array.isArray(valor) && !valor.length)) return;
  var dl = $('gd-ficha');
  dl.appendChild(elemento('dt', '', chave));
  var dd = elemento('dd', '', Array.isArray(valor) ? valor.join(', ') : valor);
  if(chave === 'Produtora' || chave === 'Editora' || (chave === 'Género' && ficha && ficha.genres && ficha.genres.length)) dd.setAttribute('translate', 'no');
  dl.appendChild(dd);
}

function desenharFicha(){
  var dl = $('gd-ficha');
  dl.textContent = '';
  linha('Consola', NOMES[consola] || consola);
  linha('Lançamento', ficha && ficha.released);
  linha('Produtora', ficha && ficha.developers);
  linha('Editora', ficha && ficha.publishers);
  linha('Género', (ficha && ficha.genres && ficha.genres.length) ? ficha.genres : jogo.genres);
  linha('Modos', ficha && ficha.modes);
  linha('Abre', ondeAbre());
  linha('Na biblioteca', noDisco ? 'Sim' : 'Não');
  if(noDisco && noDisco.size) linha('Tamanho', tamanho(noDisco.size));
}

function tamanho(bytes){
  if(bytes >= 1073741824) return (bytes / 1073741824).toFixed(1).replace('.', ',') + ' GB';
  if(bytes >= 1048576) return Math.round(bytes / 1048576) + ' MB';
  return Math.max(1, Math.round(bytes / 1024)) + ' KB';
}

function desenharResumo(){
  var onde = $('gd-resumo');
  onde.textContent = '';
  var texto = ficha && ficha.summary;
  if(texto){
    texto.split(/\n+/).filter(Boolean).forEach(function(p){ var par = elemento('p', '', p); par.setAttribute('translate', 'no'); onde.appendChild(par); });
  }else{
    onde.appendChild(elemento('p', 'gd-sem', 'Não há descrição deste jogo. O GameBase só sabe o nome, a consola e o género.'));
  }
  var wiki = $('gd-wikipedia');
  wiki.hidden = !(ficha && ficha.url);
}

async function carregarFicha(){
  try{
    var d = await pedir('/api/gamebase/ficha?name=' + encodeURIComponent(jogo.name) + '&platform=' + encodeURIComponent(consola));
    ficha = d.ok && d.found ? d.details : null;
  }catch(e){ ficha = null; }
  desenharEtiquetas(ficha); desenharMeta(ficha); desenharFicha(); desenharResumo();
}

$('gd-wikipedia').addEventListener('click', function(){
  // Só endereços da Wikipedia (o servidor já filtra); o Electron abre-os no browser.
  if(ficha && /^https:\/\/(en|pt)\.wikipedia\.org\/wiki\//.test(ficha.url)) window.open(ficha.url, '_blank');
});

// ── Está na biblioteca? ─────────────────────────────────────────────────────

async function procurarNoDisco(actualizar){
  try{
    var d = await pedir('/api/emulador/jogos' + (actualizar ? '?actualizar=1' : ''));
    emuladores = d.emulators || {};
    var alvo = normalizar(jogo.name);
    noDisco = (d.games || []).find(function(j){
      return j.system === consola && (jogo.local ? j.id === jogo.id : normalizar(j.name) === alvo);
    }) || null;
  }catch(e){ noDisco = null; }
  desenharEtiquetas(ficha); desenharMeta(ficha); desenharFicha(); desenharAccoes();
}

// ── Adicionar ───────────────────────────────────────────────────────────────

function progresso(texto, pct){
  $('gd-estado-txt').textContent = texto || '';
  var barra = $('gd-barra');
  barra.hidden = pct == null;
  if(pct != null) $('gd-barra-fill').style.width = Math.max(2, Math.min(100, pct)) + '%';
}

async function adicionarABiblioteca(){
  if(aDescarregar) return;
  aDescarregar = true; desenharAccoes();
  progresso('A procurar o jogo…', 3);
  try{
    var d = await pedir('/api/gamebase/download', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({game_id: jogo.id, game_name: jogo.name, platform: consola,
                            genres: jogo.genres, speed: velocidade, save_dir: pastaActual || undefined})
    });
    if(d.status !== 'started' && d.status !== 'ok') throw new Error(d.error || d.message || 'Não foi possível começar o download.');
    if(!d.gid) throw new Error('O servidor não identificou o download.');
    await seguir(d.gid);
    progresso('Adicionado à biblioteca', null);
    avisar(jogo.name + ' está na biblioteca', 'ok');
  }catch(e){
    progresso(e.message || 'O download falhou.', null);
    avisar(e.message || 'O download falhou.', 'err');
  }finally{
    aDescarregar = false;
    await procurarNoDisco(true);
  }
}

function seguir(gid){
  return new Promise(function(resolver, rejeitar){
    var falhas = 0;
    async function olhar(){
      try{
        var d = await pedir('/api/gamebase/status?gid=' + encodeURIComponent(gid), {signal:AbortSignal.timeout(10000)});
        if(d.status === 'not_found' || d.status === 'cancelled') throw new Error('Transferência indisponível.');
        if(d.__status >= 400 || !d.status) throw new Error('Falha ao consultar o progresso.');
        falhas = 0;
        if(d.status === 'searching') progresso('A procurar o jogo…', 8);
        else if(d.status === 'resolving') progresso('A preparar o download…', 15);
        else if(d.status === 'downloading'){
          var pct = d.progress || 0;
          progresso('A descarregar… ' + pct + '%' + (d.speed ? '  ·  ' + d.speed : ''), Math.max(15, pct));
        }
        else if(['complete','completed','done'].includes(d.status)){ progresso('Concluído', 100); resolver(); return; }
        else if(d.status === 'error'){ rejeitar(new Error(d.error ? 'O download falhou: ' + d.error : 'O download falhou.')); return; }
      }catch(e){
        if(++falhas >= 3){ rejeitar(new Error('Não foi possível acompanhar a transferência. Confira os downloads.')); return; }
      }
      setTimeout(olhar, document.hidden ? 6000 : 1500);
    }
    olhar();
  });
}

async function jaTenho(){
  var d = await pedir('/api/emulador/adicionar', {method: 'POST'});
  if(d.cancelled) return;
  if(d.added) avisar(d.added === 1 ? 'Jogo acrescentado à biblioteca' : d.added + ' jogos acrescentados', 'ok');
  else if((d.rejected || []).length) avisar('O Ludus não sabe de que consola são esses ficheiros.', 'err');
  await procurarNoDisco(true);
  if(d.added && !noDisco) avisar('Acrescentado. O nome do ficheiro é diferente deste, por isso aparece na biblioteca com o nome dele.', 'info');
}

// ── Remover ─────────────────────────────────────────────────────────────────

var antesDoDialogo = null;
function dialogo(titulo, texto, botoes){
  antesDoDialogo = document.activeElement;
  $('gd-dialogo-titulo').textContent = titulo;
  $('gd-dialogo-texto').textContent = texto;
  var erro = $('gd-dialogo-erro'); erro.hidden = true;
  var fila = $('gd-dialogo-botoes'); fila.textContent = '';
  botoes.forEach(function(b){
    fila.appendChild(botao('gd-botao' + (b.classe ? ' ' + b.classe : ''), b.texto, async function(){
      if(!b.accao){ fecharDialogo(); return; }
      var todos = fila.querySelectorAll('button');
      todos.forEach(function(x){ x.disabled = true; });
      try{ await b.accao(); fecharDialogo(); }
      catch(e){ erro.textContent = e.message || 'Não foi possível.'; erro.hidden = false; }
      finally{ todos.forEach(function(x){ x.disabled = false; }); }
    }));
  });
  $('gd-dialogo').hidden = false;
  var primeiro = fila.querySelector('button');
  if(primeiro) primeiro.focus();
}
function fecharDialogo(){
  $('gd-dialogo').hidden = true;
  if(antesDoDialogo && antesDoDialogo.focus) antesDoDialogo.focus();
}
$('gd-dialogo').addEventListener('click', function(e){ if(e.target === this) fecharDialogo(); });
document.addEventListener('keydown', function(e){ if(e.key === 'Escape' && !$('gd-dialogo').hidden) fecharDialogo(); });

async function remover(apagar){
  var d = await pedir('/api/emulador/remover/' + encodeURIComponent(noDisco.id), {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({apagar: apagar})
  });
  if(!d.ok) throw new Error(d.error || 'Não foi possível remover o jogo.');
  avisar(apagar ? jogo.name + ' foi para a Reciclagem' : jogo.name + ' saiu da biblioteca', 'ok');
  await procurarNoDisco(true);
}

function pedirRemocao(){
  if(!noDisco) return;
  var reciclar = {texto: 'Mandar para a Reciclagem', classe: 'perigo', accao: function(){ return remover(true); }};
  var cancelar = {texto: 'Cancelar', classe: 'fantasma'};
  if(noDisco.source === 'meu'){
    dialogo('Remover ' + jogo.name,
      'Podes só tirar o jogo da biblioteca (o ficheiro fica onde está) ou mandar também o ficheiro para a Reciclagem.',
      [{texto: 'Tirar da biblioteca', accao: function(){ return remover(false); }}, reciclar, cancelar]);
  }else{
    dialogo('Remover ' + jogo.name,
      'O ficheiro está na pasta do GameBase e vai para a Reciclagem do Windows. Se mudares de ideias, podes restaurá-lo de lá.',
      [reciclar, cancelar]);
  }
}

// ── Opções de download ──────────────────────────────────────────────────────

document.querySelectorAll('.gd-pilula').forEach(function(p){
  p.addEventListener('click', function(){
    velocidade = p.dataset.speed === 'slow' ? 'slow' : 'fast';
    document.querySelectorAll('.gd-pilula').forEach(function(x){
      x.classList.toggle('activa', x === p);
      x.setAttribute('aria-checked', x === p ? 'true' : 'false');
    });
  });
});

async function carregarPasta(){
  try{
    var d = await pedir('/api/gamebase/save-dir');
    pastaActual = d.save_dir || '';
  }catch(e){}
  $('gd-pasta').textContent = pastaActual || '—';
  $('gd-pasta').title = pastaActual;
}

$('gd-mudar-pasta').addEventListener('click', async function(){
  var b = this;
  b.disabled = true;
  try{
    var escolha = window.electronAPI?.escolherPasta
      ? {ok:true, path:await window.electronAPI.escolherPasta(pastaActual || '')}
      : await pedir('/api/gamebase/browse-folder', {method: 'POST'});
    if(!escolha.ok || !escolha.path) return;
    var d = await pedir('/api/gamebase/save-dir', {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({save_dir: escolha.path})
    });
    if(!d.ok){ avisar(d.error || 'Não foi possível usar essa pasta.', 'err'); return; }
    pastaActual = d.save_dir;
    $('gd-pasta').textContent = pastaActual;
    $('gd-pasta').title = pastaActual;
    await procurarNoDisco(true);
  }catch(e){ avisar('Não foi possível usar essa pasta.', 'err'); }
  finally{ b.disabled = false; }
});

// ── Arranque ────────────────────────────────────────────────────────────────

$('gd-corpo').addEventListener('scroll', function(){
  $('gd-root').classList.toggle('rolado', this.scrollTop > 8);
}, {passive: true});
$('gd-marca').addEventListener('click', function(){ ir('/biblioteca'); });
$('gd-rotulo').addEventListener('click', function(){ ir('/gamebase'); });

if(!jogo){
  $('gd-titulo').textContent = 'Jogo não encontrado';
  $('gd-meta').textContent = 'Volta ao GameBase e escolhe um jogo.';
  $('gd-accoes').appendChild(botao('gd-botao principal', 'Abrir o GameBase', function(){ ir('/gamebase'); }));
  $('gd-conteudo').hidden = true;
  $('gd-opcoes-caixa').hidden = true;
  return;
}

desenharCabecalho();
desenharMeta(null);
desenharFicha();
desenharAccoes();
carregarPasta();
procurarNoDisco(false);
carregarFicha();
if(jogo.cover && /^https?:\/\//.test(jogo.cover)) pintarCapa(jogo.cover);
else pedir('/api/gamebase/artwork?name=' + encodeURIComponent(jogo.name) + '&platform=' + encodeURIComponent(consola))
  .then(function(d){ if(d && d.url && /^https?:\/\//.test(d.url)) pintarCapa(d.url); }).catch(function(){});
})();
