/* Navegação das filas de capas, sem temporizadores nem novos pedidos de rede.
 *
 * Cada fila vive num .ls-row-shell com dois botões .ls-row-nav (setas para a
 * esquerda e para a direita). Liga-se tudo o que já está na página ao abrir;
 * as filas criadas depois (as prateleiras por consola da GameBase, por
 * exemplo) ligam-se com window.LojaFilas.ligar(contentor).
 */
(function(){
  'use strict';
  function ligarUma(shell){
    if(shell.dataset.filaLigada)return;
    var row=shell.querySelector('.ls-row');
    var prev=shell.querySelector('[data-row-direction="-1"]');
    var next=shell.querySelector('[data-row-direction="1"]');
    if(!row||!prev||!next)return;
    shell.dataset.filaLigada='1';
    var queued=false;
    function update(){
      queued=false;
      var end=Math.max(0,row.scrollWidth-row.clientWidth);
      prev.disabled=row.scrollLeft<=1;
      next.disabled=row.scrollLeft>=end-1;
    }
    function schedule(){
      if(!queued){queued=true;requestAnimationFrame(update);}
    }
    function move(direction){
      var card=row.firstElementChild;
      if(!card)return;
      var gap=parseFloat(getComputedStyle(row).columnGap)||0;
      var pitch=card.getBoundingClientRect().width+gap;
      var distance=pitch>0?Math.max(1,Math.floor(row.clientWidth/pitch))*pitch:row.clientWidth;
      var reduced=(window.ludusReduzMovimento ? window.ludusReduzMovimento() : window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      var settings=window.SL||{};
      row.scrollBy({left:direction*distance,behavior:reduced||settings.animations_enabled===false||settings.animations===false?'instant':'smooth'});
      schedule();
    }
    prev.addEventListener('click',function(){move(-1);});
    next.addEventListener('click',function(){move(1);});
    row.addEventListener('scroll',schedule,{passive:true});
    new MutationObserver(schedule).observe(row,{childList:true});
    if(window.ResizeObserver)new ResizeObserver(schedule).observe(row);
    else window.addEventListener('resize',schedule);
    update();
  }
  function ligar(contentor){
    (contentor||document).querySelectorAll('.ls-row-shell').forEach(ligarUma);
  }
  window.LojaFilas={ligar:ligar};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',function(){ligar();},{once:true});
  else ligar();
})();
