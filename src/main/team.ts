import { EventEmitter } from 'node:events'
import { randomBytes } from 'node:crypto'
import type {
  Agent,
  AgentStatus,
  AgentView,
  Item,
  ItemType,
  NewAgentInput,
  Settings
} from '@shared/types'
import { PROTOCOL_VERSION } from '@shared/types'
import { t } from './i18n'
import type { Store } from './store'

/** A prompt agent counts as online if it polled the hub within this window. */
const ONLINE_WINDOW_MS = 90_000
/** Replies of placeholder processes that hold an agent's place without working. */
const PLACEHOLDER = /^\s*PLACEHOLDER\b|\bno task was executed\b|\bheartbeat process\b|\bkept online by\b/i
/** Text of hub messages, so a master cannot forward them as tasks. */
const HUB_MESSAGE = /Connectivity check from the AgentsTeam hub|AgentsTeam was updated and the way agents connect|\bPONG [0-9A-F]{6}\b/i
/** Upgrade instructions count as unanswered after this. */
const UPGRADE_TIMEOUT_MS = 600_000
/** A delivered connectivity check fails if no reply arrives in time. */
const PING_TIMEOUT_MS = 180_000
/** A check nobody picks up (agent not connected) fails after this. */
const PING_PICKUP_MS = ONLINE_WINDOW_MS
/** Failed checks are retried after 30 s, 1, 2, 4 … up to 10 minutes. */
const RETRY_BASE_MS = 30_000
const RETRY_MAX_MS = 600_000

const shortId = (): string => randomBytes(4).toString('hex')
const token = (): string => randomBytes(16).toString('hex')

type Waiter = (item: Item | null) => void

export class TeamError extends Error {
  constructor(
    message: string,
    public status = 400
  ) {
    super(message)
  }
}

/**
 * The orchestration core. Every message between the user and agents is an
 * Item in the recipient's inbox; agents pull items (long-poll or CLI runner),
 * work on them and reply. Replies to tasks are routed back to the assigner as
 * `result` items, which is how sub agents report to the master.
 *
 * Events:
 *  - `change`            state changed (for the UI)
 *  - `enqueue` (agentId) a new item is waiting in an agent's inbox
 *  - `cancel`  (itemId)  an item was cancelled
 */
export class Team extends EventEmitter {
  private waiters = new Map<string, Waiter[]>()
  /** Open long-poll connections per agent. */
  private conns = new Map<string, number>()

  constructor(private store: Store) {
    super()
    // Items a CLI agent was running when the app quit are retried.
    for (const it of this.items) {
      const agent = this.agent(it.to)
      if (it.status === 'delivered' && (agent?.kind === 'cli' || agent?.kind === 'a2a')) it.status = 'queued'
    }
  }

  get agents(): Agent[] {
    return this.store.data.agents
  }
  get items(): Item[] {
    return this.store.data.items
  }
  get settings(): Settings {
    return this.store.data.settings
  }

  private changed(): void {
    this.store.save()
    this.emit('change')
  }

  // ---------------------------------------------------------------- agents

  agent(idOrName: string): Agent | undefined {
    const key = idOrName.trim().toLowerCase()
    return (
      this.agents.find((a) => a.id === key) ??
      this.agents.find((a) => a.name.toLowerCase() === key)
    )
  }

  agentByToken(t: string): Agent | undefined {
    return t ? this.agents.find((a) => a.token === t) : undefined
  }

  isMaster(id: string): boolean {
    return this.settings.masterId === id
  }

  status(a: Agent): AgentStatus {
    const busy = this.items.some((i) => i.to === a.id && i.status === 'delivered' && isWork(i))
    if (busy) return 'working'
    if (a.kind === 'cli') return 'idle'
    // An A2A agent is reachable unless its last check (Agent Card fetch) failed.
    if (a.kind === 'a2a') return a.check?.status === 'failed' ? 'offline' : 'idle'
    return this.online(a) ? 'idle' : 'offline'
  }

  /**
   * A prompt agent is online while it holds a long-poll connection open, or
   * talked to the hub recently (between two polls it is busy handling an item).
   */
  private online(a: Agent): boolean {
    // A connection that answers checks wrongly is not the agent itself.
    return this.reachable(a) && !a.check?.wrongReply
  }

  /** Something is talking to the hub with the agent's token. */
  private reachable(a: Agent): boolean {
    return (this.conns.get(a.id) ?? 0) > 0 || Date.now() - a.lastSeen < ONLINE_WINDOW_MS
  }

  /** Track an open long-poll connection (GET /api/wait, MCP wait_for_item). */
  connOpened(a: Agent): void {
    this.touch(a)
    this.conns.set(a.id, (this.conns.get(a.id) ?? 0) + 1)
  }

  connClosed(a: Agent): void {
    const n = (this.conns.get(a.id) ?? 1) - 1
    if (n > 0) this.conns.set(a.id, n)
    else this.conns.delete(a.id)
    a.lastSeen = Date.now()
  }

  /**
   * Agents that are busy: running an item, or with work queued while they
   * are reachable. Updates wait until this is 0.
   */
  busyCount(): number {
    let n = 0
    for (const a of this.agents) {
      const st = this.status(a)
      const queued = this.items.some((i) => i.to === a.id && i.status === 'queued' && isWork(i))
      if (st === 'working' || (queued && st !== 'offline')) n++
    }
    return n
  }

  views(): AgentView[] {
    return this.agents.map((a) => ({ ...a, status: this.status(a), isMaster: this.isMaster(a.id) }))
  }

  addAgent(input: NewAgentInput): Agent {
    const name = input.name.trim()
    if (!name) throw new TeamError(t('err.nameEmpty'))
    if (this.agent(name)) throw new TeamError(t('err.agentExists', { name }))
    if (input.kind === 'cli' && !input.cli?.command.trim()) throw new TeamError(t('err.cliCommand'))
    if (input.kind === 'a2a' && !validUrl(input.a2a?.url)) throw new TeamError(t('err.a2aUrl'))
    const a: Agent = {
      id: shortId(),
      name,
      kind: input.kind,
      description: input.description.trim(),
      token: token(),
      cli: input.kind === 'cli' ? input.cli : undefined,
      a2a: input.kind === 'a2a' && input.a2a ? { url: input.a2a.url.trim(), auth: input.a2a.auth?.trim() || undefined, card: input.a2a.card } : undefined,
      createdAt: Date.now(),
      lastSeen: 0
    }
    this.agents.push(a)
    // The first agent becomes the master automatically.
    if (!this.settings.masterId) this.settings.masterId = a.id
    this.changed()
    // Check both directions as soon as the agent can pick up messages.
    this.verify(a.id)
    return a
  }

  updateAgent(id: string, patch: Partial<NewAgentInput>): void {
    const a = this.agent(id)
    if (!a) throw new TeamError(t('err.agentNotFound'), 404)
    if (patch.name !== undefined) {
      const name = patch.name.trim()
      const other = this.agent(name)
      if (!name) throw new TeamError(t('err.nameEmpty'))
      if (other && other.id !== a.id) throw new TeamError(t('err.agentExists', { name }))
      a.name = name
    }
    if (patch.description !== undefined) a.description = patch.description.trim()
    if (patch.cli && a.kind === 'cli') a.cli = patch.cli
    if (patch.a2a && a.kind === 'a2a') {
      if (!validUrl(patch.a2a.url)) throw new TeamError(t('err.a2aUrl'))
      const moved = patch.a2a.url.trim() !== a.a2a?.url
      a.a2a = {
        url: patch.a2a.url.trim(),
        auth: patch.a2a.auth?.trim() || undefined,
        card: patch.a2a.card ?? (moved ? undefined : a.a2a?.card),
        contextId: moved ? undefined : a.a2a?.contextId
      }
    }
    this.changed()
  }

  removeAgent(id: string): void {
    const a = this.agent(id)
    if (!a) return
    for (const it of this.items) {
      if (it.to === a.id && (it.status === 'queued' || it.status === 'delivered')) {
        this.finish(it, 'cancelled', t('reason.agentRemoved'))
      }
    }
    this.store.data.agents = this.agents.filter((x) => x.id !== a.id)
    if (this.settings.masterId === a.id) this.settings.masterId = this.agents[0]?.id ?? null
    this.wake(a.id)
    this.changed()
  }

  setMaster(id: string | null): void {
    if (id && !this.agent(id)) throw new TeamError(t('err.agentNotFound'), 404)
    this.settings.masterId = id
    this.changed()
  }

  updateSettings(patch: Partial<Settings>): void {
    Object.assign(this.settings, patch)
    this.changed()
  }

  touch(a: Agent): void {
    // Only a real reconnect counts here. Going by online() would send a new
    // check on every request of an agent flagged for a wrong answer, and
    // checks jump the queue, so its messages would never be delivered.
    const wasOffline = !this.reachable(a)
    a.lastSeen = Date.now()
    if (!wasOffline) return
    this.changed()
    // (Re)connected: check the link again unless a check is under way.
    if (a.check?.status !== 'pending') this.verify(a.id, true)
  }

  // ---------------------------------------------------- integration version

  /** Builds the upgrade message (set by the app, which knows the hub URL). */
  upgradeText: (a: Agent) => string = () => ''

  /**
   * Record how an agent talks to the hub. A prompt agent on an older curl
   * integration is sent the current instructions once per protocol version
   * (e.g. right after the app was updated and it reconnects).
   */
  noteClient(a: Agent, via: NonNullable<Agent['via']>, protocol: number): void {
    // MCP and bridge clients are on integration 3 (MCP); agents now join over
    // A2A, so those are asked once to switch. The A2A client sends the version
    // it was downloaded for (4: gave up while the hub was down); raw A2A
    // calls without one are current.
    // protocol is 0 when the request named none.
    const v =
      via === 'a2a'
        ? protocol || PROTOCOL_VERSION
        : via === 'mcp' || via === 'bridge'
          ? 3
          : protocol || 1
    if (a.protocol !== v || a.via !== via) {
      a.protocol = v
      a.via = via
      this.changed()
    }
    if (a.kind === 'prompt' && v < PROTOCOL_VERSION && a.upgrade?.protocol !== PROTOCOL_VERSION) {
      this.sendUpgrade(a.id)
    }
  }

  sendUpgrade(agentId: string): Item | null {
    const a = this.agent(agentId)
    if (!a) throw new TeamError(t('err.agentNotFound'), 404)
    if (a.kind !== 'prompt') return null
    const open = this.items.some(
      (i) => i.to === a.id && i.type === 'upgrade' && (i.status === 'queued' || i.status === 'delivered')
    )
    if (open) return null
    a.upgrade = { protocol: PROTOCOL_VERSION, status: 'sent', at: Date.now() }
    return this.create('upgrade', 'hub', a.id, this.upgradeText(a))
  }

  private settleUpgrade(it: Item, status: 'done' | 'failed', reply?: string): void {
    const a = this.agent(it.to)
    if (!a?.upgrade) return
    a.upgrade = { ...a.upgrade, status, at: Date.now(), reply: reply?.trim().slice(0, 300) }
  }

  // ------------------------------------------------------ connectivity check

  /**
   * Send the agent a `ping` asking it to echo a code back. The agent's reply
   * travels the other way, so a matching answer proves both directions work.
   * Returns null when a check is already queued or running.
   */
  verify(agentId: string, fresh = true): Item | null {
    const a = this.agent(agentId)
    if (!a) throw new TeamError(t('err.agentNotFound'), 404)
    const open = this.items.some(
      (i) => i.to === a.id && i.type === 'ping' && (i.status === 'queued' || i.status === 'delivered')
    )
    if (open) return null
    const code = randomBytes(3).toString('hex').toUpperCase()
    a.check = {
      status: 'pending',
      at: Date.now(),
      code,
      attempt: fresh ? 0 : (a.check?.attempt ?? 0),
      // Stays offline until a check passes, not just until one is sent.
      wrongReply: a.check?.wrongReply
    }
    return this.create(
      'ping',
      'hub',
      a.id,
      `Connectivity check from the AgentsTeam hub. Reply right away with exactly this line and nothing else:\nPONG ${code}`
    )
  }

  private settleCheck(it: Item, ok: boolean, error?: string): void {
    const a = this.agent(it.to)
    if (!a?.check) return
    const now = Date.now()
    const attempt = ok ? 0 : (a.check.attempt ?? 0) + 1
    a.check = {
      status: ok ? 'ok' : 'failed',
      at: now,
      code: a.check.code,
      ms: it.status === 'delivered' ? now - it.updatedAt : undefined,
      error: ok ? undefined : error,
      attempt,
      retryAt: ok ? undefined : now + Math.min(RETRY_BASE_MS * 2 ** (attempt - 1), RETRY_MAX_MS),
      wrongReply: ok ? undefined : a.check.wrongReply
    }
  }

  /**
   * Runs every few seconds: fails checks that were never picked up or never
   * answered, and retries failed checks with a growing delay. A prompt agent
   * that is offline is checked again as soon as it polls (see touch).
   */
  expireChecks(): void {
    const now = Date.now()
    for (const it of [...this.items]) {
      if (it.type === 'upgrade' && it.status === 'delivered' && now - it.updatedAt > UPGRADE_TIMEOUT_MS) {
        this.settleUpgrade(it, 'failed', t('check.timeout'))
        this.finish(it, 'failed', t('check.timeout'))
      }
      if (it.type !== 'ping') continue
      if (it.status === 'delivered' && now - it.updatedAt > PING_TIMEOUT_MS) {
        this.settleCheck(it, false, t('check.timeout'))
        this.finish(it, 'failed', t('check.timeout'))
      } else if (it.status === 'queued' && this.unpicked(it, now)) {
        this.settleCheck(it, false, t('check.notPicked'))
        this.finish(it, 'failed', t('check.notPicked'))
      }
    }
    for (const a of this.agents) {
      const c = a.check
      if (c?.status !== 'failed' || !c.retryAt || c.retryAt > now) continue
      if (a.kind === 'prompt' && !this.reachable(a)) continue
      this.verify(a.id, false)
    }
  }

  /**
   * A queued check counts as not picked up once the agent has been silent for
   * the pickup window. An agent busy with a task does not poll, so its check
   * simply waits for the task to finish.
   */
  private unpicked(it: Item, now: number): boolean {
    const a = this.agent(it.to)
    if (!a || this.status(a) === 'working') return false
    const since = a.kind === 'prompt' ? Math.max(it.createdAt, a.lastSeen) : it.createdAt
    return now - since > PING_PICKUP_MS
  }

  // ----------------------------------------------------------------- items

  item(id: string): Item | undefined {
    return this.items.find((i) => i.id === id)
  }

  private create(type: ItemType, from: string, to: string, content: string, parentId?: string): Item {
    const now = Date.now()
    const it: Item = {
      id: shortId(),
      type,
      from,
      to,
      content,
      status: 'queued',
      parentId,
      progress: [],
      createdAt: now,
      updatedAt: now
    }
    this.items.push(it)
    this.changed()
    this.emit('enqueue', to)
    this.deliverToWaiter(to)
    return it
  }

  /** The user writes to an agent (normally the master). */
  /** Remember what an A2A agent told us (its card, the conversation id). */
  noteA2a(id: string, patch: Partial<NonNullable<Agent['a2a']>>): void {
    const a = this.agent(id)
    if (!a?.a2a) return
    Object.assign(a.a2a, patch)
    this.changed()
  }

  /** A message for an agent that arrived over A2A (the team as an A2A server). */
  sendA2aMessage(to: string, content: string, contextId: string): Item {
    const it = this.sendUserMessage(to, content)
    it.a2a = { contextId }
    this.changed()
    return it
  }

  sendUserMessage(to: string, content: string): Item {
    const a = this.agent(to)
    if (!a) throw new TeamError(t('err.agentNotFound'), 404)
    if (!content.trim()) throw new TeamError(t('err.messageEmpty'))
    return this.create('user_message', 'user', a.id, content)
  }

  /** An agent (the master) or the user assigns a task to another agent. */
  assign(from: string, to: string, content: string, parentId?: string): Item {
    const target = this.agent(to)
    if (!target) throw new TeamError(t('err.agentNotFoundNamed', { name: to }), 404)
    if (target.id === from) throw new TeamError(t('err.assignSelf'))
    if (!content.trim()) throw new TeamError(t('err.taskEmpty'))
    // Hub messages (link checks, integration updates) are for the agent that
    // got them; a master must not pass them on to its teammates.
    const parent = parentId ? this.item(parentId) : undefined
    if (parent && (parent.type === 'ping' || parent.type === 'upgrade')) throw new TeamError(t('err.noForward'))
    if (HUB_MESSAGE.test(content)) throw new TeamError(t('err.noForward'))
    if (parentId && !parent) parentId = undefined
    return this.create('task', from, target.id, content, parentId)
  }

  /** Take the oldest queued item of an agent and mark it delivered. */
  take(agentId: string): Item | null {
    // Connectivity checks jump the queue.
    const it =
      this.items.find((i) => i.to === agentId && i.status === 'queued' && i.type === 'ping') ??
      this.items.find((i) => i.to === agentId && i.status === 'queued' && i.type === 'upgrade') ??
      this.items.find((i) => i.to === agentId && i.status === 'queued')
    if (!it) return null
    // Result notifications need no reply: they are done once delivered.
    it.status = it.type === 'result' ? 'done' : 'delivered'
    it.updatedAt = Date.now()
    this.changed()
    return it
  }

  /** Put an item that could not be handed over back in the inbox. */
  requeue(itemId: string): void {
    const it = this.item(itemId)
    if (!it || (it.status !== 'delivered' && !(it.type === 'result' && it.status === 'done'))) return
    it.status = 'queued'
    it.updatedAt = Date.now()
    this.changed()
    this.deliverToWaiter(it.to)
  }

  /** Long-poll: resolve with the next item, or null after `timeoutMs`. */
  wait(agentId: string, timeoutMs: number, signal?: AbortSignal): Promise<Item | null> {
    const now = this.take(agentId)
    if (now) return Promise.resolve(now)
    return new Promise((resolve) => {
      const list = this.waiters.get(agentId) ?? []
      const waiter: Waiter = (item) => {
        clearTimeout(timer)
        signal?.removeEventListener('abort', onAbort)
        resolve(item)
      }
      const drop = (): void => {
        const l = this.waiters.get(agentId)
        if (l) this.waiters.set(agentId, l.filter((w) => w !== waiter))
      }
      const timer = setTimeout(() => {
        drop()
        waiter(null)
      }, timeoutMs)
      const onAbort = (): void => {
        drop()
        waiter(null)
      }
      signal?.addEventListener('abort', onAbort)
      list.push(waiter)
      this.waiters.set(agentId, list)
    })
  }

  private deliverToWaiter(agentId: string): void {
    const list = this.waiters.get(agentId)
    if (!list?.length) return
    const it = this.take(agentId)
    if (!it) return
    const w = list.shift()!
    w(it)
  }

  private wake(agentId: string): void {
    for (const w of this.waiters.get(agentId) ?? []) w(null)
    this.waiters.delete(agentId)
  }

  private own(agentId: string, itemId: string): Item {
    const it = this.item(itemId)
    if (!it || it.to !== agentId) throw new TeamError(t('err.itemNotFound', { id: itemId }), 404)
    if (it.status === 'done' || it.status === 'failed' || it.status === 'cancelled') {
      throw new TeamError(t('err.itemFinished', { id: itemId, status: it.status }), 409)
    }
    return it
  }

  progress(agentId: string, itemId: string, text: string): void {
    const it = this.own(agentId, itemId)
    it.progress.push({ at: Date.now(), text: text.slice(0, 4000) })
    it.updatedAt = Date.now()
    this.changed()
  }

  reply(agentId: string, itemId: string, text: string): Item {
    const it = this.own(agentId, itemId)
    if (it.type === 'ping') {
      const code = this.agent(agentId)?.check?.code ?? ''
      const ok = text.toUpperCase().includes(`PONG ${code}`)
      this.settleCheck(it, ok, ok ? undefined : t('check.badReply', { reply: text.trim().slice(0, 200) }))
      const a = this.agent(agentId)
      if (!ok && a?.check) a.check.wrongReply = true
    }
    if (it.type === 'upgrade') this.settleUpgrade(it, 'done', text)
    // A stand-in that did no work must not close the task as done.
    if ((it.type === 'task' || it.type === 'user_message') && PLACEHOLDER.test(text)) {
      this.finish(it, 'failed', t('reason.placeholder', { reply: text.trim().slice(0, 300) }))
      return it
    }
    this.finish(it, 'done', text)
    return it
  }

  fail(agentId: string, itemId: string, reason: string): Item {
    const it = this.own(agentId, itemId)
    if (it.type === 'ping') this.settleCheck(it, false, reason)
    if (it.type === 'upgrade') this.settleUpgrade(it, 'failed', reason)
    this.finish(it, 'failed', reason)
    return it
  }

  cancel(itemId: string): void {
    const it = this.item(itemId)
    if (!it || (it.status !== 'queued' && it.status !== 'delivered')) return
    if (it.type === 'ping') this.settleCheck(it, false, t('reason.cancelled'))
    if (it.type === 'upgrade') this.settleUpgrade(it, 'failed', t('reason.cancelled'))
    this.finish(it, 'cancelled', t('reason.cancelled'))
    this.emit('cancel', it.id)
  }

  private finish(it: Item, status: 'done' | 'failed' | 'cancelled', text: string): void {
    it.status = status
    it.reply = text
    it.updatedAt = Date.now()
    // Report task outcomes back to whoever assigned the task.
    if (it.type === 'task' && it.from !== 'user' && this.agent(it.from)) {
      const label = status === 'done' ? 'done' : status === 'failed' ? 'failed' : 'cancelled'
      this.create('result', it.to, it.from, `[${label}] ${text}`, it.id)
    }
    this.changed()
  }

  clearHistory(): void {
    this.store.data.items = this.items.filter((i) => i.status === 'queued' || i.status === 'delivered')
    this.changed()
  }

  /** Tasks spawned for a given user message (or task). */
  children(parentId: string): Item[] {
    return this.items.filter((i) => i.type === 'task' && i.parentId === parentId)
  }

  name(id: string): string {
    if (id === 'user') return 'user'
    if (id === 'hub') return 'AgentsTeam hub'
    return this.agent(id)?.name ?? id
  }
}

/** Items that count as work (not result notices or connectivity checks). */
function isWork(i: Item): boolean {
  return i.type !== 'result' && i.type !== 'ping' && i.type !== 'upgrade'
}

function validUrl(u: string | undefined): boolean {
  try {
    return /^https?:$/.test(new URL((u ?? '').trim()).protocol)
  } catch {
    return false
  }
}
