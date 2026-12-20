import os
import json

_DIR = os.path.dirname(os.path.abspath(__file__))
import sys
from caminhos import LUDUS_FOLDER
SETTINGS_FILE = os.path.join(LUDUS_FOLDER if getattr(sys, 'frozen', False) else _DIR,
                             "sl_app_settings.json")

DEFAULTS = {
    "language": "en",
    # A cor de destaque. "tema" quer dizer "a do tema escolhido"; as outras
    # pintam por cima de qualquer tema. Ver o THEME_JS.
    "accent": "tema",
    "sounds_enabled": True,
    "animations_enabled": True,
    # Mostrar as animações mesmo quando o Windows pede movimento reduzido (o
    # Ambiente de Trabalho Remoto desliga-as por omissão). Ver src/main/movimento.js.
    "force_animations": False,
    "reduce_transparency": False,
    "high_contrast": False,
    "ui_scale": 100,
    # Limites do cloud save. Estavam fixos no código: quem tivesse 500 MB de
    # saves não tinha saída nenhuma senão apagar.
    "cloud_save_meses_parado": 6,
    "cloud_save_tecto_mb": 200,
    # Os assets públicos da comunidade. Nasceram como uma ideia por confirmar:
    # esta chave é o que os faz desaparecer sem se mexer em mais nada.
    "assets_publicos_activo": True,
    # Verificação de sistema ao iniciar
    "system_check_enabled": False,
}

THEME_SWATCHES = [
    # O primeiro nao e uma cor: e "a do tema". A bola e pintada pelo
    # settings.js com o destaque do tema activo.
    ("tema",      "From theme", ""),
    ("azul",      "Blue",      "#0A60D6"),
    ("esmeralda", "Emerald",   "#30D158"),
    ("roxo",      "Purple",    "#BF5AF2"),
    ("rosa",      "Pink",      "#FF375F"),
    ("vermelho",  "Red",       "#FF453A"),
    ("laranja",   "Orange",    "#FF9F0A"),
    ("ciano",     "Cyan",      "#64D2FF"),
    ("dourado",   "Gold",      "#FFD60A"),
]

_SCALE_MIN, _SCALE_MAX = 80, 130

DESTAQUES = tuple(chave for chave, _nome, _cor in THEME_SWATCHES)

# Um mês apagaria saves de jogos que se joga às temporadas; acima de cinco
# anos a regra deixa de existir na prática.
_MESES_MIN, _MESES_MAX = 1, 60
# Zero desligava o cloud save sem o dizer; e um tecto de um milhão de MB não é
# um tecto, é um número a fingir.
_TECTO_MIN, _TECTO_MAX = 10, 10000


def load_settings() -> dict:
    data = dict(DEFAULTS)
    try:
        if os.path.exists(SETTINGS_FILE):
            with open(SETTINGS_FILE, encoding="utf-8") as f:
                saved = json.load(f) or {}
            for k in DEFAULTS:
                if k in saved:
                    data[k] = saved[k]
            data["accent"] = _destaque_gravado(saved)
    except Exception:
        pass
    return data


def _destaque_gravado(saved):
    """O destaque de um ficheiro de definicoes, novo ou de uma versao anterior.

    As versoes anteriores gravavam-no em `theme`, com "azul" por omissao -- o
    que nao se distingue de alguem ter escolhido o azul. Tratar esse "azul"
    como escolha punha o destaque azul por cima de todos os temas de quem
    nunca mexeu nisto (o Neon Tokyo ficava azul). Por isso o "azul" antigo
    passa a "tema": no tema Ludus da exactamente o mesmo azul.
    """
    novo = saved.get("accent")
    if novo in DESTAQUES:
        return novo
    antigo = saved.get("theme")
    if antigo in DESTAQUES and antigo != "azul":
        return antigo
    return "tema"


def save_settings(patch: dict) -> dict:
    data = load_settings()
    if patch:
        if patch.get("language") in ("en", "pt", "br", "es", "fr", "ru"):
            data["language"] = patch["language"]
        # `theme` e o nome antigo: uma pagina ainda em cache de uma versao
        # anterior continua a conseguir mudar a cor.
        destaque = patch.get("accent", patch.get("theme"))
        if destaque in DESTAQUES:
            data["accent"] = destaque
        if "sounds_enabled" in patch:
            data["sounds_enabled"] = bool(patch["sounds_enabled"])
        if "animations_enabled" in patch:
            data["animations_enabled"] = bool(patch["animations_enabled"])
        if "force_animations" in patch:
            data["force_animations"] = bool(patch["force_animations"])
        if "reduce_transparency" in patch:
            data["reduce_transparency"] = bool(patch["reduce_transparency"])
        if "high_contrast" in patch:
            data["high_contrast"] = bool(patch["high_contrast"])
        if "ui_scale" in patch:
            try:
                v = int(patch["ui_scale"])
                data["ui_scale"] = max(_SCALE_MIN, min(_SCALE_MAX, v))
            except Exception:
                pass
        # Os dois do cloud save. Presos aos extremos em vez de recusados: um
        # valor absurdo é quase sempre um dedo enganado, e recusar em silêncio
        # deixava a pessoa a pensar que tinha ficado guardado.
        for chave, minimo, maximo in (
                ("cloud_save_meses_parado", _MESES_MIN, _MESES_MAX),
                ("cloud_save_tecto_mb", _TECTO_MIN, _TECTO_MAX)):
            if chave in patch:
                try:
                    data[chave] = max(minimo, min(maximo, int(patch[chave])))
                except (TypeError, ValueError):
                    pass
        if "assets_publicos_activo" in patch:
            data["assets_publicos_activo"] = bool(patch["assets_publicos_activo"])
        if "system_check_enabled" in patch:
            data["system_check_enabled"] = bool(patch["system_check_enabled"])
    try:
        os.makedirs(os.path.dirname(SETTINGS_FILE), exist_ok=True)
        with open(SETTINGS_FILE, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2)
    except Exception:
        pass
    return data


THEME_JS = r"""
(function(){
  var THEMES = {
    azul:      {accent:'#0A60D6', glow:'rgba(10,96,214,.35)',   dim:'rgba(10,96,214,.12)',   on:'#ffffff'},
    esmeralda: {accent:'#30D158', glow:'rgba(48,209,88,.35)',   dim:'rgba(48,209,88,.12)',   on:'#06210f'},
    roxo:      {accent:'#BF5AF2', glow:'rgba(191,90,242,.35)',  dim:'rgba(191,90,242,.12)',  on:'#1b0730'},
    rosa:      {accent:'#FF375F', glow:'rgba(255,55,95,.35)',   dim:'rgba(255,55,95,.12)',   on:'#ffffff'},
    vermelho:  {accent:'#FF453A', glow:'rgba(255,69,58,.35)',   dim:'rgba(255,69,58,.12)',   on:'#ffffff'},
    laranja:   {accent:'#FF9F0A', glow:'rgba(255,159,10,.35)',  dim:'rgba(255,159,10,.12)',  on:'#2a1400'},
    ciano:     {accent:'#64D2FF', glow:'rgba(100,210,255,.35)', dim:'rgba(100,210,255,.12)', on:'#04202c'},
    dourado:   {accent:'#FFD60A', glow:'rgba(255,214,10,.35)',  dim:'rgba(255,214,10,.12)',  on:'#2b2200'}
  };

  function setStyle(id, css){
    var el = document.getElementById(id);
    if(!el){ el = document.createElement('style'); el.id = id; (document.head||document.documentElement).appendChild(el); }
    el.textContent = css || '';
  }

  function rgba(hex, a){
    var n = parseInt(hex.slice(1), 16);
    return 'rgba(' + ((n>>16)&255) + ',' + ((n>>8)&255) + ',' + (n&255) + ',' + a + ')';
  }
  function maisClaro(hex, quanto){
    var n = parseInt(hex.slice(1), 16), out = '#';
    [(n>>16)&255, (n>>8)&255, n&255].forEach(function(c){
      var v = Math.round(c + (255 - c) * quanto).toString(16);
      out += (v.length < 2 ? '0' : '') + v;
    });
    return out;
  }

  // Todas as variaveis que levam a cor de destaque, nos nomes novos e nos
  // antigos. Sao as mesmas que o temas.py deriva para um tema, mais as que so
  // as paginas antigas usam.
  function mapaDoDestaque(t){
    var mapa = {
      'sl-accent': t.accent, 'sl-accent-2': maisClaro(t.accent, .42),
      'sl-accent-soft': rgba(t.accent, .16), 'sl-accent-line': rgba(t.accent, .38),
      'sl-accent-glow': rgba(t.accent, .45), 'sl-on-accent': t.on,
      'accent-glow': t.glow, 'accent-dim': t.dim
    };
    ['accent','accent-blue','accent-color','accent-play','apple-blue','blue',
     'primary','brand','highlight','roms-green'].forEach(function(n){ mapa[n] = t.accent; });
    return mapa;
  }

  /* A cor de destaque, por cima do tema.
   *
   * Antes era so uma folha com `!important`. So que o tema e escrito em
   * linha no <html>, tambem com `!important` -- e em linha ganha sempre.
   * Depois de se escolher um tema no primeiro arranque, mudar a cor nas
   * Definicoes nao fazia nada.
   *
   * Agora o mapa vai para o `localStorage` e quem o escreve e o
   * `tema_aplicar.js`, depois do tema, em todas as passagens. A folha fica
   * para as paginas que nao carregam o tema_aplicar.js.
   */
  function applyTheme(name){
    var t = THEMES[name];
    var mapa = t ? mapaDoDestaque(t) : null;
    try {
      if(mapa) localStorage.setItem('sl_destaque', JSON.stringify(mapa));
      else localStorage.removeItem('sl_destaque');
    } catch(e) {}
    var css = '';
    if(mapa){
      css = ':root{';
      for(var n in mapa){ css += '--' + n + ':' + mapa[n] + ' !important;'; }
      css += '}';
    }
    setStyle('sl-theme-style', css);
    document.documentElement.setAttribute('data-sl-theme', t ? name : 'tema');
    if(window.ludusTema && window.ludusTema.reaplicar) window.ludusTema.reaplicar();
  }

  function applyMotion(on){
    setStyle('sl-motion-style', on ? '' :
      '*,*::before,*::after{animation-duration:.001ms !important;animation-iteration-count:1 !important;transition-duration:.001ms !important;scroll-behavior:auto !important;}');
  }

  // Mantém a opção funcional se o Chromium não aceitar a sobreposição
  // do Electron (por exemplo, com outra sessão de depuração aberta).
  var regrasOriginais = new Map();
  function ajustarFolhas(){
    if(document.documentElement.dataset.motion !== 'on') return;
    if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for(const folha of document.styleSheets){
      try{
        for(const regra of folha.cssRules){
          if(!regra.media || regrasOriginais.has(regra)) continue;
          var consulta = regra.media.mediaText;
          var nova = consulta.replace(/\(prefers-reduced-motion:\s*reduce\)/gi,'(max-width: 0px)')
                             .replace(/\(prefers-reduced-motion:\s*no-preference\)/gi,'(min-width: 0px)');
          if(nova !== consulta){
            regrasOriginais.set(regra,consulta);
            regra.media.mediaText = nova;
          }
        }
      }catch(e){ /* Folha de outro domínio. */ }
    }
  }
  function definirMovimento(modo){
    document.documentElement.dataset.motion = modo;
    applyMotion(modo !== 'off');
    if(modo === 'on') ajustarFolhas();
    else{
      regrasOriginais.forEach(function(texto,regra){ regra.media.mediaText=texto; });
      regrasOriginais.clear();
    }
  }
  window.ludusReduzMovimento = function(){
    var modo = document.documentElement.dataset.motion;
    return modo === 'off' || (modo !== 'on' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  };
  document.addEventListener('DOMContentLoaded', ajustarFolhas, {once:true});
  window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', ajustarFolhas);
  try{
    var anterior = localStorage.getItem('ludus_motion');
    if(anterior === 'on' || anterior === 'off') definirMovimento(anterior);
  }catch(e){}
  function applyForcedMotion(modo){
    definirMovimento(modo);
    try{localStorage.setItem('ludus_motion',modo);}catch(e){}
    try{window.ludus?.app?.setForcedMotion?.(modo === 'on');}catch(e){}
  }

  function applyTransparency(reduce){
    setStyle('sl-transp-style', reduce ?
      '*{backdrop-filter:none !important;-webkit-backdrop-filter:none !important;}' : '');
  }
  function applyContrast(on){
    setStyle('sl-contrast-style', on ? 'html{filter:contrast(1.14) brightness(1.03);}' : '');
  }
  function applyScale(pct){
    pct = parseInt(pct,10) || 100;
    if(pct < 80) pct = 80; if(pct > 130) pct = 130;
    try{ document.documentElement.style.zoom = (pct/100); }catch(e){}
  }

  function muteAll(raiz){
    try{
      var m = raiz && raiz.matches('audio,video') ? [raiz] : (raiz || document).querySelectorAll('audio,video');
      for(var i=0;i<m.length;i++){ if(m[i].dataset && m[i].dataset.keepSound) continue; m[i].muted = true; m[i].volume = 0; try{m[i].pause();}catch(e){} }
    }catch(e){}
  }
  function patchAudioOnce(){
    if(window.__slAudioPatched) return; window.__slAudioPatched = true;
    try{
      var proto = window.HTMLMediaElement && HTMLMediaElement.prototype;
      if(proto && proto.play){
        var orig = proto.play;
        proto.play = function(){
          if(window.__slSoundsOn === false && !(this.dataset && this.dataset.keepSound)){ try{this.muted=true;this.volume=0;}catch(e){} return Promise.resolve(); }
          return orig.apply(this, arguments);
        };
      }
    }catch(e){}
    try{
      var OrigAudio = window.Audio;
      if(OrigAudio){
        window.Audio = function(){ var a = new OrigAudio(arguments[0]); if(window.__slSoundsOn===false){a.muted=true;a.volume=0;} return a; };
        window.Audio.prototype = OrigAudio.prototype;
      }
    }catch(e){}
  }
  function applySounds(on){
    window.__slSoundsOn = !!on;
    patchAudioOnce();
    if(!on){
      muteAll();
      if(!window.__slMuteObs){
        try{
          window.__slMuteObs = new MutationObserver(function(registos){
            if(window.__slSoundsOn !== false) return;
            for(const registo of registos){
              for(const no of registo.addedNodes) if(no.nodeType === 1) muteAll(no);
            }
          });
          window.__slMuteObs.observe(document.documentElement, {childList:true, subtree:true});
        }catch(e){}
      }
    } else {
      if(window.__slMuteObs){window.__slMuteObs.disconnect();window.__slMuteObs=null;}
      try{ var m=document.querySelectorAll('audio,video'); for(var i=0;i<m.length;i++){ m[i].muted=false; } }catch(e){}
    }
  }

  function applyAll(s){
    s = s || {};
    applyTheme(s.accent);
    applySounds(s.sounds_enabled !== false);
    applyForcedMotion(s.animations_enabled === false ? 'off' : s.force_animations === true ? 'on' : 'system');
    applyTransparency(s.reduce_transparency === true);
    applyContrast(s.high_contrast === true);
    applyScale(s.ui_scale || 100);
  }
  window.__slApplySettings = applyAll;

  function load(){
    fetch('/api/settings', {cache:'no-store'})
      .then(function(r){ if(r.ok) return r.json(); })
      .then(function(s){ if(s) applyAll(s); })
      .catch(function(){});
  }
  load();
  if(document.readyState === 'loading'){
    document.addEventListener('DOMContentLoaded', function(){ if(window.__slSoundsOn===false) muteAll(); });
  }
})();
"""


def register_settings_routes(app):
    from flask import request, jsonify, Response

    @app.route("/api/settings", methods=["GET"])
    def _api_settings_get():
        return jsonify(load_settings())

    @app.route("/api/settings", methods=["POST"])
    def _api_settings_post():
        patch = request.get_json(silent=True) or {}
        return jsonify(save_settings(patch))

    @app.route("/sl-theme.js")
    def _sl_theme_js():
        return Response(THEME_JS, content_type="application/javascript; charset=utf-8")

    try:
        app.logger.info("[SETTINGS] Rotas registadas.")
    except Exception:
        pass


def install_theme_injector(app, exclude_paths=None):
    exclude = set(exclude_paths or [])
    TAG = '<script src="/sl-theme.js"></script>'

    @app.after_request
    def _inject(resp):
        try:
            from flask import request
            if request.path in exclude:
                return resp
            ctype = (resp.content_type or "")
            if "text/html" not in ctype:
                return resp
            if resp.direct_passthrough:
                return resp
            body = resp.get_data(as_text=True)
            if TAG in body:
                return resp
            if "</head>" in body:
                body = body.replace("</head>", "  " + TAG + "\n</head>", 1)
            elif "</body>" in body:
                body = body.replace("</body>", TAG + "\n</body>", 1)
            else:
                return resp
            resp.set_data(body)
        except Exception:
            return resp
        return resp


def _swatches_html():
    out = []
    for key, label, color in THEME_SWATCHES:
        # A cor vai numa variavel e nao no `background`: e ela que pinta a
        # bola, o anel de seleccao e o brilho, e na bola "Do tema" e o
        # settings.js que a escreve.
        estilo = ' style="--sw-cor:' + color + '"' if color else ''
        classe = 'swatch sw-tema' if key == 'tema' else 'swatch'
        out.append(
            '<button type="button" class="' + classe + '" data-theme="' + key + '" '
            'title="' + label + '" aria-pressed="false" '
            'onclick="pickTheme(\'' + key + '\')">'
            '<span class="sw-dot"' + estilo + '></span>'
            '<span class="sw-label">' + label + '</span>'
            '</button>'
        )
    return "\n".join(out)


SETTINGS_HTML = r'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Ludus · Settings</title>
<link rel="stylesheet" href="/css/theme.css">
<link rel="stylesheet" href="/css/settings.css">
<link rel="stylesheet" href="/css/settings_optimization.css">
<link rel="stylesheet" href="/css/store-ui.css">
<link rel="stylesheet" href="/css/teclado_3d.css">
<link rel="stylesheet" href="/css/definicoes_controlos.css">
<link rel="stylesheet" href="/css/definicoes_perfis.css">
<link rel="stylesheet" href="/css/definicoes_seguranca.css">
<link rel="stylesheet" href="/css/settings_console.css">
<link rel="stylesheet" href="/css/bettersteamtools_page.css">
</head>
<body>
<div id="amb"></div>
<div id="topbar">
  <div id="brand" style="color:var(--sl-fg)">LUDUS</div>
  <div class="tb-sep"></div>
  <div id="tb-label">Settings</div>
</div>

<div id="shell">
  <div id="side">
    <div class="side-title">Settings</div>
    <button class="tab active" data-tab="aparencia" onclick="switchTab('aparencia',this)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="13.5" cy="6.5" r="2.5"/><circle cx="6.5" cy="12" r="2.5"/><circle cx="17" cy="14" r="2.5"/><path d="M12 22a10 10 0 1 1 10-10c0 2-1.5 3-3 3h-2a2 2 0 0 0-1.5 3.3A2 2 0 0 1 12 22z"/></svg>
      Appearance
    </button>
    <button class="tab" data-tab="geral" onclick="switchTab('geral',this)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
      Som &amp; Sistema
    </button>
    <button class="tab" data-tab="bst" onclick="switchTab('bst',this)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z"/></svg>
      Steam / BST
    </button>
    <button class="tab" data-tab="otimizacao" onclick="switchTab('otimizacao',this)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M13 2L3 14h9l-1 8 10-12h-9z"/></svg>
      Otimização
    </button>
    <button class="tab" data-tab="controlos" onclick="switchTab('controlos',this)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8"/></svg>
      Controlos
    </button>
    <button class="tab" data-tab="conta" onclick="switchTab('conta',this)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
      Account &amp; Cloud
    </button>
    <button class="tab" data-tab="sobre" onclick="switchTab('sobre',this)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>
      About
    </button>
    <div class="side-foot">Ludus · v2.1<br>Changes apply across the whole app.</div>
  </div>

  <div id="main">

   <div class="panel" id="panel-aparencia">
    <div class="settings-heading">
    <div class="page-eyebrow"><span class="pdot"></span> Appearance</div>
    <div class="page-title">Appearance</div>
    <div class="page-sub">Change the colours, the size and the look of Ludus. Everything applies straight away across the app.</div>
    </div>

    <div class="sec">Language</div>
    <div class="card">
      <div class="row">
        <div class="row-info">
          <label class="row-name" for="app-language"><span class="row-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></svg></span>Language</label>
          <div class="row-desc">Choose the language used throughout Ludus.</div>
        </div>
        <select class="settings-language" id="app-language" onchange="changeLanguage(this.value)">
          <option value="pt" translate="no">Português (Portugal)</option>
          <option value="br" translate="no">Português (Brasil)</option>
          <option value="en" translate="no">English</option>
          <option value="es" translate="no">Español</option>
          <option value="fr" translate="no">Français</option>
          <option value="ru" translate="no">Русский</option>
        </select>
      </div>
    </div>

    <div class="sec">Colour theme</div>
    <div class="card">
      <div class="row" style="display:block;">
        <div class="row-info" style="margin-bottom:2px;">
          <div class="row-name">Accent colour</div>
          <div class="row-desc">Choose the colour used for buttons, highlights and icons across the app.</div>
        </div>
        <div class="swatches" id="swatches">__SWATCHES__</div>
        <div class="preview pv-ao-vivo" aria-hidden="true">
          <div class="pv-cartao">
            <div class="pv-capa"><span class="pv-selo">New</span></div>
            <div class="pv-corpo">
              <div class="pv-titulo">Ludus</div>
              <div class="pv-estado"><span>Downloading</span><span class="pv-pct">68%</span></div>
              <div class="pv-barra"><span></span></div>
              <div class="pv-accoes">
                <button type="button" class="pv-btn" tabindex="-1">Play</button>
                <span class="pv-chip"><span class="d"></span>Featured</span>
              </div>
            </div>
          </div>
          <div class="pv-lado">
            <div class="pv-linha"><span>Notifications</span><span class="pv-interruptor"></span></div>
            <div class="pv-linha"><span>Volume</span><span class="pv-deslizador"><span></span></span></div>
            <a class="pv-link" tabindex="-1">example link</a>
          </div>
        </div>
      </div>
    </div>

    <div class="sec">Interface</div>
    <div class="card">
      <div class="row">
        <div class="row-info">
          <div class="row-name"><span class="row-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg></span>Interface scale</div>
          <div class="row-desc">Scale everything on screen up or down. Handy for large or small monitors.</div>
        </div>
        <div class="scale-wrap">
          <input type="range" class="scale-range" id="sc-scale" min="80" max="130" step="5" value="100" oninput="onScale(this.value)">
          <span class="scale-val" id="sc-val">100%</span>
        </div>
      </div>
      <div class="row">
        <div class="row-info">
          <div class="row-name"><span class="row-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 12h18"/></svg></span>Reduce transparency</div>
          <div class="row-desc">Makes the panels solid (drops the blur). Runs better on weaker PCs.</div>
        </div>
        <div class="toggle" id="tg-transp" onclick="toggleTransp()"></div>
      </div>
      <div class="row">
        <div class="row-info">
          <div class="row-name"><span class="row-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 3v18" fill="currentColor"/></svg></span>High contrast</div>
          <div class="row-desc">Raises the overall contrast so text is easier to read.</div>
        </div>
        <div class="toggle" id="tg-contrast" onclick="toggleContrast()"></div>
      </div>
    </div>

    <button class="reset-btn" onclick="resetAll()">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>
      Restore defaults
    </button>
   </div>

   <div class="panel" id="panel-geral" style="display:none">
    <div class="settings-heading">
    <div class="page-eyebrow"><span class="pdot"></span> Som &amp; Sistema</div>
    <div class="page-title">Sound &amp; System</div>
    <div class="page-sub">Control audio, animations and the general behaviour of the app.</div>
    </div>

    <div class="sec">Audio &amp; Motion</div>
    <div class="card">
      <div class="row">
        <div class="row-info">
          <div class="row-name"><span class="row-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"/></svg></span>Application sounds</div>
          <div class="row-desc">Turn all of the app's sound effects and music on or off.</div>
        </div>
        <div class="toggle" id="tg-sounds" onclick="toggleSounds()"></div>
      </div>
      <div class="row">
        <div class="row-info">
          <div class="row-name"><span class="row-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/></svg></span>Animations</div>
          <div class="row-desc">Disable animations and transitions for a lighter, faster experience.</div>
        </div>
        <div class="toggle" id="tg-anim" onclick="toggleAnim()"></div>
      </div>
      <div class="row" id="row-anim-forcar">
        <div class="row-info">
          <div class="row-name"><span class="row-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></svg></span>Keep animations in Remote Desktop</div>
          <div class="row-desc">Windows turns animations off in Remote Desktop and in some power-saving modes. Turn this on to keep Ludus animated anyway.</div>
          <div class="row-desc" id="anim-windows-aviso" hidden>Windows has animations turned off right now.</div>
        </div>
        <div class="toggle" id="tg-anim-forcar" onclick="toggleAnimForcar()"></div>
      </div>
    </div>

    <div class="sec">Background</div>
    <div class="card">
      <div class="row" id="row-background">
        <div class="row-info">
          <div class="row-name"><span class="row-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v4l3 2"/></svg></span>Keep running in the background</div>
          <div class="row-desc">Keeps Ludus in the tray when you close the window, so it can spot the games you open and record playtime and achievements. Starts with Windows.</div>
        </div>
        <div class="toggle" id="tg-background" onclick="toggleBackground()"></div>
      </div>
    </div>

    <div class="sec">Downloads</div>
    <div class="card">
      <div class="row">
        <div class="row-info">
          <div class="row-name"><span class="row-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 3v12m0 0l-5-5m5 5l5-5M5 20h14"/></svg></span>Download manager</div>
          <div class="row-desc">Open the downloads page to manage the folder, speed and active transfers.</div>
        </div>
        <button class="mini-btn" onclick="window.location.href='/downloads'">Open downloads</button>
      </div>
      <div class="row">
        <div class="row-info">
          <div class="row-name"><span class="row-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 4h16v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M8 2v4M16 2v4M4 10h16"/></svg></span>GameLibrary sources</div>
          <div class="row-desc">Manage the sources (FitGirl, DODI, and so on) used by the GameLibrary store.</div>
        </div>
        <button class="mini-btn" onclick="window.location.href='/fontes'">Manage sources</button>
      </div>
    </div>
   </div>

   <div class="panel" id="panel-controlos" style="display:none">
    <div class="settings-heading">
    <div class="page-eyebrow"><span class="pdot"></span> Controlos</div>
    <div class="page-title">Controls</div>
    <div class="page-sub">The keys Ludus uses. Press Change and then the key you want &mdash; the keyboard always shows what is assigned.</div>
    </div>

    <div class="sec">Your keyboard</div>
    <div class="card" style="padding:0;overflow:hidden">
      <!-- O mesmo palco do ecr&atilde; /controlos. O desenho vem do
           js/teclado_3d.js; os ids mudam de nome porque as definic&otilde;es
           podem vir a ter outro teclado na p&aacute;gina. -->
      <section id="ct-palco" class="palco">
        <div id="ct-mundo" class="mundo">
          <div class="deck">
            <div id="ct-teclado" class="teclado" aria-label="Keyboard with the Ludus shortcuts"></div>
          </div>
        </div>
      </section>
      <p class="ct-nota">Drag to rotate. The lit keys are the ones that do something.</p>
    </div>

    <div class="sec">Move between pages</div>
    <div class="card" id="ct-lista"></div>

    <div class="card">
      <div class="row">
        <div class="row-info">
          <div class="row-name">Restore the original keys</div>
          <div class="row-desc">Undoes every change. The keys are saved on this computer, not on your account.</div>
        </div>
        <button class="mini-btn" type="button" id="ct-repor">Restore</button>
      </div>
    </div>

    <div class="sec">Keys that cannot be changed</div>
    <div class="card" id="ct-fixas"></div>
   </div>

   <div class="panel" id="panel-conta" style="display:none">
    <div class="settings-heading">
    <div class="page-eyebrow"><span class="pdot"></span> Account &amp; Cloud</div>
    <div class="page-title">Account &amp; Cloud</div>
    <div class="page-sub">Manage your profile, your cloud saves and your Ludus session.</div>
    </div>

    <div class="sec">Epic Games</div>
    <div class="card">
      <div class="row">
        <div class="row-info">
          <div class="row-name" id="epic-estado" role="status">Conta Epic Games</div>
          <div class="row-desc">Para adicionar jogos instalados neste PC, usa “Importar da Steam e da Epic” na Biblioteca. Não é preciso vincular a conta.</div>
        </div>
        <button type="button" class="pv-btn" id="epic-ligar" disabled>Vincular conta</button>
      </div>
    </div>
    <div class="sec">Cloud Save</div>
    <div class="cloud-hero">
      <div class="cloud-ico">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/><path d="M12 12v5M9.5 14.5 12 12l2.5 2.5"/></svg>
      </div>
      <div class="cloud-txt">
        <h4>Cloud saves</h4>
        <p>Back up your game saves and restore them from your connected cloud account.</p>
      </div>
      <button class="pv-btn" onclick="window.location.href='/cloud_save'">Open Cloud Save</button>
    </div>

    <!-- Os perfis deste computador -- os desta conta e os das outras que o
         &laquo;Adicionar conta&raquo; deixou c&aacute;, que &eacute; o mesmo
         conjunto que o ecr&atilde; /perfil mostra. S&oacute; se mostram:
         trocar continua a ser no /perfil, que &eacute; quem sabe fazer a
         troca inteira. -->
    <div class="sec">Profiles on this computer</div>
    <div class="card" id="cp-lista"></div>

    <!-- Trocar o email. O email so muda depois de algu&eacute;m abrir o link
         que o Supabase envia. -->
    <div class="sec">Security</div>

    <div class="card">
      <div class="row" style="display:block">
        <div class="row-info">
          <div class="row-name">Account email</div>
          <div class="row-desc" id="sg-em-nota">Enviamos um link para o endere&ccedil;o novo. A conta s&oacute; passa a ser dele depois de o abrires &mdash; &eacute; o que impede uma letra trocada de mandar a tua conta para outra pessoa.</div>
        </div>
      </div>
      <div class="sg-campos">
        <div class="sg-linha">
          <span class="sg-rotulo">Current email</span>
          <span class="sg-valor" id="sg-em-actual">&mdash;</span>
        </div>
        <div class="sg-linha">
          <label class="sg-rotulo" for="sg-em-novo">New email</label>
          <input type="email" id="sg-em-novo" autocomplete="email" spellcheck="false" placeholder="your-email@example.com">
        </div>
      </div>
      <p class="sg-aviso" id="sg-em-aviso" role="status" aria-live="polite"></p>
      <div class="sg-accao">
        <button class="mini-btn" type="button" id="sg-em-botao">Change email</button>
      </div>
    </div>

    <div class="sec">Profile</div>
    <div class="card">
      <div class="row">
        <div class="row-info">
          <div class="row-name"><span class="row-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg></span>My profile</div>
          <div class="row-desc">View and edit your avatar, username, achievements and statistics.</div>
        </div>
        <button class="mini-btn" onclick="window.location.href='/perfil'">Open profile</button>
      </div>
      <div class="row">
        <div class="row-info">
          <div class="row-name"><span class="row-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg></span>Play activity</div>
          <div class="row-desc">How many hours, on which games, and on which days. Ludus was already counting the time &mdash; this is what shows it.</div>
        </div>
        <button class="mini-btn" onclick="window.location.href='/actividade'">See activity</button>
      </div>
      <div class="row">
        <div class="row-info">
          <div class="row-name"><span class="row-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/></svg></span>Disk usage</div>
          <div class="row-desc">How much space each game takes, and archiving the ones you are not playing &mdash; without losing saves or playtime.</div>
        </div>
        <button class="mini-btn" onclick="window.location.href='/dados'">See space</button>
      </div>
      <div class="row">
        <div class="row-info">
          <div class="row-name"><span class="row-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M8 21h8M12 17v4M4 4h16v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/></svg></span>Community</div>
          <div class="row-desc">Open the community to see posts and interact with other players.</div>
        </div>
        <button class="mini-btn" onclick="window.location.href='/comunidade'">Open community</button>
      </div>
    </div>

    <!-- Terminar sessao e apagar conta: so para quem tem conta. O
         definicoes_sessao.js mostra a seccao quando encontra a sessao. -->
    <div class="sec" id="sc-titulo" hidden>Session and account</div>
    <div class="card" id="sc-cartao" hidden>
      <div class="row">
        <div class="row-info">
          <div class="row-name"><span class="row-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg></span>Sign out</div>
          <div class="row-desc">End your session on this computer and return to the sign-in screen.</div>
        </div>
        <button class="mini-btn" type="button" id="sc-sair">Sign out</button>
      </div>
      <div class="row">
        <div class="row-info">
          <div class="row-name"><span class="row-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6"/></svg></span>Delete account</div>
          <div class="row-desc">Permanently delete your Ludus account: every profile, post, Ludus Point and appearance. The games on this computer stay.</div>
        </div>
        <button class="reset-btn" style="margin:0" type="button" id="sc-apagar" aria-expanded="false" aria-controls="sc-confirmar">Delete account</button>
      </div>
      <div class="sc-confirmar" id="sc-confirmar" hidden>
        <p class="sc-texto">This cannot be undone. To confirm, type the name of your profile:</p>
        <p class="sc-nome" id="sc-nome"></p>
        <input type="text" id="sc-nome-campo" autocomplete="off" spellcheck="false" aria-label="Profile name">
        <p class="sg-aviso" id="sc-aviso" role="status" aria-live="polite"></p>
        <div class="sg-accao">
          <button class="mini-btn" type="button" id="sc-cancelar">Cancel</button>
          <button class="reset-btn" style="margin:0" type="button" id="sc-apagar-mesmo" disabled>Delete forever</button>
        </div>
      </div>
    </div>
   </div>

   <section class="panel bst-settings" id="panel-bst" style="display:none" aria-labelledby="bst-title">
        <header class="bst-cabecalho">
            <div class="bst-cabecalho-topo">
                <div class="bst-cabecalho-texto">
                    
                    <h1 class="page-title" id="bst-title">Steam / BetterSteamTools</h1>
                    <p class="page-sub">Desbloqueia no Steam os jogos e Manifests adicionados com o Ludus, sem precisares de reiniciar.</p>
                </div>
                <div class="bst-cabecalho-acoes">
                    <button id="bt-atualizar" class="bst-btn-topo" type="button">
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/></svg>
                        <span class="bst-btn-rotulo">Procurar atualizações</span>
                    </button>
                    <button id="bt-reiniciar-steam" class="bst-btn-topo accent" type="button">
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18.36 6.64a9 9 0 1 1-12.73 0M12 2v10"/></svg>
                        <span class="bst-btn-rotulo">Reiniciar Steam</span>
                    </button>
                </div>
            </div>
            <div id="bst-alerta" class="bst-alerta" role="status" hidden></div>
        </header>

        <div class="bst-cards-container" id="bst-cards" aria-live="polite"></div>

        <section class="bst-info-adicional">
            <div class="bst-info-bloco">
                <h3>Estado da integração Steam</h3>
                <div class="bst-info-grid">
                    <div class="bst-info-item bst-item-pasta">
                        <span class="bst-info-rotulo">Pasta do Steam <span id="bst-steam-modo" class="bst-modo">…</span></span>
                        <code id="bst-steam-path">A carregar…</code>
                        <div class="bst-pasta-acoes">
                            <button id="bst-steam-alterar" class="bst-btn-mini" type="button">
                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
                                Alterar
                            </button>
                            <button id="bst-steam-auto" class="bst-btn-mini" type="button">Deteção automática</button>
                        </div>
                    </div>
                    <div class="bst-info-item">
                        <span class="bst-info-rotulo">Cliente Steam</span>
                        <span id="bst-steam-status" class="bst-tag">A verificar…</span>
                    </div>
                    <div class="bst-info-item">
                        <span class="bst-info-rotulo">Backend Ludus</span>
                        <span id="bst-ludus-status" class="bst-tag">A verificar…</span>
                    </div>
                    <div class="bst-info-item">
                        <span class="bst-info-rotulo">Instalados</span>
                        <div id="bst-manifest-count" class="bst-contagem">
                            <div class="bst-contagem-item"><span class="bst-contagem-num">–</span><span class="bst-contagem-txt">manifests</span></div>
                            <div class="bst-contagem-item"><span class="bst-contagem-num">–</span><span class="bst-contagem-txt">scripts .lua</span></div>
                        </div>
                    </div>
                </div>
            </div>
        </section>
       </section>

   <section class="panel" id="panel-otimizacao" style="display:none" aria-labelledby="opt-title">
    <h1 class="page-title" id="opt-title">Otimização</h1>
    <p class="page-sub">Conhece os recursos do teu PC e consulta a configuração recomendada para o Ludus.</p>
    <div class="opt-overview">
      <div><h2>O teu PC, em perspetiva</h2><p>Analisa a utilização atual do processador e da memória antes de ajustar a configuração.</p></div>
      <button class="mini-btn opt-primary" id="opt-analyze" type="button">Analisar sistema</button>
    </div>
    <p id="opt-status" role="status" aria-live="polite">Pronto para analisar. Nenhuma alteração será aplicada automaticamente.</p>
    <div id="opt-results" hidden>
      <div class="opt-metrics">
        <article class="opt-metric"><h2>Processador</h2><strong id="opt-cpu">—</strong><span>em utilização</span><meter id="opt-cpu-meter" min="0" max="100" low="60" high="85" optimum="0" aria-label="Utilização do processador"></meter><p id="opt-cores"></p></article>
        <article class="opt-metric"><h2>Memória</h2><strong id="opt-ram">—</strong><span>em utilização</span><meter id="opt-ram-meter" min="0" max="100" low="60" high="85" optimum="0" aria-label="Utilização da memória"></meter><p id="opt-total"></p></article>
      </div>
      <div class="opt-advice"><div class="opt-advice-heading"><h2>Configuração recomendada</h2><span id="opt-level"></span></div><ul id="opt-reasons"></ul><h3>Recomendações</h3><ul id="opt-recommendations"></ul><button class="mini-btn opt-primary" id="opt-apply" type="button" hidden>Aplicar configuração</button></div>
    </div>
    <div class="card opt-preference"><div class="row"><div class="row-info"><label class="row-name" for="opt-startup">Verificar ao iniciar</label><p class="row-desc">Verifica o desempenho ao abrir o Ludus e apresenta sugestões quando necessário.</p></div><input type="checkbox" id="opt-startup"></div></div>
   </section>

   <div class="panel" id="panel-sobre" style="display:none">
    <div class="settings-heading">
    <div class="page-eyebrow"><span class="pdot"></span> About</div>
    <div class="page-title" style="color:var(--sl-fg)">Ludus</div>
    <div class="page-sub">Game launcher with a library, a store, retro GameBase, achievements and community.</div>
    </div>

    <div class="sec">Information</div>
    <div class="card">
      <div class="row">
        <div class="row-info"><div class="row-name">Version</div><div class="row-desc">The currently installed version of the app.</div></div>
        <span id="pv-versao" class="pv-chip"><span class="d"></span>v2.1</span>
      </div>
      <!-- O registo do backend. So aparece dentro do Electron: no browser
           nao ha ficheiro nenhum para abrir, e um botao que nao faz nada e
           pior do que botao nenhum. -->
      <!-- Tal como os registos, so aparece dentro do Electron. -->
      <div class="row" id="row-atualizacoes">
        <div class="row-info"><div class="row-name">Updates</div><div class="row-desc">Ludus checks on launch and every 6 hours. Nothing is installed without your OK.</div></div>
        <button class="mini-btn" id="bt-procurar-atualizacoes" onclick="procurarAtualizacoes()">Check for updates</button>
      </div>
      <div class="row" id="row-registos">
        <div class="row-info"><div class="row-name">Logs</div><div class="row-desc">Open the folder with the log file. Send it along when you report a problem.</div></div>
        <button class="mini-btn" onclick="abrirRegistos()">Open logs folder</button>
      </div>
      <div class="row">
        <div class="row-info"><div class="row-name">GameBase</div><div class="row-desc">Retro catalogue via Libretro &amp; downloads via Romspedia + aria2c.</div></div>
        <button class="mini-btn" onclick="window.location.href='/gamebase'">Open GameBase</button>
      </div>
      <div class="row">
        <div class="row-info"><div class="row-name">Achievements</div><div class="row-desc">Track and unlock achievements from your games.</div></div>
        <button class="mini-btn" onclick="window.location.href='/conquistas'">See achievements</button>
      </div>
      <div class="row">
        <div class="row-info"><div class="row-name">Built with</div><div class="row-desc">Electron · Python (Flask) · official Libretro Thumbnails artwork.</div></div>
        <span style="color:var(--text-3);font-size:13px;font-weight:500">Made with ♥</span>
      </div>
    </div>
   </div>

  </div>
</div>

<div id="toast"><span class="dot"></span><span id="toast-msg">Saved</span></div>

<script src="/js/settings.js" defer></script>
<script src="/js/bettersteamtools_page.js" defer></script>
<script src="/js/settings_optimization.js" defer></script>
<!-- O separador Controlos. A ordem importa: o mapa vem do atalhos.js, e o
     definicoes_controlos.js precisa dos dois anteriores j&aacute; carregados. -->
<script src="/js/atalhos.js" defer></script>
<script src="/js/teclado_3d.js" defer></script>
<script src="/js/atalhos_locais.js" defer></script>
<script src="/js/definicoes_controlos.js" defer></script>
<!-- Os perfis e a seguranca da conta. O `conta_cliente.js` constroi o
     cliente do Supabase que os dois usam -- o endereco e a chave chegam no
     guarda de conta bloqueada, que o app.py injecta em todas as paginas. -->
<script src="/js/supabase.min.js" defer></script>
<script src="/js/conta_cliente.js" defer></script>
<script src="/js/conta_epic.js" defer></script>
<script src="/js/perfil_colunas.js" defer></script>
<script src="/js/perfis_da_maquina.js" defer></script>
<script src="/js/definicoes_perfis.js" defer></script>
<script src="/js/definicoes_seguranca.js" defer></script>
<script src="/js/definicoes_sessao.js" defer></script>
</body>
</html>'''

SETTINGS_HTML = SETTINGS_HTML.replace("__SWATCHES__", _swatches_html())

