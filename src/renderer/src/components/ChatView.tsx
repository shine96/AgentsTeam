import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUp, ArrowUpCircle, ChevronDown, ChevronRight, Copy, Crown, Pencil, Radio, Square, Trash2 } from 'lucide-react'
import { PROTOCOL_VERSION, type AgentView, type AppState, type Item } from '@shared/types'
import { useT } from '../i18n'
import { Markdown } from './Markdown'
import { Avatar, Button, CheckBadge, ItemBadge, ProtocolBadge, StatusDot, cx, timeAgo } from '../ui'

interface Props {
  state: AppState
  agent: AgentView
  onShowPrompt: () => void
  onEdit: () => void
}

export function ChatView({ state, agent, onShowPrompt, onEdit }: Props): ReactNode {
  const t = useT()
  const items = state.items.filter(
    (i) => i.to === agent.id && (i.type === 'user_message' || i.type === 'task')
  )
  const byId = new Map(state.agents.map((a) => [a.id, a]))
  const scroller = useRef<HTMLDivElement>(null)
  const last = items[items.length - 1]
  const lastKey = last ? `${last.id}:${last.status}:${last.progress.length}` : ''

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' })
  }, [lastKey, agent.id])

  const remove = async (): Promise<void> => {
    if (confirm(t('chat.confirmRemove', { name: agent.name }))) await window.api.removeAgent(agent.id)
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="@container drag flex items-center gap-3 border-b border-line/80 bg-bg/40 px-6 py-3.5 backdrop-blur">
        <Avatar agent={agent} size={36} working={agent.status === 'working'} offline={agent.status === 'offline'} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate font-semibold">{agent.name}</span>
            {agent.isMaster && (
              <span className="flex items-center gap-1 rounded border border-warn/30 bg-warn/10 px-1.5 py-px font-mono text-[10.5px] text-warn">
                <Crown size={11} /> {t('chat.masterBadge')}
              </span>
            )}
          </div>
          <div className="flex min-w-0 items-center gap-1.5 whitespace-nowrap text-xs text-muted">
            <StatusDot status={agent.status} />
            {t(`status.${agent.status}`)}
            <span className="opacity-40">·</span>
            <CheckBadge agent={agent} withText />
            {agent.kind === 'prompt' && (agent.protocol ?? 1) < PROTOCOL_VERSION && agent.lastSeen > 0 && (
              <>
                <span className="opacity-40">·</span>
                <ProtocolBadge agent={agent} />
              </>
            )}
            {agent.description && <span className="truncate">· {agent.description}</span>}
          </div>
        </div>
        <div className="no-drag flex items-center gap-1">
          <Button
            onClick={() => void window.api.verifyAgent(agent.id)}
            disabled={agent.check?.status === 'pending'}
            title={t('check.run')}
          >
            <Radio size={15} /> <span className="hidden @4xl:inline">{t('check.run')}</span>
          </Button>
          {!agent.isMaster && (
            <Button onClick={() => void window.api.setMaster(agent.id)} title={t('chat.makeMaster')}>
              <Crown size={15} /> <span className="hidden @4xl:inline">{t('chat.makeMaster')}</span>
            </Button>
          )}
          {agent.kind === 'prompt' && agent.via === 'acp' && (agent.protocol ?? 1) < PROTOCOL_VERSION && agent.lastSeen > 0 && (
            <Button
              onClick={() => void window.api.sendUpgrade(agent.id)}
              disabled={agent.upgrade?.status === 'sent' && agent.upgrade.protocol === PROTOCOL_VERSION}
              title={t('proto.resendHint')}
            >
              <ArrowUpCircle size={15} /> <span className="hidden @4xl:inline">{t('proto.resend')}</span>
            </Button>
          )}
          {agent.kind === 'prompt' && (
            <Button onClick={onShowPrompt} title={t('chat.joinPrompt')}>
              <Copy size={15} /> <span className="hidden @4xl:inline">{t('chat.joinPrompt')}</span>
            </Button>
          )}
          <Button onClick={onEdit} title={t('common.edit')}>
            <Pencil size={15} />
          </Button>
          <Button variant="danger" onClick={() => void remove()} title={t('common.remove')}>
            <Trash2 size={15} />
          </Button>
        </div>
      </header>

      <div ref={scroller} className="flex-1 overflow-y-auto">
        <div className="w-full px-8 py-6">
          {agent.kind === 'prompt' && agent.lastSeen === 0 && <JoinHint agent={agent} onShow={onShowPrompt} />}
          {!items.length && (
            <div className="mt-16 text-center text-sm text-muted">
              {agent.isMaster
                ? t('chat.emptyMaster')
                : t('chat.emptySub')}
            </div>
          )}
          {items.map((it) => (
            <Exchange key={it.id} item={it} agent={agent} state={state} byId={byId} />
          ))}
        </div>
      </div>

      <Composer agent={agent} />
    </div>
  )
}

function JoinHint({ agent, onShow }: { agent: AgentView; onShow: () => void }): ReactNode {
  const t = useT()
  return (
    <div className="glass neon-border scanline mb-6 rounded-xl p-4 text-sm">
      <div className="hud mb-1">{t('chat.awaitHud')}</div>
      <div className="font-medium">{t('chat.await', { name: agent.name })}</div>
      <div className="mt-1 text-muted">
        {t('chat.awaitDesc')}
      </div>
      <div className="mt-3 flex items-center gap-2">
        <Button variant="primary" onClick={onShow}>
          <Copy size={14} /> {t('chat.getPrompt')}
        </Button>
        <Button
          variant="danger"
          onClick={() => {
            if (confirm(t('chat.confirmRemove', { name: agent.name }))) void window.api.removeAgent(agent.id)
          }}
        >
          <Trash2 size={14} /> {t('chat.removeAgent')}
        </Button>
      </div>
    </div>
  )
}

function Exchange({
  item,
  agent,
  state,
  byId
}: {
  item: Item
  agent: AgentView
  state: AppState
  byId: Map<string, AgentView>
}): ReactNode {
  const t = useT()
  const sender = item.from === 'user' ? null : byId.get(item.from)
  const subtasks = state.items.filter((i) => i.type === 'task' && i.parentId === item.id)
  const active = item.status === 'queued' || item.status === 'delivered'

  return (
    <div className="rise mb-7">
      {/* Incoming: from the user (right) or a task from another agent (card) */}
      {item.from === 'user' ? (
        <div className="flex justify-end">
          <Markdown
            text={item.content}
            className="max-w-[85%] rounded-2xl rounded-br-sm border border-accent/20 bg-gradient-to-br from-accent/[0.14] to-accent-2/[0.10] px-4 py-2.5 text-[14px] leading-relaxed shadow-[0_8px_30px_-14px_rgba(34,211,238,.5)]"
          />
        </div>
      ) : (
        <div className="glass rounded-xl p-3.5">
          <div className="mb-1.5 flex items-center gap-2 text-xs text-muted">
            {sender && <Avatar agent={sender} size={18} />}
            <span>{t('chat.taskFrom', { name: sender?.name ?? item.from })}</span>
            <span>· {timeAgo(item.createdAt, t)}</span>
          </div>
          <Markdown text={item.content} className="text-[14px] leading-relaxed" />
        </div>
      )}

      {/* The agent's side */}
      <div className="mt-3 flex gap-3">
        <Avatar agent={agent} size={26} />
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex items-center gap-2 text-xs text-muted">
            <span className="text-fg/80">{agent.name}</span>
            <ItemBadge status={item.status} />
            {active && (
              <button
                onClick={() => void window.api.cancelItem(item.id)}
                className="flex items-center gap-1 hover:text-bad cursor-pointer"
              >
                <Square size={10} /> {t('common.cancel')}
              </button>
            )}
          </div>

          {item.progress.map((p, i) => (
            <Markdown key={i} text={p.text} className="mb-1 border-l-2 border-accent/30 pl-3 text-[13px] text-muted" />
          ))}

          {subtasks.length > 0 && (
            <div className="my-2 space-y-1.5">
              {subtasks.map((t) => (
                <SubtaskRow key={t.id} task={t} agent={byId.get(t.to)} />
              ))}
            </div>
          )}

          {item.reply ? (
            <Markdown
              text={item.reply}
              className={cx(
                'text-[14px] leading-relaxed',
                item.status === 'failed' && 'text-bad',
                item.status === 'cancelled' && 'text-muted'
              )}
            />
          ) : (
            active && (
              <div className="text-sm text-muted">
                <span className="pulse font-mono text-[12.5px] text-accent/80">
                  {item.status === 'queued'
                    ? agent.status === 'offline'
                      ? t('chat.queuedOffline')
                      : t('chat.queued')
                    : subtasks.some((t) => t.status === 'queued' || t.status === 'delivered')
                      ? t('chat.waitingSubs')
                      : t('chat.processing')}
                </span>
              </div>
            )
          )}
        </div>
      </div>
    </div>
  )
}

function SubtaskRow({ task, agent }: { task: Item; agent?: AgentView }): ReactNode {
  const [open, setOpen] = useState(false)
  return (
    <div className={cx('glass rounded-lg', task.status === 'delivered' && 'row-working')}>
      <button
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] cursor-pointer"
      >
        {open ? <ChevronDown size={14} className="text-muted" /> : <ChevronRight size={14} className="text-muted" />}
        {agent && <Avatar agent={agent} size={18} working={task.status === 'delivered'} />}
        <span className="shrink-0 text-fg/90">{agent?.name ?? task.to}</span>
        <span className="min-w-0 flex-1 truncate text-muted">{task.content}</span>
        <ItemBadge status={task.status} />
      </button>
      {open && (
        <div className="selectable space-y-2 border-t border-line px-3 py-2.5 text-[13px]">
          <Markdown text={task.content} className="text-muted" />
          {task.progress.map((p, i) => (
            <Markdown key={i} text={p.text} className="border-l-2 border-line pl-2 text-muted" />
          ))}
          {task.reply && <Markdown text={task.reply} />}
        </div>
      )}
    </div>
  )
}

function Composer({ agent }: { agent: AgentView }): ReactNode {
  const t = useT()
  const [text, setText] = useState('')
  const [err, setErr] = useState('')
  const ref = useRef<HTMLTextAreaElement>(null)

  useEffect(() => ref.current?.focus(), [agent.id])

  const send = async (): Promise<void> => {
    const t = text.trim()
    if (!t) return
    try {
      await window.api.sendMessage(agent.id, t)
      setText('')
      setErr('')
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div className="px-8 pb-5">
      <div className="relative mx-auto w-full max-w-3xl">
        {/* Theme effects may pile snow on this edge. */}
        <div data-snow-surface className="glass-strong neon-border flex items-end gap-2 rounded-2xl px-4 py-3 transition focus-within:shadow-[0_0_0_3px_rgba(34,211,238,.10),0_10px_40px_-12px_rgba(34,211,238,.45)]">
          <textarea
            ref={ref}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                void send()
              }
            }}
            rows={Math.min(8, Math.max(1, text.split('\n').length))}
            placeholder={t(agent.isMaster ? 'chat.placeholderMaster' : 'chat.placeholderSub', { name: agent.name })}
            className="max-h-60 flex-1 resize-none bg-transparent text-[14px] leading-6 outline-none placeholder:text-muted/60"
          />
          <button
            onClick={() => void send()}
            disabled={!text.trim()}
            className="btn-neon grid size-8 shrink-0 place-items-center rounded-full transition disabled:opacity-30 cursor-pointer"
          >
            <ArrowUp size={16} />
          </button>
        </div>
        <div className="mt-1.5 px-1 font-mono text-[10.5px] text-muted">
          {err ? <span className="text-bad">{err}</span> : t('chat.hint')}
        </div>
      </div>
    </div>
  )
}
