# -*- coding: utf-8 -*-
"""A escolha do tema, uma vez, antes do primeiro login.

## Porque existe

Houve quem abrisse o Ludus pela primeira vez e encontrasse o painel do login
branco, com o texto branco por cima -- ilegivel. Escolher um tema resolvia,
porque o `tema_aplicar.js` escreve entao a paleta inteira em linha e deixa de
depender do que quer que tenha falhado antes. So que a página onde se escolhe
o tema estava do outro lado do login.

Esta página corta esse no: aparece antes, uma única vez por computador, e a
pessoa sai dela com um tema escrito no `localStorage`.

## Porque não usa a `/api/temas`

Essa rota existe e devolve exactamente isto. Mas esta debaixo de `/api/`, e
tudo o que la vive exige o token local que o Electron entrega pelo `preload`.
Uma página cuja única função e desencravar quem esta encravado não pode
depender de mais uma peca a funcionar. Os temas vao no HTML, já validados
pelo `temas.validar`, e a página abre nem que nada mais responda.

## Porque não usa o `theme.css` nem fontes da rede

Pela mesma razão. Se a folha de estilos falhar -- e ha máquinas onde falha --
esta página tem de continuar legivel. As cores dela estao escritas a mao, sem
uma única variavel CSS, e as letras são as do próprio Windows (`Segoe UI
Variable`, `Cascadia Mono`), que estao sempre la. E feia de manter e e de
propósito: e a rede de segurança, não pode cair com o resto.

## O cartao e uma miniatura da app, não uma amostra de cores

Tres rectangulos coloridos dizem que cores tem o tema; não dizem como e que o
Ludus fica com ele. Por isso cada cartao desenha a app em pequeno -- a barra
de cima, três capas, o título e o botao de jogar -- com as cores que aquele
tema deriva. Quem escolhe ve a sua biblioteca, não uma paleta.
"""

import json

CHAVE_ESCOLHIDO = "sl_tema_escolhido"


def temas_para_escolher():
    """Os temas que vem com a app, já validados e prontos a aplicar.

    Um tema que não passe a validação fica de fora sem barulho: aqui não ha
    ninguem para quem mostrar o erro, e mostrar meia lista e melhor do que
    não mostrar nenhuma.
    """
    import temas
    import temas_incluidos

    prontos = []
    for cru in temas_incluidos.INCLUIDOS:
        try:
            pronto = temas.validar(cru)
            pronto["id"] = cru["id"]
            pronto["origem"] = "ludus"
            pronto["css"] = temas.css_do_fundo(pronto["fundo"])
            prontos.append(pronto)
        except Exception:
            continue
    return prontos


def _cores(tema):
    """As cores que a miniatura precisa, com recurso para as de origem.

    Um tema pode não derivar tudo -- e um cartao meio pintado e pior do que um
    cartao com uma cor por omissao no meio.
    """
    v = tema.get("variaveis") or {}
    return {
        "bg": v.get("sl-bg", "#0d0d0f"),
        "raise": v.get("sl-bg-raise", "#1c1c1d"),
        "card": v.get("sl-bg-card", "#252527"),
        "fg": v.get("sl-fg", "#f2f3f6"),
        "fg3": v.get("sl-fg-3", "rgba(242,243,246,0.4)"),
        "line": v.get("sl-line", "rgba(255,255,255,0.08)"),
        "accent": v.get("sl-accent", "#0a60d6"),
        "on": v.get("sl-on-accent", "#ffffff"),
    }


def _escapar(t):
    return (str(t or "").replace("&", "&amp;").replace("<", "&lt;")
            .replace(">", "&gt;").replace('"', "&quot;"))


def _cartoes(temas_prontos):
    partes = []
    for i, t in enumerate(temas_prontos):
        c = _cores(t)
        nome = _escapar(t.get("nome"))
        desc = _escapar(t.get("descricao"))
        # Sem `%` na formatacao: o HTML da miniatura leva percentagens e
        # rebentava. f-string resolve e le-se melhor.
        #
        # A miniatura e a app em pequeno: o dock a esquerda, o destaque em
        # cima, a prateleira de capas e a barra de um download a meio. As
        # cores sao todas as que o tema deriva, para o cartao ser o que se vai
        # ver e nao uma paleta.
        partes.append(f'''<button type="button" class="cartao" data-i="{i}"
  data-accent="{c['accent']}" aria-pressed="false"
  style="--atalho-accent:{c['accent']}">
  <span class="visto" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7"/></svg></span>
  <span class="mini" style="background:{c['bg']};border-color:{c['line']}">
    <span class="mini-dock" style="background:{c['raise']}">
      <span class="ponto" style="background:{c['accent']}"></span>
      <span class="ic" style="background:{c['fg3']}"></span>
      <span class="ic" style="background:{c['fg3']}"></span>
      <span class="ic" style="background:{c['fg3']}"></span>
    </span>
    <span class="mini-palco">
      <span class="mini-destaque" style="background:linear-gradient(120deg,{c['accent']} 0%,{c['card']} 78%)">
        <span class="risco" style="background:{c['on']}"></span>
        <span class="risco curto" style="background:{c['on']}"></span>
      </span>
      <span class="mini-capas">
        <span class="capa" style="background:{c['card']}"></span>
        <span class="capa" style="background:{c['raise']}"></span>
        <span class="capa" style="background:{c['card']}"></span>
        <span class="capa" style="background:{c['raise']}"></span>
      </span>
      <span class="mini-fundo">
        <span class="barra" style="background:{c['line']}"><span style="background:{c['accent']}"></span></span>
        <span class="jogar" style="background:{c['accent']}"></span>
      </span>
    </span>
  </span>
  <span class="etiqueta">
    <span class="nome">{nome}</span>
    <span class="desc">{desc}</span>
  </span>
</button>''')
    return "\n".join(partes)


def pagina(temas_prontos):
    # `</` escapado: um nome de tema com `</script>` la dentro fechava o bloco
    # e o resto virava marcacao.
    dados = json.dumps(temas_prontos, ensure_ascii=False).replace("</", "<\\/")
    # Substituicao por marcadores e não `%` nem `format`: o molde e CSS, e
    # esta cheio de `100%` e `{`. Qualquer um dos dois rebentava nele.
    return (_MOLDE
            .replace("@@CARTOES@@", _cartoes(temas_prontos))
            .replace("@@DADOS@@", dados)
            .replace("@@CHAVE@@", CHAVE_ESCOLHIDO))


_MOLDE = r'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Ludus &middot; Pick a theme</title>
<style>
/* Sem variaveis do tema e sem fontes da rede: ver o cabecalho do
   tema_primeira_vez.py. As letras sao as do Windows, que e onde isto corre.
   As duas variaveis que aqui ha (--luz, --atalho-accent) sao desta pagina e
   tem sempre valor escrito a mao: se o script nao correr, fica o azul. */
*{margin:0;padding:0;box-sizing:border-box}

html,body{height:100%}
/* Esta página é sempre escura, com letras claras escritas à mão. Um tema claro
   já aplicado trocava-lhe o fundo e as letras desapareciam. */
html body{background:#07080b !important}
body{
  --luz:#0a60d6;
  background:#07080b;
  color:#f2f3f6;
  font-family:'Segoe UI Variable Text','Segoe UI',system-ui,sans-serif;
  -webkit-font-smoothing:antialiased;
  overflow-x:hidden;
}
/* A luz de cima toma a cor do tema escolhido, devagar. So profundidade: nao
   pinta fundo nenhum, e o texto fica sempre sobre o quase-preto. */
.luz{
  position:fixed;inset:-20% -10% auto;height:75%;pointer-events:none;z-index:0;
  background:radial-gradient(55% 60% at 50% 0%, var(--luz) 0%, transparent 70%);
  opacity:.22;filter:blur(30px);
  transition:background .6s ease;
}
.grao{
  position:fixed;inset:0;pointer-events:none;z-index:0;opacity:.5;
  background-image:radial-gradient(rgba(255,255,255,.035) 1px, transparent 1px);
  background-size:22px 22px;
  -webkit-mask-image:linear-gradient(180deg,#000 0%,transparent 70%);
          mask-image:linear-gradient(180deg,#000 0%,transparent 70%);
}

.folha{
  position:relative;z-index:1;
  min-height:100%;display:flex;flex-direction:column;
  align-items:center;justify-content:center;
  padding:44px 28px 40px;gap:30px;
}

/* ── Cabecalho ─────────────────────────────────────────────────────────── */
.topo{text-align:center;max-width:580px;animation:surgir .5s cubic-bezier(.2,.7,.3,1) both}
.marca{
  width:46px;height:46px;margin:0 auto 18px;display:block;
  filter:drop-shadow(0 6px 18px rgba(0,0,0,.6));
}
.sobrenome{
  font-family:'Cascadia Mono',Consolas,ui-monospace,monospace;
  font-size:10px;letter-spacing:0.34em;text-transform:uppercase;
  color:rgba(242,243,246,0.46);margin-bottom:14px;
}
h1{
  font-family:'Segoe UI Variable Display','Segoe UI',system-ui,sans-serif;
  font-size:36px;font-weight:600;letter-spacing:-0.03em;line-height:1.1;
  margin-bottom:12px;
}
.lede{font-size:13.5px;line-height:1.65;color:rgba(242,243,246,0.58)}

/* ── Grelha ────────────────────────────────────────────────────────────── */
.grelha{
  display:grid;grid-template-columns:repeat(3,minmax(0,1fr));
  gap:16px;width:100%;max-width:940px;
}
@media (max-width:820px){.grelha{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:520px){.grelha{grid-template-columns:1fr}}

.cartao{
  position:relative;
  display:flex;flex-direction:column;gap:13px;
  padding:12px 12px 15px;border-radius:14px;text-align:left;
  background:#0f1015;
  border:1px solid rgba(255,255,255,0.07);
  color:inherit;font:inherit;cursor:pointer;
  transition:border-color .2s ease,background .2s ease,transform .2s ease,box-shadow .2s ease;
  animation:subir .46s cubic-bezier(.2,.7,.3,1) both;
}
.cartao:nth-child(1){animation-delay:.06s}
.cartao:nth-child(2){animation-delay:.10s}
.cartao:nth-child(3){animation-delay:.14s}
.cartao:nth-child(4){animation-delay:.18s}
.cartao:nth-child(5){animation-delay:.22s}
.cartao:nth-child(6){animation-delay:.26s}
@keyframes subir{from{opacity:0;transform:translateY(14px) scale(.985)}to{opacity:1;transform:none}}
@keyframes surgir{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}

.cartao:hover{background:#14151b;border-color:rgba(255,255,255,0.16);transform:translateY(-3px);
  box-shadow:0 18px 40px -22px rgba(0,0,0,.9)}
/* O anel de seleccao usa o destaque do proprio tema, nao o azul do Ludus:
   a escolha mostra-se com a cor que ela vai trazer. */
.cartao[aria-pressed="true"]{
  border-color:var(--atalho-accent);
  background:#14151b;
  box-shadow:0 0 0 1px var(--atalho-accent),0 20px 46px -24px var(--atalho-accent);
}
.cartao:focus-visible{outline:2px solid var(--atalho-accent);outline-offset:4px}

.visto{
  position:absolute;top:20px;right:20px;z-index:2;
  width:22px;height:22px;border-radius:50%;
  display:flex;align-items:center;justify-content:center;
  background:var(--atalho-accent);
  box-shadow:0 0 0 3px #14151b;
  opacity:0;transform:scale(.6);
  transition:opacity .2s ease,transform .25s cubic-bezier(.3,1.6,.5,1);
}
.visto svg{width:12px;height:12px;fill:none;stroke:#0a0a0b;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}
.cartao[aria-pressed="true"] .visto{opacity:1;transform:none}

/* ── A miniatura do Ludus ──────────────────────────────────────────────── */
.mini{
  display:flex;gap:8px;padding:8px;border-radius:9px;
  border:1px solid;overflow:hidden;aspect-ratio:16/9.4;
}
.mini-dock{display:flex;flex-direction:column;align-items:center;gap:7px;
  width:18px;flex:none;border-radius:5px;padding:6px 0}
.ponto{width:9px;height:9px;border-radius:3px;flex:none}
.ic{width:7px;height:7px;border-radius:2px;opacity:.7}
.mini-palco{flex:1;min-width:0;display:flex;flex-direction:column;gap:7px}
.mini-destaque{flex:1.1;border-radius:5px;padding:8px;display:flex;flex-direction:column;justify-content:flex-end;gap:4px}
.risco{height:4px;width:48%;border-radius:2px;opacity:.9}
.risco.curto{width:28%;opacity:.6}
/* Retrato, e nao paisagem: uma capa de jogo e mais alta do que larga, e e
   isso que faz a fila ler-se como uma prateleira em vez de tres barras. */
.mini-capas{display:grid;grid-template-columns:repeat(4,1fr);gap:5px}
.capa{aspect-ratio:3/4;border-radius:3px;opacity:.95}
.mini-fundo{display:flex;align-items:center;gap:8px}
.barra{flex:1;height:4px;border-radius:2px;overflow:hidden}
.barra span{display:block;width:62%;height:100%}
.jogar{width:30px;height:11px;border-radius:6px;flex:none}
.cartao:hover .capa{transform:translateY(-1px)}
.capa{transition:transform .2s ease}

/* ── Etiqueta ──────────────────────────────────────────────────────────── */
.etiqueta{display:flex;flex-direction:column;gap:4px;padding:0 3px}
.nome{font-size:14px;font-weight:600;letter-spacing:-0.01em}
.desc{font-size:11.5px;line-height:1.5;color:rgba(242,243,246,0.52)}

/* ── Accao ─────────────────────────────────────────────────────────────── */
.accoes{display:flex;flex-direction:column;align-items:center;gap:12px;width:100%;
  animation:surgir .5s .3s cubic-bezier(.2,.7,.3,1) both}
#seguir{
  width:100%;max-width:360px;height:50px;
  border:none;border-radius:11px;
  background:#1b1d24;color:rgba(242,243,246,0.42);
  font-family:'Cascadia Mono',Consolas,ui-monospace,monospace;
  font-size:11px;font-weight:600;letter-spacing:0.18em;text-transform:uppercase;
  cursor:default;
  transition:background .25s ease,color .25s ease,box-shadow .25s ease,transform .15s ease;
}
#seguir.pronto{cursor:pointer;box-shadow:0 14px 34px -14px var(--luz)}
#seguir.pronto:hover{filter:brightness(1.1);transform:translateY(-1px)}
#seguir.pronto:active{transform:translateY(0)}
#seguir:focus-visible{outline:2px solid #4d8ef0;outline-offset:3px}
.dica{font-size:11px;color:rgba(242,243,246,0.36)}
.dica kbd{font-family:'Cascadia Mono',Consolas,monospace;font-size:10px;
  padding:1px 6px;border-radius:4px;border:1px solid rgba(255,255,255,0.14);color:rgba(242,243,246,0.6)}

@media (prefers-reduced-motion:reduce){
  .cartao,.topo,.accoes{animation:none}
  *{transition-duration:.01ms !important}
}
</style>
</head>
<body>
<div class="luz" id="luz" aria-hidden="true"></div>
<div class="grao" aria-hidden="true"></div>
<div class="folha">
  <header class="topo">
    <img class="marca" src="/img/logo_ludus.png" alt="" onerror="this.remove()">
    <div class="sobrenome">Before you start</div>
    <h1>Pick your theme</h1>
    <p class="lede">The colours of Ludus, and how it looks with them.
      You can change it whenever you like in Settings.</p>
  </header>

  <div class="grelha" id="grelha" role="group" aria-label="Themes">@@CARTOES@@</div>

  <div class="accoes">
    <button type="button" id="seguir" disabled>Pick a theme</button>
    <div class="dica"><kbd>&larr;</kbd> <kbd>&rarr;</kbd> to browse &middot; <kbd>Enter</kbd> to continue</div>
  </div>
</div>

<script type="application/json" id="dados-temas">@@DADOS@@</script>
<script>
(function () {
  'use strict';
  var TEMAS = [];
  try { TEMAS = JSON.parse(document.getElementById('dados-temas').textContent); }
  catch (e) { TEMAS = []; }

  var grelha = document.getElementById('grelha');
  var seguir = document.getElementById('seguir');
  var luz = document.getElementById('luz');
  var escolhido = null;

  // Aqui houve uma tentacao a que se resistiu: aplicar o tema a pagina toda,
  // ao vivo, com o `ludusTema.aplicar`. Ficava bonito nos temas escuros e
  // rebentava no `Papel` -- fundo claro, e o titulo desta pagina, que e branco
  // e escrito a mao, desaparecia. Ou seja: o ecra que existe para tirar
  // alguem de uma interface ilegivel tornava-se ele proprio ilegivel.
  //
  // A miniatura de cada cartao ja mostra o tema com fidelidade, e essa esta
  // fechada dentro do cartao. Fora dele so muda a luz de cima, que e cor sobre
  // o quase-preto e nunca tira contraste ao texto.

  // A cor do texto do botao calcula-se, nao se herda do tema. O `sl-on-accent`
  // e pensado para areas grandes; no rotulo de 11px em maiusculas do Terminal
  // dava 3.24 de contraste sobre o verde -- ilegivel. Preto ou branco, o que
  // ganhar, e sem transparencia.
  function corDeTextoPara(cor) {
    var sonda = document.createElement('span');
    sonda.style.color = cor;
    var m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(sonda.style.color);
    if (!m) return '#ffffff';
    function canal(v) {
      v = v / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    }
    var l = 0.2126 * canal(+m[1]) + 0.7152 * canal(+m[2]) + 0.0722 * canal(+m[3]);
    var comPreto = (l + 0.05) / 0.05;
    var comBranco = 1.05 / (l + 0.05);
    return comPreto >= comBranco ? '#0a0a0b' : '#ffffff';
  }

  function cartoes() { return grelha.querySelectorAll('.cartao'); }

  function escolher(cartao, focar) {
    var i = Number(cartao.getAttribute('data-i'));
    if (!TEMAS[i]) return;
    var todos = cartoes();
    for (var k = 0; k < todos.length; k++) todos[k].setAttribute('aria-pressed', 'false');
    cartao.setAttribute('aria-pressed', 'true');
    if (focar) cartao.focus();

    escolhido = TEMAS[i];

    // O botao adopta o destaque do tema escolhido. E o remate da pagina: a
    // accao principal aparece ja com a cor que a pessoa acabou de escolher.
    var destaque = cartao.getAttribute('data-accent') || '#0a60d6';
    seguir.disabled = false;
    seguir.classList.add('pronto');
    seguir.style.background = destaque;
    seguir.style.color = corDeTextoPara(destaque);
    seguir.textContent = 'Continue with ' + (escolhido.nome || 'this theme');
    document.body.style.setProperty('--luz', destaque);
  }

  function continuar() {
    if (!escolhido) return;
    // A marca de "ja escolheu" e gravada primeiro. Se o `sl_tema` falhasse a
    // gravar -- armazenamento cheio, por exemplo -- o pior caso e a pessoa
    // seguir com o tema de origem; sem a marca ficava presa neste ecra a
    // escolher outra vez, para sempre.
    try { localStorage.setItem('@@CHAVE@@', '1'); } catch (e) {}
    try { localStorage.setItem('sl_tema', JSON.stringify(escolhido)); } catch (e) {}
    location.replace('/login');
  }

  grelha.addEventListener('click', function (ev) {
    var cartao = ev.target.closest ? ev.target.closest('.cartao') : null;
    if (cartao) escolher(cartao, false);
  });
  // Dois cliques num cartao e escolher e seguir de uma vez.
  grelha.addEventListener('dblclick', function (ev) {
    var cartao = ev.target.closest ? ev.target.closest('.cartao') : null;
    if (cartao) { escolher(cartao, false); continuar(); }
  });
  seguir.addEventListener('click', continuar);

  // Setas para andar entre os cartoes, Enter para seguir com o escolhido.
  document.addEventListener('keydown', function (ev) {
    var todos = Array.prototype.slice.call(cartoes());
    if (!todos.length) return;
    var actual = todos.indexOf(grelha.querySelector('.cartao[aria-pressed="true"]'));
    var colunas = Math.max(1, Math.round(grelha.clientWidth / (todos[0].offsetWidth || 1)));
    var passo = {ArrowRight: 1, ArrowLeft: -1, ArrowDown: colunas, ArrowUp: -colunas}[ev.key];
    if (passo) {
      ev.preventDefault();
      var proximo = Math.min(todos.length - 1, Math.max(0, (actual < 0 ? 0 : actual + passo)));
      escolher(todos[proximo], true);
    } else if (ev.key === 'Enter' && ev.target === document.body) {
      ev.preventDefault();
      continuar();
    }
  });

  // O tema de origem ja vem escolhido: quem so quer entrar carrega uma vez,
  // em vez de ter de escolher primeiro para o botao acordar.
  var primeiro = cartoes()[0];
  if (primeiro) escolher(primeiro, false);
})();
</script>
</body>
</html>
'''


def register_tema_primeira_vez(app):
    """Liga a rota. Uma só, e sem nada por baixo dela."""
    from flask import Response

    @app.route("/escolher-tema")
    def escolher_tema():
        html = pagina(temas_para_escolher())
        return Response(html, mimetype="text/html; charset=utf-8")
