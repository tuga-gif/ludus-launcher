(function(){
  'use strict';
  const el = id => document.getElementById('disco-' + id);
  const modal = document.getElementById('jogos-disco');
  const lista = el('lista'), estado = el('estado'), confirmar = el('confirmar');
  let sequencia = 0;

  function ocupado(sim){
    el('pasta').disabled = el('exe').disabled = sim;
    confirmar.disabled = sim || !lista.querySelector('input:checked');
  }
  async function pedir(rota, dados){
    const r = await fetch('/api/biblioteca/' + rota, {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(dados)
    });
    const d = await r.json();
    if(!r.ok || !d.ok) throw new Error(d.error || 'Não foi possível ler os jogos.');
    return d;
  }
  function linha(jogo){
    const caixa = document.createElement('div');
    const escolher = document.createElement('input');
    escolher.type = 'checkbox';
    escolher.checked = true;
    escolher.setAttribute('aria-label', 'Importar ' + jogo.name);
    escolher.onchange = () => ocupado(false);
    const nome = document.createElement('input');
    nome.type = 'text';
    nome.maxLength = 160;
    nome.value = jogo.name;
    nome.setAttribute('aria-label', 'Nome do jogo');
    const exe = document.createElement('small');
    exe.translate = false;
    exe.textContent = jogo.exe;
    caixa.append(escolher, nome, exe);
    lista.append(caixa);
  }
  async function procurar(metodo){
    const id = ++sequencia;
    ocupado(true);
    try{
      if(!window.electronAPI?.[metodo]) throw new Error('Abre o Ludus no computador para selecionar os jogos.');
      const path = await window.electronAPI[metodo]('');
      if(!path || id !== sequencia) return;
      lista.replaceChildren();
      estado.textContent = 'A procurar jogos…';
      const {games} = await pedir('procurar-disco', {path});
      if(id !== sequencia) return;
      games.forEach(linha);
      estado.textContent = games.length ? 'Confirma os nomes e os executáveis antes de importar.' :
        'Nenhum jogo encontrado. Seleciona o ficheiro .exe do jogo instalado.';
    }catch(e){ if(id === sequencia) estado.textContent = e.message; }
    finally{ if(id === sequencia) ocupado(false); }
  }
  el('pasta').onclick = () => procurar('escolherPasta');
  el('exe').onclick = () => procurar('escolherJogo');
  el('fechar').onclick = () => modal.close();
  modal.onclose = () => {
    sequencia++;
    lista.replaceChildren();
    estado.textContent = '';
    ocupado(false);
  };
  modal.onkeydown = e => e.stopPropagation();
  confirmar.onclick = async () => {
    const games = Array.from(lista.querySelectorAll('input:checked'), c => ({
      name:c.nextElementSibling.value, exe:c.parentElement.querySelector('small').textContent
    }));
    ocupado(true);
    try{
      const r = await pedir('importar-disco', {games});
      if(r.added) location.reload();
      else estado.textContent = 'Estes jogos já estão na biblioteca.';
    }catch(e){ estado.textContent = e.message; }
    finally{ ocupado(false); }
  };
})();
