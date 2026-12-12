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
import { t } from './i18n'
import type { Store } from './store'

/** A prompt agent counts as online if it polled the hub within this window. */
const ONLINE_WINDOW_MS = 90_000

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

  constructor(private store: Store) {
    super()
    // Items a CLI agent was running when the app quit are retried.
    for (const it of this.items) {
      const agent = this.agent(it.to)
      if (it.status === 'delivered' && agent?.kind === 'cli') it.status = 'queued'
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
    const busy = this.items.some(
      (i) => i.to === a.id && i.status === 'delivered' && i.type !== 'result'
    )
    if (busy) return 'working'
    if (a.kind === 'cli') return 'idle'
    return Date.now() - a.lastSeen < ONLINE_WINDOW_MS ? 'idle' : 'offline'
  }

  /**
   * Agents that are busy: running an item, or with work queued while they
   * are reachable. Updates wait until this is 0.
   */
  busyCount(): number {
    let n = 0
    for (const a of this.agents) {
      const st = this.status(a)
      const queued = this.items.some((i) => i.to === a.id && i.status === 'queued' && i.type !== 'result')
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
    const a: Agent = {
      id: shortId(),
      name,
      kind: input.kind,
      description: input.description.trim(),
      token: token(),
      cli: input.kind === 'cli' ? input.cli : undefined,
      createdAt: Date.now(),
      lastSeen: 0
    }
    this.agents.push(a)
    // The first agent becomes the master automatically.
    if (!this.settings.masterId) this.settings.masterId = a.id
    this.changed()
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
    const wasOffline = Date.now() - a.lastSeen >= ONLINE_WINDOW_MS
    a.lastSeen = Date.now()
    if (wasOffline) this.changed()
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
    if (parentId && !this.item(parentId)) parentId = undefined
    return this.create('task', from, target.id, content, parentId)
  }

  /** Take the oldest queued item of an agent and mark it delivered. */
  take(agentId: string): Item | null {
    const it = this.items.find((i) => i.to === agentId && i.status === 'queued')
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
    this.finish(it, 'done', text)
    return it
  }

  fail(agentId: string, itemId: string, reason: string): Item {
    const it = this.own(agentId, itemId)
    this.finish(it, 'failed', reason)
    return it
  }

  cancel(itemId: string): void {
    const it = this.item(itemId)
    if (!it || (it.status !== 'queued' && it.status !== 'delivered')) return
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
    return this.agent(id)?.name ?? id
  }
}
