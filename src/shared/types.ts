import type { Lang, LangSetting } from './i18n'

// Shared types between the Electron main process and the renderer.

/** How an agent is connected to AgentsTeam. */
export type AgentKind = 'prompt' | 'cli' | 'a2a'

export type AgentStatus = 'offline' | 'idle' | 'working'

export interface CliConfig {
  /** Executable, e.g. `claude`, `codex`, `gemini`. */
  command: string
  /** Arguments. The prompt is written to stdin unless an arg contains `{prompt}`. */
  args: string[]
  /** Working directory the agent runs in. Empty = user home. */
  cwd: string
  /** Kill the process after this many seconds (0 = no limit). */
  timeoutSec: number
}

/** A remote agent's A2A Agent Card, as much of it as AgentsTeam uses. */
export interface A2aCard {
  name: string
  description: string
  /** JSON-RPC endpoint. */
  endpoint: string
  /** A2A protocol version spoken with it. */
  version: '1.0' | '0.3'
  streaming: boolean
  skills: { name: string; description: string }[]
}

/** How AgentsTeam reaches an A2A agent. */
export interface A2aConfig {
  /** The agent's base URL or the URL of its Agent Card. */
  url: string
  /** Optional credential, sent as `Authorization: Bearer <auth>` (or as given). */
  auth?: string
  card?: A2aCard
  /** Conversation the agent keeps with the team (A2A contextId). */
  contextId?: string
}

export interface Agent {
  id: string
  name: string
  kind: AgentKind
  /** Short description of what this agent is good at; shown to the master. */
  description: string
  /** Secret token used by prompt agents to authenticate against the hub. */
  token: string
  cli?: CliConfig
  a2a?: A2aConfig
  createdAt: number
  /** Last time a prompt agent talked to the hub. */
  lastSeen: number
  /** Latest two-way connectivity check (hub → agent → hub). */
  check?: AgentCheck
  /** Integration version the agent last used (1 = before versioning). */
  protocol?: number
  /** How it connects: the curl loop, MCP over HTTP, or the stdio bridge. */
  /** How it connects: 'acp' now; the others are join methods from before ACP. */
  via?: 'acp' | 'http' | 'mcp' | 'bridge' | 'a2a'
  /** Upgrade instructions sent after the integration changed. */
  upgrade?: { protocol: number; status: 'sent' | 'done' | 'failed'; at: number; reply?: string }
}

export interface AgentCheck {
  status: 'pending' | 'ok' | 'failed'
  /** When the check was started or finished. */
  at: number
  /** The code the agent has to echo back. */
  code: string
  /** Round trip from delivery to reply, in ms. */
  ms?: number
  error?: string
  /** Failed checks in a row; drives the retry backoff. */
  attempt?: number
  /** When a failed check will be retried automatically. */
  retryAt?: number
  /**
   * The check got an answer, but the wrong one: something holds the agent's
   * connection without being the agent (e.g. a placeholder heartbeat). The
   * agent counts as offline until a check passes.
   */
  wrongReply?: boolean
}

/**
 * Everything that flows between the user and agents is an Item placed in
 * the recipient's inbox.
 *  - `user_message`: the user talks to an agent (normally the master).
 *  - `task`: the master (or the user) assigns work to a sub agent.
 *  - `result`: notification to the assigner that a task finished.
 */
/** `ping` is a connectivity check sent by the hub; it is not shown as work. */
/**
 * Version of the way prompt agents talk to the hub (join prompt + HTTP API).
 * Bump it when the join prompt changes in a way agents must pick up; agents
 * on an older version are sent the new instructions. MCP and bridge clients
 * get their tools from the hub and are always current.
 */
export const PROTOCOL_VERSION = 6

/** `ping` is a connectivity check; `upgrade` carries new join instructions. */
export type ItemType = 'user_message' | 'task' | 'result' | 'ping' | 'upgrade'

export type ItemStatus = 'queued' | 'delivered' | 'done' | 'failed' | 'cancelled'

export interface Item {
  id: string
  type: ItemType
  /** Agent id of the sender, or `user`. */
  from: string
  /** Agent id of the recipient. */
  to: string
  content: string
  status: ItemStatus
  /** The item this one was created for (task → user_message, result → task). */
  parentId?: string
  /** Final answer of the recipient. */
  reply?: string
  /** Progress notes reported while working. */
  progress: { at: number; text: string }[]
  /** Set when the item came in over A2A (AgentsTeam as an A2A server). */
  a2a?: { contextId: string }
  createdAt: number
  updatedAt: number
}

export interface Settings {
  masterId: string | null
  port: number
  /** Listen on all interfaces so agents on other machines can join. */
  lan: boolean
  /** UI language; 'system' follows the OS locale. */
  language: LangSetting
  /** Check for and download updates automatically. */
  autoUpdate: boolean
  /** Color theme; 'system' follows the OS light/dark setting. */
  theme: ThemeSetting
  /** Accept A2A tasks for the team at /a2a. */
  a2aEnabled: boolean
  /** Bearer key A2A clients must send. */
  a2aKey: string
}

/** Built-in themes. Theme plugins add more, identified by their id. */
export type BuiltinTheme = 'dark' | 'light' | 'midnight' | 'forest'
export type Theme = BuiltinTheme | (string & {})
export type ThemeSetting = 'system' | Theme

/** A theme plugin: a folder with theme.json (+ optional theme.css). */
export interface ThemePlugin {
  id: string
  /** Display name per UI language; `en` is the fallback. */
  name: Partial<Record<'zh' | 'en' | 'ja', string>> & { en: string }
  /** Built-in theme whose palette it starts from. */
  base: 'dark' | 'light'
  /** Two colors for the picker swatch. */
  swatch: [string, string]
  /** CSS custom properties, e.g. { "--color-accent": "#ef4444" }. */
  vars: Record<string, string>
  /** Extra CSS, applied only while this theme is active. */
  css: string
  /** Decorative effects. */
  effects: ('snow' | 'snowdrift')[]
  /** Window-button bar colors on Windows/Linux. */
  titleBar?: { color: string; symbolColor: string }
  /** Yearly window "MM-DD" .. "MM-DD" (may wrap the new year). */
  window?: { from: string; to: string }
  /** Within its window right now (always true without one). */
  available: boolean
  /** Ships with AgentsTeam (cannot be removed). */
  builtin: boolean
}

export type UpdateStatus =
  | 'disabled'
  | 'idle'
  | 'checking'
  | 'none'
  /** Found, but must be installed by hand (unsigned macOS builds). */
  | 'available'
  | 'downloading'
  | 'ready'
  | 'installing'
  | 'error'

export interface UpdateState {
  status: UpdateStatus
  /** Version of AgentsTeam that is running. */
  current: string
  /** Version found / downloaded. */
  version: string | null
  percent: number
  error: string | null
  /** Install automatically once no agent is running a task. */
  installWhenIdle: boolean
  /** Agents with tasks running or queued (updates wait for them). */
  busy: number
}

export interface AgentView extends Agent {
  status: AgentStatus
  isMaster: boolean
}

export interface SkillInfo {
  /** Folder name, unique. */
  name: string
  description: string
  enabled: boolean
  /** Absolute path of the skill folder. */
  dir: string
  /** Files in the folder besides SKILL.md (relative paths). */
  files: string[]
}

export type McpTransport = 'stdio' | 'http'

export interface McpServerConfig {
  id: string
  /** Used as tool prefix: `<name>__<tool>`. */
  name: string
  transport: McpTransport
  command: string
  args: string[]
  env: Record<string, string>
  url: string
  headers: Record<string, string>
  enabled: boolean
}

export type McpStatus = 'disabled' | 'connecting' | 'connected' | 'error'

export interface McpToolInfo {
  /** Prefixed name agents call: `<server>__<tool>`. */
  name: string
  description: string
}

export interface McpServerView extends McpServerConfig {
  status: McpStatus
  error: string | null
  tools: McpToolInfo[]
}

export interface AppState {
  agents: AgentView[]
  items: Item[]
  settings: Settings
  hubUrl: string
  hubError: string | null
  skills: SkillInfo[]
  mcpServers: McpServerView[]
  /** Resolved UI language. */
  lang: Lang
  /** Installed theme plugins. */
  themes: ThemePlugin[]
  update: UpdateState
}

export type NewMcpServer = Omit<McpServerConfig, 'id'>

export interface NewAgentInput {
  name: string
  kind: AgentKind
  description: string
  cli?: CliConfig
  a2a?: A2aConfig
}

export interface Api {
  getState(): Promise<AppState>
  onState(cb: (s: AppState) => void): () => void
  addAgent(input: NewAgentInput): Promise<AgentView>
  updateAgent(id: string, patch: Partial<NewAgentInput>): Promise<void>
  removeAgent(id: string): Promise<void>
  setMaster(id: string | null): Promise<void>
  sendMessage(to: string, content: string): Promise<void>
  cancelItem(id: string): Promise<void>
  clearHistory(): Promise<void>
  getJoinPrompt(id: string): Promise<string>
  updateSettings(patch: Partial<Settings>): Promise<void>
  copy(text: string): Promise<void>
  // Skills
  createSkill(name: string, description: string, body: string): Promise<void>
  /** Opens a folder picker; imports one skill or every skill in the folder. */
  importSkills(): Promise<number>
  getSkill(name: string): Promise<string>
  saveSkill(name: string, content: string): Promise<void>
  removeSkill(name: string): Promise<void>
  setSkillEnabled(name: string, enabled: boolean): Promise<void>
  revealSkill(name: string): Promise<void>
  // MCP servers
  addMcpServer(cfg: NewMcpServer): Promise<void>
  updateMcpServer(id: string, cfg: Partial<NewMcpServer>): Promise<void>
  removeMcpServer(id: string): Promise<void>
  reconnectMcpServer(id: string): Promise<void>
  // Updates
  checkForUpdates(): Promise<void>
  /** Restart and install the downloaded update now. */
  installUpdate(): Promise<void>
  /** Install automatically once every agent is idle. */
  setInstallWhenIdle(on: boolean): Promise<void>
  openReleases(): Promise<void>
  /** Send the current join instructions to an agent on an old integration. */
  sendUpgrade(id: string): Promise<void>
  /** A2A details of a team member: its endpoint, token and an example call. */
  getAcpSetup(id: string): Promise<{ url: string; namespace: string; token: string; client: string }>
  /** Send a connectivity check message to an agent. */
  verifyAgent(id: string): Promise<void>
  /** Register HTML for the sandboxed preview frame; returns its id. */
  createHtmlPreview(html: string): Promise<string>
  /** Save HTML to a temporary file and open it in the default browser. */
  openHtmlExternal(html: string): Promise<void>
  /** Pick a theme plugin folder (or a folder of them) to install. */
  importThemes(): Promise<number>
  removeTheme(id: string): Promise<void>
  /** Fetch and read a remote agent's A2A Agent Card. */
  fetchA2aCard(url: string, auth?: string): Promise<A2aCard>
  /** Make a new A2A key for the team endpoint (the old one stops working). */
  resetA2aKey(): Promise<void>
  /** Note a UI action, kept briefly so a hang report says what led to it. */
  breadcrumb(text: string): void
}
