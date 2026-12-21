/* Guia da edição 2.1. A revisão chega também a quem viu o guia anterior. */
(function(){
'use strict';

const CHAVE = 'ludus_novidades_2_1_guia';

const fundo  = document.getElementById('upd-back');
if(!fundo) return;
const slides = Array.from(fundo.querySelectorAll('.rc-slide'));
const segs   = fundo.querySelector('.rc-segmentos');
const btAnt  = fundo.querySelector('.rc-nav[data-rc="anterior"]');
const btSeg  = fundo.querySelector('.rc-nav[data-rc="seguinte"]');
const reduzir = window.matchMedia && (window.ludusReduzMovimento ? window.ludusReduzMovimento() : window.matchMedia('(prefers-reduced-motion: reduce)').matches);

let atual = 0;
const indice = fundo.querySelector('.rc-index');
const rever = document.getElementById('upd-replay');
const capitulos = [];
let fecharTimer, entradaTimer, focoAnterior;
rever.addEventListener('click', () => mostrar(true));

function jaViu(){
  // Janela privada ou armazenamento desligado: mostra-se. Repetir o aviso é
  // menos mau do que escondê-lo para sempre.
  try { return localStorage.getItem(CHAVE) === '1'; } catch(e){ return false; }
}

// ── Navegação ─────────────────────────────────────────────────────────────
slides.forEach((s, i) => {
  if(i > 0){
    const link = document.createElement('button');
    link.type = 'button';
    link.className = 'rc-entry';
    link.textContent = s.dataset.capitulo;
    link.addEventListener('click', () => ir(i));
    indice.appendChild(link);
    capitulos[i] = link;
  }
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'rc-seg';
  b.setAttribute('aria-label', s.dataset.capitulo);
  b.innerHTML = '<i></i>';
  b.addEventListener('click', () => ir(i));
  segs.appendChild(b);
});

function ir(i){
  if(i < 0 || i >= slides.length || i === atual) return;
  const paraTras = i < atual;
  clearTimeout(entradaTimer);
  if(atual >= 0){
    slides[atual].classList.remove('is-on', 'entra', 'para-tras');
    slides[atual].hidden = true;
  }
  atual = i;
  indice.hidden = i === 0;
  capitulos.forEach((item, n) => {
    if(n === i) item.setAttribute('aria-current', 'step');
    else item.removeAttribute('aria-current');
  });
  const s = slides[i];
  s.hidden = false;
  s.classList.toggle('para-tras', paraTras);
  // Reinicia a animação de entrada mesmo quando se volta ao mesmo capítulo.
  s.classList.remove('entra'); void s.offsetWidth; s.classList.add('entra');
  requestAnimationFrame(() => s.classList.add('is-on'));
  atualizarRodape();
  const titulo = s.querySelector('.rc-titulo');
  if(titulo){ titulo.setAttribute('tabindex', '-1'); titulo.focus({preventScroll:true}); }
  s.querySelector('.rc-texto').scrollTop = 0;
  if(!i) entrada(s);
}

function atualizarRodape(){
  Array.from(segs.children).forEach((b, i) => {
    b.classList.toggle('visto', i <= atual);
    if(i === atual) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
  });
  btAnt.disabled = atual === 0;
  btSeg.disabled = atual === slides.length - 1;
}

fundo.addEventListener('click', e => {
  const alvo = e.target.closest('[data-rc="seguinte"], [data-rc="anterior"]');
  if(!alvo || !fundo.contains(alvo)) return;
  ir(atual + (alvo.dataset.rc === 'seguinte' ? 1 : -1));
});

function teclado(e){
  if(e.key === 'Escape'){ e.preventDefault(); fechar(); return; }
  if(e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if(e.key === 'ArrowRight' || e.key === 'PageDown'){ e.preventDefault(); ir(atual + 1); }
  else if(e.key === 'ArrowLeft' || e.key === 'PageUp'){ e.preventDefault(); ir(atual - 1); }
  else if(e.key === 'Home'){ e.preventDefault(); ir(0); }
  else if(e.key === 'End'){ e.preventDefault(); ir(slides.length - 1); }
}

// ── Animação de entrada ────────────────────────────────────
function entrada(s){
  const odo = s.querySelector('.rc-odo');
  odo.classList.remove('virou');
  entradaTimer = setTimeout(() => odo.classList.add('virou'), reduzir ? 0 : 650);
}

function mostrar(forcar){
  if(!forcar && jaViu()) return;
  clearTimeout(fecharTimer);
  if(fundo.hidden) focoAnterior = document.activeElement;
  document.getElementById('root').inert = true;
  fundo.classList.remove('a-fechar');
  fundo.hidden = false;
  document.addEventListener('keydown', teclado);
  // Começa sempre pela entrada, para o 2.0 rodar até ao 2.1 à frente de quem abre.
  const antes = atual;
  atual = -1;
  slides[antes].hidden = true;
  slides[antes].classList.remove('is-on', 'entra');
  ir(0);
}

function fechar(){
  if(fundo.hidden) return;
  clearTimeout(entradaTimer);
  document.removeEventListener('keydown', teclado);
  try { localStorage.setItem(CHAVE, '1'); } catch(e){}
  // O esconder vai sempre para depois deste evento: o Esc que fecha o tour não
  // pode chegar ao atalho da biblioteca já com o tour escondido e sair dela.
  fundo.classList.add('a-fechar');
  fecharTimer = setTimeout(() => {
    fundo.hidden = true;
    fundo.classList.remove('a-fechar');
    document.getElementById('root').inert = false;
    focoAnterior?.focus?.({preventScroll:true});
  }, reduzir ? 0 : 220);
}

window.LudusNovidades = {mostrar, fechar};
window.fecharNovidades = fechar;
})();
