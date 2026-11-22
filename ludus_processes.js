const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const pause = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

function listProcesses() {
  if (process.platform === 'win32') {
    const script = `$OutputEncoding=[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false); $sid=[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value; $rows=@(Get-CimInstance Win32_Process | Where-Object { $_.Name -in @('LudusLauncher.exe','backend.exe','python.exe','pythonw.exe') } | ForEach-Object { $owner=Invoke-CimMethod -InputObject $_ -MethodName GetOwnerSid -ErrorAction SilentlyContinue; if($owner.Sid -eq $sid -and $_.ExecutablePath) { [pscustomobject]@{pid=[int]$_.ProcessId; parentPid=[int]$_.ParentProcessId; exe=$_.ExecutablePath; commandLine=if($_.Name -in @('python.exe','pythonw.exe')){$_.CommandLine}else{''}; birth=$_.CreationDate.ToFileTimeUtc().ToString()} } }); ConvertTo-Json -InputObject $rows -Compress`
    const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', windowsHide: true, timeout: 15000 })
    if (result.error || result.status !== 0) throw new Error('Não foi possível identificar as instâncias anteriores do Ludus.')
    return JSON.parse(result.stdout.trim() || '[]').map(row => {
      const match = (row.commandLine || '').match(/(?:^|\s)(?:"([^"]+\.py)"|([^\s"]+\.py))(?=\s|$)/i)
      row.script = match ? match[1] || match[2] : null
      delete row.commandLine
      return row
    })
  }
  if (process.platform !== 'linux') return []
  const rows = []
  for (const name of fs.readdirSync('/proc')) {
    if (!/^\d+$/.test(name)) continue
    try {
      const dir = '/proc/' + name
      if (fs.statSync(dir).uid !== process.getuid()) continue
      const exe = fs.readlinkSync(dir + '/exe')
      if (!['ludus-launcher', 'LudusLauncher', 'backend'].includes(path.basename(exe))) continue
      const stat = fs.readFileSync(dir + '/stat', 'utf8').slice(fs.readFileSync(dir + '/stat', 'utf8').lastIndexOf(')') + 2).split(' ')
      rows.push({ pid: Number(name), parentPid: Number(stat[1]), exe, birth: stat[19] })
    } catch (_) {}
  }
  return rows
}

function isLudusExecutable(exe, read = file => fs.readFileSync(file, 'utf8'), script = null) {
  if (/^pythonw?(?:\.exe)?$/i.test(path.basename(exe))) {
    if (!script || !path.isAbsolute(script) || !['ludus_backend.py','app.py','backend.py'].includes(path.basename(script))) return false
    try { return JSON.parse(read(path.join(path.dirname(script),'package.json'))).name === 'ludus-launcher' }
    catch (_) { return false }
  }
  const dir = path.dirname(exe)
  const backend = /^backend(?:\.exe)?$/i.test(path.basename(exe))
  const resources = backend && path.basename(dir) === 'resources' ? dir : path.join(dir, 'resources')
  for (const candidate of [path.join(resources, 'app.asar', 'package.json'), path.join(resources, 'app', 'package.json')]) {
    try { if (JSON.parse(read(candidate)).name === 'ludus-launcher') return true } catch (_) {}
  }
  return false
}

function selectOldProcesses(rows, currentPid, validate = isLudusExecutable) {
  const excluded = new Set([currentPid])
  let changed = true
  while (changed) {
    changed = false
    for (const row of rows) {
      if (excluded.has(row.parentPid) && !excluded.has(row.pid)) { excluded.add(row.pid); changed = true }
    }
  }
  return rows.filter(row => !excluded.has(row.pid) && validate(row.exe, undefined, row.script))
}

function alive(pid) { try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' } }
function sameProcess(a, b) { return a.pid === b.pid && a.birth === b.birth && a.exe === b.exe }

function prepareLaunch(userData, log = console.log) {
  fs.mkdirSync(userData, { recursive: true })
  const lock = path.join(userData, 'ludus-launch-transition.json')
  let descriptor
  for (let attempt = 0; attempt < 2; attempt++) {
    try { descriptor = fs.openSync(lock, 'wx'); break } catch (error) {
      if (error.code !== 'EEXIST') throw error
      try {
        const owner = JSON.parse(fs.readFileSync(lock, 'utf8'))
        if (Date.now() - owner.created < 30000 && alive(owner.pid)) return null
      } catch (_) { if (Date.now() - fs.statSync(lock).mtimeMs < 30000) return null }
      fs.unlinkSync(lock)
    }
  }
  if (descriptor === undefined) return null
  fs.writeFileSync(descriptor, JSON.stringify({ pid: process.pid, created: Date.now() }))
  fs.closeSync(descriptor)
  const release = () => { try { if (JSON.parse(fs.readFileSync(lock, 'utf8')).pid === process.pid) fs.unlinkSync(lock) } catch (_) {} }
  try {
    const old = selectOldProcesses(listProcesses(), process.pid)
    for (const row of old) {
      if (process.platform === 'win32') {
        spawnSync('taskkill.exe', ['/PID', String(row.pid)], { windowsHide: true, stdio: 'ignore', timeout: 3000 })
      } else { try { process.kill(row.pid, 'SIGTERM') } catch (_) {} }
    }
    if (old.length) pause(1500)
    const remaining = listProcesses().filter(row => old.some(previous => sameProcess(previous, row)))
    for (const row of remaining) {
      if (process.platform === 'win32') spawnSync('taskkill.exe', ['/F', '/PID', String(row.pid)], { windowsHide: true, stdio: 'ignore', timeout: 3000 })
      else { try { process.kill(row.pid, 'SIGKILL') } catch (_) {} }
    }
    if (remaining.length) pause(300)
    if (listProcesses().some(row => old.some(previous => sameProcess(previous, row)))) throw new Error('Uma instância anterior do Ludus não fechou. Fecha-a e tenta novamente.')
    log(`Arranque: ${old.length} processo(s) anterior(es) do Ludus encerrado(s).`)
    return { release }
  } catch (error) { release(); throw error }
}
module.exports = { prepareLaunch, listProcesses, isLudusExecutable, selectOldProcesses, sameProcess }
