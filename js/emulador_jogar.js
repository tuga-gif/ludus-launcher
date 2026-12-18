(function(){
'use strict';

// A página de jogo. Só desenha a moldura e entrega o ficheiro: o emulador
// corre num <iframe> servido pelo outro nome do servidor local, que para o
// navegador é outra origem. O porquê está no cabeçalho do `emulador.py`.

if(window.electronAPI){
  document.getElementById('ej-root').style.paddingTop = '32px';
}

var estado    = document.getElementById('ej-estado');
var estadoTxt = document.getElementById('ej-estado-txt');
var barra     = document.getElementById('ej-barra');
var barraFill = document.getElementById('ej-barra-fill');
var palco     = document.getElementById('ej-palco');

function dizer(texto, falhou){
  estado.style.display = '';
  estado.classList.toggle('falhou', !!falhou);
  estadoTxt.textContent = texto;
  if(falhou) barra.style.display = 'none';
}

// À página de onde se veio (js/voltar.js); o emulador só se não houver.
function voltar(){
  if (window.LudusVoltar && window.LudusVoltar.voltar()) return;
  window.location.href = '/emulador';
}

// Sem o emulador instalado o jogo não abre: avisa-se, e quem quiser
// descarrega-o aqui mesmo e o jogo segue. Resolve com true se ficou instalado.
function garantirEmulador(){
  return new Promise(async function(resolver){
    var e = null;
    try{ e = await window.LudusEmulador.estado(); }catch(erro){}
    if(e && e.installed){ resolver(true); return; }

    var caixa = document.getElementById('ej-instalar');
    var sim = document.getElementById('ej-instalar-sim');
    var nao = document.getElementById('ej-instalar-nao');
    estado.classList.add('pergunta');
    dizer('Para jogar é preciso descarregar o emulador do Ludus (cerca de 11 MB, uma só vez).');
    barra.style.display = 'none';
    caixa.hidden = false;
    nao.onclick = function(){ voltar(); };
    sim.onclick = async function(){
      caixa.hidden = true;
      estado.classList.remove('pergunta');
      dizer('A descarregar o emulador…');
      barra.style.display = '';
      barraFill.style.width = '0%';
      try{
        await window.LudusEmulador.instalar(function(feitos, total){
          barraFill.style.width = (total ? Math.round(feitos * 100 / total) : 0) + '%';
        });
        barraFill.style.width = '0%';
        resolver(true);
      }catch(erro){
        estado.classList.add('pergunta');
        dizer((erro && erro.message) || 'Não foi possível descarregar o emulador.', true);
        sim.textContent = 'Try again';
        caixa.hidden = false;
      }
    };
    if(e && e.estado === 'a_descarregar') sim.onclick();
    else sim.focus();
  });
}
document.getElementById('ej-voltar').addEventListener('click', voltar);

// O emulador fica na origem que esta página não é.
var ORIGEM_DO_QUADRO = location.protocol + '//'
  + (location.hostname === 'localhost' ? '127.0.0.1' : 'localhost')
  + (location.port ? ':' + location.port : '');

async function lerComProgresso(resposta){
  var total = Number(resposta.headers.get('Content-Length')) || 0;
  if(!resposta.body || !total) return resposta.blob();
  var leitor = resposta.body.getReader(), partes = [], lidos = 0;
  for(;;){
    var passo = await leitor.read();
    if(passo.done) break;
    partes.push(passo.value);
    lidos += passo.value.length;
    barraFill.style.width = Math.min(100, Math.round(lidos * 100 / total)) + '%';
  }
  return new Blob(partes, {type: 'application/octet-stream'});
}

function corDeDestaque(){
  var cor = getComputedStyle(document.documentElement).getPropertyValue('--sl-accent').trim();
  return /^#[0-9a-f]{6}$/i.test(cor) ? cor : '';
}

async function arrancar(){
  var id = new URLSearchParams(location.search).get('id') || '';
  if(!/^[0-9a-f]{20}$/.test(id)){ dizer('Jogo não indicado.', true); return; }

  var jogo;
  try{
    var r = await fetch('/api/emulador/jogos/' + id);
    var d = await r.json();
    if(!r.ok || !d.ok) throw new Error(d.error || 'Jogo não encontrado.');
    jogo = d.game;
  }catch(e){ dizer(e.message || 'Não foi possível abrir o jogo.', true); return; }

  document.getElementById('ej-titulo').textContent = jogo.name;
  document.getElementById('ej-sistema').textContent = jogo.systemName;
  document.title = 'Ludus · ' + jogo.name;

  if(jogo.mode !== 'ludus' || !jogo.core){
    dizer('Este jogo abre num emulador externo. Lança-o a partir da biblioteca.', true);
    return;
  }

  await garantirEmulador();
  estado.classList.remove('falhou');
  barra.style.display = '';

  dizer('A carregar o jogo…');
  var ficheiro;
  try{
    var rom = await fetch('/api/emulador/rom/' + id);
    if(!rom.ok) throw new Error('O ficheiro do jogo não está acessível.');
    ficheiro = await lerComProgresso(rom);
  }catch(e){ dizer(e.message || 'Não foi possível ler o jogo.', true); return; }

  dizer('A iniciar o emulador…');
  barra.style.display = 'none';

  var quadro = document.createElement('iframe');
  quadro.id = 'ej-quadro';
  quadro.title = jogo.name;
  quadro.setAttribute('allow', 'gamepad; autoplay; fullscreen');
  quadro.src = ORIGEM_DO_QUADRO + '/emulador/quadro';

  var entregue = false;
  var semResposta = setTimeout(function(){
    if(!entregue) dizer('O emulador não respondeu. Fecha o jogo e tenta outra vez.', true);
  }, 20000);

  window.addEventListener('message', function(e){
    if(e.origin !== ORIGEM_DO_QUADRO || e.source !== quadro.contentWindow) return;
    var m = e.data || {};
    if(m.tipo === 'pronto' && !entregue){
      entregue = true;
      clearTimeout(semResposta);
      quadro.contentWindow.postMessage({
        tipo: 'jogo', ficheiro: ficheiro, nucleo: jogo.core, nome: jogo.name,
        cor: corDeDestaque(),
        idioma: (window.LudusI18n && window.LudusI18n.language) || document.documentElement.lang || 'pt'
      }, ORIGEM_DO_QUADRO);
      ficheiro = null; // O quadro já recebeu o Blob.
      // O emulador mostra o seu próprio progresso a partir daqui.
      estado.style.display = 'none';
      quadro.focus();
    }else if(m.tipo === 'erro'){
      dizer('O emulador não arrancou. Volta à página do emulador e tenta outra vez.', true);
    }
  });

  palco.appendChild(quadro);
  // A partir daqui o comando é do jogo: a navegação da app por comando
  // (js/controller_navigation.js) põe-se de lado, e o foco fica no jogo.
  // Um iframe de outra origem só recebe o comando com o foco nele; quem
  // chega pelo modo TV nunca clica lá dentro com o rato.
  window.LudusJogoAberto = true;
  setInterval(function(){
    if(!document.hasFocus() || document.hidden) return;
    var foco = document.activeElement;
    if(!foco || foco === document.body || foco === document.documentElement) quadro.focus();
  }, 500);
  window.addEventListener('gamepadconnected', function(){ quadro.focus(); });
}

document.addEventListener('keydown', function(e){
  if(e.key === 'Escape' && document.activeElement && document.activeElement.id !== 'ej-quadro') voltar();
});

arrancar();
})();
