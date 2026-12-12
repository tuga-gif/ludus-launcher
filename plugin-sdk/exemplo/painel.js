'use strict'

// Painel no Modo TV: o jogo que está a correr e o mais jogado de sempre.

async function atualizar () {
  var agora = await Ludus.playing()
  document.getElementById('agora').textContent = agora || 'Nothing right now'
}

async function iniciar () {
  try {
    await Ludus.ready()
    await atualizar()
    setInterval(atualizar, 15000)

    var jogos = await Ludus.library.read()
    var maior = jogos.reduce(function (a, b) { return b.seconds > (a ? a.seconds : 0) ? b : a }, null)
    if (maior) {
      document.getElementById('topo').textContent =
        'Most played: ' + maior.name + ' (' + Math.round(maior.seconds / 3600) + ' h)'
    }
    document.getElementById('abrir').addEventListener('click', function () {
      Ludus.open('library')
    })
  } catch (erro) {
    document.getElementById('topo').textContent = erro.message
  }
}

iniciar()
