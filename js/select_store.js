  // A barra de janela vem do servidor (`nav_dock.py`); o espaco dela ja esta
  // reservado no select_store.css (`top:32px`).
  function fade(cb) {
    var el = document.getElementById('fade-overlay');
    el.style.opacity = '1';
    el.style.pointerEvents = 'all';
    setTimeout(cb, 200);
  }
  function goStore(type) {
    fade(function () {
      window.location.href = type === 'steam' ? '/manifest_loja' : '/catalogue';
    });
  }
