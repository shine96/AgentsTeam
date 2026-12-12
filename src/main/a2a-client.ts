import type { Agent } from '@shared/types'
import { PROTOCOL_VERSION } from '@shared/types'

/**
 * An agent's A2A client, served at /a2a/client.mjs?t=<token> with the hub URL
 * and token built in. Node.js 18+, no dependencies. Each command is one A2A
 * 1.0 JSON-RPC call (SendMessage / GetTask) to the agent's endpoint on the
 * hub, /a2a/agent; `wait` is held open until an item arrives (≤50 s).
 */
export function a2aClientSource(agent: Agent, hubUrl: string): string {
  return SOURCE.replace('__HUB__', JSON.stringify(hubUrl))
    .replace('__TOKEN__', JSON.stringify(agent.token))
    .replace('__V__', String(PROTOCOL_VERSION))
}

/** File the join prompt saves the client as. */
export const a2aClientFile = (agent: Agent): string => `agentsteam-${agent.id}.mjs`

// Plain JavaScript; no backticks or ${} inside.
const SOURCE = String.raw`#!/usr/bin/env node
// AgentsTeam A2A client. Run "node <this file> help" for the commands.
import fs from 'node:fs'
import { randomUUID } from 'node:crypto'

const HUB = __HUB__
const TOKEN = __TOKEN__
const V = __V__
const ENDPOINT = HUB + '/a2a/agent?v=' + V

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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// The hub is down while AgentsTeam is closed or restarting. Keep trying
// (quietly) until "until" instead of failing, so the agent's loop survives.
async function call(method, params, timeoutMs, until = Date.now() + 10 * 60000) {
  for (;;) {
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'A2A-Version': '1.0', authorization: 'Bearer ' + TOKEN },
        body: JSON.stringify({ jsonrpc: '2.0', id: randomUUID(), method, params }),
        signal: AbortSignal.timeout(timeoutMs)
      })
      if (res.status === 401) throw Object.assign(new Error('the hub does not know this token (agent removed?)'), { rpc: true })
      const body = await res.json()
      if (body.error) throw Object.assign(new Error(body.error.message), { rpc: true })
      return body.result
    } catch (e) {
      if (e.rpc) throw e
      if (Date.now() >= until) throw Object.assign(new Error('AgentsTeam is not reachable at ' + HUB + ' (is the app running?)'), { down: true })
      await sleep(3000)
    }
  }
}

function send(text, metadata, taskId, timeoutMs = 120000, until) {
  const message = { messageId: randomUUID(), role: 'ROLE_USER', parts: [{ text: text || '' }], metadata }
  if (taskId) message.taskId = taskId
  return call('SendMessage', { message }, timeoutMs, until)
}

function show(result) {
  if (result.message) return result.message.parts.map((p) => p.text || '').join('')
  const t = result.task
  const state = String(t.status.state).replace('TASK_STATE_', '')
  return state === 'SUBMITTED' ? 'TASK: ' + t.id : 'OK ' + state + (t.artifacts && t.artifacts[0] ? '\n' + t.artifacts[0].parts.map((p) => p.text || '').join('') : '')
}

async function main() {
  const [cmd, ...a] = process.argv.slice(2)
  switch (cmd) {
    case 'wait': {
      const sec = Number(a[0]) || 50
      // While AgentsTeam is closed, waiting just finds nothing: NONE.
      try {
        return show(await send('', { op: 'wait', timeout: sec }, '', (sec + 30) * 1000, Date.now() + sec * 1000))
      } catch (e) {
        if (e.down) return 'NONE'
        throw e
      }
    }
    case 'reply':
    case 'progress':
    case 'fail':
      if (!a[0]) throw new Error('usage: ' + cmd + ' ITEM TEXT')
      return show(await send(readText(a.slice(1)), { op: cmd }, a[0]))
    case 'assign': {
      const i = a.indexOf('--parent')
      const parent = i >= 0 ? a[i + 1] : ''
      const rest = i >= 0 ? a.slice(0, i).concat(a.slice(i + 2)) : a
      if (!rest[0]) throw new Error('usage: assign AGENT_ID FILE [--parent ITEM]')
      return show(await send(readText(rest.slice(1)), { op: 'assign', to: rest[0], parent }))
    }
    case 'agents':
    case 'tools':
      return show(await send('', { op: cmd }))
    case 'skill':
      return show(await send('', { op: 'skill', name: a[0] || '', file: a.slice(1).join('/') }))
    case 'tool':
      if (!a[0]) throw new Error('usage: tool NAME [JSON_FILE]')
      return show(await send(readText(a.slice(1)) || '{}', { op: 'tool', name: a[0] }))
    case 'task':
      return show({ task: await call('GetTask', { id: a[0] }, 30000) })
    default:
      return USAGE
  }
}

main().then(
  (out) => process.stdout.write(String(out).replace(/\n?$/, '\n')),
  (e) => {
    process.stderr.write('ERROR: ' + (e && e.message ? e.message : e) + '\n')
    process.exit(1)
  }
)
`
