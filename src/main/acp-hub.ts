import type { Server as HttpServer } from 'node:http'
import { Server, type Socket } from 'socket.io'
import type { Agent, Item } from '@shared/types'
import type { McpGateway } from './mcp-gateway'
import { formatItem, rosterText, skillCatalog, toolCatalog } from './prompts'
import type { SkillLibrary } from './skills'
import { TeamError, type Team } from './team'

/** ACP protocol version spoken with agents (Agent Client Protocol). */
export const ACP_VERSION = 1
const MAX_WAIT_SEC = 600
const ACK_TIMEOUT_MS = 15_000
const MAX_MESSAGE = 5 * 1024 * 1024

type Rpc = {
  jsonrpc?: '2.0'
  id?: string | number | null
  method?: string
  params?: Record<string, unknown>
  result?: Record<string, unknown>
  error?: { code?: number; message?: string }
}

/**
 * Agents join over the Agent Client Protocol (ACP), carried by socket.io:
 * namespace /acp, every JSON-RPC message one "acp" event.
 *
 * AgentsTeam is the ACP client and each agent an ACP agent. A connection
 * authenticates with { token, v, mode }:
 *  - mode "listen": the agent waits for work. The hub sends initialize, and
 *    for the next item session/new (named after the item) and session/prompt.
 *    socket.io acknowledgements confirm the agent has it; otherwise the item
 *    is put back. An open listen connection is the agent's presence.
 *  - mode "call": a command (answer, progress, team request).
 * The agent answers an item with session/update notifications
 * (agent_message_chunk: the answer, agent_thought_chunk / plan: progress) and
 * then the response to session/prompt (id "prompt:<item>"): stopReason
 * end_turn finishes it, an error or stopReason refusal fails it. Team
 * operations are extension methods: _agentsteam/agents, assign, task, skill,
 * tools, tool. A cancelled item is sent as session/cancel.
 */
export class AcpHub {
  private io: Server | null = null
  /** Answer text streamed so far, per item. */
  private chunks = new Map<string, string>()
  /** Why the hub refused an agent's answer, reported by the next task query. */
  private turnErrors = new Map<string, string>()
  /** Listen connections per agent, for session/cancel. */
  private listeners = new Map<string, Set<Socket>>()

  constructor(
    private team: Team,
    private skills: SkillLibrary,
    private gateway: McpGateway,
    private appVersion: () => string
  ) {
    team.on('cancel', (itemId: string) => {
      const it = team.item(itemId)
      if (!it) return
      for (const s of this.listeners.get(it.to) ?? []) {
        s.emit('acp', { jsonrpc: '2.0', method: 'session/cancel', params: { sessionId: it.id } })
      }
    })
  }

  attach(server: HttpServer): void {
    const io = new Server(server, {
      maxHttpBufferSize: MAX_MESSAGE,
      // Agents run the bundled client; browsers have no business here.
      cors: { origin: false },
      pingInterval: 20_000,
      pingTimeout: 20_000
    })
    const nsp = io.of('/acp')
    nsp.use((socket, next) => {
      const auth = (socket.handshake.auth ?? {}) as Record<string, unknown>
      const agent = this.team.agentByToken(typeof auth.token === 'string' ? auth.token : '')
      if (!agent) return next(new Error('invalid token (the agent may have been removed)'))
      socket.data.agentId = agent.id
      next()
    })
    nsp.on('connection', (socket) => this.connection(socket))
    this.io = io
  }

  close(): void {
    void this.io?.close()
    this.io = null
    this.listeners.clear()
  }

  private agent(socket: Socket): Agent {
    const a = this.team.agent(socket.data.agentId as string)
    if (!a) {
      socket.disconnect(true)
      throw new TeamError('invalid token (the agent may have been removed)', 401)
    }
    return a
  }

  private connection(socket: Socket): void {
    const team = this.team
    const auth = (socket.handshake.auth ?? {}) as Record<string, unknown>
    const agent = this.agent(socket)
    const listen = auth.mode === 'listen'
    team.touch(agent)
    team.noteClient(agent, 'acp', Number(auth.v) || 0)

    // Requests the hub sends, by id.
    let seq = 0
    const pending = new Map<string, (m: Rpc) => void>()
    const request = (method: string, params: Record<string, unknown>, id = `h${++seq}`): Promise<Rpc> =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id)
          reject(new Error(`${method}: no answer`))
        }, ACK_TIMEOUT_MS)
        pending.set(id, (m) => {
          clearTimeout(timer)
          resolve(m)
        })
        socket.emit('acp', { jsonrpc: '2.0', id, method, params })
      })

    socket.on('acp', (msg: Rpc, ack?: () => void) => {
      if (typeof ack === 'function') ack()
      void this.message(socket, msg, pending).catch(() => {})
    })

    const ac = new AbortController()
    if (listen) {
      team.connOpened(agent)
      const set = this.listeners.get(agent.id) ?? new Set()
      set.add(socket)
      this.listeners.set(agent.id, set)
    }
    socket.on('disconnect', () => {
      ac.abort()
      for (const [, r] of pending) r({ error: { message: 'disconnected' } })
      pending.clear()
      if (listen) {
        this.listeners.get(agent.id)?.delete(socket)
        team.connClosed(agent)
      }
      team.touch(agent)
    })

    void (async () => {
      // ACP handshake: the client (AgentsTeam) initializes the agent.
      const init = await request('initialize', {
        protocolVersion: ACP_VERSION,
        clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
        clientInfo: { name: 'agentsteam', title: 'AgentsTeam', version: this.appVersion() }
      }).catch(() => null)
      if (!init || init.error || socket.disconnected) return void socket.disconnect(true)
      socket.emit('acp-ready')
      if (!listen) return
      const sec = Math.min(Math.max(Number(auth.timeout) || 50, 1), MAX_WAIT_SEC)
      const it = await team.wait(agent.id, sec * 1000, ac.signal)
      if (!it) {
        if (socket.connected) socket.emit('acp-idle')
        return
      }
      try {
        await this.deliver(socket, it, request)
      } catch {
        // Not confirmed by the agent: back in the inbox for the next wait.
        team.requeue(it.id)
        socket.disconnect(true)
      }
    })()
  }

  /** session/new + session/prompt for one item, confirmed by the agent. */
  private async deliver(socket: Socket, it: Item, request: (m: string, p: Record<string, unknown>) => Promise<Rpc>): Promise<void> {
    const agent = this.agent(socket)
    const meta = { agentsteam: { item: it.id, type: it.type, from: it.from, parent: it.parentId ?? null } }
    const s = await request('session/new', { cwd: process.cwd(), mcpServers: [], _meta: meta })
    if (s.error || socket.disconnected) throw new Error('session/new failed')
    const text = formatItem(this.team, it, agent, this.skills.enabled(), this.gateway.tools())
    const prompt = { jsonrpc: '2.0', id: `prompt:${it.id}`, method: 'session/prompt', params: { sessionId: it.id, prompt: [{ type: 'text', text }], _meta: meta } }
    await socket.timeout(ACK_TIMEOUT_MS).emitWithAck('acp', prompt)
  }

  private async message(socket: Socket, msg: Rpc, pending: Map<string, (m: Rpc) => void>): Promise<void> {
    if (!msg || typeof msg !== 'object') return
    const team = this.team
    const agent = this.agent(socket)
    team.touch(agent)
    const id = msg.id === undefined || msg.id === null ? null : String(msg.id)

    // A response: to the hub's own requests, or the end of a prompt turn.
    if (!msg.method && id !== null) {
      if (id.startsWith('prompt:')) return this.endTurn(socket, agent, id.slice('prompt:'.length), msg)
      pending.get(id)?.(msg)
      pending.delete(id)
      return
    }
    if (!msg.method) return
    const params = msg.params ?? {}

    if (msg.method === 'session/update') {
      const itemId = String(params.sessionId ?? '')
      const u = (params.update ?? {}) as Record<string, unknown>
      const textOf = (c: unknown): string => {
        const b = c as { type?: string; text?: string } | undefined
        return b && typeof b.text === 'string' ? b.text : ''
      }
      try {
        switch (u.sessionUpdate) {
          case 'agent_message_chunk':
            this.ownOpen(agent, itemId)
            this.chunks.set(itemId, (this.chunks.get(itemId) ?? '') + textOf(u.content))
            break
          case 'agent_thought_chunk':
            team.progress(agent.id, itemId, textOf(u.content))
            break
          case 'plan': {
            const entries = (u.entries ?? []) as { content?: string; status?: string }[]
            team.progress(agent.id, itemId, entries.map((e) => `[${e.status ?? 'pending'}] ${e.content ?? ''}`).join('\n'))
            break
          }
          case 'tool_call':
            if (typeof u.title === 'string') team.progress(agent.id, itemId, u.title)
            break
        }
      } catch {
        /* notifications get no answer */
      }
      return
    }
    if (id === null) return

    const reply = (result: Record<string, unknown>): void => {
      socket.emit('acp', { jsonrpc: '2.0', id: msg.id, result })
    }
    try {
      const s = (k: string): string => (typeof params[k] === 'string' ? (params[k] as string) : '')
      switch (msg.method) {
        case '_agentsteam/agents':
          return reply({ text: rosterText(team, agent.id) })
        case '_agentsteam/assign':
          return reply({ task: team.assign(agent.id, s('to'), s('task'), s('parent') || undefined).id })
        case '_agentsteam/task': {
          const it = team.item(s('id'))
          if (!it || (it.to !== agent.id && it.from !== agent.id)) throw new TeamError('item not found', 404)
          const error = this.turnErrors.get(it.id) ?? null
          this.turnErrors.delete(it.id)
          return reply({ id: it.id, status: it.status, result: it.reply ?? null, error })
        }
        case '_agentsteam/skill':
          return reply({
            text: !s('name') ? skillCatalog(this.skills.enabled()) : s('file') ? this.skills.readFile(s('name'), s('file')) : this.skillText(s('name'))
          })
        case '_agentsteam/tools':
          return reply({ text: toolCatalog(this.gateway.tools(), true) })
        case '_agentsteam/tool': {
          const args = (params.arguments ?? {}) as Record<string, unknown>
          const r = await this.gateway.call(s('name'), args)
          if (r.isError) throw new TeamError(`TOOL ERROR: ${r.text}`, 422)
          return reply({ text: r.text })
        }
        default:
          socket.emit('acp', { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: `method not found: ${msg.method}` } })
      }
    } catch (e) {
      socket.emit('acp', { jsonrpc: '2.0', id: msg.id, error: { code: -32000, message: e instanceof Error ? e.message : String(e) } })
    }
  }

  /** The agent ended its prompt turn for an item: done or failed. */
  private endTurn(_socket: Socket, agent: Agent, itemId: string, msg: Rpc): void {
    const text = this.chunks.get(itemId) ?? ''
    this.chunks.delete(itemId)
    try {
      const stop = String(msg.result?.stopReason ?? '')
      if (msg.error) this.team.fail(agent.id, itemId, msg.error.message || 'failed')
      else if (stop === 'refusal' || stop === 'cancelled') this.team.fail(agent.id, itemId, text || stop)
      else this.team.reply(agent.id, itemId, text)
    } catch (e) {
      this.turnErrors.set(itemId, e instanceof Error ? e.message : String(e))
    }
  }

  private ownOpen(agent: Agent, itemId: string): void {
    const it = this.team.item(itemId)
    if (!it || it.to !== agent.id) throw new TeamError('item not found', 404)
  }

  private skillText(name: string): string {
    const sk = this.skills.enabled().find((x) => x.name === name)
    if (!sk) throw new TeamError(`skill not found or disabled: ${name}`, 404)
    const files = sk.files.length
      ? `\n\n---\nFiles in this skill (read one with the skill command: skill ${sk.name} <file>; local path: ${sk.dir}):\n${sk.files.map((f) => `- ${f}`).join('\n')}`
      : ''
    return this.skills.read(name) + files
  }
}
