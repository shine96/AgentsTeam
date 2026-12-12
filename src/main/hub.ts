import { createServer, type IncomingMessage, type Server as HttpServer, type ServerResponse } from 'node:http'
import { networkInterfaces } from 'node:os'
import type { Agent } from '@shared/types'
import { t } from './i18n'
import type { McpGateway } from './mcp-gateway'
import { A2aServer } from './a2a-server'
import { AcpHub } from './acp-hub'
import { acpClientSource } from './acp-client'
import { switchPrompt } from './prompts'
import type { SkillLibrary } from './skills'
import { TeamError, type Team } from './team'

const MAX_BODY = 5 * 1024 * 1024

/** Paths of the join methods before ACP (curl, MCP, the bridge, A2A client). */
const LEGACY = /^\/(api\/|mcp$|ws$|bridge\.mjs$|a2a\/agent$|a2a\/client\.mjs$)/

/**
 * HTTP hub that external agents connect to.
 *  - Agents join over ACP (Agent Client Protocol) carried by socket.io: see
 *    AcpHub. /acp/client.mjs?t=<token> serves each agent its client script.
 *  - The team as an A2A agent: /.well-known/agent-card.json and /a2a.
 *  - The old join endpoints answer a known agent with its switch instructions.
 */
export class Hub {
  private server: HttpServer | null = null
  private a2a: A2aServer
  private acp: AcpHub
  error: string | null = null

  constructor(
    private team: Team,
    skills: SkillLibrary,
    gateway: McpGateway,
    appVersion: () => string = () => '0.0.0'
  ) {
    this.a2a = new A2aServer(team, appVersion)
    this.acp = new AcpHub(team, skills, gateway, appVersion)
  }

  get url(): string {
    const { port, lan } = this.team.settings
    return `http://${lan ? lanAddress() : '127.0.0.1'}:${port}`
  }

  async start(): Promise<void> {
    await this.stop()
    const { port, lan } = this.team.settings
    const server = createServer((req, res) => {
      // socket.io answers its own requests on the same server.
      if (req.url?.startsWith('/socket.io/')) return
      this.handle(req, res).catch((e: unknown) => {
        const status = e instanceof TeamError ? e.status : 500
        send(res, status, `ERROR: ${e instanceof Error ? e.message : String(e)}`)
      })
    })
    // The old bridge connected with a WebSocket to /ws; socket.io handles its
    // own upgrades, anything else is refused with the switch instructions.
    server.on('upgrade', (req, socket) => {
      if (req.url?.startsWith('/socket.io/')) return
      const url = new URL(req.url ?? '/', 'http://localhost')
      const agent = this.team.agentByToken(url.searchParams.get('t') ?? '')
      const text = agent ? switchPrompt(agent, this.url) : 'not found'
      socket.write(`HTTP/1.1 410 Gone\r\nContent-Type: text/plain; charset=utf-8\r\nConnection: close\r\n\r\n${text}\n`)
      socket.destroy()
    })
    this.acp.attach(server)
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
    this.acp.close()
    if (s) {
      s.closeAllConnections()
      await new Promise((r) => s.close(() => r(null)))
    }
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const path = url.pathname.replace(/\/+$/, '') || '/'
    const q = (k: string): string => url.searchParams.get(k) ?? ''

    if (path === '/') {
      send(res, 200, 'AgentsTeam hub is running. Paste the join prompt from the app into your agent.')
      return
    }
    // The team as an A2A agent: public Agent Card, JSON-RPC with the A2A key.
    if (path === '/.well-known/agent-card.json' || path === '/.well-known/agent.json') {
      if (!this.team.settings.a2aEnabled) throw new TeamError('A2A is turned off in AgentsTeam', 404)
      res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' })
      res.end(JSON.stringify(this.a2a.card(req, url), null, 2))
      return
    }
    if (path === '/a2a') {
      if (!this.team.settings.a2aEnabled) throw new TeamError('A2A is turned off in AgentsTeam', 404)
      if (req.method !== 'POST') throw new TeamError('POST JSON-RPC requests here', 405)
      await this.a2a.handle(req, res, url, await body(req))
      return
    }
    // Agents join over ACP: their client script.
    if (path === '/acp/client.mjs') {
      const agent = this.team.agentByToken(q('t'))
      if (!agent) throw new TeamError('invalid token (the agent may have been removed)', 401)
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' })
      res.end(acpClientSource(agent, this.url))
      return
    }
    if (LEGACY.test(path)) return this.legacy(req, res, url, path)
    send(res, 404, 'ERROR: unknown endpoint')
  }

  /**
   * An agent still on an old join method gets the ACP instructions, in a
   * form its client shows: plain text for curl, a JSON-RPC error for MCP and
   * the A2A client (which prints the message).
   */
  private async legacy(req: IncomingMessage, res: ServerResponse, url: URL, path: string): Promise<void> {
    const bearer = req.headers.authorization?.replace(/^Bearer\s+/i, '') ?? ''
    const agent: Agent | undefined = this.team.agentByToken(url.searchParams.get('t') ?? bearer)
    if (!agent) throw new TeamError('invalid token (the agent may have been removed)', 401)
    const text = switchPrompt(agent, this.url)
    if (path === '/mcp' || path === '/a2a/agent') {
      let id: unknown = null
      try {
        id = (JSON.parse((await body(req)) || '{}') as { id?: unknown }).id ?? null
      } catch {
        /* no id */
      }
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32000, message: text } }))
      return
    }
    send(res, 410, text)
  }
}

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
