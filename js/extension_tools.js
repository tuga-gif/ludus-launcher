(function () {
  'use strict';
  const consoles = [['PSP','PlayStation Portable'],['PS2','PlayStation 2'],['PS1','PlayStation'],['GBA','Game Boy Advance'],['GBC','Game Boy Color'],['GB','Game Boy'],['NDS','Nintendo DS'],['N64','Nintendo 64'],['SNES','Super Nintendo'],['NES','NES'],['GCN','GameCube']];
  let toolbar;
  function format(bytes) {
    const units = ['B','KB','MB','GB','TB']; let index = 0;
    bytes = Number(bytes) || 0;
    while (bytes >= 1024 && index < units.length - 1) { bytes /= 1024; index++; }
    return bytes.toFixed(1) + ' ' + units[index];
  }
  window.LudusExtensionTools = {add(kind) {
    if (document.getElementById('lx-tool-' + kind)) return;
    if (!toolbar) {
      toolbar = document.createElement('nav'); toolbar.className = 'lx-extension-tools';
      toolbar.setAttribute('aria-label', 'Ferramentas'); document.body.appendChild(toolbar);
    }
    const wrapper = document.createElement('div'); wrapper.className = 'lx-extension-tool';
    const button = document.createElement('button'); button.type = 'button'; button.id = 'lx-tool-' + kind;
    button.textContent = kind === 'disk' ? 'Espaço' : kind === 'mods' ? 'Mods' : 'Consolas'; button.className = 'lx-extension-trigger';
    if (kind === 'mods') {
      const id = new URLSearchParams(location.search).get('id');
      const details = id && document.getElementById('hero-title');
      button.title = details ? 'Abrir a pasta do jogo para instalar mods' : 'Escolher um jogo na biblioteca para instalar mods';
      button.onclick = async () => {
        if (!details) { location.href = '/biblioteca'; return; }
        button.disabled = true;
        try {
          const response = await fetch('/api/game/' + encodeURIComponent(id) + '/open-install', {method:'POST'});
          const result = await response.json();
          if (!response.ok || !result.ok) throw new Error(result.error || 'Não foi possível abrir a pasta.');
          button.textContent = 'Pasta aberta';
        } catch (error) { button.textContent = error.message || 'Não foi possível abrir a pasta.'; }
        finally { button.disabled = false; setTimeout(() => { button.textContent = 'Mods'; }, 4000); }
      };
      wrapper.appendChild(button); toolbar.appendChild(wrapper); return;
    }
    const panel = document.createElement('div'); panel.id = button.id + '-panel';
    panel.className = 'lx-extension-panel'; panel.hidden = true;
    panel.setAttribute('role', kind === 'disk' ? 'dialog' : 'menu');
    panel.setAttribute('aria-label', button.textContent);
    button.setAttribute('aria-controls', panel.id); button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-haspopup', kind === 'disk' ? 'dialog' : 'menu');
    function close(restore) { panel.hidden = true; button.setAttribute('aria-expanded','false'); if (restore) button.focus(); }
    async function disk() {
      panel.textContent = 'A calcular…';
      try {
        const response = await fetch('/api/disk/usage', {cache:'no-store'});
        if (!response.ok) throw new Error('disk');
        const data = await response.json(); panel.textContent = '';
        const title = document.createElement('strong'); title.textContent = 'Armazenamento: downloads e dados'; panel.appendChild(title);
        const note = document.createElement('p'); note.className = 'lx-disk-note';
        note.textContent = 'Inclui jogos e outros ficheiros na pasta de downloads configurada. Não representa o tamanho da aplicação Ludus.';
        panel.appendChild(note);
        const labels = {'Downloads': 'Pasta de downloads', 'Dados do Ludus': 'Dados locais do Ludus'};
        (data.items || []).concat([{label:'Total destas pastas',bytes:data.total}]).forEach(item => {
          const row = document.createElement('div'); row.className = 'lx-disk-row';
          const label = document.createElement('span'); label.textContent = labels[item.label] || item.label;
          const value = document.createElement('b'); value.textContent = format(item.bytes);
          row.append(label,value); panel.appendChild(row);
        });
      } catch (_) { panel.textContent = 'Não foi possível ler o espaço. Fecha e tenta novamente.'; }
      const dismiss = document.createElement('button'); dismiss.type = 'button'; dismiss.textContent = 'Fechar';
      dismiss.setAttribute('aria-label', 'Fechar'); dismiss.onclick = () => close(true); panel.appendChild(dismiss);
      if (!panel.hidden) dismiss.focus();
    }
    if (kind === 'consoles') consoles.forEach(([id,name]) => {
      const link = document.createElement('a'); link.textContent = name; link.setAttribute('role','menuitem');
      link.href = '/gamebase?platform=' + encodeURIComponent(id) + '#rs-grid-anchor';
      link.addEventListener('click', event => {
        if (typeof window.pickPlatform === 'function' && /^\/gamebase(?:\/games)?$/.test(location.pathname)) {
          event.preventDefault(); window.pickPlatform(id);
          history.replaceState(null, '', link.href); close(false);
          const target = document.getElementById('rs-grid-title');
          if (target) { target.tabIndex = -1; target.focus({preventScroll:true}); }
        }
      });
      panel.appendChild(link);
    });
    button.onclick = () => {
      const opening = panel.hidden;
      toolbar.querySelectorAll('.lx-extension-trigger[aria-expanded="true"]').forEach(other => { if (other !== button) other.click(); });
      panel.hidden = !opening; button.setAttribute('aria-expanded', String(opening));
      if (opening) { if (kind === 'disk') disk(); else panel.querySelector('a').focus(); }
    };
    panel.addEventListener('click', event => { if (event.target === panel) close(true); });
    document.addEventListener('pointerdown', event => { if (!wrapper.contains(event.target)) close(false); });
    document.addEventListener('keydown', event => {
      if (panel.hidden) return;
      if (event.key === 'Escape') { event.preventDefault(); close(true); }
      if (kind === 'consoles' && ['ArrowDown','ArrowUp','Home','End'].includes(event.key)) {
        event.preventDefault(); const links = Array.from(panel.querySelectorAll('a'));
        const i = links.indexOf(document.activeElement);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? links.length - 1 : (i + (event.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length;
        links[next].focus();
      }
    });
    wrapper.append(button,panel); toolbar.appendChild(wrapper);
  }};
})();
