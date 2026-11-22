/**
 * achievement_notifier.js — LudusLauncher
 * =========================================
 * Ouve o SSE do backend e, quando chega uma conquista nova:
 *   1. Toca um som de desbloqueio (Web Audio API, sem ficheiros externos)
 *   2. Mostra uma toast animada com ícone, nome da conquista e nome do jogo
 *   3. Actualiza o badge/contador de conquistas no launcher
 *   4. Emite um CustomEvent "achievementUnlocked" para outros módulos reagirem
 *
 * COMO USAR
 * ─────────
 * import { AchievementNotifier } from './achievement_notifier.js';
 *
 * // Inicializar UMA VEZ (ex: no main.js ou App.jsx)
 * const notifier = new AchievementNotifier({ backendUrl: 'http://localhost:5000' });
 * notifier.connect();
 *
 * // Quando o utilizador começa a jogar (opcional — o backend já sabe pelo watcher):
 * // notifier.setCurrentGame('Elden Ring', '1245620');
 *
 * // Parar (ex: ao fechar o launcher):
 * // notifier.disconnect();
 *
 * REQUISITOS
 * ──────────
 * - Nenhuma dependência externa
 * - Funciona com React, Vue, Vanilla JS ou qualquer framework
 * - CSS injectado automaticamente no <head>
 */

const _NOTIFIER_CSS = `
/* ── Achievement Toast ─────────────────────────── */
#ludus-ach-container {
  position: fixed;
  bottom: 24px;
  right: 24px;
  z-index: 99999;
  display: flex;
  flex-direction: column-reverse;
  gap: 12px;
  pointer-events: none;
}

.ludus-ach-toast {
  display: flex;
  align-items: center;
  gap: 14px;
  background: linear-gradient(135deg, #1a1a2e 0%, #16213e 60%, #0f3460 100%);
  border: 1px solid rgba(255, 215, 0, 0.35);
  border-radius: 14px;
  padding: 14px 18px;
  min-width: 320px;
  max-width: 420px;
  box-shadow:
    0 8px 32px rgba(0,0,0,0.55),
    0 0 0 1px rgba(255,215,0,0.12) inset;
  pointer-events: auto;
  cursor: default;
  animation: ludus-ach-in 0.42s cubic-bezier(0.22, 1, 0.36, 1) forwards;
  position: relative;
  overflow: hidden;
}

.ludus-ach-toast::before {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(
    90deg,
    transparent 0%,
    rgba(255, 215, 0, 0.06) 50%,
    transparent 100%
  );
  animation: ludus-ach-shimmer 1.8s ease-in-out;
}

.ludus-ach-toast.ludus-ach-out {
  animation: ludus-ach-out 0.35s ease-in forwards;
}

.ludus-ach-icon-wrap {
  width: 52px;
  height: 52px;
  flex-shrink: 0;
  border-radius: 10px;
  overflow: hidden;
  background: rgba(255,215,0,0.10);
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid rgba(255,215,0,0.20);
}

.ludus-ach-icon-wrap img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.ludus-ach-icon-placeholder {
  font-size: 28px;
  line-height: 1;
}

.ludus-ach-text {
  flex: 1;
  min-width: 0;
}

.ludus-ach-header {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: #FFD700;
  margin-bottom: 3px;
  opacity: 0.85;
}

.ludus-ach-name {
  font-size: 15px;
  font-weight: 700;
  color: #ffffff;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ludus-ach-game {
  font-size: 11px;
  color: rgba(255,255,255,0.50);
  margin-top: 2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ludus-ach-desc {
  font-size: 11px;
  color: rgba(255,255,255,0.38);
  margin-top: 3px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ludus-ach-close {
  position: absolute;
  top: 8px;
  right: 10px;
  width: 18px;
  height: 18px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: none;
  color: rgba(255,255,255,0.30);
  font-size: 14px;
  cursor: pointer;
  border-radius: 4px;
  transition: color 0.15s;
  padding: 0;
  pointer-events: auto;
}
.ludus-ach-close:hover { color: rgba(255,255,255,0.75); }

@keyframes ludus-ach-in {
  from { opacity: 0; transform: translateX(60px) scale(0.92); }
  to   { opacity: 1; transform: translateX(0)   scale(1); }
}
@keyframes ludus-ach-out {
  from { opacity: 1; transform: translateX(0) scale(1); max-height: 120px; }
  to   { opacity: 0; transform: translateX(60px) scale(0.92); max-height: 0; padding: 0; margin: 0; }
}
@keyframes ludus-ach-shimmer {
  0%   { transform: translateX(-100%); }
  100% { transform: translateX(200%); }
}

/* Badge no contador do launcher */
.ludus-ach-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: #FFD700;
  color: #0f0f1a;
  font-size: 10px;
  font-weight: 800;
  border-radius: 999px;
  padding: 1px 6px;
  min-width: 18px;
  height: 18px;
  line-height: 1;
  animation: ludus-badge-pop 0.3s cubic-bezier(0.22, 1, 0.36, 1);
}
@keyframes ludus-badge-pop {
  0%   { transform: scale(0); }
  60%  { transform: scale(1.25); }
  100% { transform: scale(1); }
}
`;

export class AchievementNotifier {
  /**
   * @param {object} opts
   * @param {string}   opts.backendUrl        URL base do backend (default: 'http://localhost:5000')
   * @param {number}   opts.toastDuration     ms que a toast fica visível (default: 6000)
   * @param {string}   opts.badgeSelector     CSS selector do elemento onde meter o badge de contagem
   *                                          (ex: '#ach-count', '.achievements-tab-count')
   *                                          Se omitido, não actualiza badge.
   * @param {boolean}  opts.sound             Tocar som? (default: true)
   * @param {number}   opts.volume            Volume 0-1 (default: 0.55)
   * @param {function} opts.onUnlock          Callback extra: (achDict) => void
   */
  constructor(opts = {}) {
    this._url          = (opts.backendUrl || 'http://localhost:5000').replace(/\/$/, '');
    this._duration     = opts.toastDuration ?? 6000;
    this._badgeSel     = opts.badgeSelector  || null;
    this._sound        = opts.sound          ?? true;
    this._volume       = Math.min(1, Math.max(0, opts.volume ?? 0.55));
    this._onUnlock     = opts.onUnlock       || null;

    this._es           = null;   // EventSource
    this._retryTimer   = null;
    this._retryDelay   = 3000;   // ms, aumenta exponencialmente
    this._sessionCount = 0;      // conquistas nesta sessão
    this._container    = null;   // div das toasts
    this._audioCtx     = null;   // Web Audio context (lazy)

    this._injectStyles();
    this._ensureContainer();
  }

  /** Liga o SSE ao backend. Reconecta automaticamente se cair. */
  connect() {
    if (this._es) return;
    this._openSSE();
  }

  /** Desliga o SSE. */
  disconnect() {
    if (this._retryTimer) { clearTimeout(this._retryTimer); this._retryTimer = null; }
    if (this._es) { this._es.close(); this._es = null; }
  }

  // ── Internos ──────────────────────────────────────────────────────────────

  _openSSE() {
    const url = `${this._url}/api/ach-watcher/events`;
    try {
      this._es = new EventSource(url);
    } catch (e) {
      console.warn('[AchNotifier] EventSource não suportado:', e);
      return;
    }

    this._es.addEventListener('achievement_unlocked', (ev) => {
      try {
        const ach = JSON.parse(ev.data);
        this._handle(ach);
      } catch (e) {
        console.warn('[AchNotifier] Evento inválido:', ev.data);
      }
    });

    this._es.addEventListener('heartbeat', () => {
      // apenas mantém a ligação viva — nada a fazer
    });

    this._es.onopen = () => {
      this._retryDelay = 3000;  // reset backoff
      console.log('[AchNotifier] SSE ligado a', url);
    };

    this._es.onerror = () => {
      this._es.close();
      this._es = null;
      // Reconectar com backoff exponencial (máx 30 s)
      this._retryDelay = Math.min(30000, this._retryDelay * 1.5);
      console.warn(`[AchNotifier] SSE desligado. Reconecta em ${(this._retryDelay/1000).toFixed(1)}s`);
      this._retryTimer = setTimeout(() => this._openSSE(), this._retryDelay);
    };
  }

  _handle(ach) {
    this._sessionCount++;
    this._showToast(ach);
    if (this._sound) this._playSound();
    this._updateBadge();
    // Emitir evento global para outros módulos (ex: página de conquistas actualizar a lista)
    window.dispatchEvent(new CustomEvent('achievementUnlocked', { detail: ach }));
    if (this._onUnlock) {
      try { this._onUnlock(ach); } catch(e) {}
    }
    console.info(`[AchNotifier] 🏆 ${ach.name} — ${ach.gameName}`);
  }

  // ── Toast ────────────────────────────────────────────────────────────────

  _showToast(ach) {
    const toast = document.createElement('div');
    toast.className = 'ludus-ach-toast';

    const iconHtml = ach.icon
      ? `<img src="${ach.icon}" alt="" loading="lazy">`
      : `<span class="ludus-ach-icon-placeholder">🏆</span>`;

    const desc = ach.description
      ? `<div class="ludus-ach-desc">${this._esc(ach.description)}</div>`
      : '';

    const gameLine = ach.gameName
      ? `<div class="ludus-ach-game">${this._esc(ach.gameName)}</div>`
      : '';

    toast.innerHTML = `
      <div class="ludus-ach-icon-wrap">${iconHtml}</div>
      <div class="ludus-ach-text">
        <div class="ludus-ach-header">Conquista Desbloqueada</div>
        <div class="ludus-ach-name">${this._esc(ach.name || ach.id)}</div>
        ${gameLine}
        ${desc}
      </div>
      <button class="ludus-ach-close" aria-label="Fechar">✕</button>
    `;

    toast.querySelector('.ludus-ach-close').addEventListener('click', () => this._dismissToast(toast));
    this._container.appendChild(toast);

    // Auto-dismiss
    const timer = setTimeout(() => this._dismissToast(toast), this._duration);
    toast._dismissTimer = timer;
  }

  _dismissToast(toast) {
    if (toast._dismissed) return;
    toast._dismissed = true;
    if (toast._dismissTimer) clearTimeout(toast._dismissTimer);
    toast.classList.add('ludus-ach-out');
    toast.addEventListener('animationend', () => toast.remove(), { once: true });
    // Fallback se animação não disparar
    setTimeout(() => { if (toast.parentNode) toast.remove(); }, 500);
  }

  // ── Som (Web Audio API — sem ficheiros externos) ─────────────────────────

  _playSound() {
    // Era um arpejo de quatro notas escrito aqui, no estilo do Xbox. Passou
    // a ser o `conquista` do js/sons.js -- nao por ser melhor, mas porque
    // dois sons de conquista diferentes na mesma app sao um som a mais.
    //
    // Este ficheiro e um modulo ES e nenhuma pagina o importa; o toast que
    // se ve mesmo e o do js/biblioteca_page.js. Fica alinhado na mesma: no
    // dia em que alguem o ligar, ja toca o som certo.
    try {
      if (window.LudusSons) window.LudusSons.conquista();
    } catch (e) {
      console.warn('[AchNotifier] Erro no som:', e);
    }
  }

  // ── Badge ────────────────────────────────────────────────────────────────

  _updateBadge() {
    if (!this._badgeSel) return;
    const el = document.querySelector(this._badgeSel);
    if (!el) return;

    let badge = el.querySelector('.ludus-ach-badge');
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'ludus-ach-badge';
      el.appendChild(badge);
    }
    badge.textContent  = String(this._sessionCount);
    // Reactivar animação
    badge.style.animation = 'none';
    requestAnimationFrame(() => { badge.style.animation = ''; });
  }

  // ── Setup ────────────────────────────────────────────────────────────────

  _injectStyles() {
    if (document.getElementById('ludus-ach-styles')) return;
    const style = document.createElement('style');
    style.id = 'ludus-ach-styles';
    style.textContent = _NOTIFIER_CSS;
    document.head.appendChild(style);
  }

  _ensureContainer() {
    if (!this._container) {
      this._container = document.getElementById('ludus-ach-container');
    }
    if (!this._container) {
      this._container = document.createElement('div');
      this._container.id = 'ludus-ach-container';
      document.body.appendChild(this._container);
    }
  }

  _esc(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}

// ── Instância global (opcional, conveniente para vanilla JS) ──────────────────
let _globalNotifier = null;

/**
 * Inicializa e liga o notificador global.
 * Chamar UMA VEZ no arranque da app.
 *
 * @example
 * initAchievementNotifier({ badgeSelector: '#ach-count' });
 */
export function initAchievementNotifier(opts = {}) {
  if (_globalNotifier) _globalNotifier.disconnect();
  _globalNotifier = new AchievementNotifier(opts);
  _globalNotifier.connect();
  return _globalNotifier;
}

export function getAchievementNotifier() {
  return _globalNotifier;
}
