'use strict'

function horas (segundos) {
  var h = segundos / 3600
  return h >= 10 ? Math.round(h) + ' h' : h.toFixed(1) + ' h'
}

function mostrar (jogos) {
  var lista = document.getElementById('lista')
  lista.textContent = ''
  var maximo = jogos.length ? jogos[0].seconds || 1 : 1
  jogos.slice(0, 10).forEach(function (jogo) {
    var li = document.createElement('li')
    var nome = document.createElement('span')
    nome.className = 'nome'
    nome.textContent = jogo.name
    var tempo = document.createElement('span')
    tempo.className = 'tempo'
    tempo.textContent = horas(jogo.seconds)
    var barra = document.createElement('span')
    barra.className = 'barra'
    barra.style.width = Math.max(2, Math.round(100 * jogo.seconds / maximo)) + '%'
    li.append(nome, tempo, barra)
    lista.appendChild(li)
  })
}

async function iniciar () {
  var estado = document.getElementById('estado')
  try {
    await Ludus.ready()
    var jogos = (await Ludus.library.read())
      .filter(function (j) { return j.seconds > 0 })
      .sort(function (a, b) { return b.seconds - a.seconds })
    mostrar(jogos)
    estado.textContent = jogos.length ? '' : 'Play something and come back.'

    var guardado = (await Ludus.storage.get()) || {}
    var campo = document.getElementById('horas')
    campo.value = guardado.metaHoras || 10

    document.getElementById('meta').addEventListener('submit', async function (e) {
      e.preventDefault()
      var meta = Math.min(168, Math.max(1, parseInt(campo.value, 10) || 10))
      await Ludus.storage.set({ metaHoras: meta })
      await Ludus.notify('Weekly goal saved: ' + meta + ' hours.')
    })
  } catch (erro) {
    estado.textContent = erro.message
  }
}

iniciar()
