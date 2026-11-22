(function(){
'use strict';

// O emulador de consolas descarrega-se uma vez (ver «Instalar o emulador» no
// `emulador.py`). Três páginas precisam de saber se já está cá e de o
// instalar a pedido — a do emulador, a de jogo e a biblioteca, na pergunta da
// primeira entrada —, por isso a conversa com o servidor fica aqui.

async function pedir(url, opcoes){
  var r = await fetch(url, opcoes);
  var d = await r.json().catch(function(){ return {}; });
  if(!r.ok) throw new Error(d.error || 'O Ludus não respondeu.');
  return d;
}

function estado(){ return pedir('/api/emulador/estado'); }

// Instala e resolve quando acabar. `aoAvancar(feitos, total)` é chamado a cada
// volta, para quem quiser desenhar uma barra.
async function instalar(aoAvancar){
  var d = await pedir('/api/emulador/instalar', {method: 'POST'});
  for(;;){
    if(typeof aoAvancar === 'function') aoAvancar(d.feitos || 0, d.total || 0);
    if(d.installed) return d;
    if(d.estado === 'erro') throw new Error(d.erro || 'O descarregamento falhou.');
    await new Promise(function(seguir){ setTimeout(seguir, 500); });
    d = await estado();
  }
}

window.LudusEmulador = { estado: estado, instalar: instalar };
})();
