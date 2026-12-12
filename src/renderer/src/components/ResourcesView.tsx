import { useEffect, useState, type ReactNode } from 'react'
import {
  ChevronDown,
  ChevronRight,
  FolderInput,
  FolderOpen,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Wrench
} from 'lucide-react'
import type { AppState, McpServerView, McpTransport, NewMcpServer, SkillInfo } from '@shared/types'
import { Button, cx, Field, inputCls, joinArgs, Modal, splitArgs, Toggle } from '../ui'

type Tab = 'skills' | 'mcp'

const errMsg = (e: unknown): string =>
  e instanceof Error ? e.message.replace(/^Error invoking remote method '\w+': (Error: )?/, '') : String(e)

export function ResourcesView({ state }: { state: AppState }): ReactNode {
  const [tab, setTab] = useState<Tab>('skills')
  const [dialog, setDialog] = useState<
    | { kind: 'newSkill' }
    | { kind: 'editSkill'; name: string }
    | { kind: 'mcp'; server?: McpServerView }
    | null
  >(null)
  const [notice, setNotice] = useState('')

  const flash = (s: string): void => {
    setNotice(s)
    setTimeout(() => setNotice(''), 3500)
  }

  const importSkills = async (): Promise<void> => {
    try {
      const n = await window.api.importSkills()
      if (n) flash(`已导入 ${n} 个技能`)
    } catch (e) {
      flash(errMsg(e))
    }
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="drag border-b border-line/80 px-6 pt-4">
        <div className="hud mb-0.5">// capability matrix</div>
        <div className="flex items-end justify-between">
          <div>
            <div className="font-semibold">技能与 MCP</div>
            <div className="text-xs text-muted">所有 Agent 共享：任务里会附带技能目录和工具列表，Agent 按需自动调用</div>
          </div>
          <div className="no-drag flex gap-1.5 pb-1">
            {tab === 'skills' ? (
              <>
                <Button onClick={() => void importSkills()}>
                  <FolderInput size={15} /> 导入文件夹
                </Button>
                <Button variant="primary" onClick={() => setDialog({ kind: 'newSkill' })}>
                  <Plus size={15} /> 新建技能
                </Button>
              </>
            ) : (
              <Button variant="primary" onClick={() => setDialog({ kind: 'mcp' })}>
                <Plus size={15} /> 添加 MCP 服务
              </Button>
            )}
          </div>
        </div>
        <div className="no-drag mt-3 flex gap-5">
          <TabButton active={tab === 'skills'} onClick={() => setTab('skills')} icon={<Sparkles size={14} />}>
            Skills 技能 <Count n={state.skills.length} />
          </TabButton>
          <TabButton active={tab === 'mcp'} onClick={() => setTab('mcp')} icon={<Wrench size={14} />}>
            MCP 服务 <Count n={state.mcpServers.length} />
          </TabButton>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-4xl space-y-2.5 p-6">
          {notice && (
            <div className="rise rounded-lg border border-accent/30 bg-accent/10 px-3 py-2 text-sm text-accent">{notice}</div>
          )}
          {tab === 'skills' ? (
            state.skills.length ? (
              state.skills.map((s) => (
                <SkillCard key={s.name} skill={s} onEdit={() => setDialog({ kind: 'editSkill', name: s.name })} />
              ))
            ) : (
              <Empty
                title="还没有技能"
                desc="技能是一个包含 SKILL.md 的文件夹（name、description 加使用说明，可附带脚本和参考文件）。可以新建，也可以直接导入 ~/.claude/skills 之类的技能目录。"
              />
            )
          ) : state.mcpServers.length ? (
            state.mcpServers.map((s) => (
              <McpCard key={s.id} server={s} onEdit={() => setDialog({ kind: 'mcp', server: s })} />
            ))
          ) : (
            <Empty
              title="还没有 MCP 服务"
              desc="AgentsTeam 作为 MCP 网关统一连接这些服务，所有 Agent 都能通过 Hub 调用它们的工具（工具名为 服务名__工具名）。支持 stdio 命令和 HTTP 地址。"
            />
          )}
        </div>
      </div>

      {dialog?.kind === 'newSkill' && <NewSkillDialog onClose={() => setDialog(null)} />}
      {dialog?.kind === 'editSkill' && <EditSkillDialog name={dialog.name} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'mcp' && <McpDialog server={dialog.server} onClose={() => setDialog(null)} />}
    </div>
  )
}

function TabButton(p: { active: boolean; onClick: () => void; icon: ReactNode; children: ReactNode }): ReactNode {
  return (
    <button
      onClick={p.onClick}
      className={cx(
        '-mb-px flex items-center gap-1.5 border-b-2 pb-2.5 text-sm transition cursor-pointer',
        p.active ? 'border-accent text-fg' : 'border-transparent text-muted hover:text-fg'
      )}
    >
      <span className={p.active ? 'text-accent' : ''}>{p.icon}</span>
      {p.children}
    </button>
  )
}

const Count = ({ n }: { n: number }): ReactNode => (
  <span className="font-mono text-[10.5px] text-muted">{String(n).padStart(2, '0')}</span>
)

function Empty({ title, desc }: { title: string; desc: string }): ReactNode {
  return (
    <div className="glass neon-border rounded-xl p-8 text-center">
      <div className="mb-1.5 font-medium">{title}</div>
      <div className="mx-auto max-w-lg text-sm leading-relaxed text-muted">{desc}</div>
    </div>
  )
}

function SkillCard({ skill, onEdit }: { skill: SkillInfo; onEdit: () => void }): ReactNode {
  const remove = async (): Promise<void> => {
    if (confirm(`删除技能 ${skill.name}？其文件夹会被删除。`)) await window.api.removeSkill(skill.name)
  }
  return (
    <div className={cx('glass rise flex items-start gap-3 rounded-xl p-4 transition', !skill.enabled && 'opacity-55')}>
      <div className="hex mt-0.5 grid size-8 shrink-0 place-items-center bg-accent-2/20 text-accent-2">
        <Sparkles size={15} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[13.5px] font-medium">{skill.name}</span>
          {skill.files.length > 0 && (
            <span className="font-mono text-[10.5px] text-muted">+{skill.files.length} files</span>
          )}
        </div>
        <div className="mt-0.5 line-clamp-2 text-[13px] text-muted">{skill.description || '（没有 description，Agent 不容易判断何时使用）'}</div>
      </div>
      <div className="flex items-center gap-0.5">
        <Button onClick={onEdit} title="编辑 SKILL.md">
          <Pencil size={14} />
        </Button>
        <Button onClick={() => void window.api.revealSkill(skill.name)} title="在文件夹中显示">
          <FolderOpen size={14} />
        </Button>
        <Button variant="danger" onClick={() => void remove()} title="删除">
          <Trash2 size={14} />
        </Button>
        <span className="ml-2">
          <Toggle on={skill.enabled} onChange={(v) => void window.api.setSkillEnabled(skill.name, v)} title="启用" />
        </span>
      </div>
    </div>
  )
}

const MCP_STATUS: Record<McpServerView['status'], [string, string]> = {
  connected: ['已连接', 'bg-ok text-ok dot-glow'],
  connecting: ['连接中', 'bg-warn text-warn dot-glow pulse'],
  error: ['错误', 'bg-bad text-bad dot-glow'],
  disabled: ['已停用', 'bg-slate-600 text-slate-600']
}

function McpCard({ server, onEdit }: { server: McpServerView; onEdit: () => void }): ReactNode {
  const [open, setOpen] = useState(false)
  const [label, dot] = MCP_STATUS[server.status]
  const remove = async (): Promise<void> => {
    if (confirm(`移除 MCP 服务 ${server.name}？`)) await window.api.removeMcpServer(server.id)
  }
  return (
    <div className={cx('glass rise rounded-xl transition', server.status === 'disabled' && 'opacity-55')}>
      <div className="flex items-center gap-3 p-4">
        <button onClick={() => setOpen(!open)} className="text-muted hover:text-fg cursor-pointer">
          {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </button>
        <div className="hex grid size-8 shrink-0 place-items-center bg-accent/15 text-accent">
          <Wrench size={15} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[13.5px] font-medium">{server.name}</span>
            <span className="rounded border border-line px-1.5 font-mono text-[10px] uppercase text-muted">{server.transport}</span>
            <span className="flex items-center gap-1.5 text-[11.5px] text-muted">
              <span className={cx('size-1.5 rounded-full', dot)} />
              {label}
              {server.status === 'connected' && ` · ${server.tools.length} 个工具`}
            </span>
          </div>
          <div className="mt-0.5 truncate font-mono text-[11.5px] text-muted">
            {server.transport === 'stdio' ? `${server.command} ${joinArgs(server.args)}` : server.url}
          </div>
          {server.error && <div className="mt-1 line-clamp-2 text-[12px] text-bad">{server.error}</div>}
        </div>
        <div className="flex items-center gap-0.5">
          <Button onClick={() => void window.api.reconnectMcpServer(server.id)} title="重新连接">
            <RefreshCw size={14} />
          </Button>
          <Button onClick={onEdit} title="编辑">
            <Pencil size={14} />
          </Button>
          <Button variant="danger" onClick={() => void remove()} title="移除">
            <Trash2 size={14} />
          </Button>
          <span className="ml-2">
            <Toggle
              on={server.enabled}
              onChange={(v) => void window.api.updateMcpServer(server.id, { enabled: v })}
              title="启用"
            />
          </span>
        </div>
      </div>
      {open && (
        <div className="border-t border-line/70 px-4 py-3">
          {server.tools.length ? (
            <div className="grid gap-1.5 sm:grid-cols-2">
              {server.tools.map((t) => (
                <div key={t.name} className="rounded-lg border border-line/70 bg-black/20 px-2.5 py-2">
                  <div className="font-mono text-[12px] text-accent">{t.name}</div>
                  <div className="line-clamp-2 text-[12px] text-muted">{t.description}</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-[12.5px] text-muted">没有可用工具（未连接或服务未提供工具）</div>
          )}
        </div>
      )}
    </div>
  )
}

const SKILL_TEMPLATE = `## 何时使用
描述触发这个技能的场景。

## 步骤
1. ...
2. ...

## 注意事项
- ...`

function NewSkillDialog({ onClose }: { onClose: () => void }): ReactNode {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [body, setBody] = useState(SKILL_TEMPLATE)
  const [err, setErr] = useState('')
  const save = async (): Promise<void> => {
    try {
      await window.api.createSkill(name, description, body)
      onClose()
    } catch (e) {
      setErr(errMsg(e))
    }
  }
  return (
    <Modal title="新建技能" onClose={onClose} width={680}>
      <Field label="名称" hint="用作文件夹名，例如 code-review、release-notes">
        <input className={cx(inputCls, 'font-mono')} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="描述：什么时候用（Agent 据此自动选择技能）">
        <input
          className={inputCls}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="例如：审查代码改动时使用，按团队规范给出问题清单"
        />
      </Field>
      <Field label="使用说明（Markdown）">
        <textarea
          className={cx(inputCls, 'h-64 resize-y font-mono text-[12.5px] leading-relaxed')}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      </Field>
      {err && <div className="mb-3 text-sm text-bad">{err}</div>}
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>取消</Button>
        <Button variant="primary" onClick={() => void save()}>
          创建
        </Button>
      </div>
    </Modal>
  )
}

function EditSkillDialog({ name, onClose }: { name: string; onClose: () => void }): ReactNode {
  const [content, setContent] = useState<string | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    window.api.getSkill(name).then(setContent, (e) => setErr(errMsg(e)))
  }, [name])
  const save = async (): Promise<void> => {
    try {
      await window.api.saveSkill(name, content ?? '')
      onClose()
    } catch (e) {
      setErr(errMsg(e))
    }
  }
  return (
    <Modal title={`编辑 ${name}/SKILL.md`} onClose={onClose} width={760}>
      <textarea
        className={cx(inputCls, 'h-[52vh] resize-y font-mono text-[12.5px] leading-relaxed')}
        value={content ?? ''}
        onChange={(e) => setContent(e.target.value)}
        disabled={content === null}
      />
      {err && <div className="mt-3 text-sm text-bad">{err}</div>}
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={onClose}>取消</Button>
        <Button variant="primary" disabled={content === null} onClick={() => void save()}>
          保存
        </Button>
      </div>
    </Modal>
  )
}

/** `KEY=VALUE` (env) or `Key: Value` (headers) lines <-> record. */
function parsePairs(text: string, sep: '=' | ':'): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of text.split('\n')) {
    const i = line.indexOf(sep)
    if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim()
  }
  return out
}
const formatPairs = (r: Record<string, string>, sep: string): string =>
  Object.entries(r)
    .map(([k, v]) => `${k}${sep}${v}`)
    .join('\n')

function McpDialog({ server, onClose }: { server?: McpServerView; onClose: () => void }): ReactNode {
  const [name, setName] = useState(server?.name ?? '')
  const [transport, setTransport] = useState<McpTransport>(server?.transport ?? 'stdio')
  const [command, setCommand] = useState(server?.command ?? 'npx')
  const [args, setArgs] = useState(server ? joinArgs(server.args) : '-y @modelcontextprotocol/server-filesystem /path/to/dir')
  const [env, setEnv] = useState(formatPairs(server?.env ?? {}, '='))
  const [url, setUrl] = useState(server?.url ?? '')
  const [headers, setHeaders] = useState(formatPairs(server?.headers ?? {}, ': '))
  const [err, setErr] = useState('')

  const save = async (): Promise<void> => {
    const cfg: NewMcpServer = {
      name,
      transport,
      command: command.trim(),
      args: splitArgs(args),
      env: parsePairs(env, '='),
      url: url.trim(),
      headers: parsePairs(headers, ':'),
      enabled: server?.enabled ?? true
    }
    try {
      if (server) await window.api.updateMcpServer(server.id, cfg)
      else await window.api.addMcpServer(cfg)
      onClose()
    } catch (e) {
      setErr(errMsg(e))
    }
  }

  return (
    <Modal title={server ? `编辑 ${server.name}` : '添加 MCP 服务'} onClose={onClose} width={620}>
      <Field label="名称" hint="作为工具名前缀，只能包含字母、数字、_ 和 -，例如 github → github__create_issue">
        <input className={cx(inputCls, 'font-mono')} value={name} onChange={(e) => setName(e.target.value)} placeholder="github" />
      </Field>
      <Field label="连接方式">
        <div className="flex gap-1.5">
          {(['stdio', 'http'] as McpTransport[]).map((t) => (
            <button
              key={t}
              onClick={() => setTransport(t)}
              className={cx(
                'rounded-lg border px-3 py-1.5 text-sm cursor-pointer',
                transport === t ? 'border-accent/50 bg-accent/10 text-accent' : 'border-line text-muted hover:text-fg'
              )}
            >
              {t === 'stdio' ? '本地命令 (stdio)' : '远程地址 (HTTP)'}
            </button>
          ))}
        </div>
      </Field>
      {transport === 'stdio' ? (
        <>
          <div className="grid grid-cols-[1fr_2.4fr] gap-3">
            <Field label="命令">
              <input className={cx(inputCls, 'font-mono')} value={command} onChange={(e) => setCommand(e.target.value)} />
            </Field>
            <Field label="参数">
              <input className={cx(inputCls, 'font-mono')} value={args} onChange={(e) => setArgs(e.target.value)} />
            </Field>
          </div>
          <Field label="环境变量（每行 KEY=VALUE）">
            <textarea
              className={cx(inputCls, 'h-20 resize-y font-mono text-[12.5px]')}
              value={env}
              onChange={(e) => setEnv(e.target.value)}
              placeholder="GITHUB_TOKEN=..."
            />
          </Field>
        </>
      ) : (
        <>
          <Field label="URL" hint="Streamable HTTP，自动回退到旧版 SSE">
            <input
              className={cx(inputCls, 'font-mono')}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com/mcp"
            />
          </Field>
          <Field label="请求头（每行 Key: Value）">
            <textarea
              className={cx(inputCls, 'h-20 resize-y font-mono text-[12.5px]')}
              value={headers}
              onChange={(e) => setHeaders(e.target.value)}
              placeholder="Authorization: Bearer ..."
            />
          </Field>
        </>
      )}
      <div className="-mt-1 mb-4 text-xs text-muted/80">密钥保存在本机的 AgentsTeam 数据文件中，不会发给 Agent；Agent 只能通过 Hub 调用工具。</div>
      {err && <div className="mb-3 text-sm text-bad">{err}</div>}
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>取消</Button>
        <Button variant="primary" onClick={() => void save()}>
          {server ? '保存并重连' : '添加并连接'}
        </Button>
      </div>
    </Modal>
  )
}
