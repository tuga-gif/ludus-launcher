/*
 * Ludus plugin SDK (API 1)
 *
 * Copy this file into your plugin folder and load it from your entry page:
 *   <script src="ludus-plugin.js"></script>
 *
 * Every call returns a Promise:
 *   Ludus.ready()                 -> { api, plugin, permissions, context, theme }
 *   Ludus.library.read()          -> [{ id, name, seconds }]     needs "library:read"
 *   Ludus.playing()               -> game name, or null           needs "playing:read"
 *   Ludus.storage.get()           -> whatever you saved, or null  needs "storage"
 *   Ludus.storage.set(value)      -> true (JSON, up to 256 KB)    needs "storage"
 *   Ludus.notify(text)            -> true (up to 200 characters)  needs "notifications"
 *   Ludus.open(page, gameId)      -> true                         needs "open-pages"
 *       page: "library", "store", "tv" or "game" (with gameId)
 *
 * context says where your page is showing: { page: "plugins" } on the
 * Plugins page, or { page: "tv" | "store" | "library" | "game", gameId }
 * in a panel.
 *
 * Your page has no network access. Everything goes through Ludus.
 */
(function () {
  'use strict'

  var seguinte = 1
  var pendentes = {}
  var TEMPO = 15000

  window.addEventListener('message', function (e) {
    if (e.source !== window.parent) return
    var m = e.data
    if (!m || m.ludus !== 1 || !Object.prototype.hasOwnProperty.call(pendentes, m.reply)) return
    var p = pendentes[m.reply]
    delete pendentes[m.reply]
    clearTimeout(p.relogio)
    if (m.ok) p.resolver(m.data)
    else p.rejeitar(new Error(m.error || 'Request failed'))
  })

  function pedir (tipo, dados) {
    return new Promise(function (resolver, rejeitar) {
      var id = seguinte++
      pendentes[id] = {
        resolver: resolver,
        rejeitar: rejeitar,
        relogio: setTimeout(function () {
          delete pendentes[id]
          rejeitar(new Error('Ludus did not answer. Open the plugin from Ludus.'))
        }, TEMPO)
      }
      window.parent.postMessage({ ludus: 1, id: id, type: tipo, data: dados === undefined ? null : dados }, '*')
    })
  }

  var pronto = null

  function aplicarTema (tema) {
    var raiz = document.documentElement
    Object.keys(tema || {}).forEach(function (nome) {
      if (/^--sl-[a-z0-9-]+$/.test(nome)) raiz.style.setProperty(nome, tema[nome])
    })
  }

  window.Ludus = {
    ready: function () {
      if (!pronto) {
        pronto = pedir('hello').then(function (info) {
          aplicarTema(info && info.theme)
          return info
        })
      }
      return pronto
    },
    library: {
      read: function () { return pedir('library.read') }
    },
    playing: function () { return pedir('playing.read') },
    open: function (pagina, idDoJogo) {
      return pedir('open', { page: pagina, id: idDoJogo == null ? undefined : idDoJogo })
    },
    storage: {
      get: function () { return pedir('storage.get') },
      set: function (valor) { return pedir('storage.set', valor) }
    },
    notify: function (texto) {
      return pedir('notify', { text: String(texto == null ? '' : texto) })
    }
  }
})()
