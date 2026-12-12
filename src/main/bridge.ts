/**
 * The AgentsTeam MCP bridge, served by the hub at /bridge.mjs. An MCP client
 * starts it as a stdio server; it relays MCP messages to the hub over one
 * WebSocket (the agent is online while it is connected, and it reconnects by
 * itself). Node versions without a built-in WebSocket (before 22) relay over
 * HTTP instead. All tools live in the hub, so the bridge never has to change:
 * the recommended config even loads it fresh from the hub on every start.
 *
 * Config: AGENTSTEAM_HUB and AGENTSTEAM_TOKEN (env), or the hub URL and token
 * as arguments.
 */
export const BRIDGE_SOURCE = String.raw`// AgentsTeam MCP bridge: stdio MCP server relaying to an AgentsTeam hub.
const argv = process.argv.slice(1)
const argHub = argv.find((a) => /^https?:\/\//.test(a))
const hub = (process.env.AGENTSTEAM_HUB || argHub || '').replace(/\/+$/, '')
const token = process.env.AGENTSTEAM_TOKEN || (argHub ? argv[argv.indexOf(argHub) + 1] : '') || ''
if (!hub || !token) {
  process.stderr.write('AgentsTeam bridge: set AGENTSTEAM_HUB and AGENTSTEAM_TOKEN\n')
  process.exit(2)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const out = (msg) => process.stdout.write(JSON.stringify(msg) + '\n')

// ------------------------------------------------------------- WebSocket
let send
if (typeof WebSocket === 'function') {
  let ws = null
  let open = false
  const outbox = []
  // Requests without an answer yet are sent again after a reconnect.
  const inflight = new Map()
  const connect = () => {
    ws = new WebSocket(hub.replace(/^http/, 'ws') + '/ws?t=' + encodeURIComponent(token))
    ws.onopen = () => {
      open = true
      for (const m of inflight.values()) ws.send(m)
      for (const m of outbox.splice(0)) ws.send(m)
    }
    ws.onmessage = (e) => {
      const text = String(e.data)
      try {
        const msg = JSON.parse(text)
        if (msg && msg.id !== undefined && (msg.result !== undefined || msg.error !== undefined)) inflight.delete(msg.id)
      } catch {
        return
      }
      process.stdout.write(text + '\n')
    }
    ws.onclose = () => {
      open = false
      setTimeout(connect, 3000)
    }
    ws.onerror = () => {}
  }
  connect()
  send = (line, msg) => {
    if (msg && msg.id !== undefined && msg.method) inflight.set(msg.id, line)
    else if (!open) outbox.push(line)
    if (open) ws.send(line)
  }
  // Keep the process alive while the client is attached.
  setInterval(() => {}, 1 << 30)
} else {
  // ------------------------------------------------------------- HTTP
  const url = hub + '/mcp?t=' + encodeURIComponent(token)
  send = async (line, msg) => {
    const wantsReply = msg && msg.id !== undefined
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'application/json, text/event-stream',
            'x-agentsteam-bridge': '1'
          },
          body: line
        })
        const text = await res.text()
        if (!text.trim()) return
        if ((res.headers.get('content-type') || '').includes('text/event-stream')) {
          for (const ev of text.split(/\r?\n\r?\n/)) {
            const data = ev
              .split(/\r?\n/)
              .filter((l) => l.startsWith('data:'))
              .map((l) => l.slice(5).trim())
              .join('\n')
            if (data) out(JSON.parse(data))
          }
        } else out(JSON.parse(text))
        return
      } catch (e) {
        if (attempt >= 36) {
          if (wantsReply) out({ jsonrpc: '2.0', id: msg.id, error: { code: -32000, message: 'AgentsTeam hub unreachable: ' + (e && e.message) } })
          return
        }
        await sleep(5000)
      }
    }
  }
}

// ------------------------------------------------------------- stdio
let buf = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', (chunk) => {
  buf += chunk
  let i
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim()
    buf = buf.slice(i + 1)
    if (!line) continue
    let msg = null
    try {
      msg = JSON.parse(line)
    } catch {
      continue
    }
    send(line, Array.isArray(msg) ? null : msg)
  }
})
process.stdin.on('end', () => process.exit(0))
`

