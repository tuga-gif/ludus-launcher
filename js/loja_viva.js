(function(){
'use strict';

// O que a loja faz enquanto se desce. O movimento é todo CSS ligado ao scroll
// (css/loja_viva.css): aqui só se decide se há movimento, se montam as secções
// novas e se marca no menu a secção onde se está.

const VISTOS = 'ludus_vistos';
const pagina = () => document.getElementById('ls-page');

function haMovimento(){
  const s = window.SL || {};
  if(s.animations === false || s.animations_enabled === false) return false;
  return !(window.ludusReduzMovimento ? window.ludusReduzMovimento() : matchMedia('(prefers-reduced-motion: reduce)').matches);
}
function aplicarMovimento(){
  document.documentElement.classList.toggle('loja-viva', haMovimento() && CSS.supports('animation-timeline: view()'));
}

// ── Quanto tempo tens? ───────────────────────────────────────────────────────
// Escolhidos à mão: o catálogo não sabe quanto dura um jogo.
const TEMPOS = [
  {id:'noite', nome:'One evening', frase:'Start after dinner, see the ending before bed.',
   jogos:['501300','304430','400','1055540','638230','1135690','683320','221910','48000','383870','837470']},
  {id:'fds', nome:'A weekend', frase:'Long enough to get lost in, short enough to finish by Monday.',
   jogos:['620','753640','1426210','1332010','504230','1237970','268910','653530','379720','782330','257850','424840','1145360']},
  {id:'meses', nome:'For months', frase:'The ones that make you say "just one more turn" at 3 a.m.',
   jogos:['413150','427520','1086940','1245620','294100','105600','489830','582010','526870','1158310','289070','261550','108600','252490']},
  {id:'amigos', nome:'With friends', frase:'Better with someone shouting next to you.',
   jogos:['3527290','1426210','1966720','548430','728880','739630','553850','892970','3241660','322330','477160','945360','1222700','1172620']},
  {id:'modesto', nome:'On a modest PC', frase:'Great games that do not ask for a new graphics card.',
   jogos:['367520','413150','220','504230','2379780','646570','588650','1794680','250900','391540','70','219150','460950','40800','48700']},
];
let tempo = 'noite';

function desenharTempo(){
  const linha = document.getElementById('ls-tempo-row'), abas = document.getElementById('ls-tempo-tabs');
  if(!linha || !abas) return;
  const escolha = TEMPOS.find(t => t.id === tempo) || TEMPOS[0];
  abas.innerHTML = TEMPOS.map(t => `<button type="button" class="ls-pill${t === escolha ? ' active' : ''}" data-tempo="${t.id}" aria-pressed="${t === escolha}">${t.nome}</button>`).join('');
  document.getElementById('ls-tempo-frase').textContent = escolha.frase;
  linha.scrollLeft = 0;
  _mountRow(linha, _byIds(escolha.jogos), 'genre');
}

// ── Vistos há pouco ──────────────────────────────────────────────────────────
function lerVistos(){
  try{ const l = JSON.parse(localStorage.getItem(VISTOS) || '[]'); return Array.isArray(l) ? l.map(String) : []; }catch(_){ return []; }
}
function desenharVistos(){
  const seccao = document.getElementById('ls-vistos-section');
  if(!seccao) return;
  const jogos = _byIds(lerVistos());
  seccao.hidden = jogos.length < 3;
  if(!seccao.hidden) _mountRow(document.getElementById('ls-vistos-row'), jogos, 'genre');
}

// ── O palco ──────────────────────────────────────────────────────────────────
// Quatro jogos que passam pelo ecrã enquanto se desce, um por cima do outro.
const PALCO = [
  ['1903340', 'Once a year the Paintress writes a number, and everyone of that age disappears.'],
  ['753640', 'A solar system that ends every 22 minutes. Find out why.'],
  ['1332010', 'You are a cat in a city that people left behind.'],
  ['268910', 'Drawn by hand like a 1930s cartoon, and it will not go easy on you.'],
];
let palcoPronto = false;

function desenharPalco(){
  const palco = document.getElementById('ls-palco');
  if(!palco || palcoPronto) return;
  const cenas = PALCO.map(([id, frase]) => ({g:_byIds([id])[0], frase})).filter(c => c.g);
  palco.hidden = cenas.length < 2;
  if(palco.hidden) return;
  palcoPronto = true;
  palco.style.setProperty('--cenas', cenas.length);
  palco.querySelector('.palco-ecra').innerHTML = cenas.map((c, i) => `
    <article class="palco-cena" data-cena="${i}" style="--n:${i}">
      <div class="palco-arte"></div>
      <div class="palco-texto">
        <h3 class="ls-show-big-title" translate="no">${escA(c.g.name)}</h3>
        <p>${escA(c.frase)}</p>
        <div class="ls-hero-btns">
          <button type="button" class="ls-btn-primary" data-ir="detalhes" data-id="${escA(c.g.id)}">View details</button>
          <button type="button" class="ls-btn-ghost" data-ir="transferir" data-id="${escA(c.g.id)}">Download</button>
        </div>
      </div>
    </article>`).join('') +
    `<div class="palco-marcas" aria-hidden="true">${cenas.map((_, i) => `<i style="--n:${i}"></i>`).join('')}</div>`;
  palco.addEventListener('click', e => {
    const b = e.target.closest('[data-ir]');
    if(b) (b.dataset.ir === 'detalhes' ? openDetail : transferirJogo)(b.dataset.id);
  });
  // Com o teclado chega-se a uma cena que está tapada: a página vai até ela.
  palco.addEventListener('focusin', e => {
    const cena = e.target.closest('.palco-cena');
    if(!cena || !document.documentElement.classList.contains('loja-viva') || !e.target.matches(':focus-visible')) return;
    const curso = palco.offsetHeight - palco.firstElementChild.offsetHeight;
    pagina().scrollTo({top: palco.offsetTop - 56 + curso * cena.dataset.cena / (cenas.length - 1), behavior:'instant'});
  });
  // As artes são grandes: só se pedem quando o palco está a chegar.
  const vigia = new IntersectionObserver(es => {
    if(!es.some(e => e.isIntersecting)) return;
    vigia.disconnect();
    palco.querySelectorAll('.palco-cena').forEach((cena, i) => {
      const g = cenas[i].g;
      LudusImg.resolve(g.id, {shape:'hero', name:g.name})
        .then(r => { if(r && r.url) cena.querySelector('.palco-arte').style.backgroundImage = `url("${r.url}")`; })
        .catch(() => {});
    });
  }, {root:pagina(), rootMargin:'900px 0px'});
  vigia.observe(palco);
}

// ── Onde estou ───────────────────────────────────────────────────────────────
function marcarSeccao(){
  const menu = document.getElementById('ls-jumpbar'), rolo = pagina();
  if(!menu || !rolo) return;
  const paragens = [...menu.querySelectorAll('[data-alvo]')].map(b => ({b, el:document.getElementById(b.dataset.alvo)}));
  let pedido = false, actual = null;
  function ver(){
    pedido = false;
    const linha = rolo.scrollTop + rolo.clientHeight * .35;
    let melhor = paragens[0];
    for(const p of paragens) if(p.el && !p.el.hidden && p.el.offsetTop <= linha && p.el.offsetTop >= (melhor.el ? melhor.el.offsetTop : 0)) melhor = p;
    if(melhor === actual) return;
    actual = melhor;
    paragens.forEach(p => { p.b.classList.toggle('active', p === melhor); p.b.setAttribute('aria-current', String(p === melhor)); });
    const b = melhor.b;
    if(menu.scrollWidth > menu.clientWidth) menu.scrollTo({left:b.offsetLeft - menu.clientWidth / 2 + b.offsetWidth / 2, behavior: haMovimento() ? 'smooth' : 'instant'});
  }
  rolo.addEventListener('scroll', () => { if(!pedido){ pedido = true; requestAnimationFrame(ver); } }, {passive:true});
  ver();
}

// ── A grelha que não acaba ───────────────────────────────────────────────────
function seguirGrelha(){
  const fim = document.getElementById('ls-grid-fim');
  if(!fim) return;
  new IntersectionObserver(es => {
    if(es.some(e => e.isIntersecting)) mostrarMaisJogos(true);
  }, {root:pagina(), rootMargin:'700px 0px'}).observe(fim);
}

// ── Surpreende-me ────────────────────────────────────────────────────────────
// Os nomes passam a correr e param no escolhido, como numa roleta.
let roda = 0;
function rodar(nomes, aoParar){
  const titulo = document.querySelector('#ls-discover .ls-discover-cap-title');
  const minha = ++roda;
  if(!titulo || !haMovimento()){ aoParar(); return; }
  titulo.parentElement.classList.add('a-rodar');
  const tempos = [50,50,60,70,90,120,160,210];
  (function passo(i){
    if(minha !== roda) return;
    if(i === tempos.length){ aoParar(); return; }
    titulo.textContent = nomes[i % nomes.length];
    setTimeout(passo, tempos[i], i + 1);
  })(0);
}

function desenhar(){ desenharTempo(); desenharVistos(); desenharPalco(); }

window.LojaViva = {desenhar, rodar, haMovimento};

aplicarMovimento();
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', aplicarMovimento);
document.addEventListener('DOMContentLoaded', function(){
  aplicarMovimento();
  marcarSeccao();
  seguirGrelha();
  document.getElementById('ls-tempo-tabs').addEventListener('click', e => {
    const b = e.target.closest('[data-tempo]');
    if(!b || b.dataset.tempo === tempo) return;
    tempo = b.dataset.tempo;
    desenharTempo();
    document.querySelector(`#ls-tempo-tabs [data-tempo="${tempo}"]`).focus({preventScroll:true});
    if(!haMovimento()) return;
    [...document.getElementById('ls-tempo-row').children].slice(0, 9).forEach((c, i) =>
      c.animate([{rotate:'y -70deg', opacity:0}, {rotate:'y 0deg', opacity:1}],
                {duration:420, delay:i * 45, easing:'cubic-bezier(.22,1,.36,1)', fill:'backwards'}));
  });
  document.getElementById('ls-vistos-limpar').addEventListener('click', () => {
    try{ localStorage.removeItem(VISTOS); }catch(_){}
    desenharVistos();
  });
});
})();
