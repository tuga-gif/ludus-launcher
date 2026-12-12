/* Ludus · Esc volta sempre à página anterior
 *
 * O histórico do browser não serve para isto: muitas páginas da app navegam
 * com `location.replace` (abrir um jogo na loja, por exemplo), que apaga o
 * passo anterior. Por isso cada página regista-se aqui, numa pilha guardada
 * na sessão, e o Esc leva à de baixo.
 *
 * A tecla só volta atrás quando ninguém mais a usou:
 *   - com uma janela aberta por cima (modal, menu das páginas, lightbox), o
 *     Esc é para a fechar -- e é isso que a página faz;
 *   - se um ouvinte da página a tratou e chamou preventDefault (a pesquisa da
 *     loja usa-a para sair dos resultados), fica por aí;
 *   - numa caixa de texto, o Esc só tira o foco.
 *
 * Sem botão no ecrã, de propósito: é a tecla, e toda a gente a conhece.
 */
(function () {
  'use strict';
  if (window.LudusVoltar) return;

  var CHAVE = 'ludus_paginas';
  var MAXIMO = 40;

  // Entradas, páginas de conta e páginas de passagem (as do arranque e as que
  // só reencaminham para outra): não se volta para elas nem a partir delas.
  // Voltar ao /escolher-tema, por exemplo, mandava logo para o login.
  // O emulador também fica de fora: a jogar, o Esc é do jogo, e voltar atrás
  // fechava o jogo a meio.
  var FORA = /^\/(index(\.html)?|login(\.html)?|register(\.html)?|Register\.html|registo|perfil(\.html)?|profile|setup[-_]perfil(\.html)?|reset-password(\.html)?|email-confirmado(\.html)?|password-suporte|auth\/.*|hud|escolher-tema|meu-perfil|select[-_]store|menu|mudar-modo|instalar|atualizar|terms|gamebase\/jogar|emulador\/quadro)$/;
  // Para onde o Esc mandou. A página seguinte confere se chegou mesmo lá.
  var ALVO = 'ludus_voltar_alvo';

  function caminho() {
    return (location.pathname || '/') + (location.search || '');
  }
  function contaComo(p) {
    var so = String(p || '').split('?')[0].replace(/\/+$/, '');
    if (!so) return false;              // "/", a entrada
    return !FORA.test(so);
  }

  function ler() {
    try {
      var p = JSON.parse(sessionStorage.getItem(CHAVE) || '[]');
      // Filtra também o que ficou de versões anteriores desta lista.
      return Array.isArray(p) ? p.filter(contaComo) : [];
    } catch (e) { return []; }
  }
  function gravar(p) {
    try { sessionStorage.setItem(CHAVE, JSON.stringify(p.slice(-MAXIMO))); } catch (e) {}
  }

  var aqui = caminho();
  var conta = contaComo(aqui);

  // Chegámos aqui por um Esc? Se a página para onde se voltou reencaminhou
  // para outra, sai da pilha -- senão o Esc seguinte caía outra vez nela, e
  // dela no mesmo sítio (era assim que se ficava preso no login). E se o
  // reencaminhamento acabou numa entrada ou no login, segue já para a página
  // válida anterior, em vez de deixar a pessoa ali.
  var alvo = null;
  try { alvo = sessionStorage.getItem(ALVO); sessionStorage.removeItem(ALVO); } catch (e) {}
  if (alvo && alvo !== aqui) {
    var restantes = ler();
    while (restantes.length && restantes[restantes.length - 1] === alvo) restantes.pop();
    gravar(restantes);
    if (!conta && restantes.length) {
      var seguinte = restantes[restantes.length - 1];
      try { sessionStorage.setItem(ALVO, seguinte); } catch (e) {}
      location.replace(seguinte);
    }
  }

  if (conta) {
    var pilha = ler();
    if (pilha[pilha.length - 1] !== aqui) {
      pilha.push(aqui);
      gravar(pilha);
    }
  }

  function anterior() {
    var p = ler();
    while (p.length && p[p.length - 1] === aqui) p.pop();
    return p.length ? p[p.length - 1] : null;
  }

  var aVoltar = false;
  /* Vai para a página anterior. Devolve false se não houver nenhuma.
   * Pode ser chamada por uma página que não entra na pilha (o emulador, por
   * exemplo): volta à última que entrou. A tecla é que só age nas páginas da
   * pilha -- num login, o Esc não leva ninguém de volta para dentro da app. */
  function voltar() {
    if (aVoltar) return true;
    var p = ler();
    while (p.length && p[p.length - 1] === aqui) p.pop();
    if (!p.length) return false;
    aVoltar = true;
    gravar(p);
    try { sessionStorage.setItem(ALVO, p[p.length - 1]); } catch (e) {}
    location.href = p[p.length - 1];
    return true;
  }

  // ── a tecla ──────────────────────────────────────────────────────────────
  function visivel(el) {
    var cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight;
  }

  /* Há alguma camada aberta por cima da página? */
  function camadaAberta() {
    if (document.body && document.body.classList.contains('ps5-open')) return true;
    var janelas = 'dialog[open],[aria-modal="true"],[role="dialog"],[role="alertdialog"]';
    var nos = document.querySelectorAll(janelas + ',.open,.show,.is-open');
    for (var i = 0; i < nos.length; i++) {
      var el = nos[i];
      if (el.id === 'ps5-dock-hint') continue;
      var ehJanela = el.matches(janelas);
      if (!ehJanela && getComputedStyle(el).position !== 'fixed') continue;
      if (visivel(el)) return true;
    }
    return false;
  }

  function editavel(el) {
    if (!el || el === document.body) return false;
    if (el.isContentEditable) return true;
    return /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
  }

  // Antes de qualquer ouvinte da página: vê se havia uma janela aberta. Se
  // houver, é a página que a fecha com este mesmo Esc, e não se volta atrás.
  var camadaNoInicio = false;
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') camadaNoInicio = camadaAberta();
  }, true);

  // Depois de todos: só se ninguém tratou a tecla.
  window.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || !conta || e.defaultPrevented || camadaNoInicio) return;
    var alvo = document.activeElement;
    if (editavel(alvo)) { alvo.blur(); return; }
    if (voltar()) e.preventDefault();
  });

  /* Tira uma página da pilha: sair do modo TV não é um sítio para onde o Esc
   * deva voltar a seguir. */
  function esquecer(p) {
    gravar(ler().filter(function (x) { return x.split('?')[0] !== p; }));
  }

  window.LudusVoltar = { voltar: voltar, anterior: anterior, camadaAberta: camadaAberta,
                         esquecer: esquecer, naPilha: conta };
})();
