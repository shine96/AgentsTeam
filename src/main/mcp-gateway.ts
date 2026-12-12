import { EventEmitter } from 'node:events'
import { randomBytes } from 'node:crypto'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js'
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js'
import type {
  McpServerConfig,
  McpServerView,
  McpStatus,
  McpToolInfo,
  NewMcpServer
} from '@shared/types'
import { t } from './i18n'
import type { Store } from './store'
import { TeamError } from './team'

const CALL_TIMEOUT_MS = 5 * 60_000

export interface GatewayTool extends McpToolInfo {
  server: string
  /** Original tool name on the server. */
  tool: string
  inputSchema: Record<string, unknown>
}

interface Conn {
  status: McpStatus
  error: string | null
  client: Client | null
  tools: GatewayTool[]
  /** Bumped on every (re)connect so stale callbacks are ignored. */
  gen: number
}

/**
 * Connects to the MCP servers configured in AgentsTeam and re-exposes
 * their tools to every agent (REST `/api/tools` and the hub's `/mcp`),
 * named `<server>__<tool>`. Agents get all tools through one connection,
 * whatever client they run in.
 */
export class McpGateway extends EventEmitter {
  private conns = new Map<string, Conn>()

  constructor(private store: Store) {
    super()
  }

  private get configs(): McpServerConfig[] {
    return this.store.data.mcpServers
  }

  private changed(): void {
    this.store.save()
    this.emit('change')
  }

  async start(): Promise<void> {
    await Promise.all(this.configs.map((c) => this.connect(c.id)))
  }

  async stop(): Promise<void> {
    await Promise.all([...this.conns.keys()].map((id) => this.disconnect(id)))
  }

  views(): McpServerView[] {
    return this.configs.map((c) => {
      const conn = this.conns.get(c.id)
      return {
        ...c,
        status: c.enabled ? (conn?.status ?? 'connecting') : 'disabled',
        error: conn?.error ?? null,
        tools: (conn?.tools ?? []).map(({ name, description }) => ({ name, description }))
      }
    })
  }

  tools(): GatewayTool[] {
    return this.configs.flatMap((c) =>
      c.enabled && this.conns.get(c.id)?.status === 'connected' ? this.conns.get(c.id)!.tools : []
    )
  }

  add(cfg: NewMcpServer): void {
    const name = toolSafe(cfg.name)
    if (!name) throw new TeamError(t('err.nameInvalid'))
    if (this.configs.some((c) => c.name === name)) throw new TeamError(t('err.mcpExists', { name }))
    validate(cfg)
    const full: McpServerConfig = { ...cfg, name, id: randomBytes(4).toString('hex') }
    this.configs.push(full)
    this.changed()
    void this.connect(full.id)
  }

  update(id: string, patch: Partial<NewMcpServer>): void {
    const c = this.configs.find((x) => x.id === id)
    if (!c) throw new TeamError(t('err.mcpNotFound'), 404)
    if (patch.name !== undefined) {
      const name = toolSafe(patch.name)
      if (!name) throw new TeamError(t('err.nameInvalid'))
      if (this.configs.some((x) => x.name === name && x.id !== id)) {
        throw new TeamError(t('err.mcpExists', { name }))
      }
      patch = { ...patch, name }
    }
    Object.assign(c, patch)
    validate(c)
    this.changed()
    void this.connect(id)
  }

  async remove(id: string): Promise<void> {
    await this.disconnect(id)
    this.store.data.mcpServers = this.configs.filter((c) => c.id !== id)
    this.changed()
  }

  async connect(id: string): Promise<void> {
    const cfg = this.configs.find((c) => c.id === id)
    await this.disconnect(id)
    if (!cfg) return
    const conn: Conn = {
      status: cfg.enabled ? 'connecting' : 'disabled',
      error: null,
      client: null,
      tools: [],
      gen: (this.conns.get(id)?.gen ?? 0) + 1
    }
    this.conns.set(id, conn)
    this.emit('change')
    if (!cfg.enabled) return

    const fail = (e: unknown): void => {
      conn.status = 'error'
      conn.error = e instanceof Error ? e.message : String(e)
      conn.tools = []
      this.emit('change')
    }

    try {
      const client = await this.open(cfg)
      if (this.conns.get(id) !== conn) {
        await client.close()
        return
      }
      conn.client = client
      client.onclose = () => {
        if (this.conns.get(id) === conn && conn.status === 'connected') fail(new Error(t('err.mcpDisconnected')))
      }
      const { tools } = await client.listTools()
      conn.tools = tools.map((t) => ({
        name: toolSafe(`${cfg.name}__${t.name}`).slice(0, 64),
        description: t.description ?? '',
        server: cfg.name,
        tool: t.name,
        inputSchema: t.inputSchema as Record<string, unknown>
      }))
      conn.status = 'connected'
      this.emit('change')
    } catch (e) {
      fail(e)
    }
  }

  private async open(cfg: McpServerConfig): Promise<Client> {
    const make = (): Client => new Client({ name: 'agentsteam', version: '0.1.0' })
    if (cfg.transport === 'stdio') {
      const env: Record<string, string> = {}
      for (const [k, v] of Object.entries(process.env)) if (v !== undefined) env[k] = v
      const transport = new StdioClientTransport({
        command: cfg.command,
        args: cfg.args,
        env: { ...env, ...cfg.env },
        stderr: 'ignore'
      })
      const client = make()
      await client.connect(transport)
      return client
    }
    const url = new URL(cfg.url)
    const requestInit = { headers: cfg.headers }
    try {
      const client = make()
      await client.connect(new StreamableHTTPClientTransport(url, { requestInit }) as Transport)
      return client
    } catch (e) {
      // Older servers only speak HTTP+SSE.
      const client = make()
      try {
        await client.connect(new SSEClientTransport(url, { requestInit }) as Transport)
        return client
      } catch {
        throw e
      }
    }
  }

  private async disconnect(id: string): Promise<void> {
    const conn = this.conns.get(id)
    this.conns.delete(id)
    if (conn?.client) {
      conn.client.onclose = undefined
      await conn.client.close().catch(() => {})
    }
  }

  /** Call a gateway tool; returns the result rendered as text. */
  async call(name: string, args: Record<string, unknown>): Promise<{ text: string; isError: boolean }> {
    const tool = this.tools().find((t) => t.name === name)
    if (!tool) throw new TeamError(`unknown tool: ${name} (see GET /api/tools)`, 404)
    const cfg = this.configs.find((c) => c.name === tool.server)!
    const client = this.conns.get(cfg.id)?.client
    if (!client) throw new TeamError(`MCP server ${tool.server} is not connected`, 503)
    const res = await client.callTool({ name: tool.tool, arguments: args }, undefined, {
      timeout: CALL_TIMEOUT_MS
    })
    return { text: renderResult(res), isError: res.isError === true }
  }
}

function validate(c: NewMcpServer): void {
  if (c.transport === 'stdio' && !c.command.trim()) throw new TeamError(t('err.mcpCommand'))
  if (c.transport === 'http') {
    try {
      new URL(c.url)
    } catch {
      throw new TeamError(t('err.mcpUrl'))
    }
  }
}

export function toolSafe(s: string): string {
  return s.trim().replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '')
}

function renderResult(res: Record<string, unknown>): string {
  const parts: string[] = []
  const content = Array.isArray(res.content) ? (res.content as Record<string, unknown>[]) : []
  for (const c of content) {
    if (c.type === 'text') parts.push(String(c.text))
    else if (c.type === 'resource' && c.resource && typeof c.resource === 'object') {
      const r = c.resource as Record<string, unknown>
      parts.push(typeof r.text === 'string' ? r.text : `[resource ${String(r.uri)}]`)
    } else if (c.type === 'resource_link') parts.push(`[resource ${String(c.uri)}]`)
    else parts.push(`[${String(c.type)} content omitted]`)
  }
  if (!parts.length && res.structuredContent) parts.push(JSON.stringify(res.structuredContent, null, 2))
  if (!parts.length && 'toolResult' in res) parts.push(JSON.stringify(res.toolResult, null, 2))
  return parts.join('\n\n') || '(empty result)'
}
