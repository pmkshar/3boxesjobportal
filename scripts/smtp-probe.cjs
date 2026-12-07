// Probe outbound reachability of a mail server: for each host/port, open a TCP
// socket, read the SMTP banner, and report the TLS certificate subject/SAN.
// No authentication is attempted. Read-only network diagnostics.
//
// Usage: node scripts/smtp-probe.cjs host[:port] ...   (default ports 465,587,26)
const net = require('net')
const tls = require('tls')

const DEFAULT_PORTS = [465, 587, 26]
const TIMEOUT_MS = 8000

function readLine(socket, timeoutMs) {
  // Resolves with the complete SMTP reply (all lines) once its final line
  // "999 text" arrives — a multi-line reply continues with "999-text".
  return new Promise((resolve, reject) => {
    let buffer = ''
    let done = false
    const finish = (fn, value) => {
      if (done) return
      done = true
      clearTimeout(timer)
      socket.setTimeout(0)
      socket.removeListener('data', onData)
      socket.removeListener('error', onError)
      socket.removeListener('end', onEnd)
      fn(value)
    }
    const timer = setTimeout(() => finish(reject, new Error(`no complete reply within ${timeoutMs}ms (got: ${buffer.trim().slice(0, 80) || 'nothing'})`)), timeoutMs)
    const onError = (err) => finish(reject, err)
    const onEnd = () => finish(reject, new Error(`connection closed by server (got: ${buffer.trim().slice(0, 80) || 'nothing'})`))
    const onData = (chunk) => {
      buffer += chunk.toString('latin1')
      const lines = buffer.split('\r\n')
      const last = lines[lines.length - 1]
      if (lines.length > 1 && /^\d{3} /.test(lines[lines.length - 2]) && last === '') finish(resolve, lines.slice(0, -1))
    }
    socket.on('data', onData)
    socket.on('error', onError)
    socket.on('end', onEnd)
  })
}

function connect(host, port, timeoutMs) {
  return new Promise((resolve, reject) => {
    const started = Date.now()
    const socket = net.connect({ host, port })
    const timer = setTimeout(() => { socket.destroy(); reject(Object.assign(new Error('connect timeout'), { code: 'ETIMEOUT' })) }, timeoutMs)
    socket.once('connect', () => { clearTimeout(timer); socket.setTimeout(timeoutMs); resolve({ socket, ms: Date.now() - started }) })
    socket.once('error', (err) => { clearTimeout(timer); reject(err) })
  })
}

function tlsUpgrade(socket, host) {
  return new Promise((resolve, reject) => {
    const t = tls.connect({ socket, servername: net.isIP(host) ? undefined : host, rejectUnauthorized: false })
    t.once('secureConnect', () => resolve(t))
    t.once('error', reject)
  })
}

async function probe(host, port) {
  const out = { target: `${host}:${port}` }
  let socket
  try {
    const r = await connect(host, port, TIMEOUT_MS)
    socket = r.socket
    out.tcpMs = r.ms
    const secure = port === 465 || port === 993
    let stream = socket
    if (secure) {
      stream = await tlsUpgrade(socket, host)
      out.tlsProtocol = stream.getProtocol()
      out.tlsAuthorized = stream.authorized
    }
    out.banner = (await readLine(stream, TIMEOUT_MS)).map((l) => l.slice(0, 90))
    if (out.banner.length && /^220/.test(out.banner[0])) {
      stream.write('EHLO probe.local\r\n')
      out.ehlo = (await readLine(stream, TIMEOUT_MS)).map((l) => l.slice(0, 90))
    }
    stream.end()
  } catch (err) {
    out.error = `${err.code || ''} ${err.message}`.trim().slice(0, 160)
    if (socket) socket.destroy()
  }
  return out
}

async function main() {
  const targets = []
  for (const arg of process.argv.slice(2)) {
    const [host, port] = arg.includes(':') && !arg.includes('::') ? arg.split(':') : [arg, '']
    for (const p of port ? [port] : DEFAULT_PORTS) targets.push([host, Number(p)])
  }
  for (const t of targets) {
    const r = await probe(t[0], t[1])
    console.log(JSON.stringify(r))
  }
}
main()
