var STATE = {accent:'tema', sounds_enabled:true, animations_enabled:true, force_animations:false, reduce_transparency:false, high_contrast:false, ui_scale:100};
var TABS = ['aparencia','geral','bst','otimizacao','controlos','conta','sobre'];


function switchTab(name, btn){
  if(TABS.indexOf(name) === -1) return;
  if(!btn) btn=document.querySelector('.tab[data-tab="'+name+'"]');
  history.replaceState(null, '', '#'+name);
  TABS.forEach(function(p){
    var el=document.getElementById('panel-'+p);
    if(el) el.style.display=(p===name)?'block':'none';
  });
  document.querySelectorAll('.tab').forEach(function(t){ t.classList.remove('active'); });
  if(btn) btn.classList.add('active');
  document.getElementById('main').scrollTop=0;
  document.dispatchEvent(new CustomEvent('settings:tab-change',{detail:{name:name}}));
}

function applyLocal(){
  var language=document.getElementById('app-language');
  if(language)language.value=window.LudusI18n?window.LudusI18n.language:(STATE.language||'en');
  var startup=document.getElementById('opt-startup');
  if(startup && !startup.disabled) startup.checked=!!STATE.system_check_enabled;
  if(window.__slApplySettings) window.__slApplySettings(STATE);
  // A bola "Do tema" mostra o destaque do tema activo, e não uma cor fixa: é
  // essa a cor que se recebe ao escolhê-la.
  var bolaDoTema=document.querySelector('.swatch[data-theme="tema"] .sw-dot');
  if(bolaDoTema){
    var corDoTema='#0A60D6';
    try{
      var temaActivo=JSON.parse(localStorage.getItem('sl_tema')||'null');
      if(temaActivo && temaActivo.variaveis && temaActivo.variaveis['sl-accent']) corDoTema=temaActivo.variaveis['sl-accent'];
    }catch(e){}
    bolaDoTema.style.setProperty('--sw-cor', corDoTema);
  }
  document.querySelectorAll('.swatch').forEach(function(s){
    var activo = s.dataset.theme===STATE.accent;
    s.classList.toggle('active', activo);
    s.setAttribute('aria-pressed', String(activo));
  });
  document.getElementById('tg-sounds').classList.toggle('on', STATE.sounds_enabled);
  document.getElementById('tg-anim').classList.toggle('on', STATE.animations_enabled);
  // "Manter animações" só faz sentido com as animações ligadas.
  var forcar=document.getElementById('tg-anim-forcar');
  if(forcar){
    forcar.classList.toggle('on', !!STATE.force_animations);
    var linha=document.getElementById('row-anim-forcar');
    if(linha) linha.classList.toggle('desligada', !STATE.animations_enabled);
  }
  // O aviso só aparece quando o Windows está mesmo a pedir movimento
  // reduzido e a opção ainda está desligada (com ela ligada, a página já
  // deixa de ver o pedido do Windows).
  var aviso=document.getElementById('anim-windows-aviso');
  if(aviso){
    var reduz=false;
    try{ reduz=window.matchMedia('(prefers-reduced-motion: reduce)').matches; }catch(e){}
    aviso.hidden=!(reduz && !STATE.force_animations && STATE.animations_enabled);
  }
  document.getElementById('tg-transp').classList.toggle('on', STATE.reduce_transparency);
  document.getElementById('tg-contrast').classList.toggle('on', STATE.high_contrast);
  var sc=parseInt(STATE.ui_scale,10)||100;
  document.getElementById('sc-scale').value=sc;
  document.getElementById('sc-val').textContent=sc+'%';
  document.querySelectorAll('.toggle').forEach(function(toggle){
    toggle.setAttribute('role','switch');
    toggle.setAttribute('tabindex','0');
    toggle.setAttribute('aria-checked',String(toggle.classList.contains('on')));
    var label=toggle.closest('.row')?.querySelector('.row-name');
    if(label)toggle.setAttribute('aria-label',label.textContent.trim());
  });
}

var _toastT;
function toast(msg){
  // Nas Definicoes so ha toasts de confirmacao -- todos dizem que alguma
  // coisa foi guardada.
  if(window.LudusSons) window.LudusSons.sucesso();
  // Com o dock na pagina, o aviso sai do botao Pages.
  if(window.LudusIlha && window.LudusIlha.mostrar(msg||'Saved', {tipo:'ok'})) return;
  var t=document.getElementById('toast'); document.getElementById('toast-msg').textContent=msg||'Saved';
  t.classList.add('show'); clearTimeout(_toastT); _toastT=setTimeout(function(){ t.classList.remove('show'); }, 1600);
}

function persist(){
  if(window.LudusI18n)STATE.language=window.LudusI18n.language;
  fetch('/api/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(STATE)})
    .then(function(r){return r.json();}).then(function(s){ STATE=s; applyLocal(); }).catch(function(){});
}

function pickTheme(name){ STATE.accent=name; applyLocal(); persist(); toast(name==='tema'?'Theme colour restored':'Accent colour applied'); }
function toggleSounds(){ STATE.sounds_enabled=!STATE.sounds_enabled; applyLocal(); persist(); toast(STATE.sounds_enabled?'Sound on':'Sound off'); }
function toggleAnim(){
  STATE.animations_enabled=!STATE.animations_enabled;
  if(STATE.animations_enabled && window.matchMedia('(prefers-reduced-motion: reduce)').matches) STATE.force_animations=true;
  applyLocal(); persist(); toast(STATE.animations_enabled?'Animations on':'Animations off'); }
function toggleAnimForcar(){
  if(!STATE.animations_enabled) return;
  STATE.force_animations=!STATE.force_animations; applyLocal(); persist();
  toast(STATE.force_animations?'Animations kept on':'Following Windows animations');
}
function toggleTransp(){ STATE.reduce_transparency=!STATE.reduce_transparency; applyLocal(); persist(); toast(STATE.reduce_transparency?'Reduced transparency':'Normal transparency'); }
function toggleContrast(){ STATE.high_contrast=!STATE.high_contrast; applyLocal(); persist(); toast(STATE.high_contrast?'Alto contraste ativado':'Alto contraste desativado'); }

var _scaleT;
function onScale(v){
  var sc=parseInt(v,10)||100; STATE.ui_scale=sc;
  document.getElementById('sc-val').textContent=sc+'%';
  if(window.__slApplySettings) window.__slApplySettings(STATE);
  clearTimeout(_scaleT); _scaleT=setTimeout(function(){ persist(); toast('Escala: '+sc+'%'); }, 400);
}

function resetAll(){
  STATE={language:window.LudusI18n?.language||'en',accent:'tema', sounds_enabled:true, animations_enabled:true, force_animations:false, reduce_transparency:false, high_contrast:false, ui_scale:100};
  applyLocal(); persist(); toast('Defaults restored');
}

function changeLanguage(language){
 if(!window.LudusI18n)return;
 STATE.language=language;
 window.LudusI18n.setLanguage(language).then(()=>{applyLocal();toast('Language saved');}).catch(()=>toast('Could not save language. Try again.'));
}

fetch('/api/settings',{cache:'no-store'}).then(function(r){return r.json();}).then(function(s){ STATE=Object.assign(STATE,s); applyLocal(); }).catch(function(){ applyLocal(); });

// ── Modo em segundo plano (só no Electron) ──────────────────────
(function(){
  var row = document.getElementById('row-background');
  var tg  = document.getElementById('tg-background');
  if(!row || !tg) return;
  var api = window.electronAPI;
  if(!api || !api.getBackground){ row.style.display = 'none'; return; }
  Promise.resolve(api.getBackground()).then(function(cfg){
    tg.classList.toggle('on', !!(cfg && cfg.enabled));
    tg.setAttribute('aria-checked',String(!!(cfg && cfg.enabled)));
  }).catch(function(){});
})();

function toggleBackground(){
  var tg = document.getElementById('tg-background');
  var api = window.electronAPI;
  if(!api || !api.setBackground) return;
  var next = !tg.classList.contains('on');
  Promise.resolve(api.setBackground(next)).then(function(cfg){
    var on = !!(cfg && cfg.enabled);
    tg.classList.toggle('on', on);
    tg.setAttribute('aria-checked',String(on));
    toast(on ? 'It will keep running in the background' : 'It stopped running in the background');
  }).catch(function(){});
}

/* O registo e a versão, para quem está a testar.
 *
 * A versão fica escrita à mão no HTML de propósito -- é o que o
 * `test_versao_visivel.py` guarda, e é o que o browser mostra. Aqui só se
 * corrige quando a app sabe mais do que o HTML: num build de beta o
 * `app.getVersion()` devolve `1.7.0-beta.3`, e é esse número que tem de
 * aparecer no relatório de quem testa, não o `1.7.0` do repositório.
 */
(function(){
  var row = document.getElementById('row-registos');
  var api = window.electronAPI;
  if(row && (!api || !api.abrirRegistos)) row.style.display = 'none';
  var rowAtualizacoes = document.getElementById('row-atualizacoes');
  if(rowAtualizacoes && (!api || !api.procurarAtualizacoes)) rowAtualizacoes.style.display = 'none';

  var chip = document.getElementById('pv-versao');
  if(!chip || !api || !api.versaoDaApp) return;
  Promise.resolve(api.versaoDaApp()).then(function(versao){
    if(!versao) return;
    versao=String(versao).replace(/^(\d+\.\d+)\.0$/, '$1');
    var escrita = (chip.textContent || '').trim().replace(/^v/, '');
    if(versao === escrita) return;
    // O `<span class="d">` é o ponto colorido do chip; só se troca o texto.
    chip.textContent = '';
    var ponto = document.createElement('span');
    ponto.className = 'd';
    chip.appendChild(ponto);
    chip.appendChild(document.createTextNode('v' + versao));
  }).catch(function(){});
})();

function abrirRegistos(){
  var api = window.electronAPI;
  if(!api || !api.abrirRegistos){ toast('Only available in the app'); return; }
  Promise.resolve(api.abrirRegistos()).then(function(r){
    toast(r && r.ok ? 'Logs folder opened' : 'Could not open the logs folder');
  }).catch(function(){ toast('Could not open the logs folder'); });
}

/* Se houver versão nova, a pergunta aparece numa caixa da própria app; aqui
 * só se diz o que se passou. */
function procurarAtualizacoes(){
  var api = window.electronAPI;
  if(!api || !api.procurarAtualizacoes){ toast('Only available in the app'); return; }
  var bt = document.getElementById('bt-procurar-atualizacoes');
  if(bt) bt.disabled = true;
  Promise.resolve(api.procurarAtualizacoes()).then(function(r){
    var estado = r && r.estado;
    if(estado === 'actualizado') toast('You have the latest version');
    else if(estado === 'disponivel') toast('New version available: ' + r.versao);
    else if(estado === 'ocupado') toast('An update is already in progress');
    else if(estado === 'indisponivel') toast('Updates are off in development builds');
    else toast('Could not check for updates');
  }).catch(function(){ toast('Could not check for updates'); })
    .then(function(){ if(bt) bt.disabled = false; });
}

function openSettingsHash(){
  var name=location.hash.slice(1);
  if(TABS.indexOf(name)!==-1) switchTab(name);
}
window.addEventListener('hashchange', openSettingsHash);
openSettingsHash();

// Console-style focus also works with the keyboard.
document.querySelectorAll('#side .tab').forEach(function(tab,index,tabs){
  tab.addEventListener('keydown',function(event){
    var step=event.key==='ArrowDown'||event.key==='ArrowRight'?1:event.key==='ArrowUp'||event.key==='ArrowLeft'?-1:0;
    if(!step)return;
    event.preventDefault();
    var next=tabs[(index+step+tabs.length)%tabs.length];
    next.focus();
    next.click();
  });
});
document.querySelectorAll('.toggle').forEach(function(toggle){
  toggle.addEventListener('keydown',function(event){
    if(event.key!=='Enter'&&event.key!==' ')return;
    event.preventDefault();
    toggle.click();
    toggle.setAttribute('aria-checked',String(toggle.classList.contains('on')));
  });
});
