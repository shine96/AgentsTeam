/**
 * The AgentsTeam bridge, served by the hub at /bridge.mjs. It is a tiny
 * dependency-free Node script (Node 18+) that an MCP client starts as a stdio
 * server: it relays JSON-RPC messages to the hub's MCP endpoint over HTTP.
 * All tools and behavior live in the hub, so the bridge never has to change
 * when AgentsTeam is updated, and it keeps retrying while the hub restarts.
 */
export const BRIDGE_SOURCE = `#!/usr/bin/env node
// AgentsTeam bridge: stdio MCP server that relays to an AgentsTeam hub.
// Usage: node agentsteam-bridge.mjs <hub url> <agent token>
//   (or set AGENTSTEAM_HUB and AGENTSTEAM_TOKEN)
const hub = (process.argv[2] || process.env.AGENTSTEAM_HUB || '').replace(/\\/+$/, '')
const token = process.argv[3] || process.env.AGENTSTEAM_TOKEN || ''
if (!hub || !token) {
  process.stderr.write('usage: node agentsteam-bridge.mjs <hub url> <agent token>\\n')
  process.exit(2)
}
const url = hub + '/mcp?t=' + encodeURIComponent(token)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const out = (msg) => process.stdout.write(JSON.stringify(msg) + '\\n')
let pending = 0
let ended = false

async function relay(line) {
  let msg
  try {
    msg = JSON.parse(line)
  } catch {
    return
  }
  const wantsReply = !Array.isArray(msg) && msg.id !== undefined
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
        for (const ev of text.split(/\\r?\\n\\r?\\n/)) {
          const data = ev
            .split(/\\r?\\n/)
            .filter((l) => l.startsWith('data:'))
            .map((l) => l.slice(5).trim())
            .join('\\n')
          if (data) out(JSON.parse(data))
        }
      } else out(JSON.parse(text))
      return
    } catch (e) {
      // Hub restarting or unreachable: keep trying for a few minutes.
      if (attempt >= 36) {
        if (wantsReply) {
          out({ jsonrpc: '2.0', id: msg.id, error: { code: -32000, message: 'AgentsTeam hub unreachable: ' + (e && e.message) } })
        }
        return
      }
      await sleep(5000)
    }
  }
}

let buf = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', (chunk) => {
  buf += chunk
  let i
  while ((i = buf.indexOf('\\n')) >= 0) {
    const line = buf.slice(0, i).trim()
    buf = buf.slice(i + 1)
    if (!line) continue
    pending++
    relay(line).finally(() => {
      pending--
      if (ended && !pending) process.exit(0)
    })
  }
})
process.stdin.on('end', () => {
  ended = true
  if (!pending) process.exit(0)
})
`
