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
import { useT } from '../i18n'
import { Button, cx, Field, inputCls, joinArgs, Modal, splitArgs, Toggle } from '../ui'

type Tab = 'skills' | 'mcp'

const errMsg = (e: unknown): string =>
  e instanceof Error ? e.message.replace(/^Error invoking remote method '\w+': (Error: )?/, '') : String(e)

export function ResourcesView({ state }: { state: AppState }): ReactNode {
  const t = useT()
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
      if (n) flash(t('res.imported', { n }))
    } catch (e) {
      flash(errMsg(e))
    }
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="drag border-b border-line/80 px-6 pt-4">
        <div className="hud mb-0.5">{t('res.hud')}</div>
        <div className="flex items-end justify-between">
          <div>
            <div className="font-semibold">{t('res.title')}</div>
            <div className="text-xs text-muted">{t('res.desc')}</div>
          </div>
          <div className="no-drag flex gap-1.5 pb-1">
            {tab === 'skills' ? (
              <>
                <Button onClick={() => void importSkills()}>
                  <FolderInput size={15} /> {t('res.importFolder')}
                </Button>
                <Button variant="primary" onClick={() => setDialog({ kind: 'newSkill' })}>
                  <Plus size={15} /> {t('res.newSkill')}
                </Button>
              </>
            ) : (
              <Button variant="primary" onClick={() => setDialog({ kind: 'mcp' })}>
                <Plus size={15} /> {t('res.addMcp')}
              </Button>
            )}
          </div>
        </div>
        <div className="no-drag mt-3 flex gap-5">
          <TabButton active={tab === 'skills'} onClick={() => setTab('skills')} icon={<Sparkles size={14} />}>
            {t('res.tabSkills')} <Count n={state.skills.length} />
          </TabButton>
          <TabButton active={tab === 'mcp'} onClick={() => setTab('mcp')} icon={<Wrench size={14} />}>
            {t('res.tabMcp')} <Count n={state.mcpServers.length} />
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
                title={t('res.noSkills')}
                desc={t('res.noSkillsDesc')}
              />
            )
          ) : state.mcpServers.length ? (
            state.mcpServers.map((s) => (
              <McpCard key={s.id} server={s} onEdit={() => setDialog({ kind: 'mcp', server: s })} />
            ))
          ) : (
            <Empty
              title={t('res.noMcp')}
              desc={t('res.noMcpDesc')}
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
  const t = useT()
  const remove = async (): Promise<void> => {
    if (confirm(t('res.confirmDeleteSkill', { name: skill.name }))) await window.api.removeSkill(skill.name)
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
            <span className="font-mono text-[10.5px] text-muted">{t('res.files', { n: skill.files.length })}</span>
          )}
        </div>
        <div className="mt-0.5 line-clamp-2 text-[13px] text-muted">{skill.description || t('res.noDescription')}</div>
      </div>
      <div className="flex items-center gap-0.5">
        <Button onClick={onEdit} title={t('res.editSkill')}>
          <Pencil size={14} />
        </Button>
        <Button onClick={() => void window.api.revealSkill(skill.name)} title={t('res.reveal')}>
          <FolderOpen size={14} />
        </Button>
        <Button variant="danger" onClick={() => void remove()} title={t('common.delete')}>
          <Trash2 size={14} />
        </Button>
        <span className="ml-2">
          <Toggle on={skill.enabled} onChange={(v) => void window.api.setSkillEnabled(skill.name, v)} title={t('common.enable')} />
        </span>
      </div>
    </div>
  )
}

const MCP_STATUS: Record<McpServerView['status'], string> = {
  connected: 'bg-ok text-ok dot-glow',
  connecting: 'bg-warn text-warn dot-glow pulse',
  error: 'bg-bad text-bad dot-glow',
  disabled: 'bg-slate-600 text-slate-600'
}

function McpCard({ server, onEdit }: { server: McpServerView; onEdit: () => void }): ReactNode {
  const t = useT()
  const [open, setOpen] = useState(false)
  const label = t(`mcp.${server.status}`)
  const dot = MCP_STATUS[server.status]
  const remove = async (): Promise<void> => {
    if (confirm(t('mcp.confirmRemove', { name: server.name }))) await window.api.removeMcpServer(server.id)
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
              {server.status === 'connected' && ` · ${t('mcp.tools', { n: server.tools.length })}`}
            </span>
          </div>
          <div className="mt-0.5 truncate font-mono text-[11.5px] text-muted">
            {server.transport === 'stdio' ? `${server.command} ${joinArgs(server.args)}` : server.url}
          </div>
          {server.error && <div className="mt-1 line-clamp-2 text-[12px] text-bad">{server.error}</div>}
        </div>
        <div className="flex items-center gap-0.5">
          <Button onClick={() => void window.api.reconnectMcpServer(server.id)} title={t('mcp.reconnect')}>
            <RefreshCw size={14} />
          </Button>
          <Button onClick={onEdit} title={t('common.edit')}>
            <Pencil size={14} />
          </Button>
          <Button variant="danger" onClick={() => void remove()} title={t('common.remove')}>
            <Trash2 size={14} />
          </Button>
          <span className="ml-2">
            <Toggle
              on={server.enabled}
              onChange={(v) => void window.api.updateMcpServer(server.id, { enabled: v })}
              title={t('common.enable')}
            />
          </span>
        </div>
      </div>
      {open && (
        <div className="border-t border-line/70 px-4 py-3">
          {server.tools.length ? (
            <div className="grid gap-1.5 sm:grid-cols-2">
              {server.tools.map((tool) => (
                <div key={tool.name} className="rounded-lg border border-line/70 bg-black/20 px-2.5 py-2">
                  <div className="font-mono text-[12px] text-accent">{tool.name}</div>
                  <div className="line-clamp-2 text-[12px] text-muted">{tool.description}</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-[12.5px] text-muted">{t('mcp.noTools')}</div>
          )}
        </div>
      )}
    </div>
  )
}

function NewSkillDialog({ onClose }: { onClose: () => void }): ReactNode {
  const t = useT()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [body, setBody] = useState(t('skill.template'))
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
    <Modal title={t('skill.newTitle')} onClose={onClose} width={680}>
      <Field label={t('common.name')} hint={t('skill.nameHint')}>
        <input className={cx(inputCls, 'font-mono')} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label={t('skill.desc')}>
        <input
          className={inputCls}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={t('skill.descPh')}
        />
      </Field>
      <Field label={t('skill.body')}>
        <textarea
          className={cx(inputCls, 'h-64 resize-y font-mono text-[12.5px] leading-relaxed')}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      </Field>
      {err && <div className="mb-3 text-sm text-bad">{err}</div>}
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button variant="primary" onClick={() => void save()}>
          {t('common.create')}
        </Button>
      </div>
    </Modal>
  )
}

function EditSkillDialog({ name, onClose }: { name: string; onClose: () => void }): ReactNode {
  const t = useT()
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
    <Modal title={t('skill.editTitle', { name })} onClose={onClose} width={760}>
      <textarea
        className={cx(inputCls, 'h-[52vh] resize-y font-mono text-[12.5px] leading-relaxed')}
        value={content ?? ''}
        onChange={(e) => setContent(e.target.value)}
        disabled={content === null}
      />
      {err && <div className="mt-3 text-sm text-bad">{err}</div>}
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button variant="primary" disabled={content === null} onClick={() => void save()}>
          {t('common.save')}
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
  const t = useT()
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
    <Modal title={server ? t('mcp.editTitle', { name: server.name }) : t('res.addMcp')} onClose={onClose} width={620}>
      <Field label={t('common.name')} hint={t('mcp.nameHint')}>
        <input className={cx(inputCls, 'font-mono')} value={name} onChange={(e) => setName(e.target.value)} placeholder="github" />
      </Field>
      <Field label={t('mcp.transport')}>
        <div className="flex gap-1.5">
          {(['stdio', 'http'] as McpTransport[]).map((tr) => (
            <button
              key={tr}
              onClick={() => setTransport(tr)}
              className={cx(
                'rounded-lg border px-3 py-1.5 text-sm cursor-pointer',
                transport === tr ? 'border-accent/50 bg-accent/10 text-accent' : 'border-line text-muted hover:text-fg'
              )}
            >
              {tr === 'stdio' ? t('mcp.stdio') : t('mcp.http')}
            </button>
          ))}
        </div>
      </Field>
      {transport === 'stdio' ? (
        <>
          <div className="grid grid-cols-[1fr_2.4fr] gap-3">
            <Field label={t('common.command')}>
              <input className={cx(inputCls, 'font-mono')} value={command} onChange={(e) => setCommand(e.target.value)} />
            </Field>
            <Field label={t('common.args')}>
              <input className={cx(inputCls, 'font-mono')} value={args} onChange={(e) => setArgs(e.target.value)} />
            </Field>
          </div>
          <Field label={t('mcp.env')}>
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
          <Field label="URL" hint={t('mcp.urlHint')}>
            <input
              className={cx(inputCls, 'font-mono')}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com/mcp"
            />
          </Field>
          <Field label={t('mcp.headers')}>
            <textarea
              className={cx(inputCls, 'h-20 resize-y font-mono text-[12.5px]')}
              value={headers}
              onChange={(e) => setHeaders(e.target.value)}
              placeholder="Authorization: Bearer ..."
            />
          </Field>
        </>
      )}
      <div className="-mt-1 mb-4 text-xs text-muted/80">{t('mcp.secretsNote')}</div>
      {err && <div className="mb-3 text-sm text-bad">{err}</div>}
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button variant="primary" onClick={() => void save()}>
          {server ? t('mcp.saveReconnect') : t('mcp.addConnect')}
        </Button>
      </div>
    </Modal>
  )
}
