import { createServer, type IncomingMessage, type Server as HttpServer, type ServerResponse } from 'node:http'
import { networkInterfaces } from 'node:os'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js'
import { CallToolRequestSchema, ListToolsRequestSchema, type JSONRPCMessage } from '@modelcontextprotocol/sdk/types.js'
import { WebSocketServer, type WebSocket } from 'ws'
import type { Agent, Item } from '@shared/types'
import { t } from './i18n'
import type { McpGateway } from './mcp-gateway'
import { partsText } from './a2a'
import { A2aServer, agentMessage } from './a2a-server'
import { a2aClientSource } from './a2a-client'
import { BRIDGE_SOURCE } from './bridge'
import { formatItem, rosterText, skillCatalog, toolCatalog } from './prompts'
import type { SkillLibrary } from './skills'
import { TeamError, type Team } from './team'

const MAX_BODY = 5 * 1024 * 1024
const MAX_WAIT_SEC = 55

/**
 * HTTP hub that external agents connect to.
 *  - REST (plain text, curl friendly): /api/wait, /api/reply, /api/progress,
 *    /api/fail, /api/agents, /api/assign
 *  - MCP (streamable HTTP, stateless): /mcp
 * Every request is authenticated with the agent's token (`?t=` or Bearer).
 */
export class Hub {
  private server: HttpServer | null = null
  private a2a: A2aServer
  error: string | null = null

  constructor(
    private team: Team,
    private skills: SkillLibrary,
    private gateway: McpGateway,
    appVersion: () => string = () => '0.0.0'
  ) {
    this.a2a = new A2aServer(team, appVersion)
  }

  get url(): string {
    const { port, lan } = this.team.settings
    return `http://${lan ? lanAddress() : '127.0.0.1'}:${port}`
  }

  async start(): Promise<void> {
    await this.stop()
    const { port, lan } = this.team.settings
    const server = createServer((req, res) => {
      this.handle(req, res).catch((e: unknown) => {
        const status = e instanceof TeamError ? e.status : 500
        send(res, status, `ERROR: ${e instanceof Error ? e.message : String(e)}`)
      })
    })
    // MCP over WebSocket (used by the bridge): GET /ws?t=<token>
    const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_BODY })
    server.on('upgrade', (req, socket, head) => {
      const url = new URL(req.url ?? '/', 'http://localhost')
      const agent = url.pathname === '/ws' ? this.team.agentByToken(url.searchParams.get('t') ?? '') : undefined
      if (!agent) {
        socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n')
        socket.destroy()
        return
      }
      wss.handleUpgrade(req, socket, head, (ws) => void this.mcpSocket(ws, agent))
    })
    // Long-polls must outlive Node's default request timeouts.
    server.requestTimeout = 0
    server.headersTimeout = 65_000
    server.keepAliveTimeout = 5_000
    await new Promise<void>((resolve) => {
      server.once('error', (e: NodeJS.ErrnoException) => {
        this.error =
          e.code === 'EADDRINUSE' ? t('err.portInUse', { port }) : e.message
        resolve()
      })
      server.listen(port, lan ? '0.0.0.0' : '127.0.0.1', () => {
        this.error = null
        this.server = server
        resolve()
      })
    })
  }

  async stop(): Promise<void> {
    const s = this.server
    this.server = null
    if (s) {
      s.closeAllConnections()
      await new Promise((r) => s.close(() => r(null)))
    }
  }

  private auth(req: IncomingMessage, url: URL): Agent {
    const bearer = req.headers.authorization?.replace(/^Bearer\s+/i, '') ?? ''
    const agent = this.team.agentByToken(url.searchParams.get('t') ?? bearer)
    if (!agent) throw new TeamError('invalid token (the agent may have been removed)', 401)
    this.team.touch(agent)
    // Which integration it uses: join prompts add v=<protocol> since v2.
    const via = req.headers['x-agentsteam-bridge']
      ? 'bridge'
      : url.pathname.startsWith('/mcp')
        ? 'mcp'
        : url.pathname.startsWith('/a2a/agent')
          ? 'a2a'
          : 'http'
    this.team.noteClient(agent, via, Number(url.searchParams.get('v')) || 0)
    return agent
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const path = url.pathname.replace(/\/+$/, '') || '/'
    const q = (k: string): string => url.searchParams.get(k) ?? ''

    if (path === '/') {
      send(res, 200, 'AgentsTeam hub is running. Paste the join prompt from the app into your agent.')
      return
    }
    if (path === '/bridge.mjs') {
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' })
      res.end(BRIDGE_SOURCE)
      return
    }
    // The team as an A2A agent: public Agent Card, JSON-RPC with the A2A key.
    if (path === '/.well-known/agent-card.json' || path === '/.well-known/agent.json') {
      if (!this.team.settings.a2aEnabled) throw new TeamError('A2A is turned off in AgentsTeam', 404)
      res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' })
      res.end(JSON.stringify(this.a2a.card(req, url), null, 2))
      return
    }
    // Agents join over A2A: their client script, and their own endpoint.
    if (path === '/a2a/client.mjs') {
      const agent = this.team.agentByToken(q('t'))
      if (!agent) throw new TeamError('invalid token (the agent may have been removed)', 401)
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' })
      res.end(a2aClientSource(agent, this.url))
      return
    }
    if (path === '/a2a/agent') {
      if (req.method !== 'POST') throw new TeamError('POST A2A JSON-RPC requests here', 405)
      await this.a2aAgent(this.auth(req, url), req, res, url, await body(req))
      return
    }
    if (path === '/a2a') {
      if (!this.team.settings.a2aEnabled) throw new TeamError('A2A is turned off in AgentsTeam', 404)
      if (req.method !== 'POST') throw new TeamError('POST JSON-RPC requests here', 405)
      await this.a2a.handle(req, res, url, await body(req))
      return
    }
    if (path === '/mcp') {
      await this.mcp(req, res, this.auth(req, url))
      return
    }

    const agent = this.auth(req, url)
    const team = this.team

    // Skills: /api/skills, /api/skills/<name>, /api/skills/<name>/<file path>
    if (req.method === 'GET' && (path === '/api/skills' || path.startsWith('/api/skills/'))) {
      const [name, ...rest] = path
        .slice('/api/skills'.length)
        .split('/')
        .filter(Boolean)
        .map(decodeURIComponent)
      if (!name) send(res, 200, skillCatalog(this.skills.enabled()))
      else if (!rest.length) send(res, 200, this.skillText(name))
      else {
        if (!this.skills.enabled().some((x) => x.name === name)) {
          throw new TeamError(`skill not found or disabled: ${name}`, 404)
        }
        send(res, 200, this.skills.readFile(name, rest.join('/')))
      }
      return
    }
    // MCP tools relayed by the gateway: GET /api/tools, POST /api/tools/<name>
    if (req.method === 'GET' && path === '/api/tools') {
      send(res, 200, toolCatalog(this.gateway.tools(), true))
      return
    }
    if (req.method === 'POST' && path.startsWith('/api/tools/')) {
      const name = decodeURIComponent(path.slice('/api/tools/'.length))
      const raw = await body(req)
      let args: Record<string, unknown> = {}
      if (raw) {
        try {
          args = JSON.parse(raw) as Record<string, unknown>
        } catch {
          throw new TeamError('body must be a JSON object with the tool arguments')
        }
      }
      const { text, isError } = await this.gateway.call(name, args)
      send(res, isError ? 422 : 200, isError ? `TOOL ERROR: ${text}` : text)
      return
    }

    switch (`${req.method} ${path}`) {
      case 'GET /api/wait': {
        const sec = Math.min(Math.max(Number(q('timeout')) || 50, 1), MAX_WAIT_SEC)
        const it = await this.longPoll(agent, sec, res)
        if (!it && res.destroyed) return
        send(res, 200, it ? formatItem(team, it, agent, this.skills.enabled(), this.gateway.tools(), 'http') : 'NONE')
        return
      }
      case 'POST /api/reply': {
        team.reply(agent.id, q('item'), await body(req))
        send(res, 200, 'OK')
        return
      }
      case 'POST /api/progress': {
        team.progress(agent.id, q('item'), await body(req))
        send(res, 200, 'OK')
        return
      }
      case 'POST /api/fail': {
        team.fail(agent.id, q('item'), await body(req))
        send(res, 200, 'OK')
        return
      }
      case 'GET /api/agents': {
        send(res, 200, rosterText(team, agent.id))
        return
      }
      case 'POST /api/assign': {
        const it = team.assign(agent.id, q('to'), await body(req), q('parent') || undefined)
        send(res, 200, `TASK: ${it.id}`)
        return
      }
      default:
        send(res, 404, 'ERROR: unknown endpoint')
    }
  }

  /**
   * Wait for the agent's next item while counting the open connection as
   * "online". An item that arrives after the client went away is put back.
   */
  private async longPoll(agent: Agent, sec: number, res: ServerResponse): Promise<Item | null> {
    const team = this.team
    const ac = new AbortController()
    const onClose = (): void => ac.abort()
    res.on('close', onClose)
    team.connOpened(agent)
    try {
      const it = await team.wait(agent.id, sec * 1000, ac.signal)
      if (it && (res.destroyed || ac.signal.aborted)) {
        team.requeue(it.id)
        return null
      }
      return it
    } finally {
      res.off('close', onClose)
      team.connClosed(agent)
      team.touch(agent)
    }
  }

  /** An MCP server bound to one agent; `wait` waits for its next item. */
  private mcpServer(agent: Agent, wait: (sec: number) => Promise<Item | null>): Server {
    const server = new Server({ name: 'agentsteam', version: '0.2.0' }, { capabilities: { tools: {} } })
    server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: [
        ...BUILTIN_TOOLS,
        ...this.gateway.tools().map((t) => ({
          name: t.name,
          description: `[MCP ${t.server}] ${t.description}`,
          inputSchema: t.inputSchema as { type: 'object' }
        }))
      ]
    }))
    server.setRequestHandler(CallToolRequestSchema, async (r) => {
      const args = (r.params.arguments ?? {}) as Record<string, unknown>
      try {
        this.team.touch(agent)
        const out = await this.builtin(agent, r.params.name, args, wait)
        if (out !== null) return { content: [{ type: 'text', text: out }] }
        const { text, isError } = await this.gateway.call(r.params.name, args)
        return { content: [{ type: 'text', text }], isError }
      } catch (e) {
        return { content: [{ type: 'text', text: `ERROR: ${errText(e)}` }], isError: true }
      }
    })
    return server
  }

  /** Stateless MCP over streamable HTTP: /mcp?t=<token>. */
  private async mcp(req: IncomingMessage, res: ServerResponse, agent: Agent): Promise<void> {
    const server = this.mcpServer(agent, (sec) => this.longPoll(agent, sec, res))
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined })
    res.on('close', () => {
      void transport.close()
      void server.close()
    })
    await server.connect(transport)
    const parsed = req.method === 'POST' ? JSON.parse((await body(req)) || 'null') : undefined
    await transport.handleRequest(req, res, parsed)
  }

  /**
   * MCP over a WebSocket (the bridge). The open socket is the agent's
   * presence: online while connected, with a heartbeat to notice dead links.
   * An item that arrives after the socket closed is put back in the queue.
   */
  private async mcpSocket(ws: WebSocket, agent: Agent): Promise<void> {
    const team = this.team
    const ac = new AbortController()
    team.connOpened(agent)
    team.noteClient(agent, 'bridge', 0)
    const wait = async (sec: number): Promise<Item | null> => {
      const it = await team.wait(agent.id, sec * 1000, ac.signal)
      if (it && (ac.signal.aborted || ws.readyState !== ws.OPEN)) {
        team.requeue(it.id)
        return null
      }
      return it
    }
    const server = this.mcpServer(agent, wait)
    let alive = true
    ws.on('pong', () => (alive = true))
    const beat = setInterval(() => {
      if (!alive) return ws.terminate()
      alive = false
      ws.ping()
    }, 25_000)
    ws.on('close', () => {
      clearInterval(beat)
      ac.abort()
      team.connClosed(agent)
      team.touch(agent)
      void server.close()
    })
    await server.connect(new WsTransport(ws))
  }

  /**
   * A team member talking A2A to the hub (JSON-RPC, 1.0 or 0.3). Everything is
   * a SendMessage; `metadata.op` says what for:
   *  - wait (default): the next item, as an agent message (taskId = item id),
   *    or the text NONE after the timeout. The open request counts as online.
   *  - reply (default when message.taskId is set), progress, fail: answer an item
   *  - assign {to, parent}: delegate a task; agents, skill {name, file},
   *    tools, tool {name} (arguments as JSON text): helpers
   * GetTask reads an item the agent received or assigned.
   */
  private async a2aAgent(agent: Agent, req: IncomingMessage, res: ServerResponse, url: URL, raw: string): Promise<void> {
    const team = this.team
    let id: unknown = null
    const out = (payload: Record<string, unknown>): void => {
      if (res.headersSent || res.destroyed) return
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ jsonrpc: '2.0', id, ...payload }))
    }
    try {
      const msg = JSON.parse(raw || '{}') as Record<string, unknown>
      id = msg.id ?? null
      const method = typeof msg.method === 'string' ? msg.method : ''
      const v = this.a2a.version(req, url, method)
      const params = (msg.params ?? {}) as Record<string, unknown>
      const m = (params.message ?? {}) as Record<string, unknown>
      const meta = { ...((params.metadata ?? {}) as Record<string, unknown>), ...((m.metadata ?? {}) as Record<string, unknown>) }
      const s = (k: string): string => (typeof meta[k] === 'string' ? (meta[k] as string) : '')
      const text = partsText(m.parts)
      const taskId = typeof m.taskId === 'string' ? m.taskId : ''
      const asMessage = (t: string, it: Item | null = null, md?: Record<string, unknown>): void => {
        const message = agentMessage(t, it, v, md)
        out({ result: v === '1.0' ? { message } : { ...message, kind: 'message' } })
      }
      const asTask = (it: Item): void => {
        const task = this.a2a.task(it, v)
        out({ result: v === '1.0' ? { task } : task })
      }
      if (method === 'GetTask' || method === 'tasks/get') {
        const it = team.item(String(params.id ?? ''))
        if (!it || (it.to !== agent.id && it.from !== agent.id)) throw new TeamError('task not found', 404)
        // GetTask returns the Task itself (no {task} wrapper) in both versions.
        return out({ result: this.a2a.task(it, v) })
      }
      if (method !== 'SendMessage' && method !== 'message/send') throw new TeamError(`unsupported method: ${method}`, 400)
      const op = s('op') || (taskId ? 'reply' : 'wait')
      switch (op) {
        case 'wait': {
          const sec = Math.min(Math.max(Number(meta.timeout) || 50, 1), MAX_WAIT_SEC)
          const it = await this.longPoll(agent, sec, res)
          if (!it) return res.destroyed ? undefined : asMessage('NONE')
          const textOut = formatItem(team, it, agent, this.skills.enabled(), this.gateway.tools(), 'a2a')
          return asMessage(textOut, it, { type: it.type, from: it.from })
        }
        case 'reply':
        case 'progress':
        case 'fail': {
          if (!taskId) throw new TeamError('message.taskId (the item id) is required')
          if (op === 'reply') team.reply(agent.id, taskId, text)
          else if (op === 'progress') team.progress(agent.id, taskId, text)
          else team.fail(agent.id, taskId, text)
          return asTask(team.item(taskId)!)
        }
        case 'assign':
          return asTask(team.assign(agent.id, s('to'), text, s('parent') || undefined))
        case 'agents':
          return asMessage(rosterText(team, agent.id))
        case 'skill':
          return asMessage(
            !s('name') ? skillCatalog(this.skills.enabled()) : s('file') ? this.skills.readFile(s('name'), s('file')) : this.skillText(s('name'))
          )
        case 'tools':
          return asMessage(toolCatalog(this.gateway.tools(), true))
        case 'tool': {
          let args: Record<string, unknown> = {}
          if (text.trim()) {
            try {
              args = JSON.parse(text) as Record<string, unknown>
            } catch {
              throw new TeamError('tool arguments must be a JSON object')
            }
          }
          const r = await this.gateway.call(s('name'), args)
          if (r.isError) throw new TeamError(`TOOL ERROR: ${r.text}`, 422)
          return asMessage(r.text)
        }
        default:
          throw new TeamError(`unknown op: ${op}`)
      }
    } catch (e) {
      out({ error: { code: e instanceof SyntaxError ? -32700 : -32602, message: errText(e) } })
    }
  }

  /** AgentsTeam's own tools; returns null for names it does not own. */
  private async builtin(
    agent: Agent,
    name: string,
    a: Record<string, unknown>,
    wait: (sec: number) => Promise<Item | null>
  ): Promise<string | null> {
    const team = this.team
    const s = (k: string): string => (typeof a[k] === 'string' ? (a[k] as string) : '')
    switch (name) {
      case 'wait_for_item': {
        const sec = Math.min(Math.max(Number(a.timeout_sec) || 50, 1), MAX_WAIT_SEC)
        const it = await wait(sec)
        return it ? formatItem(team, it, agent, this.skills.enabled(), this.gateway.tools(), 'mcp') : 'NONE'
      }
      case 'reply':
        team.reply(agent.id, s('item'), s('text'))
        return 'OK'
      case 'report_progress':
        team.progress(agent.id, s('item'), s('text'))
        return 'OK'
      case 'fail':
        team.fail(agent.id, s('item'), s('reason'))
        return 'OK'
      case 'list_agents':
        return rosterText(team, agent.id)
      case 'assign_task':
        return `TASK: ${team.assign(agent.id, s('to'), s('task'), s('parent') || undefined).id}`
      case 'list_skills':
        return skillCatalog(this.skills.enabled())
      case 'get_skill':
        return s('file') ? this.skills.readFile(s('name'), s('file')) : this.skillText(s('name'))
      default:
        return null
    }
  }

  private skillText(name: string): string {
    const sk = this.skills.enabled().find((x) => x.name === name)
    if (!sk) throw new TeamError(`skill not found or disabled: ${name}`, 404)
    const files = sk.files.length
      ? `\n\n---\nFiles in this skill (fetch with get_skill name+file, or GET ${this.url}/api/skills/${sk.name}/<file>; local path: ${sk.dir}):\n${sk.files.map((f) => `- ${f}`).join('\n')}`
      : ''
    return this.skills.read(name) + files
  }
}

const BUILTIN_TOOLS = [
  {
    name: 'wait_for_item',
    description:
      'Wait (up to ~50s) for your next item: a task, a user_message or a result. Returns NONE if nothing arrived; call it again.',
    inputSchema: {
      type: 'object' as const,
      properties: { timeout_sec: { type: 'integer', minimum: 1, maximum: MAX_WAIT_SEC } }
    }
  },
  {
    name: 'reply',
    description: 'Send your final answer for a task or user_message item.',
    inputSchema: {
      type: 'object' as const,
      properties: { item: { type: 'string' }, text: { type: 'string' } },
      required: ['item', 'text']
    }
  },
  {
    name: 'report_progress',
    description: 'Report a short progress note for an item you are working on.',
    inputSchema: {
      type: 'object' as const,
      properties: { item: { type: 'string' }, text: { type: 'string' } },
      required: ['item', 'text']
    }
  },
  {
    name: 'fail',
    description: 'Give up on an item and report why.',
    inputSchema: {
      type: 'object' as const,
      properties: { item: { type: 'string' }, reason: { type: 'string' } },
      required: ['item', 'reason']
    }
  },
  {
    name: 'list_agents',
    description: 'List teammates: id, name, status, skills.',
    inputSchema: { type: 'object' as const, properties: {} }
  },
  {
    name: 'assign_task',
    description:
      'Master only: assign a self-contained task to a teammate. Results come back as items of TYPE result.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        to: { type: 'string', description: 'teammate id or name' },
        task: { type: 'string' },
        parent: { type: 'string', description: 'the user_message item this task serves' }
      },
      required: ['to', 'task']
    }
  },
  {
    name: 'list_skills',
    description: 'List the skills shared by the team (name and when to use it).',
    inputSchema: { type: 'object' as const, properties: {} }
  },
  {
    name: 'get_skill',
    description:
      'Load a skill: returns its SKILL.md instructions, or one of its files when `file` is given. Follow the instructions when the skill fits your task.',
    inputSchema: {
      type: 'object' as const,
      properties: { name: { type: 'string' }, file: { type: 'string' } },
      required: ['name']
    }
  }
]

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

function send(res: ServerResponse, status: number, text: string): void {
  if (res.headersSent || res.destroyed) return
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' })
  res.end(text + '\n')
}

function body(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > MAX_BODY) {
        reject(new TeamError('body too large', 413))
        req.destroy()
      } else chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8').trim()))
    req.on('error', reject)
  })
}

function lanAddress(): string {
  for (const list of Object.values(networkInterfaces())) {
    for (const n of list ?? []) {
      if (n.family === 'IPv4' && !n.internal) return n.address
    }
  }
  return '127.0.0.1'
}

/** MCP JSON-RPC messages over a WebSocket, one message per frame. */
class WsTransport implements Transport {
  onclose?: () => void
  onerror?: (error: Error) => void
  onmessage?: (message: JSONRPCMessage) => void

  constructor(private ws: WebSocket) {}

  async start(): Promise<void> {
    this.ws.on('message', (data) => {
      try {
        this.onmessage?.(JSON.parse(String(data)) as JSONRPCMessage)
      } catch (e) {
        this.onerror?.(e instanceof Error ? e : new Error(String(e)))
      }
    })
    this.ws.on('close', () => this.onclose?.())
    this.ws.on('error', (e) => this.onerror?.(e))
  }

  async send(message: JSONRPCMessage): Promise<void> {
    if (this.ws.readyState === this.ws.OPEN) this.ws.send(JSON.stringify(message))
  }

  async close(): Promise<void> {
    this.ws.close()
  }
}
