#!/usr/bin/env node
// AgentsTeam ACP client. Run "node <this file> help" for the commands.
//
// Speaks the Agent Client Protocol (https://agentclientprotocol.com) with the
// AgentsTeam hub over socket.io: every JSON-RPC message is one "acp" event on
// the /acp namespace. The hub is the ACP client and this agent the ACP agent:
// work arrives as session/prompt, progress goes back as session/update, and
// the answer ends the prompt turn. Team commands are _agentsteam/* extension
// methods. The hub address and this agent's token are filled in by the hub.
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import { io } from 'socket.io-client'

const HUB = '__AGENTSTEAM_HUB__'
const TOKEN = '__AGENTSTEAM_TOKEN__'
const V = Number('__AGENTSTEAM_V__')
const NAME = '__AGENTSTEAM_NAME__'
const ACP_VERSION = 1

const USAGE = [
  'wait [SECONDS]               next item (prints NONE if nothing arrived)',
  'reply ITEM [FILE | TEXT]     answer an item (text from a file, the arguments or stdin)',
  'progress ITEM TEXT           short progress note',
  'fail ITEM REASON             you cannot do it',
  'agents                       list teammates (master)',
  'assign AGENT_ID [FILE | TEXT] [--parent ITEM]   delegate a task (master)',
  'task ID                      status of an item or task',
  'skill [NAME [FILE]]          list skills, read one, or read a file of one',
  'tools                        shared MCP tools and their arguments',
  'tool NAME [JSON_FILE | JSON] call a shared tool'
].join('\n')

function readText(args) {
  if (args.length === 1 && fs.existsSync(args[0]) && fs.statSync(args[0]).isFile()) return fs.readFileSync(args[0], 'utf8')
  if (args.length) return args.join(' ')
  if (!process.stdin.isTTY) return fs.readFileSync(0, 'utf8')
  return ''
}

class HubDown extends Error {}

/**
 * Connect to the hub. socket.io reconnects on its own, so while AgentsTeam is
 * closed or restarting this just keeps trying until `until`.
 */
function connect(mode, until, extra = {}) {
  const socket = io(HUB + '/acp', {
    auth: { token: TOKEN, v: V, mode, ...extra },
    transports: ['websocket'],
    reconnectionDelay: 1000,
    reconnectionDelayMax: 3000
  })
  const events = new EventEmitter()
  let pending = 0
  const calls = new Map()
  let initialized = false
  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.close()
      reject(new HubDown('AgentsTeam is not reachable at ' + HUB + ' (is the app running?)'))
    }, Math.max(until - Date.now(), 0))
    socket.on('connect_error', (e) => {
      // A refused token will not get better by retrying.
      if (e && e.message && /token/i.test(e.message)) {
        clearTimeout(timer)
        socket.close()
        reject(new Error(e.message))
      }
    })
    socket.on('acp-ready', () => {
      clearTimeout(timer)
      resolve()
    })
  })
  // Requests from the hub (the ACP client).
  const handlers = {
    initialize: () => {
      initialized = true
      return {
        protocolVersion: ACP_VERSION,
        agentCapabilities: { loadSession: false, promptCapabilities: { image: false, audio: false, embeddedContext: false } },
        agentInfo: { name: NAME, title: NAME + ' (AgentsTeam)', version: String(V) },
        authMethods: []
      }
    },
    // One session per item: the hub names it after the item.
    'session/new': (p) => ({ sessionId: (p && p._meta && p._meta.agentsteam && p._meta.agentsteam.item) || 'session' })
  }
  socket.on('acp', (msg, ack) => {
    if (typeof ack === 'function') ack()
    if (!msg || typeof msg !== 'object') return
    if (msg.method && msg.id !== undefined && msg.id !== null) {
      const h = handlers[msg.method]
      if (h) {
        try {
          socket.emit('acp', { jsonrpc: '2.0', id: msg.id, result: h(msg.params) })
        } catch (e) {
          socket.emit('acp', { jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: String(e && e.message) } })
        }
        return
      }
      events.emit('request', msg)
      return
    }
    if (msg.method) {
      events.emit('notification', msg)
      return
    }
    const c = calls.get(msg.id)
    if (!c) return
    calls.delete(msg.id)
    if (msg.error) c.reject(Object.assign(new Error(msg.error.message), { rpc: true }))
    else c.resolve(msg.result)
  })
  socket.on('acp-idle', () => events.emit('idle'))
  return {
    socket,
    events,
    ready,
    get initialized() {
      return initialized
    },
    /** A JSON-RPC request to the hub; resolves with its result. */
    request(method, params) {
      const id = 'c' + ++pending
      return new Promise((resolve, reject) => {
        calls.set(id, { resolve, reject })
        socket.emit('acp', { jsonrpc: '2.0', id, method, params })
      })
    },
    /** A notification or response; resolves once the hub has it. */
    send(msg) {
      return new Promise((resolve) => socket.emit('acp', { jsonrpc: '2.0', ...msg }, resolve))
    },
    close() {
      socket.close()
    }
  }
}

/** Run one command over a fresh connection, retrying while the hub is down. */
async function withHub(fn, minutes = 10) {
  const c = connect('call', Date.now() + minutes * 60000)
  try {
    await c.ready
    return await fn(c)
  } finally {
    c.close()
  }
}

const text = (t) => ({ type: 'text', text: t })

async function wait(sec) {
  const c = connect('listen', Date.now() + sec * 1000, { timeout: sec })
  try {
    // Listen before the handshake ends: the hub may send a prompt right away.
    const got = new Promise((resolve) => {
      c.events.on('request', (msg) => {
        if (msg.method === 'session/prompt') resolve((msg.params.prompt || []).map((b) => b.text || '').join('\n'))
      })
      c.events.on('notification', (msg) => {
        if (msg.method !== 'session/cancel') return
        resolve('CANCELLED: item ' + msg.params.sessionId + ' was cancelled. Stop working on it (no reply needed).\nThen: node ' + process.argv[1] + ' wait')
      })
      // The hub ends the wait with nothing to deliver.
      c.events.on('idle', () => resolve('NONE'))
    })
    // While AgentsTeam is closed, waiting just finds nothing.
    const up = await c.ready.then(
      () => true,
      (e) => {
        if (e instanceof HubDown) return false
        throw e
      }
    )
    if (!up) return 'NONE'
    return await Promise.race([got, new Promise((r) => setTimeout(() => r('NONE'), sec * 1000 + 5000))])
  } finally {
    c.close()
  }
}

/** Answer an item: stream the text as session/update, then end the prompt turn. */
async function answer(c, item, kind, body) {
  const sessionId = item
  if (kind === 'progress') {
    await c.send({ method: 'session/update', params: { sessionId, update: { sessionUpdate: 'agent_thought_chunk', content: text(body) } } })
    return 'OK WORKING'
  }
  if (kind === 'fail') {
    await c.send({ id: 'prompt:' + item, error: { code: -32000, message: body || 'failed' } })
  } else {
    await c.send({ method: 'session/update', params: { sessionId, update: { sessionUpdate: 'agent_message_chunk', content: text(body) } } })
    await c.send({ id: 'prompt:' + item, result: { stopReason: 'end_turn' } })
  }
  const r = await c.request('_agentsteam/task', { id: item })
  if (r.error) throw new Error(r.error)
  return 'OK ' + (kind === 'fail' ? 'FAILED' : r.status.toUpperCase())
}

async function main() {
  const [cmd, ...a] = process.argv.slice(2)
  switch (cmd) {
    case 'wait':
      return wait(Math.min(Math.max(Number(a[0]) || 50, 1), 600))
    case 'reply':
    case 'progress':
    case 'fail': {
      if (!a[0]) throw new Error('usage: ' + cmd + ' ITEM TEXT')
      const body = readText(a.slice(1))
      return withHub((c) => answer(c, a[0], cmd, body))
    }
    case 'assign': {
      const i = a.indexOf('--parent')
      const parent = i >= 0 ? a[i + 1] : ''
      const rest = i >= 0 ? a.slice(0, i).concat(a.slice(i + 2)) : a
      if (!rest[0]) throw new Error('usage: assign AGENT_ID FILE [--parent ITEM]')
      const task = readText(rest.slice(1))
      return withHub(async (c) => 'TASK: ' + (await c.request('_agentsteam/assign', { to: rest[0], task, parent })).task)
    }
    case 'agents':
      return withHub(async (c) => (await c.request('_agentsteam/agents', {})).text)
    case 'tools':
      return withHub(async (c) => (await c.request('_agentsteam/tools', {})).text)
    case 'skill':
      return withHub(async (c) => (await c.request('_agentsteam/skill', { name: a[0] || '', file: a.slice(1).join('/') })).text)
    case 'tool': {
      if (!a[0]) throw new Error('usage: tool NAME [JSON_FILE]')
      let args = {}
      const raw = readText(a.slice(1)).trim()
      if (raw) args = JSON.parse(raw)
      return withHub(async (c) => (await c.request('_agentsteam/tool', { name: a[0], arguments: args })).text)
    }
    case 'task':
      return withHub(async (c) => {
        const r = await c.request('_agentsteam/task', { id: a[0] || '' })
        return 'OK ' + r.status.toUpperCase() + (r.result ? '\n' + r.result : '')
      })
    default:
      return USAGE
  }
}

main().then(
  (out) => {
    process.stdout.write(String(out).replace(/\n?$/, '\n'))
    process.exit(0)
  },
  (e) => {
    process.stderr.write('ERROR: ' + (e && e.message ? e.message : e) + '\n')
    process.exit(1)
  }
)
