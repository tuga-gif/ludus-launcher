(function(){
'use strict';

// O emulador de consolas descarrega-se uma vez (ver «Instalar o emulador» no
// `emulador.py`). Três páginas precisam de saber se já está cá e de o
// instalar a pedido — a do emulador, a de jogo e a biblioteca, na pergunta da
// primeira entrada —, por isso a conversa com o servidor fica aqui.

async function pedir(url, opcoes){
  var r = await fetch(url, opcoes);
  var d = await r.json().catch(function(){ return {}; });
  if(!r.ok && !(r.status===409 && (d.needsEmulator || d.needsBios || d.needsRuntime))) throw new Error(d.error || 'O Ludus não respondeu.');
  return d;
}

// O window.confirm não passa pelo tradutor da página.
function dizer(pt, en){
  var lingua = window.LudusI18n && window.LudusI18n.language;
  return (!lingua || lingua === 'pt' || lingua === 'br') ? pt : en;
}

function estado(){ return pedir('/api/emulador/estado'); }

// Instala e resolve quando acabar. `aoAvancar(feitos, total)` é chamado a cada
// volta, para quem quiser desenhar uma barra.
async function instalar(aoAvancar){
  var d = await pedir('/api/emulador/instalar', {method: 'POST'});
  for(;;){
    if(typeof aoAvancar === 'function') aoAvancar(d.feitos || 0, d.total || 0);
    if(d.installed) return d;
    if(!d.estado || d.estado === 'parado' || d.estado === 'erro') throw new Error(d.erro || 'O descarregamento falhou.');
    await new Promise(function(seguir){ setTimeout(seguir, 500); });
    d = await estado();
  }
}

async function instalarExterno(chave, progresso){
  var base = '/api/emulador/externos/' + encodeURIComponent(chave);
  var d = await pedir(base + '/instalar', {method:'POST'});
  for(;;){
    var s = d.state || {};
    if(!d.ok || !s.fase || s.fase === 'erro') throw new Error(s.erro || d.error || 'Não foi possível instalar o emulador.');
    if(progresso) progresso(s.feitos || 0, s.total || 0, s.fase);
    if(s.fase === 'pronto'){
      if(!d.emulators) d = await pedir(base + '/estado');
      if(!d.emulators?.[chave]?.ready) throw new Error('Emulador indisponível após a instalação.');
      return d.emulators;
    }
    await new Promise(function(seguir){ setTimeout(seguir, document.hidden ? 2500 : 650); });
    d = await pedir(base + '/estado');
  }
}

// A Biblioteca e o GameBase seguem a mesma sequência. A decisão de abrir
// e os caminhos válidos pertencem ao servidor. Cada requisito só se pede uma vez.
async function jogarExterno(jogo, emuladores, progresso){
  var iniciar = () => pedir('/api/emulador/lancar/' + encodeURIComponent(jogo.id), {method:'POST'});
  var emArquivo = /\.(zip|7z|rar)$/i.test(jogo.file || '');
  // Extrair um jogo de vários GB demora: sem isto parecia que nada acontecia.
  if(emArquivo) progresso(dizer('A extrair o jogo…', 'Extracting the game…'));
  var d = await iniciar();
  if(d.needsEmulator){
    var chave = d.needsEmulator, e = emuladores[chave] || {};
    var nome = e.name || chave;
    if(e.auto && window.confirm(dizer('Instalar o ' + nome + ' (' + e.autoSizeMB + ' MB) e jogar?', 'Install ' + nome + ' (' + e.autoSizeMB + ' MB) and play?'))){
      Object.assign(emuladores, await instalarExterno(chave, function(n, total, fase){
        progresso(nome + ' · ' + (fase === 'a extrair' ? dizer('A extrair…', 'Extracting…') : (total ? Math.min(100, Math.round(100*n/total)) + '%' : dizer('A descarregar…', 'Downloading…'))));
      }));
    }else{
      if(!window.confirm(dizer('Escolher uma instalação existente do ' + nome + '?', 'Choose an existing ' + nome + ' installation?'))) return false;
      var escolha = await pedir('/api/emulador/externos/' + encodeURIComponent(chave) + '/escolher', {method:'POST'});
      if(escolha.cancelled) return false;
      if(!escolha.ok) throw new Error(escolha.error || 'Emulador inválido.');
      Object.assign(emuladores, escolha.emulators);
    }
    progresso(emArquivo ? dizer('A extrair o jogo…', 'Extracting the game…') : dizer('A preparar o jogo…', 'Preparing the game…'));
    d = await iniciar();
  }
  if(d.needsRuntime){
    if(window.confirm(dizer('Falta o Visual C++ da Microsoft, de que o emulador precisa. Abrir o download oficial? Depois de o instalares, carrega outra vez em Jogar.', 'The emulator needs the Microsoft Visual C++ runtime, which is missing. Open the official download? After installing it, press Play again.'))) window.open(d.needsRuntime, '_blank');
    return false;
  }
  if(d.needsBios){
    if(!window.confirm(dizer('O PCSX2 precisa da BIOS da tua PlayStation 2. Escolher agora o ficheiro copiado da tua consola?', 'PCSX2 needs the BIOS from your own PlayStation 2. Choose the file you copied from your console now?'))) return false;
    var b = await pedir('/api/emulador/externos/pcsx2/bios', {method:'POST'});
    if(b.cancelled) return false;
    if(!b.ok) throw new Error(b.error || 'Não foi possível importar a BIOS.');
    d = await iniciar();
  }
  if(!d.ok) throw new Error(d.error || 'Não foi possível abrir o jogo.');
  return true;
}

window.LudusEmulador = { estado, instalar, instalarExterno, jogarExterno };
})();
