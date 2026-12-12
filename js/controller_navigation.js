/* Shared controller navigation. Chromium maps Xbox, DualShock and DualSense
 * to the standard Gamepad layout; Steam Controller uses Steam Input's gamepad
 * layout. Never guess button indices for devices without a standard mapping. */
(function () {
  'use strict';
  if (window.__ludusController) return;
  window.__ludusController = true;
  window.LudusControllerStatus = { state:'waiting', message:'Liga o comando e prime um botão com o Ludus em foco.' };
  const SELECTOR = 'a[href],button,input,select,textarea,summary,[tabindex],[onclick],[role="button"],[role="tab"],[role="menuitem"],[data-href]';
  let previous = {}, activePad = null, repeatAt = {}, editor = null, returnFocus = null;
  function jogoNaPagina() {
    const el = document.activeElement;
    return !!window.LudusJogoAberto || !!(el && el.tagName === 'IFRAME');
  }
  function visible(el) {
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'
      && s.opacity !== '0' && s.pointerEvents !== 'none'
      && !el.closest('[hidden],[inert],[aria-hidden="true"]');
  }
  function scope() {
    if (editor) return editor;
    const dialogs = Array.from(document.querySelectorAll('dialog[open],[aria-modal="true"],[role="dialog"],.modal.open,.modal.show,.modal.active,[id$="-modal"],[id$="-overlay"],[id*="modal"].open,#dl-drawer.open,#fps-config.open,#age-gate.open,#lightbox.open,.lx-extension-panel'))
      .filter(visible);
    return dialogs[dialogs.length - 1] || document;
  }
  function items() {
    const root = scope();
    // Older pages use divs with click listeners and cursor:pointer.
    const candidates = Array.from(root.querySelectorAll(SELECTOR));
    root.querySelectorAll('div,span,label,li').forEach(el => {
      if (getComputedStyle(el).cursor === 'pointer' && !el.querySelector(SELECTOR)
          && !el.parentElement.closest(SELECTOR)) candidates.push(el);
    });
    return Array.from(new Set(candidates)).filter(el => visible(el) && !el.disabled && !el.matches(':disabled')
      && el.getAttribute('aria-disabled') !== 'true' && el.type !== 'hidden');
  }
  function focus(el) {
    if (!el) return;
    if (el.tabIndex < 0) el.tabIndex = 0;
    el.focus({preventScroll:true});
    el.scrollIntoView({block:'nearest', inline:'nearest'});
  }
  function move(direction) {
    const list = items(), current = document.activeElement;
    if (!list.includes(current)) { focus(list[0]); return; }
    if (current.matches('input[type="range"]') && (direction === 'left' || direction === 'right')) {
      direction === 'right' ? current.stepUp() : current.stepDown();
      current.dispatchEvent(new Event('input', {bubbles:true}));
      current.dispatchEvent(new Event('change', {bubbles:true}));
      return;
    }
    const r = current.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const horizontal = direction === 'left' || direction === 'right', sign = direction === 'left' || direction === 'up' ? -1 : 1;
    let best = null, score = Infinity;
    list.forEach(el => {
      if (el === current || el.contains(current) || current.contains(el)) return;
      const b = el.getBoundingClientRect(), dx = b.left + b.width / 2 - x, dy = b.top + b.height / 2 - y;
      const forward = (horizontal ? dx : dy) * sign, side = Math.abs(horizontal ? dy : dx);
      if (forward <= 1) return;
      const candidate = forward + side * 3;
      if (candidate < score) { score = candidate; best = el; }
    });
    focus(best);
  }
  function scroll(amount) {
    let el = document.activeElement;
    while (el && el !== document.body) {
      if (el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY)) {
        el.scrollBy(0, amount); return;
      }
      el = el.parentElement;
    }
    window.scrollBy(0, amount);
  }
  function closeEditor() {
    if (!editor) return;
    editor.remove(); editor = null;
    focus(returnFocus);
  }
  function openEditor(field) {
    returnFocus = field;
    editor = document.createElement('div');
    editor.className = 'lx-controller-editor';
    editor.setAttribute('role', 'dialog'); editor.setAttribute('aria-modal', 'true');
    editor.setAttribute('aria-label', field.tagName === 'SELECT' ? 'Escolher opção' : 'Teclado do comando');
    const panel = document.createElement('div'); panel.className = 'lx-controller-keys'; editor.appendChild(panel);
    const heading = document.createElement('strong'); heading.textContent = field.getAttribute('aria-label') || field.placeholder || 'Escolher'; panel.appendChild(heading);
    function key(label, action) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = action; panel.appendChild(b);
    }
    if (field.tagName === 'SELECT') {
      panel.classList.add('lx-controller-options');
      Array.from(field.options).filter(o => !o.disabled && !o.hidden && !(o.parentElement.tagName === 'OPTGROUP' && o.parentElement.disabled)).forEach(o => {
        key(o.textContent, () => {
          if (field.multiple) o.selected = !o.selected; else field.value = o.value;
          field.dispatchEvent(new Event('input', {bubbles:true}));
          field.dispatchEvent(new Event('change', {bubbles:true}));
          if (!field.multiple) closeEditor();
        });
      });
    } else {
      const preview = document.createElement('output'); panel.appendChild(preview);
      let upper = false;
      function paint() { preview.textContent = field.type === 'password' ? '•'.repeat(field.value.length) : field.value || '…'; }
      function write(text, erase) {
        const start = field.selectionStart == null ? field.value.length : field.selectionStart;
        const end = field.selectionEnd == null ? start : field.selectionEnd;
        const from = erase && start === end ? Math.max(0, start - 1) : start;
        const value = field.value.slice(0, from) + text + field.value.slice(end);
        if (field.maxLength >= 0 && value.length > field.maxLength) return;
        field.value = value;
        try { field.setSelectionRange(from + text.length, from + text.length); } catch (_) {}
        field.dispatchEvent(new Event('input', {bubbles:true})); paint();
      }
      '1234567890qwertyuiopasdfghjklçzxcvbnm@._-/:!?'.split('').forEach(char => key(char, () => write(upper ? char.toUpperCase() : char)));
      key('Maiúsculas', () => { upper = !upper; });
      key('Espaço', () => write(' ')); key('Apagar', () => write('', true));
      key('Concluir', () => { field.dispatchEvent(new Event('change', {bubbles:true})); closeEditor(); });
      paint();
    }
    key('Fechar', closeEditor);
    editor.addEventListener('click', e => { if (e.target === editor) closeEditor(); });
    document.body.appendChild(editor); focus(panel.querySelector('button'));
  }
  function confirm() {
    let el = document.activeElement;
    if (!items().includes(el)) { focus(items()[0]); return; }
    if (el.tagName === 'SELECT' || el.matches('textarea,input:not([type]),input[type="text"],input[type="search"],input[type="email"],input[type="password"],input[type="url"],input[type="tel"],input[type="number"]')) {
      if (!el.readOnly) openEditor(el);
    } else el.click();
  }
  function back() {
    if (editor) { closeEditor(); return; }
    const root = scope();
    if (root !== document) {
      // Page Escape handlers may navigate immediately. Close only this layer.
      const close = root.querySelector('[data-dismiss],.close,.modal-close,[aria-label="Close"],[aria-label="Fechar"],[onclick*="close"],[onclick*="Close"],[onclick*="toggleDrawer"]');
      if (close) close.click();
      else if (root.tagName === 'DIALOG') root.close();
      else root.click();
      return;
    }
    // O mesmo "voltar" do Esc (js/voltar.js): o histórico do browser perde
    // passos, porque várias páginas navegam com location.replace.
    if (window.LudusVoltar && window.LudusVoltar.voltar()) return;
    history.back();
  }
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && editor) { event.preventDefault(); closeEditor(); } });
  function loop(now) {
    let pads = [];
    try {
      if (!navigator.getGamepads) throw new Error('Gamepad API unavailable');
      pads = Array.from(navigator.getGamepads()).filter(Boolean);
    } catch (_) {
      window.LudusControllerStatus = { state:'error', message:'Não foi possível aceder ao comando. Volta a abrir o Ludus e verifica a ligação.' };
      requestAnimationFrame(loop); return;
    }
    const pad = pads.find(p => p.mapping === 'standard' && p.buttons.some(b => b.pressed)) || pads.find(p => p.index === activePad && p.mapping === 'standard') || pads.find(p => p.mapping === 'standard');
    window.LudusControllerStatus = pad
      ? { state:'connected', message:'Comando ligado: ' + pad.id + '. Usa o direcional para navegar.' }
      : pads.length
        ? { state:'unsupported', message:'Comando detetado: ' + pads[0].id + '. Ativa um perfil de gamepad no Steam Input para o usar.' }
        : { state:'waiting', message:'Liga o comando e prime um botão com o Ludus em foco.' };
    // Sem foco (um jogo aberto por cima) o comando é do jogo, não do Ludus.
    // O mesmo com um jogo a correr dentro da página (o emulador, num iframe):
    // aqui o ✕ tirava-lhe o foco e o ◯ saía do jogo a meio.
    if (!pad || document.hidden || !document.hasFocus() || jogoNaPagina()) { previous = {}; repeatAt = {}; activePad = null; requestAnimationFrame(loop); return; }
    if (activePad !== pad.index) { previous = {}; repeatAt = {}; activePad = pad.index; }
    const pressed = i => !!(pad.buttons[i] && pad.buttons[i].pressed);
    const state = {up:pressed(12) || pad.axes[1] < -.55, down:pressed(13) || pad.axes[1] > .55,
      left:pressed(14) || pad.axes[0] < -.55, right:pressed(15) || pad.axes[0] > .55,
      confirm:pressed(0), back:pressed(1), previous:pressed(4), next:pressed(5)};
    Object.keys(state).forEach(key => {
      const direction = ['up','down','left','right'].includes(key);
      if (state[key] && (!previous[key] || (direction && now >= repeatAt[key]))) {
        document.documentElement.classList.add('lx-controller-active');
        if (direction) move(key);
        else if (key === 'confirm') confirm(); else if (key === 'back') back();
        else { const list = items(), i = list.indexOf(document.activeElement); focus(list[(i + (key === 'next' ? 1 : -1) + list.length) % list.length]); }
        repeatAt[key] = now + (previous[key] ? 140 : 380);
      }
    });
    const axis = pad.axes[3] || 0;
    if (Math.abs(axis) > .25) scroll(axis * 14);
    if (pressed(6)) scroll(-12); if (pressed(7)) scroll(12);
    previous = state;
    requestAnimationFrame(loop);
  }
  document.addEventListener('pointerdown', () => document.documentElement.classList.remove('lx-controller-active'));
  requestAnimationFrame(loop);
})();
