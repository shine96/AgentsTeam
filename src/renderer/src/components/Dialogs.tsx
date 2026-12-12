import { useEffect, useState, type ReactNode } from 'react'
import { Check, Copy, Link2, Terminal } from 'lucide-react'
import type { AgentKind, AgentView, AppState, CliConfig } from '@shared/types'
import { Button, cx, Field, inputCls, joinArgs, Modal, splitArgs } from '../ui'

interface Preset {
  id: string
  label: string
  name: string
  command: string
  args: string[]
  hint: string
}

/** Defaults for well-known agent CLIs; every field stays editable. */
const PRESETS: Preset[] = [
  {
    id: 'claude',
    label: 'Claude Code',
    name: 'Claude',
    command: 'claude',
    args: ['-p', '--permission-mode', 'acceptEdits', '--mcp-config', '{mcp_config}', '--allowedTools', 'mcp__agentsteam'],
    hint: '提示词通过 stdin 传入 claude -p；{mcp_config} 会自动接入 AgentsTeam 的 MCP（技能 + 共享 MCP 工具）。需要运行命令时可改用 --permission-mode bypassPermissions（请自行评估风险）。'
  },
  {
    id: 'codex',
    label: 'Codex CLI',
    name: 'Codex',
    command: 'codex',
    args: ['exec', '--skip-git-repo-check', '-'],
    hint: 'codex exec - 从 stdin 读取提示词。可加 --full-auto 允许它在工作目录内改文件。'
  },
  {
    id: 'gemini',
    label: 'Gemini CLI',
    name: 'Gemini',
    command: 'gemini',
    args: [],
    hint: '提示词通过 stdin 传入，gemini 以非交互模式运行。可加 --yolo 自动批准工具调用。'
  },
  {
    id: 'custom',
    label: '自定义',
    name: '',
    command: '',
    args: [],
    hint: '任意命令行程序：默认把提示词写入 stdin；参数里写 {prompt} 则改为作为参数传入，{mcp_url} / {mcp_config} 替换为 AgentsTeam 的 MCP 地址 / 配置 JSON。标准输出即为回复。'
  }
]

export function AgentDialog({
  agent,
  onClose,
  onCreated
}: {
  agent?: AgentView
  onClose: () => void
  onCreated?: (a: AgentView) => void
}): ReactNode {
  const editing = !!agent
  const [kind, setKind] = useState<AgentKind>(agent?.kind ?? 'prompt')
  const [preset, setPreset] = useState<Preset>(PRESETS[0])
  const [name, setName] = useState(agent?.name ?? '')
  const [description, setDescription] = useState(agent?.description ?? '')
  const [command, setCommand] = useState(agent?.cli?.command ?? PRESETS[0].command)
  const [args, setArgs] = useState(joinArgs(agent?.cli?.args ?? PRESETS[0].args))
  const [cwd, setCwd] = useState(agent?.cli?.cwd ?? '')
  const [timeoutSec, setTimeoutSec] = useState(agent?.cli?.timeoutSec ?? 1800)
  const [err, setErr] = useState('')

  const pick = (p: Preset): void => {
    setPreset(p)
    setCommand(p.command)
    setArgs(joinArgs(p.args))
    if (!name || PRESETS.some((x) => x.name === name)) setName(p.name)
  }

  const submit = async (): Promise<void> => {
    const cli: CliConfig | undefined =
      kind === 'cli' ? { command: command.trim(), args: splitArgs(args), cwd: cwd.trim(), timeoutSec } : undefined
    try {
      if (agent) {
        await window.api.updateAgent(agent.id, { name, description, cli })
        onClose()
      } else {
        const a = await window.api.addAgent({ name, kind, description, cli })
        onCreated?.(a)
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message.replace(/^Error invoking remote method '\w+': (Error: )?/, '') : String(e))
    }
  }

  return (
    <Modal title={editing ? `编辑 ${agent.name}` : '接入 Agent'} onClose={onClose}>
      {!editing && (
        <div className="mb-5 grid grid-cols-2 gap-2">
          <KindCard
            active={kind === 'prompt'}
            onClick={() => setKind('prompt')}
            icon={<Link2 size={18} />}
            title="提示词接入"
            desc="生成一条提示词，粘贴到任意 Agent 客户端即可接入"
          />
          <KindCard
            active={kind === 'cli'}
            onClick={() => setKind('cli')}
            icon={<Terminal size={18} />}
            title="CLI 托管"
            desc="由 AgentsTeam 直接启动本机的 Agent 命令行"
          />
        </div>
      )}

      {kind === 'cli' && !editing && (
        <Field label="预设">
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                onClick={() => pick(p)}
                className={cx(
                  'rounded-lg border px-3 py-1.5 text-sm cursor-pointer',
                  preset.id === p.id ? 'border-accent/50 bg-accent/10 text-accent' : 'border-line text-muted hover:text-fg'
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
        </Field>
      )}

      <Field label="名称">
        <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="例如 Claude、前端工程师" />
      </Field>
      <Field label="擅长什么（主 Agent 据此分派任务）">
        <input
          className={inputCls}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="例如 前端开发、写测试、代码审查、文档翻译"
        />
      </Field>

      {kind === 'cli' && (
        <>
          <div className="grid grid-cols-[1fr_2fr] gap-3">
            <Field label="命令">
              <input className={cx(inputCls, 'font-mono')} value={command} onChange={(e) => setCommand(e.target.value)} />
            </Field>
            <Field label="参数">
              <input className={cx(inputCls, 'font-mono')} value={args} onChange={(e) => setArgs(e.target.value)} />
            </Field>
          </div>
          {!editing && <div className="-mt-2 mb-4 text-xs text-muted/80">{preset.hint}</div>}
          <Field label="工作目录" hint="Agent 在这个目录里干活，留空为用户主目录">
            <input className={cx(inputCls, 'font-mono')} value={cwd} onChange={(e) => setCwd(e.target.value)} placeholder="/path/to/project" />
          </Field>
          <Field label="单次超时（秒，0 为不限）">
            <input
              type="number"
              min={0}
              className={inputCls}
              value={timeoutSec}
              onChange={(e) => setTimeoutSec(Math.max(0, Number(e.target.value) || 0))}
            />
          </Field>
        </>
      )}

      {err && <div className="mb-3 text-sm text-bad">{err}</div>}
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>取消</Button>
        <Button variant="primary" onClick={() => void submit()}>
          {editing ? '保存' : kind === 'prompt' ? '生成接入提示词' : '接入'}
        </Button>
      </div>
    </Modal>
  )
}

function KindCard(p: { active: boolean; onClick: () => void; icon: ReactNode; title: string; desc: string }): ReactNode {
  return (
    <button
      onClick={p.onClick}
      className={cx(
        'rounded-xl border p-3.5 text-left transition cursor-pointer',
        p.active ? 'border-accent/50 bg-accent/[0.08] shadow-[0_0_24px_-8px_rgba(34,211,238,.6)]' : 'border-line hover:border-accent/25 hover:bg-white/[0.02]'
      )}
    >
      <div className={cx('mb-1 flex items-center gap-2 font-medium', p.active && 'text-accent')}>
        {p.icon}
        {p.title}
      </div>
      <div className="text-xs leading-relaxed text-muted">{p.desc}</div>
    </button>
  )
}

export function PromptDialog({ agent, onClose }: { agent: AgentView; onClose: () => void }): ReactNode {
  const [prompt, setPrompt] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    void window.api.getJoinPrompt(agent.id).then(setPrompt)
  }, [agent.id])

  const copy = async (): Promise<void> => {
    await window.api.copy(prompt)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <Modal title={`${agent.name} 的接入提示词`} onClose={onClose} width={720}>
      <p className="mb-3 text-sm text-muted">
        把下面这段提示词完整粘贴到 Claude Code、Codex CLI、Gemini CLI、Cursor 等能执行命令的 Agent 客户端里发送。它会连接到本机 Hub，循环领取任务并汇报结果。提示词里带有专属 token，请勿外传。
      </p>
      <pre className="selectable max-h-[46vh] overflow-auto whitespace-pre-wrap rounded-xl border border-accent/15 bg-[#03060c] p-4 font-mono text-xs leading-relaxed text-accent/85 shadow-[inset_0_0_40px_rgba(34,211,238,.05)]">
        {prompt}
      </pre>
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={onClose}>关闭</Button>
        <Button variant="primary" onClick={() => void copy()}>
          {copied ? <Check size={15} /> : <Copy size={15} />}
          {copied ? '已复制' : '复制提示词'}
        </Button>
      </div>
    </Modal>
  )
}

export function SettingsDialog({ state, onClose }: { state: AppState; onClose: () => void }): ReactNode {
  const [port, setPort] = useState(state.settings.port)
  const [lan, setLan] = useState(state.settings.lan)
  const [saving, setSaving] = useState(false)

  const save = async (): Promise<void> => {
    setSaving(true)
    await window.api.updateSettings({ port, lan })
    setSaving(false)
    onClose()
  }

  return (
    <Modal title="设置" onClose={onClose} width={480}>
      <Field label="Hub 端口" hint={state.hubError ?? `当前地址：${state.hubUrl}`}>
        <input
          type="number"
          className={inputCls}
          value={port}
          min={1024}
          max={65535}
          onChange={(e) => setPort(Number(e.target.value) || 7788)}
        />
      </Field>
      <label className="mb-5 flex cursor-pointer items-start gap-3">
        <input type="checkbox" checked={lan} onChange={(e) => setLan(e.target.checked)} className="mt-1" />
        <div>
          <div className="text-sm">允许局域网内的 Agent 接入</div>
          <div className="text-xs text-muted">
            监听 0.0.0.0，其他电脑上的 Agent 也能连接。修改后需要给提示词接入的 Agent 重新发送提示词。
          </div>
        </div>
      </label>
      <div className="mb-5 border-t border-line pt-4">
        <Button
          variant="danger"
          className="-ml-3"
          onClick={() => {
            if (confirm('清空所有已结束的对话和任务记录？进行中的不受影响。')) void window.api.clearHistory()
          }}
        >
          清空历史记录
        </Button>
      </div>
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>取消</Button>
        <Button variant="primary" disabled={saving} onClick={() => void save()}>
          保存
        </Button>
      </div>
    </Modal>
  )
}
