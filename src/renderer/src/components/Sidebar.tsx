import type { ReactNode } from 'react'
import { Blocks, Crown, Globe, LayoutGrid, Link2, Plus, Settings, Terminal, Trash2 } from 'lucide-react'
import type { AgentView, AppState, Item } from '@shared/types'
import { useT } from '../i18n'
import { Avatar, CheckBadge, cx, Dots, Logo, StatusDot } from '../ui'

export type Selection = { kind: 'agent'; id: string } | { kind: 'board' } | { kind: 'resources' }

interface Props {
  state: AppState
  selected: Selection | null
  onSelect: (s: Selection) => void
  onAdd: () => void
  onSettings: () => void
}

export function Sidebar({ state, selected, onSelect, onAdd, onSettings }: Props): ReactNode {
  const t = useT()
  const master = state.agents.find((a) => a.isMaster)
  const subs = state.agents.filter((a) => !a.isMaster)
  const isSel = (id: string): boolean => selected?.kind === 'agent' && selected.id === id
  const openTasks = state.items.filter(
    (i) => i.type === 'task' && (i.status === 'queued' || i.status === 'delivered')
  ).length
  const online = state.agents.filter((a) => a.status !== 'offline').length
  const skillCount = state.skills.filter((s) => s.enabled).length
  // What each agent is working on right now (oldest in-progress item).
  const current = new Map<string, Item>()
  for (const i of state.items) {
    if (i.status === 'delivered' && (i.type === 'task' || i.type === 'user_message') && !current.has(i.to)) current.set(i.to, i)
  }
  const busy = state.agents.filter((a) => a.status === 'working').length
  const toolCount = state.mcpServers.reduce((n, s) => n + (s.status === 'connected' ? s.tools.length : 0), 0)

  return (
    <aside className="glass relative flex w-[280px] shrink-0 flex-col border-y-0 border-l-0">
      <div className={cx('drag flex items-center gap-2.5 px-4 pb-4', isMac() ? 'pt-11' : 'pt-4')}>
        <Logo size={30} />
        <div>
          <div className="text-[15px] font-semibold tracking-tight">
            Agents<span className="text-neon">Team</span>
          </div>
          <div className="hud !text-[10.5px] !tracking-[0.1em]">
            {t('side.online', { online, total: state.agents.length })}
            {busy ? ` · ${t('side.active', { n: busy })}` : ''}
          </div>
        </div>
      </div>

      {/* Master agent */}
      <div className="px-3">
        <SectionTitle>{t('side.master')}</SectionTitle>
        {master ? (
          <div className="group relative">
          <button
            onClick={() => onSelect({ kind: 'agent', id: master.id })}
            className={cx(
              'neon-border w-full rounded-xl p-3 text-left transition cursor-pointer',
              master.status === 'working' && 'row-working',
              isSel(master.id) ? 'neon-glow bg-accent/[0.07]' : 'bg-tint/[0.02] hover:bg-accent/[0.05]'
            )}
          >
            <div className="flex items-center gap-3">
              <div className="relative">
                <Avatar agent={master} size={40} working={master.status === 'working'} offline={master.status === 'offline'} />
                <Crown
                  size={14}
                  className="absolute -top-1.5 -right-1.5 rotate-12 fill-warn text-warn drop-shadow-[0_0_4px_#fbbf24]"
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{master.name}</div>
                <AgentMeta agent={master} current={current.get(master.id)} />
              </div>
            </div>
          </button>
          <RemoveButton agent={master} />
          </div>
        ) : (
          <button
            onClick={onAdd}
            className="w-full rounded-xl border border-dashed border-accent/25 p-3 text-left text-sm text-muted transition hover:border-accent/50 hover:text-fg cursor-pointer"
          >
            {t('side.noMaster')}
          </button>
        )}
      </div>

      {/* Sub agents */}
      <div className="mt-5 flex min-h-0 flex-1 flex-col px-3">
        <SectionTitle right={subs.length ? String(subs.length).padStart(2, '0') : undefined}>{t('side.subs')}</SectionTitle>
        <div className="relative -mx-1 flex-1 overflow-y-auto px-1">
          {subs.length > 0 && <div className="absolute top-2 bottom-2 left-[22px] w-px bg-gradient-to-b from-accent/30 via-accent/10 to-transparent" />}
          {subs.map((a) => (
            <div key={a.id} className="group relative">
            <button
              onClick={() => onSelect({ kind: 'agent', id: a.id })}
              className={cx(
                'relative mb-0.5 flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition cursor-pointer',
                a.status === 'working' && 'row-working',
                isSel(a.id) ? 'bg-accent/[0.08] shadow-[inset_2px_0_0_var(--color-accent)]' : 'hover:bg-tint/[0.03]'
              )}
            >
              <Avatar agent={a} size={30} working={a.status === 'working'} offline={a.status === 'offline'} />
              <div className="min-w-0 flex-1">
                <div className={cx('truncate text-sm', a.status === 'offline' && 'text-fg/55')}>{a.name}</div>
                <AgentMeta agent={a} current={current.get(a.id)} />
              </div>
            </button>
            <RemoveButton agent={a} />
            </div>
          ))}
          {!subs.length && master && (
            <div className="px-2 py-3 text-xs leading-relaxed text-muted">
              {t('side.noSubs')}
            </div>
          )}
        </div>
      </div>

      <div className="space-y-0.5 border-t border-line/80 p-3">
        <NavButton
          active={selected?.kind === 'board'}
          onClick={() => onSelect({ kind: 'board' })}
          icon={<LayoutGrid size={16} />}
          label={t('side.board')}
          badge={openTasks ? String(openTasks) : undefined}
        />
        <NavButton
          active={selected?.kind === 'resources'}
          onClick={() => onSelect({ kind: 'resources' })}
          icon={<Blocks size={16} />}
          label={t('side.resources')}
          note={skillCount || toolCount ? `${skillCount} · ${toolCount}` : undefined}
        />
        <NavButton onClick={onAdd} icon={<Plus size={16} />} label={t('side.connect')} />
        <NavButton onClick={onSettings} icon={<Settings size={16} />} label={t('side.settings')} />
        <div
          className="mt-1.5 flex items-center gap-2 rounded-lg border border-line/70 bg-sunken px-2.5 py-1.5 font-mono text-[10.5px] text-muted"
          title={state.hubError ?? t('side.hubRunning')}
        >
          <span className={cx('size-1.5 rounded-full dot-glow', state.hubError ? 'bg-bad text-bad' : 'bg-ok text-ok')} />
          <span className="text-accent/60">HUB</span>
          <span className="truncate">{state.hubError ? 'offline' : state.hubUrl.replace('http://', '')}</span>
        </div>
      </div>
    </aside>
  )
}

function AgentMeta({ agent, current }: { agent: AgentView; current?: Item }): ReactNode {
  const t = useT()
  if (agent.status === 'working') {
    return (
      <div className="mt-0.5 flex items-center gap-1.5 text-[11px]">
        <StatusDot status="working" />
        <span className="shrink-0 font-mono text-warn">
          {t('agent.running')}
          <Dots />
        </span>
        {current && <span className="truncate text-fg/55">{current.content.replace(/\s+/g, ' ')}</span>}
      </div>
    )
  }
  return (
    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted">
      <StatusDot status={agent.status} />
      <span>{t(`status.${agent.status}`)}</span>
      <span className="opacity-40">/</span>
      {agent.kind === 'cli' ? <Terminal size={11} /> : agent.kind === 'a2a' ? <Globe size={11} /> : <Link2 size={11} />}
      <span>{t(agent.kind === 'cli' ? 'kind.cli' : agent.kind === 'a2a' ? 'kind.a2a' : 'kind.prompt')}</span>
      <CheckBadge agent={agent} />
    </div>
  )
}

function SectionTitle({ children, right }: { children: ReactNode; right?: string }): ReactNode {
  return (
    <div className="hud mb-2 flex items-center justify-between px-1">
      <span>{children}</span>
      {right && <span className="text-muted">{right}</span>}
    </div>
  )
}

function NavButton(p: {
  icon: ReactNode
  label: string
  onClick: () => void
  active?: boolean
  badge?: string
  note?: string
}): ReactNode {
  return (
    <button
      onClick={p.onClick}
      className={cx(
        'flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm transition cursor-pointer',
        p.active ? 'bg-accent/[0.08] text-fg shadow-[inset_2px_0_0_var(--color-accent)]' : 'text-fg/70 hover:bg-tint/[0.03] hover:text-fg'
      )}
    >
      <span className={p.active ? 'text-accent' : ''}>{p.icon}</span>
      <span className="flex-1 text-left">{p.label}</span>
      {p.badge && <span className="rounded-full bg-warn/15 px-1.5 font-mono text-[10.5px] text-warn">{p.badge}</span>}
      {p.note && <span className="font-mono text-[10.5px] text-muted">{p.note}</span>}
    </button>
  )
}

export function isMac(): boolean {
  return navigator.userAgent.includes('Mac')
}

/** Hover button to remove an agent, e.g. one that never connected. */
function RemoveButton({ agent }: { agent: AgentView }): ReactNode {
  const t = useT()
  return (
    <button
      title={t('common.remove')}
      onClick={() => {
        if (confirm(t('chat.confirmRemove', { name: agent.name }))) void window.api.removeAgent(agent.id)
      }}
      className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted opacity-0 transition group-hover:opacity-100 hover:bg-bad/10 hover:text-bad focus:opacity-100 cursor-pointer"
    >
      <Trash2 size={14} />
    </button>
  )
}
