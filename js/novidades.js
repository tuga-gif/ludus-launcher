/* Novidades da 2.0: um tour por capítulos, com uma demonstração em cada um.
 *
 * A marca de "já vi" vive no localStorage, e não na conta: pediu-se que isto
 * aparecesse a toda a gente, contas antigas incluídas, e uma marca guardada no
 * servidor obrigava a mexer no perfil de cada uma. A chave leva a versão no
 * nome; na próxima versão muda-se a constante e o tour volta uma vez.
 *
 * Os textos que se escrevem aqui (notificações, "Mute"/"Unmute"...) passam
 * pelo tradutor da página sozinhos: o js/idioma.js observa o DOM e traduz o
 * que entra, desde que a frase exista no catálogo tal e qual. */
(function(){
'use strict';

const CHAVE = 'ludus_novidades_2_0_tour';

const fundo  = document.getElementById('upd-back');
if(!fundo) return;
const slides = Array.from(fundo.querySelectorAll('.rc-slide'));
const segs   = fundo.querySelector('.rc-segmentos');
const btAnt  = fundo.querySelector('.rc-nav[data-rc="anterior"]');
const btSeg  = fundo.querySelector('.rc-nav[data-rc="seguinte"]');
const reduzir = window.matchMedia && (window.ludusReduzMovimento ? window.ludusReduzMovimento() : window.matchMedia('(prefers-reduced-motion: reduce)').matches);

let atual = 0;
const vistos = new Set([0]);
// Tudo o que um capítulo põe a correr (intervalos, tempos) fica aqui, para
// ser parado quando se sai dele. Um tour fechado não deixa nada a trabalhar.
let relogios = [];
function depois(fn, ms){ const id = setTimeout(fn, ms); relogios.push(['t', id]); return id; }
function cada(fn, ms){ const id = setInterval(fn, ms); relogios.push(['i', id]); return id; }
function pararTudo(){ relogios.forEach(([k, id]) => k === 't' ? clearTimeout(id) : clearInterval(id)); relogios = []; }

function jaViu(){
  // Janela privada ou armazenamento desligado: mostra-se. Repetir o aviso é
  // menos mau do que escondê-lo para sempre.
  try { return localStorage.getItem(CHAVE) === '1'; } catch(e){ return false; }
}

// ── Navegação ─────────────────────────────────────────────────────────────
slides.forEach((s, i) => {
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
  pararTudo();
  if(atual >= 0){
    slides[atual].classList.remove('is-on', 'entra', 'para-tras');
    slides[atual].hidden = true;
  }
  atual = i;
  vistos.add(i);
  const s = slides[i];
  s.hidden = false;
  s.classList.toggle('para-tras', paraTras);
  // Reinicia a animação de entrada mesmo quando se volta ao mesmo capítulo.
  s.classList.remove('entra'); void s.offsetWidth; s.classList.add('entra');
  requestAnimationFrame(() => s.classList.add('is-on'));
  atualizarRodape();
  const titulo = s.querySelector('.rc-titulo');
  if(titulo){ titulo.setAttribute('tabindex', '-1'); titulo.focus({preventScroll:true}); }
  const demo = DEMOS[i];
  if(demo) demo(s);
}

function atualizarRodape(){
  Array.from(segs.children).forEach((b, i) => {
    b.classList.toggle('visto', vistos.has(i));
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

// ── As demonstrações, uma por capítulo ────────────────────────────────────
function entrada(s){
  const odo = s.querySelector('.rc-odo');
  odo.classList.remove('virou');
  depois(() => odo.classList.add('virou'), reduzir ? 0 : 650);
}

function voz(s){
  const palco = s.querySelector('.rc-palco-voz');
  const pessoas = Array.from(palco.querySelectorAll('.rc-voz-pessoa'));
  let manual = 0;
  function falar(p){
    pessoas.forEach(x => x.classList.toggle('a-falar', x === p));
  }
  if(!palco.dataset.pronto){
    palco.dataset.pronto = '1';
    pessoas.forEach(p => p.addEventListener('click', () => {
      if(p.classList.contains('rc-voz-eu') && palco.classList.contains('mudo')) return;
      manual = Date.now();
      falar(p);
    }));
    palco.querySelector('[data-rc="mic"]').addEventListener('click', e => {
      const b = e.currentTarget, mudo = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', String(mudo));
      b.querySelector('span').textContent = mudo ? 'Unmute' : 'Mute';
      palco.classList.toggle('mudo', mudo);
      if(mudo) palco.querySelector('.rc-voz-eu').classList.remove('a-falar');
    });
    palco.querySelector('[data-rc="ecra"]').addEventListener('click', e => {
      const b = e.currentTarget, liga = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', String(liga));
      b.querySelector('span').textContent = liga ? 'Stop sharing' : 'Share screen';
      palco.classList.toggle('a-partilhar', liga);
    });
  }
  // Sozinha, a conversa vai passando de pessoa em pessoa. Depois de um clique
  // espera um bocado, para quem clicou ver o anel no sítio que escolheu.
  let n = 0;
  falar(pessoas[0]);
  if(reduzir) return;
  cada(() => {
    if(Date.now() - manual < 3500) return;
    const livres = pessoas.filter(p => !(p.classList.contains('rc-voz-eu') && palco.classList.contains('mudo')));
    n = (n + 1) % livres.length;
    falar(livres[n]);
  }, 1700);
}

const NOTIFS = [
  {nome:'Rita',  cor:'#e0607e', texto:'accepted your friend request', ic:'🤝'},
  {nome:'Tiago', cor:'#4f8df5', texto:'liked your post', ic:'❤️'},
  {nome:'Inês',  cor:'#f2a93b', texto:'commented on your post', ic:'💬'},
  {nome:'Rita',  cor:'#e0607e', texto:'invited you to a call', ic:'🎧'}
];
function amigos(s){
  const palco = s.querySelector('.rc-palco-amigos');
  const lista = palco.querySelector('.rc-notifs');
  const sino  = palco.querySelector('.rc-sino');
  const conta = palco.querySelector('.rc-sino-n');
  const botao = palco.querySelector('[data-rc="pedido"]');
  function repor(){
    lista.innerHTML = '';
    conta.hidden = true; conta.textContent = '0';
    botao.disabled = false; botao.textContent = 'Add friend';
  }
  if(!palco.dataset.pronto){
    palco.dataset.pronto = '1';
    botao.addEventListener('click', () => {
      lista.innerHTML = '';
      conta.hidden = true; conta.textContent = '0';
      botao.disabled = true;
      botao.textContent = 'Request sent';
      NOTIFS.forEach((n, i) => depois(() => {
        const li = document.createElement('li');
        li.className = 'rc-notif';
        li.innerHTML = '<span class="rc-av" translate="no"></span><span><b translate="no"></b> <span></span></span><span class="rc-notif-ic" aria-hidden="true"></span>';
        li.querySelector('.rc-av').style.setProperty('--cor', n.cor);
        li.querySelector('.rc-av').textContent = n.nome[0];
        li.querySelector('b').textContent = n.nome;
        li.querySelector('b + span').textContent = n.texto;
        li.querySelector('.rc-notif-ic').textContent = n.ic;
        lista.prepend(li);
        conta.hidden = false;
        conta.textContent = String(i + 1);
        sino.classList.remove('toca'); void sino.offsetWidth; sino.classList.add('toca');
        if(i === NOTIFS.length - 1) depois(() => { botao.disabled = false; botao.textContent = 'Try again'; }, 900);
      }, 700 + i * 1000));
    });
  }
  repor();
}

function rankings(s){
  const palco = s.querySelector('.rc-palco-rank');
  const nivelEl = palco.querySelector('.rc-nivel-n b');
  const faltaEl = palco.querySelector('.rc-nivel-falta b');
  const barra   = palco.querySelector('.rc-nivel-barra i');
  const subiu   = palco.querySelector('.rc-subiu');
  // Cada nível pede um pouco mais do que o anterior, como no ranking a sério:
  // os primeiros sobem-se depressa, para se perceber logo como funciona.
  const precisa = n => 60 + (n - 1) * 30;
  if(!palco.dataset.pronto){
    palco.dataset.pronto = '1';
    palco._estado = {nivel:1, pontos:0};
    palco.querySelectorAll('.rc-rara').forEach(b => b.addEventListener('click', () => {
      const e = palco._estado;
      e.pontos += Number(b.dataset.pontos);
      const mais = document.createElement('span');
      mais.className = 'rc-mais'; mais.setAttribute('translate', 'no');
      mais.textContent = '+' + b.dataset.pontos;
      b.appendChild(mais);
      setTimeout(() => mais.remove(), 950);
      let subiuAgora = false;
      while(e.pontos >= precisa(e.nivel)){ e.pontos -= precisa(e.nivel); e.nivel++; subiuAgora = true; }
      desenhar();
      if(subiuAgora){
        nivelEl.classList.remove('pula'); void nivelEl.offsetWidth; nivelEl.classList.add('pula');
        subiu.textContent = 'Level up!';
        subiu.classList.remove('mostra'); void subiu.offsetWidth; subiu.classList.add('mostra');
      }
    }));
  }
  function desenhar(){
    const e = palco._estado;
    nivelEl.textContent = String(e.nivel);
    faltaEl.textContent = String(precisa(e.nivel) - e.pontos);
    barra.style.width = (e.pontos / precisa(e.nivel) * 100) + '%';
  }
  desenhar();
}

function tv(s){
  const palco = s.querySelector('.rc-palco-tv');
  const ecra  = palco.querySelector('.rc-tv-ecra');
  const tiles = Array.from(palco.querySelectorAll('.rc-tv-tile'));
  const hora  = palco.querySelector('.rc-tv-hora b');
  const data  = palco.querySelector('.rc-tv-hora span');
  const locale = (window.LudusI18n && window.LudusI18n.locale) || undefined;
  function relogio(){
    const agora = new Date();
    hora.textContent = agora.toLocaleTimeString(locale, {hour:'2-digit', minute:'2-digit'});
    data.textContent = agora.toLocaleDateString(locale, {weekday:'long', day:'numeric', month:'long'});
  }
  if(!palco.dataset.pronto){
    palco.dataset.pronto = '1';
    palco.querySelectorAll('[data-tv]').forEach(b => b.addEventListener('click', () => {
      ecra.dataset.modo = b.dataset.tv;
      palco.querySelectorAll('[data-tv]').forEach(x => {
        const on = x === b; x.classList.toggle('is-on', on); x.setAttribute('aria-pressed', String(on));
      });
    }));
  }
  relogio();
  cada(relogio, 1000);
  // O foco do comando vai passando pelos cartões, como no modo TV a sério.
  let f = 0;
  if(!reduzir) cada(() => {
    f = (f + 1) % tiles.length;
    tiles.forEach((t, i) => t.classList.toggle('is-foco', i === f));
  }, 1300);
}

const JOGOS = [
  {nome:'Alan Wake 2',     loja:'Epic',  capa:'linear-gradient(160deg,#2b3a55,#0c0f18)'},
  {nome:'Hades',           loja:'Steam', capa:'linear-gradient(160deg,#c2412d,#2a0b08)'},
  {nome:'Death Stranding', loja:'Epic',  capa:'linear-gradient(160deg,#9fb6c9,#1d2a36)'},
  {nome:'Hollow Knight',   loja:'Steam', capa:'linear-gradient(160deg,#5b6f9a,#0d1220)'}
];
function biblioteca(s){
  const palco = s.querySelector('.rc-palco-lib');
  const lista = palco.querySelector('.rc-lib-lista');
  const botao = palco.querySelector('[data-rc="importar"]');
  function vazio(){
    lista.innerHTML = '<li class="rc-lib-vazio">Your installed games will show up here</li>';
    botao.classList.remove('a-importar'); botao.disabled = false;
  }
  if(!palco.dataset.pronto){
    palco.dataset.pronto = '1';
    botao.addEventListener('click', () => {
      botao.classList.add('a-importar');
      lista.innerHTML = '';
      JOGOS.forEach((j, i) => depois(() => {
        const li = document.createElement('li');
        li.className = 'rc-lib-jogo';
        li.innerHTML = '<span class="rc-capa"></span><b translate="no"></b><span class="rc-loja" translate="no"></span>';
        li.querySelector('.rc-capa').style.setProperty('--capa', j.capa);
        li.querySelector('b').textContent = j.nome;
        const loja = li.querySelector('.rc-loja');
        loja.textContent = j.loja;
        if(j.loja === 'Epic') loja.classList.add('epic');
        lista.appendChild(li);
        if(i === JOGOS.length - 1){ botao.classList.remove('a-importar'); botao.disabled = true; }
      }, 500 + i * 320));
    });
  }
  vazio();
}

function linguas(s){
  const palco = s.querySelector('.rc-palco-lingua');
  if(palco.dataset.pronto) return;
  palco.dataset.pronto = '1';
  const ola = palco.querySelector('.rc-ola');
  palco.querySelectorAll('[data-ola]').forEach(b => {
    const mostrar = () => {
      if(ola.textContent === b.dataset.ola) return;
      ola.textContent = b.dataset.ola;
      ola.classList.remove('troca'); void ola.offsetWidth; ola.classList.add('troca');
      palco.querySelectorAll('[data-ola]').forEach(x => x.classList.toggle('is-on', x === b));
    };
    b.addEventListener('click', mostrar);
    b.addEventListener('mouseenter', mostrar);
    b.addEventListener('focus', mostrar);
  });
}

function fim(s){
  const lista = s.querySelector('.rc-checklist');
  lista.innerHTML = '';
  let n = 0;
  slides.forEach((outro, i) => {
    if(i === 0 || i === slides.length - 1) return;
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'rc-check' + (vistos.has(i) ? ' visto' : '');
    b.style.setProperty('--n', String(n++));
    b.innerHTML = '<span class="rc-check-marca" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7"/></svg></span><span></span>';
    b.lastChild.textContent = outro.dataset.capitulo;
    b.addEventListener('click', () => ir(i));
    li.appendChild(b);
    lista.appendChild(li);
  });
}

const DEMOS = [entrada, voz, amigos, rankings, tv, biblioteca, linguas, fim];

// ── Abrir e fechar ────────────────────────────────────────────────────────
function mostrar(forcar){
  if(!forcar && jaViu()) return;
  fundo.classList.remove('a-fechar');
  fundo.hidden = false;
  document.addEventListener('keydown', teclado);
  // Começa sempre pela entrada, para o 1.9 rodar até ao 2.0 à frente de quem abre.
  const antes = atual;
  atual = -1;
  slides[antes].hidden = true;
  slides[antes].classList.remove('is-on', 'entra');
  ir(0);
}

function fechar(){
  if(fundo.hidden) return;
  pararTudo();
  document.removeEventListener('keydown', teclado);
  try { localStorage.setItem(CHAVE, '1'); } catch(e){}
  // O esconder vai sempre para depois deste evento: o Esc que fecha o tour não
  // pode chegar ao atalho da biblioteca já com o tour escondido e sair dela.
  if(reduzir){ setTimeout(() => { fundo.hidden = true; }, 0); return; }
  fundo.classList.add('a-fechar');
  setTimeout(() => { fundo.hidden = true; fundo.classList.remove('a-fechar'); }, 220);
}

window.LudusNovidades = {mostrar, fechar};
window.fecharNovidades = fechar;
})();
