'use strict'

// Rich Presence do Discord sem dependências externas.
//
// O cliente Discord expõe um socket local (named pipe no Windows, unix socket
// nos outros sistemas) que fala um protocolo simples: cada mensagem é
// 4 bytes de opcode + 4 bytes de tamanho, ambos little-endian, seguidos do
// JSON. Basta isso para publicar o "a jogar X" — não vale a pena arrastar uma
// biblioteca inteira para trocar duas mensagens.

const net = require('net')

const OP_HANDSHAKE = 0
const OP_FRAME = 1

const RETRY_MS = 15000

function socketPath (index) {
  if (process.platform === 'win32') return `\\\\?\\pipe\\discord-ipc-${index}`
  const base = process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || '/tmp'
  return `${base}/discord-ipc-${index}`
}

function encode (opcode, payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8')
  const header = Buffer.alloc(8)
  header.writeInt32LE(opcode, 0)
  header.writeInt32LE(body.length, 4)
  return Buffer.concat([header, body])
}

class DiscordPresence {
  constructor (clientId) {
    this.clientId = clientId
    this.socket = null
    this.ready = false
    this.pending = null      // última actividade pedida antes de estar pronto
    this.retryTimer = null
    this.stopped = false
  }

  start () {
    this.stopped = false
    this._connect(0)
  }

  stop () {
    this.stopped = true
    clearTimeout(this.retryTimer)
    this._drop()
  }

  // O Discord pode ter até 10 sockets abertos; tentamos por ordem até um pegar.
  _connect (index) {
    if (this.stopped || index > 9) {
      if (!this.stopped) this._scheduleRetry()
      return
    }

    const socket = net.createConnection(socketPath(index))
    socket.on('connect', () => {
      this.socket = socket
      socket.write(encode(OP_HANDSHAKE, { v: 1, client_id: this.clientId }))
    })
    socket.on('data', () => {
      // Qualquer resposta ao handshake serve como sinal de que está pronto.
      if (this.ready) return
      this.ready = true
      if (this.pending) { this.setActivity(this.pending); this.pending = null }
    })
    socket.on('error', () => { socket.destroy(); this._connect(index + 1) })
    socket.on('close', () => {
      if (this.socket === socket) { this._drop(); this._scheduleRetry() }
    })
  }

  _drop () {
    this.ready = false
    if (this.socket) { try { this.socket.destroy() } catch (e) {} }
    this.socket = null
  }

  _scheduleRetry () {
    if (this.stopped) return
    clearTimeout(this.retryTimer)
    this.retryTimer = setTimeout(() => this._connect(0), RETRY_MS)
  }

  _send (payload) {
    if (!this.socket || !this.ready) return false
    try {
      this.socket.write(encode(OP_FRAME, payload))
      return true
    } catch (e) {
      this._drop()
      this._scheduleRetry()
      return false
    }
  }

  /** activity = null limpa o estado; caso contrário publica-o. */
  setActivity (activity) {
    if (!this.ready) { this.pending = activity; return }
    this._send({
      cmd: 'SET_ACTIVITY',
      args: { pid: process.pid, activity: activity || undefined },
      nonce: String(Date.now())
    })
  }
}

module.exports = { DiscordPresence }
