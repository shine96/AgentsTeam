import { useEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react'
import { Check, ChevronDown, Loader2, ShieldAlert, ShieldCheck, ShieldQuestion, X } from 'lucide-react'
import { PROTOCOL_VERSION, type AgentStatus, type AgentView, type ItemStatus } from '@shared/types'
import { useT, type T } from './i18n'

export const cx = (...c: (string | false | null | undefined)[]): string => c.filter(Boolean).join(' ')

export function Button({
  variant = 'ghost',
  className,
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' }): ReactNode {
  return (
    <button
      {...p}
      className={cx(
        'inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm transition disabled:opacity-40 disabled:pointer-events-none cursor-pointer',
        variant === 'primary' && 'btn-neon',
        variant === 'ghost' && 'text-fg/75 hover:bg-accent/10 hover:text-fg',
        variant === 'danger' && 'text-bad hover:bg-bad/10',
        className
      )}
    />
  )
}

const STATUS_COLOR: Record<AgentStatus, string> = {
  offline: 'bg-slate-600 text-slate-600',
  idle: 'bg-ok text-ok dot-glow',
  working: 'bg-warn text-warn dot-glow pulse'
}

export function StatusDot({ status }: { status: AgentStatus }): ReactNode {
  return <span className={cx('inline-block size-2 rounded-full shrink-0', STATUS_COLOR[status])} />
}

// Gold (#fbbf24) is reserved for the working state.
const PALETTE = ['#22d3ee', '#a78bfa', '#38bdf8', '#34f5c5', '#f472b6', '#818cf8', '#2dd4bf']
export function colorOf(id: string): string {
  let h = 0
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return PALETTE[h % PALETTE.length]
}

/** Hexagonal avatar with a neon rim; `working` animates it, `offline` dims it. */
export function Avatar({
  agent,
  size = 32,
  working = false,
  offline = false
}: {
  agent: Pick<AgentView, 'id' | 'name'>
  size?: number
  working?: boolean
  offline?: boolean
}): ReactNode {
  const c = colorOf(agent.id)
  const rim = working ? '#fbbf24' : c
  const vars = { '--rim': rim } as CSSProperties
  return (
    <div
      className={cx('relative shrink-0', working && 'avatar-working', offline && !working && 'agent-offline')}
      style={{
        ...vars,
        width: size,
        height: size,
        // Class-based filters (pulse, offline dimming) must not be overridden inline.
        filter: working || offline ? undefined : `drop-shadow(0 0 ${size / 6}px ${c}66)`
      }}
    >
      {working && <div className="hex avatar-ripple" />}
      <div
        className={cx('hex relative grid size-full place-items-center', working && 'hex-rim-active')}
        style={{ background: c }}
      >
        <div
          className="hex grid place-items-center font-mono font-semibold"
          style={{
            width: size - (working ? 4 : 3),
            height: size - (working ? 4 : 3),
            background: `linear-gradient(160deg, var(--avatar-a), var(--avatar-b))`,
            color: working ? 'var(--color-warn)' : c,
            fontSize: size * 0.4
          }}
        >
          {agent.name.slice(0, 1).toUpperCase()}
        </div>
      </div>
    </div>
  )
}

/** Animated ellipsis. */
export function Dots(): ReactNode {
  return (
    <span className="dots">
      <span>.</span>
      <span>.</span>
      <span>.</span>
    </span>
  )
}

/** App logo: master core with orbiting sub agents. */
export function Logo({ size = 28 }: { size?: number }): ReactNode {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" style={{ filter: 'drop-shadow(0 0 6px rgba(34,211,238,.55))' }}>
      <defs>
        <linearGradient id="lg-neon" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#67e8f9" />
          <stop offset="1" stopColor="#a78bfa" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="22" fill="none" stroke="url(#lg-neon)" strokeOpacity=".35" strokeWidth="1.5" strokeDasharray="2 4" />
      <g stroke="url(#lg-neon)" strokeWidth="2.5" strokeLinecap="round">
        <line x1="32" y1="32" x2="32" y2="10" />
        <line x1="32" y1="32" x2="51" y2="43" />
        <line x1="32" y1="32" x2="13" y2="43" />
      </g>
      <circle cx="32" cy="10" r="4.5" style={{ fill: 'var(--color-bg)' }} stroke="#67e8f9" strokeWidth="2" />
      <circle cx="51" cy="43" r="4.5" style={{ fill: 'var(--color-bg)' }} stroke="#a78bfa" strokeWidth="2" />
      <circle cx="13" cy="43" r="4.5" style={{ fill: 'var(--color-bg)' }} stroke="#7dd3fc" strokeWidth="2" />
      <polygon points="32,21 41.5,26.5 41.5,37.5 32,43 22.5,37.5 22.5,26.5" style={{ fill: 'var(--logo-core)' }} stroke="url(#lg-neon)" strokeWidth="2.5" strokeLinejoin="round" />
      <polygon points="32,27 36.5,29.5 36.5,34.5 32,37 27.5,34.5 27.5,29.5" fill="url(#lg-neon)" />
    </svg>
  )
}

const ITEM_STATUS: Record<ItemStatus, string> = {
  queued: 'text-muted border-line bg-tint/[0.02]',
  delivered: 'text-warn border-warn/30 bg-warn/5',
  done: 'text-ok border-ok/30 bg-ok/5',
  failed: 'text-bad border-bad/30 bg-bad/5',
  cancelled: 'text-muted border-line bg-tint/[0.02]'
}

export function ItemBadge({ status }: { status: ItemStatus }): ReactNode {
  const t = useT()
  const label = t(`item.${status}`)
  const cls = ITEM_STATUS[status]
  return <span className={cx('rounded border px-1.5 py-px font-mono text-[10.5px] tracking-wide shrink-0', cls)}>{label}</span>
}

export function Toggle({ on, onChange, title }: { on: boolean; onChange: (v: boolean) => void; title?: string }): ReactNode {
  return (
    <button
      title={title}
      onClick={() => onChange(!on)}
      className={cx(
        'relative h-5 w-9 shrink-0 rounded-full border transition cursor-pointer',
        on ? 'border-accent/50 bg-accent/25 shadow-[0_0_12px_rgba(34,211,238,.35)]' : 'border-line bg-tint/[0.04]'
      )}
    >
      <span
        className={cx(
          'absolute top-0.5 size-3.5 rounded-full transition-all',
          on ? 'left-[18px] bg-accent shadow-[0_0_8px_var(--color-accent)]' : 'left-0.5 bg-slate-500'
        )}
      />
    </button>
  )
}

export function Modal({
  title,
  onClose,
  children,
  width = 560,
  flush = false
}: {
  title: string
  onClose: () => void
  children: ReactNode
  width?: number
  /** Let the content handle its own padding (e.g. a sidebar layout). */
  flush?: boolean
}): ReactNode {
  return (
    // No backdrop blur here: a full-window blur is redone on every frame that
    // anything behind it moves (snow, previews, working agents), and on slower
    // GPUs the dialog then stops repainting while still taking clicks.
    <div className="fixed inset-0 z-50 grid place-items-center bg-overlay/75" onMouseDown={onClose}>
      <div
        className="glass-strong neon-border neon-glow rise max-h-[88vh] overflow-auto rounded-2xl"
        style={{ width, backdropFilter: 'none', backgroundColor: 'var(--color-bg)' }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold">
            <span className="size-1.5 rounded-full bg-accent shadow-[0_0_8px_var(--color-accent)]" />
            {title}
          </h2>
          <button className="text-muted hover:text-fg cursor-pointer" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <div className={flush ? '' : 'p-5'}>{children}</div>
      </div>
    </div>
  )
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }): ReactNode {
  return (
    <label className="mb-4 block">
      <div className="mb-1.5 text-[12.5px] text-muted">{label}</div>
      {children}
      {hint && <div className="mt-1 text-xs text-muted/80">{hint}</div>}
    </label>
  )
}

export const inputCls =
  'w-full rounded-lg border border-line bg-field/80 px-3 py-2 text-sm outline-none transition focus:border-accent/60 focus:shadow-[0_0_0_3px_rgba(34,211,238,.12)] placeholder:text-slate-600'

export function timeAgo(ts: number, t: T): string {
  const s = Math.floor((Date.now() - ts) / 1000)
  if (s < 60) return t('time.now')
  if (s < 3600) return t('time.minutes', { n: Math.floor(s / 60) })
  if (s < 86400) return t('time.hours', { n: Math.floor(s / 3600) })
  return new Date(ts).toLocaleDateString()
}

/** Split a command line into args, honouring single/double quotes. */
export function splitArgs(s: string): string[] {
  const out: string[] = []
  const re = /"((?:[^"\\]|\\.)*)"|'([^']*)'|(\S+)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(s))) out.push(m[1]?.replace(/\\(.)/g, '$1') ?? m[2] ?? m[3])
  return out
}

export function joinArgs(a: string[]): string {
  return a.map((x) => (/[\s"']/.test(x) || !x ? `"${x.replace(/(["\\])/g, '\\$1')}"` : x)).join(' ')
}

/** Result of the two-way connectivity check of an agent. */
export function CheckBadge({ agent, withText = false }: { agent: AgentView; withText?: boolean }): ReactNode {
  const t = useT()
  const c = agent.check
  let icon: ReactNode
  let text: string
  let cls: string
  if (!c) {
    icon = <ShieldQuestion size={12} />
    text = t('check.none')
    cls = 'text-muted'
  } else if (c.status === 'pending') {
    icon = <Loader2 size={12} className="animate-spin" />
    text = agent.status === 'offline' ? t('check.waiting') : t('check.pending')
    cls = agent.status === 'offline' ? 'text-muted' : 'text-accent'
  } else if (c.status === 'ok') {
    icon = <ShieldCheck size={12} />
    text = t('check.ok') + (c.ms !== undefined ? ` · ${t('check.rtt', { s: c.ms < 1000 ? `${c.ms} ms` : `${(c.ms / 1000).toFixed(1)} s` })}` : '')
    cls = 'text-ok'
  } else {
    icon = <ShieldAlert size={12} />
    const retry =
      agent.status === 'offline'
        ? t('check.retryOnConnect')
        : c.retryAt
          ? t('check.retryIn', { s: fmtWait(c.retryAt - Date.now()) })
          : ''
    text = t('check.failed') + (c.error ? `：${c.error}` : '') + (retry ? ` · ${retry}` : '')
    cls = 'text-bad'
  }
  return (
    <span className={cx('inline-flex min-w-0 items-center gap-1', cls)} title={text}>
      <span className="shrink-0">{icon}</span>
      {withText && <span className="truncate">{text}</span>}
    </span>
  )
}

function fmtWait(ms: number): string {
  const s = Math.max(1, Math.round(ms / 1000))
  return s < 60 ? `${s} s` : `${Math.round(s / 60)} min`
}

export interface DropdownOption<V extends string> {
  value: V
  label: ReactNode
  /** Shown before the label, e.g. a color swatch. */
  icon?: ReactNode
  /** Shown after the label, e.g. a "limited" tag. */
  extra?: ReactNode
}

/** A styled single-choice dropdown (native <select> cannot show swatches). */
export function Dropdown<V extends string>({
  value,
  options,
  onChange
}: {
  value: V
  options: DropdownOption<V>[]
  onChange: (v: V) => void
}): ReactNode {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const cur = options.find((o) => o.value === value) ?? options[0]

  useEffect(() => {
    if (!open) return
    const off = (e: MouseEvent): void => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', off)
    document.addEventListener('keydown', esc, true)
    return () => {
      document.removeEventListener('mousedown', off)
      document.removeEventListener('keydown', esc, true)
    }
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={cx(inputCls, 'flex items-center gap-2 text-left cursor-pointer', open && 'border-accent/60')}
      >
        {cur?.icon}
        <span className="min-w-0 flex-1 truncate">{cur?.label}</span>
        {cur?.extra}
        <ChevronDown size={15} className={cx('shrink-0 text-muted transition', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="glass-strong absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-auto rounded-lg border border-line p-1 shadow-xl">
          {options.map((o) => (
            <button
              type="button"
              key={o.value}
              onClick={() => {
                onChange(o.value)
                setOpen(false)
              }}
              className={cx(
                'flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm cursor-pointer',
                o.value === value ? 'bg-accent/10 text-accent' : 'hover:bg-tint/[0.06]'
              )}
            >
              {o.icon}
              <span className="min-w-0 flex-1 truncate">{o.label}</span>
              {o.extra}
              {o.value === value && <Check size={14} className="shrink-0" />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/**
 * Shown when a prompt agent still connects the old way (e.g. after an app
 * update): whether it was sent the new instructions and what it answered.
 */
export function ProtocolBadge({ agent }: { agent: AgentView }): ReactNode {
  const t = useT()
  if (agent.kind !== 'prompt' || !agent.lastSeen || (agent.protocol ?? 1) >= PROTOCOL_VERSION) return null
  const u = agent.upgrade?.protocol === PROTOCOL_VERSION ? agent.upgrade : undefined
  const text = agent.via !== 'acp'
    ? t('proto.legacy')
    : !u
    ? t('proto.stale')
    : u.status === 'sent'
      ? t('proto.sent')
      : u.status === 'done'
        ? t('proto.answered', { reply: u.reply ?? '' })
        : t('proto.failed')
  return (
    <span className="inline-flex min-w-0 items-center gap-1 text-warn" title={text}>
      <ShieldAlert size={12} className="shrink-0" />
      <span className="truncate">{text}</span>
    </span>
  )
}
