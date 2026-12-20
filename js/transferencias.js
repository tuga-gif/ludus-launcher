(function(){
  'use strict';
  // O seletor nativo também permite escolher a unidade inteira. Mantemos
  // sempre uma pasta própria para que a raiz nunca seja o destino.
  function pasta(valor){
    const caminho = String(valor || '').trim();
    return /^[a-z]:[\\/]?$/i.test(caminho) ? caminho.slice(0, 2) + '\\Ludus' : caminho;
  }

  function navegador(link){
    let url;
    try { url = new URL(link); } catch (_) { return; }
    if(!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return;
    if(confirm('Esta fonte requer o navegador. Abrir ' + url.hostname + '?')){
      window.open(url.href, '_blank', 'noopener,noreferrer');
    }
  }

  window.LudusTransferencias = {pasta, navegador};
})();
