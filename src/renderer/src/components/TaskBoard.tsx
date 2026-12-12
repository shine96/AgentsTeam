import type { ReactNode } from 'react'
import type { AppState, Item, ItemStatus } from '@shared/types'
import { Avatar, cx, ItemBadge, timeAgo } from '../ui'

const COLUMNS: { title: string; statuses: ItemStatus[] }[] = [
  { title: '排队中', statuses: ['queued'] },
  { title: '进行中', statuses: ['delivered'] },
  { title: '已完成', statuses: ['done'] },
  { title: '失败 / 取消', statuses: ['failed', 'cancelled'] }
]

export function TaskBoard({ state }: { state: AppState }): ReactNode {
  const tasks = state.items.filter((i) => i.type === 'task').reverse()
  const byId = new Map(state.agents.map((a) => [a.id, a]))

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="drag border-b border-line/80 px-6 py-4">
        <div className="hud mb-0.5">// mission control</div>
        <div className="font-semibold">任务看板</div>
        <div className="text-xs text-muted">主 Agent 分派给子 Agent 的全部任务</div>
      </header>
      <div className="grid min-h-0 flex-1 grid-cols-4 gap-3 overflow-hidden p-4">
        {COLUMNS.map((col) => {
          const list = tasks.filter((t) => col.statuses.includes(t.status))
          return (
            <div key={col.title} className="glass flex min-h-0 flex-col rounded-xl">
              <div className="flex items-center justify-between border-b border-line/60 px-3 py-2.5 text-xs text-muted">
                <span>{col.title}</span>
                <span className="font-mono text-accent/70">{String(list.length).padStart(2, '0')}</span>
              </div>
              <div className="flex-1 space-y-2 overflow-y-auto p-2">
                {list.map((t) => (
                  <Card key={t.id} task={t} from={byId.get(t.from)?.name ?? '用户'} to={byId.get(t.to)} />
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Card({ task, from, to }: { task: Item; from: string; to?: { id: string; name: string } }): ReactNode {
  return (
    <div
      className={cx(
        'selectable rise rounded-lg border border-line bg-[#070b15]/80 p-3 text-[13px] transition hover:border-accent/30',
        task.status === 'delivered' && 'row-working border-warn/25'
      )}
    >
      <div className="mb-2 flex items-center gap-2">
        {to && <Avatar agent={to} size={20} working={task.status === 'delivered'} />}
        <span className="truncate font-medium">{to?.name ?? task.to}</span>
        <span className="ml-auto">
          <ItemBadge status={task.status} />
        </span>
      </div>
      <div className="line-clamp-4 whitespace-pre-wrap text-fg/85">{task.content}</div>
      {task.reply && (
        <div className="mt-2 line-clamp-3 whitespace-pre-wrap border-t border-line pt-2 text-muted">{task.reply}</div>
      )}
      <div className="mt-2 font-mono text-[10.5px] text-muted">
        {from} → {to?.name ?? task.to} · {timeAgo(task.createdAt)}
      </div>
    </div>
  )
}
