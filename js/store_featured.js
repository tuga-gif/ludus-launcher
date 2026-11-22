/* Destaque da loja: só descarrega vídeo enquanto a caixa está em uso. */
(function () {
  'use strict';
  let root, image, video, hint, thumbs, media;
  let generation = 0, playback = 0, hover = false, focused = false, visible = true;
  let details = null, poster = '', hls = null, timer = null, request = null;
  let screenshot = false, failed = false, pinned = false, currentGame = null;
  const cache = new Map();
  const wantsPreview = () => (hover || focused || pinned) && visible && !document.hidden && !screenshot;
  const safeUrl = value => {
    if (!value) return '';
    try {
      const url = new URL(value, location.origin);
      return url.protocol === 'https:' || url.origin === location.origin ? url.href : '';
    } catch (_) { return ''; }
  };

  function message(text) { hint.textContent = text; }
  function idleMessage() {
    message(failed ? 'Não foi possível carregar · clica para tentar novamente' :
      details && (details.trailer_hls || details.trailer)
        ? 'Passa o rato para ver o trailer · sem som'
        : details ? 'Explora as capturas do jogo' : 'A carregar pré-visualização…');
  }
  function stop() {
    ++playback;
    clearTimeout(timer);
    timer = null;
    if (hls) { hls.destroy(); hls = null; }
    video.pause();
    video.onerror = null;
    video.onplaying = null;
    video.removeAttribute('src');
    video.load();
    root.classList.remove('is-playing');
    idleMessage();
  }
  function start() {
    if (!wantsPreview() || !details || failed || hls || video.hasAttribute('src')) return;
    const direct = safeUrl(details.trailer || '');
    const stream = details.trailer_hls ? safeUrl(details.trailer_hls) : '';
    if (!details.trailer && !stream) return;
    const token = ++playback;
    const current = () => token === playback && wantsPreview();
    const fail = () => { if (token === playback) { failed = true; stop(); } };
    const play = () => {
      if (!current()) return;
      video.play().catch(() => { if (current()) fail(); });
    };
    video.muted = true;
    message('A carregar trailer…');
    video.onplaying = () => {
      if (!current()) { video.pause(); return; }
      root.classList.add('is-playing');
      message('Trailer · sem som');
    };
    video.onerror = fail;
    if (stream && window.Hls && Hls.isSupported()) {
      hls = new Hls({
        capLevelToPlayerSize: true,
        maxBufferLength: 8,
        maxMaxBufferLength: 16,
        maxBufferHole: 0.5,
        lowLatencyMode: true
      });
      hls.on(Hls.Events.MANIFEST_PARSED, play);
      hls.on(Hls.Events.ERROR, (_, data) => { if (data.fatal) fail(); });
      hls.loadSource(stream);
      hls.attachMedia(video);
    } else if (stream && video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = stream;
      play();
    } else if (details.trailer && direct) {
      video.src = direct;
      play();
    } else fail();
  }
  function schedule() {
    clearTimeout(timer);
    if (wantsPreview()) timer = setTimeout(start, 100);
  }
  function bind() {
    if (root) return;
    root = document.getElementById('ls-hero');
    image = document.getElementById('ls-hero-bg');
    media = document.getElementById('ls-feature-media');
    video = document.getElementById('ls-hero-video');
    hint = document.getElementById('ls-preview-hint');
    thumbs = document.getElementById('ls-hero-screenshots');
    root.addEventListener('mouseenter', () => { hover = true; schedule(); });
    root.addEventListener('mouseleave', () => { hover = false; if (!focused && !pinned) stop(); });
    root.addEventListener('focusin', event => {
      focused = event.target.matches(':focus-visible');
      schedule();
    });
    root.addEventListener('focusout', event => {
      focused = root.contains(event.relatedTarget);
      if (!focused && !hover && !pinned) stop();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stop(); else schedule();
    });
    window.addEventListener('pagehide', () => { stop(); if (request) request.abort(); });
    window.addEventListener('blur', () => { hover = focused = false; stop(); });
    if ('IntersectionObserver' in window) new IntersectionObserver(entries => {
      visible = entries[0].isIntersecting;
      if (!visible) stop(); else schedule();
    }, { threshold: 0.25 }).observe(root);
  }
  function paintPoster(url) {
    poster = url;
    if (!screenshot) image.style.backgroundImage = `url("${url}")`;
  }
  function renderShots(urls, token) {
    thumbs.replaceChildren();
    [...new Set(urls)].slice(0, 4).forEach((source, i) => {
      const url = safeUrl(source);
      if (!url) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ls-hero-screenshot';
      button.setAttribute('aria-label', `Ver captura ${i + 1}`);
      const shot = document.createElement('img');
      shot.alt = '';
      shot.decoding = 'async';
      shot.loading = 'lazy';
      shot.fetchPriority = 'low';
      shot.src = url;
      shot.onerror = () => button.remove();
      button.appendChild(shot);
      const show = () => {
        if (token !== generation) return;
        screenshot = true;
        stop();
        image.style.backgroundImage = `url("${url}")`;
        message(`Captura ${i + 1}`);
      };
      const restore = () => {
        if (token !== generation) return;
        screenshot = false;
        image.style.backgroundImage = poster ? `url("${poster}")` : '';
        idleMessage();
        schedule();
      };
      button.addEventListener('mouseenter', show);
      button.addEventListener('focus', show);
      button.addEventListener('click', show);
      button.addEventListener('mouseleave', restore);
      button.addEventListener('blur', restore);
      thumbs.appendChild(button);
    });
  }
  async function show(game) {
    bind();
    currentGame = game;
    const token = ++generation;
    if (request) request.abort();
    stop();
    details = null;
    poster = '';
    failed = screenshot = false;
    pinned = false;
    media.setAttribute('aria-pressed', 'false');
    image.style.backgroundImage = '';
    thumbs.replaceChildren();
    idleMessage();
    media.setAttribute('aria-label', `Reproduzir trailer de ${game.name}`);
    if (window.LudusImg) LudusImg.resolve(game.id, {
      shape: 'hero', name: game.name,
      isCurrent: () => token === generation,
    }).then(result => { if (token === generation && !poster) paintPoster(result.url); }).catch(() => {});
    const controller = new AbortController();
    request = controller;
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      let data = cache.get(String(game.id));
      if (!data) {
        const response = await fetch(`/api/game/${encodeURIComponent(game.id)}/preview`, { signal: controller.signal });
        if (!response.ok) throw new Error('Preview unavailable');
        data = await response.json();
        cache.set(String(game.id), data);
      }
      if (token !== generation) return;
      details = data;
      if (data.description) {
        // A descrição pode conter entidades HTML; nunca a inserir na página.
        const text = new DOMParser().parseFromString(data.description, 'text/html');
        document.getElementById('ls-hero-tagline').textContent = text.body.textContent;
      }
      const shots = (data.screenshots || []).filter(url => typeof url === 'string');
      renderShots(shots, token);
      if (shots.length) {
        const full = new Image();
        full.onload = () => { if (token === generation) paintPoster(full.src); };
        full.src = safeUrl(shots[0]);
      }
      idleMessage();
      schedule();
    } catch (_) {
      if (token === generation) { failed = true; idleMessage(); }
    } finally { clearTimeout(timeout); }
  }
  async function togglePreview() {
    if (failed && currentGame) {
      cache.delete(String(currentGame.id));
      await show(currentGame);
      if (failed) return;
    }
    pinned = !pinned;
    screenshot = false;
    media.setAttribute('aria-pressed', String(pinned));
    media.setAttribute('aria-label', `${pinned ? 'Parar' : 'Reproduzir'} trailer de ${currentGame.name}`);
    if (pinned) start(); else stop();
  }
  window.StoreFeatured = { show, togglePreview, isBusy: () => hover || focused || pinned };
})();
