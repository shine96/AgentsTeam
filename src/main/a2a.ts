import type { A2aCard } from '@shared/types'

/**
 * A2A (Agent2Agent) protocol helpers, JSON-RPC binding, for both protocol
 * 1.0 (PascalCase methods, `{task: ...}` results, `ROLE_USER`,
 * `TASK_STATE_*`, parts without `kind`) and 0.3 (`message/send`, `kind`
 * discriminators, lowercase states).
 */

export type A2aVersion = '1.0' | '0.3'
export type A2aState =
  | 'submitted'
  | 'working'
  | 'completed'
  | 'failed'
  | 'canceled'
  | 'input-required'
  | 'rejected'
  | 'auth-required'
  | 'unknown'

export const TERMINAL: A2aState[] = ['completed', 'failed', 'canceled', 'rejected', 'input-required', 'auth-required']

const CARD_PATH = '/.well-known/agent-card.json'
const OLD_CARD_PATH = '/.well-known/agent.json'

type Json = Record<string, unknown>
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {})
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown): string => (typeof v === 'string' ? v : '')

// ------------------------------------------------------------------ shapes

/** `TASK_STATE_INPUT_REQUIRED` or `input-required` → `input-required`. */
export function normState(s: unknown): A2aState {
  const v = str(s).replace(/^TASK_STATE_/, '').toLowerCase().replace(/_/g, '-')
  const known: A2aState[] = ['submitted', 'working', 'completed', 'failed', 'canceled', 'input-required', 'rejected', 'auth-required']
  if (v === 'cancelled') return 'canceled'
  return (known as string[]).includes(v) ? (v as A2aState) : 'unknown'
}

export function stateName(s: A2aState, v: A2aVersion): string {
  return v === '1.0' ? `TASK_STATE_${s.toUpperCase().replace(/-/g, '_')}` : s
}

/** Text of a list of parts (either version); files and data are summarized. */
export function partsText(parts: unknown): string {
  return arr(parts)
    .map((p) => {
      const o = obj(p)
      if (typeof o.text === 'string') return o.text
      if (o.data !== undefined) return '```json\n' + JSON.stringify(o.data, null, 2) + '\n```'
      const f = obj(o.file)
      const url = str(o.url) || str(f.uri) || str(f.fileWithUri)
      const name = str(o.filename) || str(f.name)
      if (url) return `[${name || 'file'}](${url})`
      if (o.raw !== undefined || f.bytes !== undefined || f.fileWithBytes !== undefined) return `(file ${name || 'attachment'})`
      return ''
    })
    .filter(Boolean)
    .join('\n')
}

export function textParts(text: string, v: A2aVersion): Json[] {
  return v === '1.0' ? [{ text, mediaType: 'text/plain' }] : [{ kind: 'text', text }]
}

export function newMessage(text: string, v: A2aVersion, role: 'user' | 'agent', extra: Json = {}): Json {
  const m: Json = {
    messageId: crypto.randomUUID(),
    role: v === '1.0' ? (role === 'user' ? 'ROLE_USER' : 'ROLE_AGENT') : role,
    parts: textParts(text, v),
    ...extra
  }
  if (v === '0.3') m.kind = 'message'
  return m
}

/** Pull the task (or a direct message) out of a send/get result. */
export function unwrapResult(result: unknown): { task?: Json; message?: Json } {
  const r = obj(result)
  if (r.task) return { task: obj(r.task) }
  if (r.message) return { message: obj(r.message) }
  if (r.kind === 'task' || (r.id && r.status)) return { task: r }
  if (r.kind === 'message' || r.parts) return { message: r }
  return {}
}

/** The answer of a finished task: its artifacts, else its status message. */
export function taskText(task: Json): string {
  const fromArtifacts = arr(task.artifacts)
    .map((a) => partsText(obj(a).parts))
    .filter(Boolean)
    .join('\n\n')
  return fromArtifacts || partsText(obj(obj(task.status).message).parts)
}

// -------------------------------------------------------------------- card

/** Normalize an Agent Card of either version. Throws if it is not one. */
export function parseCard(raw: unknown, cardUrl: string): A2aCard {
  const c = obj(raw)
  const name = str(c.name)
  if (!name) throw new Error('not an A2A Agent Card (no name)')
  // 1.0: supportedInterfaces[] {url, protocolBinding, protocolVersion}
  const ifaces = arr(c.supportedInterfaces).map(obj)
  const v1 = ifaces.find((i) => /jsonrpc/i.test(str(i.protocolBinding)) && /^1\./.test(str(i.protocolVersion)))
  const v03 = ifaces.find((i) => /jsonrpc/i.test(str(i.protocolBinding)))
  let endpoint = ''
  let version: A2aVersion = '0.3'
  if (v1) {
    endpoint = str(v1.url)
    version = '1.0'
  } else if (str(c.url) && (!c.preferredTransport || /jsonrpc/i.test(str(c.preferredTransport)))) {
    endpoint = str(c.url)
    version = /^1\./.test(str(c.protocolVersion)) ? '1.0' : '0.3'
  } else if (v03) {
    endpoint = str(v03.url)
    version = /^1\./.test(str(v03.protocolVersion)) ? '1.0' : '0.3'
  } else {
    const extra = arr(c.additionalInterfaces).map(obj).find((i) => /jsonrpc/i.test(str(i.transport)))
    if (extra) endpoint = str(extra.url)
  }
  if (!endpoint) throw new Error('the Agent Card offers no JSON-RPC endpoint')
  return {
    name,
    description: str(c.description),
    endpoint: new URL(endpoint, cardUrl).toString(),
    version,
    streaming: !!obj(c.capabilities).streaming,
    skills: arr(c.skills)
      .map(obj)
      .map((s) => ({ name: str(s.name) || str(s.id), description: str(s.description) }))
      .filter((s) => s.name)
  }
}

/** Card URLs to try for what the user entered (base URL or the card itself). */
function cardUrls(input: string): string[] {
  const u = new URL(input.trim())
  if (/\.json$/i.test(u.pathname)) return [u.toString()]
  const base = u.toString().replace(/\/+$/, '')
  return [base + CARD_PATH, u.origin + CARD_PATH, base + OLD_CARD_PATH, u.origin + OLD_CARD_PATH].filter(
    (x, i, all) => all.indexOf(x) === i
  )
}

function headers(auth: string | undefined, v?: A2aVersion): Record<string, string> {
  const h: Record<string, string> = { accept: 'application/json' }
  if (v) {
    h['content-type'] = 'application/json'
    h['A2A-Version'] = v
  }
  const a = auth?.trim()
  if (a) h.authorization = /^(bearer|basic)\s/i.test(a) ? a : `Bearer ${a}`
  return h
}

export async function fetchCard(input: string, auth?: string, timeoutMs = 10_000): Promise<A2aCard> {
  let last: unknown = null
  for (const url of cardUrls(input)) {
    try {
      const res = await fetch(url, { headers: headers(auth), signal: AbortSignal.timeout(timeoutMs) })
      if (!res.ok) {
        last = new Error(`${url}: HTTP ${res.status}`)
        continue
      }
      return parseCard(await res.json(), url)
    } catch (e) {
      last = e
    }
  }
  throw last instanceof Error ? last : new Error('Agent Card not found')
}

// ------------------------------------------------------------------ client

export class A2aError extends Error {
  constructor(
    message: string,
    public code?: number
  ) {
    super(message)
  }
}

const METHODS = {
  '1.0': { send: 'SendMessage', get: 'GetTask', cancel: 'CancelTask' },
  '0.3': { send: 'message/send', get: 'tasks/get', cancel: 'tasks/cancel' }
} as const

export async function rpc(
  card: A2aCard,
  auth: string | undefined,
  method: string,
  params: Json,
  signal?: AbortSignal
): Promise<unknown> {
  const res = await fetch(card.endpoint, {
    method: 'POST',
    headers: headers(auth, card.version),
    body: JSON.stringify({ jsonrpc: '2.0', id: crypto.randomUUID(), method, params }),
    signal
  })
  const text = await res.text()
  let body: Json
  try {
    body = obj(JSON.parse(text))
  } catch {
    throw new A2aError(`HTTP ${res.status}: ${text.slice(0, 300)}`)
  }
  if (body.error) {
    const e = obj(body.error)
    throw new A2aError(str(e.message) || 'A2A error', typeof e.code === 'number' ? e.code : undefined)
  }
  if (!res.ok) throw new A2aError(`HTTP ${res.status}`)
  return body.result
}

export interface SendOutcome {
  state: A2aState
  text: string
  contextId?: string
  taskId?: string
}

/**
 * Send one message and wait for the outcome. The task is polled (GetTask)
 * until it reaches a final or interrupted state; status messages along the
 * way are passed to `onProgress`. Aborting the signal cancels the task.
 */
export async function sendAndWait(
  card: A2aCard,
  auth: string | undefined,
  text: string,
  opts: { contextId?: string; signal?: AbortSignal; onProgress?: (text: string) => void; pollMs?: number } = {}
): Promise<SendOutcome> {
  const v = card.version
  const m = METHODS[v]
  const message = newMessage(text, v, 'user', opts.contextId ? { contextId: opts.contextId } : {})
  const configuration: Json =
    v === '1.0' ? { returnImmediately: true, acceptedOutputModes: ['text/plain'] } : { blocking: false, acceptedOutputModes: ['text/plain'] }
  const first = unwrapResult(await rpc(card, auth, m.send, { message, configuration }, opts.signal))
  if (first.message) {
    return { state: 'completed', text: partsText(first.message.parts), contextId: str(first.message.contextId) || opts.contextId }
  }
  let task = first.task
  if (!task) throw new A2aError('empty A2A result')
  const id = str(task.id)
  let lastNote = ''
  const pollMs = opts.pollMs ?? 2000
  for (;;) {
    const state = normState(obj(task.status).state)
    if (TERMINAL.includes(state)) {
      return { state, text: taskText(task), contextId: str(task.contextId) || opts.contextId, taskId: id }
    }
    const note = partsText(obj(obj(task.status).message).parts)
    if (note && note !== lastNote) {
      lastNote = note
      opts.onProgress?.(note)
    }
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, pollMs)
      opts.signal?.addEventListener(
        'abort',
        () => {
          clearTimeout(timer)
          reject(new A2aError('cancelled'))
        },
        { once: true }
      )
    }).catch(async (e) => {
      await rpc(card, auth, m.cancel, { id }).catch(() => {})
      throw e
    })
    const got = unwrapResult(await rpc(card, auth, m.get, { id }, opts.signal))
    if (got.task) task = got.task
  }
}
