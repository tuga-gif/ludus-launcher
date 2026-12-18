(function(){
  function el(id){ return document.getElementById(id); }
  var panel = el('panel-bst');
  if(!panel) return;
  var carregando = false;

  var ICONE_CHAVE = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>';

  function pedir(url, corpo){
    var opcoes = corpo === undefined ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo || {})
    };
    return fetch(url, opcoes).then(function(r){
      return r.json().catch(function(){ return { ok: false, error: 'HTTP ' + r.status }; });
    }).catch(function(){ return { ok: false, error: 'Sem ligação ao backend do Ludus' }; });
  }

  var temporizadorAlerta = null;
  function mostrarAlerta(msg, sucesso){
    var a = el('bst-alerta');
    a.textContent = msg;
    a.className = 'bst-alerta ' + (sucesso ? 'ok' : 'erro');
    a.hidden = false;
    clearTimeout(temporizadorAlerta);
    temporizadorAlerta = setTimeout(function(){ a.hidden = true; }, 4000);
  }

  function criar(tag, classe, texto){
    var n = document.createElement(tag);
    if (classe) n.className = classe;
    if (texto !== undefined) n.textContent = texto;
    return n;
  }

  function rotuloDoBotao(btn, texto){
    btn.querySelector('.bst-btn-rotulo').textContent = texto;
  }

  function estadoTag(no, ligado, textoLigado, textoDesligado, detalhe){
    no.textContent = ligado ? textoLigado : textoDesligado;
    no.className = 'bst-tag ' + (ligado ? 'online' : 'offline');
    if (ligado && detalhe) no.appendChild(criar('span', 'bst-tag-detalhe', detalhe));
  }

  function desenharContagem(est){
    var nums = el('bst-manifest-count').querySelectorAll('.bst-contagem-num');
    nums[0].textContent = est.total_manifests;
    nums[1].textContent = est.total_luas;
  }

  function desenharPastaSteam(estado){
    var pathEl = el('bst-steam-path');
    var modoEl = el('bst-steam-modo');
    if (!pathEl || !modoEl) return;

    pathEl.textContent = estado.steam_path || 'Não encontrado';
    modoEl.textContent = estado.automatico ? '(Auto)' : '(Manual)';
    
    modoEl.classList.remove('auto', 'manual');
    modoEl.classList.add(estado.automatico ? 'auto' : 'manual');
    
    if (estado.encontrado) {
      pathEl.classList.remove('erro');
      pathEl.classList.add('ok');
    } else {
      pathEl.classList.remove('ok');
      pathEl.classList.add('erro');
    }
  }

  function carregarEstado(){
    if(carregando) return;
    carregando = true;
    return pedir('/api/bettersteamtools/status').then(function(dados){
      if (!dados || !dados.ok) {
        if(!el('bst-cards').children.length) el('bst-cards').textContent = 'Não foi possível carregar o estado do Steam.';
        mostrarAlerta(dados?.error || 'Não foi possível carregar o estado do Steam.', false);
        return;
      }

      desenharPastaSteam({
        steam_path: dados.steam_path || '',
        automatico: dados.steam_automatico !== false,
        detetado: dados.steam_detetado || '',
        encontrado: dados.steam_encontrado
      });
      estadoTag(el('bst-steam-status'), dados.steam_ativo, 'A correr', 'Fechado');
      estadoTag(el('bst-ludus-status'), dados.luatools_ativo, 'Online', 'Desligado', '127.0.0.1:6767');

      if (dados.estatisticas) desenharContagem(dados.estatisticas);

      desenharCards(dados.modos);
    }).finally(function(){ carregando = false; });
  }

  function desenharCards(modos){
    var container = el('bst-cards');
    container.textContent = '';

    (modos || []).forEach(function(m){
      var card = criar('div', 'bst-card' + (m.ativo ? ' ativo' : ''));

      var icone = criar('div', 'bst-card-icone');
      icone.innerHTML = ICONE_CHAVE;

      var info = criar('div', 'bst-card-info');
      var header = criar('div', 'bst-card-header');
      header.appendChild(criar('span', 'bst-card-titulo', m.nome));

      var instalado = m.status !== 'Não instalado';
      if (m.ativo && instalado) header.appendChild(criar('span', 'bst-badge ativo', 'Ativo'));
      if (m.badge === 'EXPERIMENTAL') header.appendChild(criar('span', 'bst-badge experimental', 'Experimental'));
      else if (m.badge === 'RECOMENDADO') header.appendChild(criar('span', 'bst-badge recomendado', 'Recomendado'));
      if (m.cloudredirect) header.appendChild(criar('span', 'bst-badge cloud', 'CloudRedirect'));

      info.appendChild(header);
      info.appendChild(criar('p', 'bst-card-desc', m.descricao));
      info.appendChild(criar('div', 'bst-card-status-linha' + (m.ativo && instalado ? ' ativo' : ''), m.status));

      var acoes = criar('div', 'bst-card-acoes');
      var btn = criar('button', 'bst-btn-acao' + (m.ativo ? ' destaque' : ''), !instalado ? 'Instalar' : m.ativo ? 'Reinstalar' : 'Mudar para este');
      btn.type = 'button';

      btn.addEventListener('click', function(){
        btn.disabled = true;
        btn.textContent = m.ativo ? 'A instalar…' : 'A mudar…';
        var pedido = m.ativo
          ? pedir('/api/bettersteamtools/instalar', {})
          : pedir('/api/bettersteamtools/mudar-modo', { modo: m.id });
        pedido.then(function(res){
          btn.disabled = false;
          btn.textContent = m.ativo ? 'Reinstalar' : 'Mudar para este';
          if (res.ok) {
            mostrarAlerta(m.ativo ? 'BetterSteamTools reinstalado e verificado com sucesso!' : 'Modo alterado para ' + m.nome + '!', true);
          } else {
            mostrarAlerta(res.error || (m.ativo ? 'Erro ao reinstalar' : 'Erro ao alterar modo'), false);
          }
          carregarEstado();
        });
      });

      acoes.appendChild(btn);
      card.appendChild(icone);
      card.appendChild(info);
      card.appendChild(acoes);
      container.appendChild(card);
    });
  }

  el('bt-atualizar').addEventListener('click', function(){
    var btn = el('bt-atualizar');
    btn.disabled = true;
    rotuloDoBotao(btn, 'A procurar…');
    pedir('/api/bettersteamtools/atualizar', {}).then(function(res){
      btn.disabled = false;
      rotuloDoBotao(btn, 'Procurar atualizações');
      if (res.ok) {
        mostrarAlerta(res.mensagem || 'Atualizações verificadas com sucesso!', true);
      } else {
        mostrarAlerta(res.error || 'Erro ao procurar atualizações', false);
      }
      carregarEstado();
    });
  });

  el('bt-reiniciar-steam').addEventListener('click', function(){
    var btn = el('bt-reiniciar-steam');
    btn.disabled = true;
    rotuloDoBotao(btn, 'A reiniciar…');
    pedir('/api/bettersteamtools/reiniciar-steam', {}).then(function(res){
      btn.disabled = false;
      rotuloDoBotao(btn, 'Reiniciar Steam');
      if (res.ok) {
        mostrarAlerta(res.message || 'Steam reiniciado com sucesso!', true);
      } else {
        mostrarAlerta(res.error || 'Erro ao reiniciar Steam', false);
      }
      setTimeout(carregarEstado, 2000);
    });
  });

  // No Electron o `prompt()` não existe: a pasta escolhe-se no diálogo nativo.
  function escolherPastaDoSteam(){
    if (typeof window !== 'undefined' && window.electronAPI && typeof window.electronAPI.escolherPasta === 'function') {
      return window.electronAPI.escolherPasta('');
    }
    return Promise.resolve(prompt('Introduz o caminho para a pasta do Steam (ex: C:\\Program Files (x86)\\Steam):'));
  }

  el('bst-steam-alterar').addEventListener('click', async function(){
    var caminho = await escolherPastaDoSteam();
    if (!caminho) return;

    pedir('/api/bettersteamtools/pasta-steam', { caminho: caminho }).then(function(res){
      if (res.ok) {
        mostrarAlerta('Pasta do Steam alterada com sucesso!', true);
        carregarEstado();
      } else {
        mostrarAlerta(res.error || 'Erro ao alterar pasta do Steam', false);
      }
    });
  });

  el('bst-steam-auto').addEventListener('click', function(){
    pedir('/api/bettersteamtools/pasta-steam', { automatico: true }).then(function(res){
      if (res.ok) {
        mostrarAlerta('Deteção automática ativada!', true);
        carregarEstado();
      } else {
        mostrarAlerta(res.error || 'Erro ao ativar deteção automática', false);
      }
    });
  });

  document.addEventListener('settings:tab-change', function(event){
    if(event.detail.name === 'bst') carregarEstado();
  });
  if(panel.style.display !== 'none') carregarEstado();
})();
