import type { IncomingMessage, ServerResponse } from 'node:http'
import { randomUUID, timingSafeEqual } from 'node:crypto'
import type { Item } from '@shared/types'
import { partsText, stateName, textParts, type A2aState, type A2aVersion } from './a2a'
import type { Team } from './team'

/**
 * The team as an A2A agent. The hub serves its Agent Card at
 * /.well-known/agent-card.json and takes JSON-RPC at /a2a (Bearer key).
 * Each A2A message becomes a message to the master (or to the agent named in
 * `message.metadata.agent`); the A2A task id is that item's id.
 * Protocol 1.0 and 0.3 are both accepted.
 */

type Json = Record<string, unknown>
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {})
const str = (v: unknown): string => (typeof v === 'string' ? v : '')

/** Longest a blocking send waits before returning the task as it is. */
const BLOCK_MS = 10 * 60_000

class RpcError extends Error {
  constructor(
    public code: number,
    message: string
  ) {
    super(message)
  }
}

const isV1 = (v: string): boolean => /^1\./.test(v)

export class A2aServer {
  constructor(
    private team: Team,
    private appVersion: () => string
  ) {}

  /** Version the client asked for: header or query, else (per spec) 0.3. */
  version(req: IncomingMessage, url: URL, method = ''): A2aVersion {
    const h = String(req.headers['a2a-version'] ?? url.searchParams.get('A2A-Version') ?? '')
    if (h) return isV1(h) ? '1.0' : '0.3'
    return method && !method.includes('/') ? '1.0' : '0.3'
  }

  card(req: IncomingMessage, url: URL): Json {
    const base = `http://${req.headers.host ?? '127.0.0.1'}`
    const endpoint = `${base}/a2a`
    const v1 = this.version(req, url) === '1.0'
    const master = this.team.settings.masterId ? this.team.agent(this.team.settings.masterId) : undefined
    const skills = [
      {
        id: 'team',
        name: 'Team',
        description: master
          ? `Send any request: the master agent "${master.name}" splits it into subtasks for the team and answers with the result.`
          : 'Send a request to the team. (No master agent is set yet: name an agent in message.metadata.agent.)',
        tags: ['team', 'multi-agent'],
        examples: ['Build a landing page for our product and review it.']
      },
      ...this.team.agents.map((a) => ({
        id: a.id,
        name: a.name,
        description: `${a.description || 'Team member.'} (Address it directly with message.metadata.agent = "${a.name}".)`,
        tags: ['agent']
      }))
    ]
    const common: Json = {
      name: 'AgentsTeam',
      description:
        'A team of AI agents coordinated by AgentsTeam. Messages go to the master agent, which delegates to teammates and replies with the combined result.',
      supportedInterfaces: [{ url: endpoint, protocolBinding: 'JSONRPC', protocolVersion: '1.0' }],
      version: this.appVersion(),
      capabilities: { streaming: true, pushNotifications: false },
      defaultInputModes: ['text/plain'],
      defaultOutputModes: ['text/plain', 'text/markdown'],
      skills,
      documentationUrl: 'https://github.com/shine96/AgentsTeam'
    }
    if (v1) {
      return {
        ...common,
        securitySchemes: { bearer: { httpAuthSecurityScheme: { scheme: 'Bearer' } } },
        securityRequirements: [{ schemes: { bearer: { list: [] } } }]
      }
    }
    return {
      ...common,
      protocolVersion: '0.3.0',
      url: endpoint,
      preferredTransport: 'JSONRPC',
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } },
      security: [{ bearer: [] }]
    }
  }

  private authorized(req: IncomingMessage): boolean {
    const key = this.team.settings.a2aKey
    const got = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '')
    if (!key || !got) return false
    const a = Buffer.from(got)
    const b = Buffer.from(key)
    return a.length === b.length && timingSafeEqual(a, b)
  }

  async handle(req: IncomingMessage, res: ServerResponse, url: URL, raw: string): Promise<void> {
    let id: unknown = null
    let v: A2aVersion = this.version(req, url)
    try {
      let msg: Json
      try {
        msg = obj(JSON.parse(raw))
      } catch {
        throw new RpcError(-32700, 'parse error')
      }
      id = msg.id ?? null
      const method = str(msg.method)
      v = this.version(req, url, method)
      if (!this.authorized(req)) {
        reply(res, 401, { jsonrpc: '2.0', id, error: { code: -32600, message: 'missing or invalid A2A key (Authorization: Bearer <key>)' } })
        return
      }
      const params = obj(msg.params)
      switch (method) {
        case 'SendMessage':
        case 'message/send': {
          const it = this.create(params)
          const cfg = obj(params.configuration)
          const block = v === '1.0' ? cfg.returnImmediately !== true : cfg.blocking === true
          if (block) await this.settled(it, req)
          const task = this.task(it, v)
          reply(res, 200, { jsonrpc: '2.0', id, result: v === '1.0' ? { task } : task })
          return
        }
        case 'SendStreamingMessage':
        case 'message/stream':
          return this.stream(this.create(params), id, v, req, res)
        case 'GetTask':
        case 'tasks/get':
          reply(res, 200, { jsonrpc: '2.0', id, result: this.task(this.find(params), v) })
          return
        case 'CancelTask':
        case 'tasks/cancel': {
          const it = this.find(params)
          if (it.status !== 'queued' && it.status !== 'delivered') throw new RpcError(-32002, 'task cannot be canceled')
          this.team.cancel(it.id)
          reply(res, 200, { jsonrpc: '2.0', id, result: this.task(it, v) })
          return
        }
        case 'ListTasks': {
          const ctx = str(params.contextId)
          const tasks = this.team.items
            .filter((i) => i.a2a && (!ctx || i.a2a.contextId === ctx))
            .slice(-Math.min(Number(params.pageSize) || 50, 100))
            .reverse()
            .map((i) => this.task(i, v))
          reply(res, 200, { jsonrpc: '2.0', id, result: { tasks, nextPageToken: '', pageSize: tasks.length, totalSize: tasks.length } })
          return
        }
        default:
          if (/push|resubscribe|subscribe|extended/i.test(method)) throw new RpcError(-32004, `${method} is not supported`)
          throw new RpcError(-32601, `method not found: ${method}`)
      }
    } catch (e) {
      const code = e instanceof RpcError ? e.code : -32603
      reply(res, 200, { jsonrpc: '2.0', id, error: { code, message: e instanceof Error ? e.message : String(e) } })
    }
  }

  /** Turn an incoming A2A message into an item for the right agent. */
  private create(params: Json): Item {
    const m = obj(params.message)
    const text = partsText(m.parts).trim()
    if (!text) throw new RpcError(-32602, 'message has no text')
    const wanted = str(obj(m.metadata).agent) || str(obj(params.metadata).agent)
    const target = wanted ? this.team.agent(wanted) : this.team.settings.masterId ? this.team.agent(this.team.settings.masterId) : undefined
    if (!target) {
      throw new RpcError(-32602, wanted ? `agent not found: ${wanted}` : 'no master agent is set: name an agent in message.metadata.agent')
    }
    return this.team.sendA2aMessage(target.id, text, str(m.contextId) || randomUUID())
  }

  private find(params: Json): Item {
    const it = this.team.item(str(params.id) || str(params.taskId))
    if (!it?.a2a) throw new RpcError(-32001, 'task not found')
    return it
  }

  /** Resolve once the item is finished (or the wait or the client gives up). */
  private settled(it: Item, req: IncomingMessage): Promise<void> {
    return new Promise((resolve) => {
      const done = (): void => {
        clearTimeout(timer)
        this.team.off('change', check)
        req.off('close', done)
        resolve()
      }
      const check = (): void => {
        if (it.status !== 'queued' && it.status !== 'delivered') done()
      }
      const timer = setTimeout(done, BLOCK_MS)
      this.team.on('change', check)
      req.on('close', done)
      check()
    })
  }

  private state(it: Item): A2aState {
    switch (it.status) {
      case 'queued':
        return 'submitted'
      case 'delivered':
        return 'working'
      case 'done':
        return 'completed'
      case 'failed':
        return 'failed'
      default:
        return 'canceled'
    }
  }

  private status(it: Item, v: A2aVersion): Json {
    const st = this.state(it)
    const note =
      st === 'working' ? it.progress.at(-1)?.text : st === 'failed' || st === 'canceled' ? it.reply : undefined
    const s: Json = { state: stateName(st, v), timestamp: new Date(it.updatedAt).toISOString() }
    if (note) s.message = agentMessage(note, it, v)
    return s
  }

  private artifact(it: Item, v: A2aVersion): Json {
    return { artifactId: `${it.id}-reply`, name: 'reply', parts: textParts(it.reply ?? '', v) }
  }

  task(it: Item, v: A2aVersion): Json {
    const t: Json = {
      id: it.id,
      contextId: it.a2a?.contextId ?? it.parentId ?? it.id,
      status: this.status(it, v),
      artifacts: it.status === 'done' && it.reply ? [this.artifact(it, v)] : []
    }
    if (v === '0.3') t.kind = 'task'
    return t
  }

  /** Server-sent events: the task, its status changes, then the answer. */
  private stream(it: Item, id: unknown, v: A2aVersion, req: IncomingMessage, res: ServerResponse): void {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' })
    const emit = (result: Json): void => {
      res.write(`data: ${JSON.stringify({ jsonrpc: '2.0', id, result })}\n\n`)
    }
    const ctx = it.a2a?.contextId ?? it.id
    emit(v === '1.0' ? { task: this.task(it, v) } : this.task(it, v))
    let last = `${it.status}:${it.progress.length}`
    const finish = (): void => {
      this.team.off('change', check)
      clearInterval(beat)
      res.end()
    }
    const check = (): void => {
      const now = `${it.status}:${it.progress.length}`
      if (now === last) return
      last = now
      const final = it.status !== 'queued' && it.status !== 'delivered'
      if (final && it.status === 'done' && it.reply) {
        const art = { taskId: it.id, contextId: ctx, artifact: this.artifact(it, v), append: false, lastChunk: true }
        emit(v === '1.0' ? { artifactUpdate: art } : { kind: 'artifact-update', ...art })
      }
      const upd: Json = { taskId: it.id, contextId: ctx, status: this.status(it, v) }
      emit(v === '1.0' ? { statusUpdate: upd } : { kind: 'status-update', ...upd, final })
      if (final) finish()
    }
    // Comments keep proxies from closing a quiet stream.
    const beat = setInterval(() => res.write(': keep-alive\n\n'), 20_000)
    this.team.on('change', check)
    req.on('close', () => {
      this.team.off('change', check)
      clearInterval(beat)
    })
  }
}

export function agentMessage(text: string, it: Item | null, v: A2aVersion, metadata?: Json): Json {
  const m: Json = {
    messageId: randomUUID(),
    role: v === '1.0' ? 'ROLE_AGENT' : 'agent',
    parts: textParts(text, v)
  }
  if (it) {
    m.taskId = it.id
    m.contextId = it.a2a?.contextId ?? it.parentId ?? it.id
  }
  if (metadata) m.metadata = metadata
  if (v === '0.3') m.kind = 'message'
  return m
}

function reply(res: ServerResponse, status: number, body: Json): void {
  if (res.headersSent || res.destroyed) return
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(body))
}
