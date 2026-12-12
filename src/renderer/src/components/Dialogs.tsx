import { useEffect, useState, type ReactNode } from 'react'
import { Check, Copy, FolderInput, Link2, RefreshCw, Terminal, X } from 'lucide-react'
import { displayVersion, LANGS, type LangSetting, type MessageKey } from '@shared/i18n'
import type { AgentKind, AgentView, AppState, CliConfig, ThemeSetting } from '@shared/types'
import { useT } from '../i18n'
import { Button, cx, Field, inputCls, joinArgs, Modal, splitArgs } from '../ui'

interface Preset {
  id: string
  label: string
  name: string
  command: string
  args: string[]
  hint: MessageKey
}

/** Defaults for well-known agent CLIs; every field stays editable. */
const PRESETS: Preset[] = [
  {
    id: 'claude',
    label: 'Claude Code',
    name: 'Claude',
    command: 'claude',
    args: ['-p', '--permission-mode', 'acceptEdits', '--mcp-config', '{mcp_config}', '--allowedTools', 'mcp__agentsteam'],
    hint: 'preset.claude'
  },
  {
    id: 'codex',
    label: 'Codex CLI',
    name: 'Codex',
    command: 'codex',
    args: ['exec', '--skip-git-repo-check', '-'],
    hint: 'preset.codex'
  },
  {
    id: 'gemini',
    label: 'Gemini CLI',
    name: 'Gemini',
    command: 'gemini',
    args: [],
    hint: 'preset.gemini'
  },
  // Agents from China. Their CLIs take the prompt as an argument; on Windows
  // AgentsTeam hands it over through a temporary file (see cli-runner.ts).
  {
    id: 'deepseek',
    label: 'DeepSeek Harness',
    name: 'DeepSeek',
    command: 'dsh',
    args: ['--profile', 'headless'],
    hint: 'preset.deepseek'
  },
  {
    id: 'workbuddy',
    label: 'WorkBuddy',
    name: 'WorkBuddy',
    command: 'codebuddy',
    args: ['-p', '{prompt}'],
    hint: 'preset.workbuddy'
  },
  {
    id: 'minimax',
    label: 'MiniMax Code',
    name: 'MiniMax',
    command: 'mcode',
    args: ['exec', '--permission', 'smart', '{prompt}'],
    hint: 'preset.minimax'
  },
  {
    id: 'kimi',
    label: 'Kimi Code',
    name: 'Kimi',
    command: 'kimi',
    args: ['-p', '{prompt}'],
    hint: 'preset.kimi'
  },
  {
    id: 'zcode',
    label: 'ZCode',
    name: 'ZCode',
    command: 'zcode',
    args: ['-p', '{prompt}'],
    hint: 'preset.zcode'
  },
  {
    id: 'qoder',
    label: 'Qoder',
    name: 'Qoder',
    command: 'qodercli',
    args: ['-p', '{prompt}'],
    hint: 'preset.qoder'
  },
  {
    id: 'qodercn',
    label: 'Qoder CN',
    name: 'Qoder CN',
    command: 'qoderclicn',
    args: ['-p', '{prompt}'],
    hint: 'preset.qodercn'
  },
  {
    id: 'custom',
    label: '',
    name: '',
    command: '',
    args: [],
    hint: 'preset.custom'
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
  const t = useT()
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
    <Modal title={editing ? t('agent.editTitle', { name: agent.name }) : t('agent.connect')} onClose={onClose}>
      {!editing && (
        <div className="mb-5 grid grid-cols-2 gap-2">
          <KindCard
            active={kind === 'prompt'}
            onClick={() => setKind('prompt')}
            icon={<Link2 size={18} />}
            title={t('agent.promptTitle')}
            desc={t('agent.promptDesc')}
          />
          <KindCard
            active={kind === 'cli'}
            onClick={() => setKind('cli')}
            icon={<Terminal size={18} />}
            title={t('agent.cliTitle')}
            desc={t('agent.cliDesc')}
          />
        </div>
      )}

      {kind === 'cli' && !editing && (
        <Field label={t('agent.preset')}>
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
                {p.label || t('agent.presetCustom')}
              </button>
            ))}
          </div>
        </Field>
      )}

      <Field label={t('common.name')}>
        <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('agent.namePh')} />
      </Field>
      <Field label={t('agent.skills')}>
        <input
          className={inputCls}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={t('agent.skillsPh')}
        />
      </Field>

      {kind === 'cli' && (
        <>
          <div className="grid grid-cols-[1fr_2fr] gap-3">
            <Field label={t('common.command')}>
              <input className={cx(inputCls, 'font-mono')} value={command} onChange={(e) => setCommand(e.target.value)} />
            </Field>
            <Field label={t('common.args')}>
              <input className={cx(inputCls, 'font-mono')} value={args} onChange={(e) => setArgs(e.target.value)} />
            </Field>
          </div>
          {!editing && <div className="-mt-2 mb-4 text-xs text-muted/80">{t(preset.hint)}</div>}
          <Field label={t('agent.cwd')} hint={t('agent.cwdHint')}>
            <input className={cx(inputCls, 'font-mono')} value={cwd} onChange={(e) => setCwd(e.target.value)} placeholder="/path/to/project" />
          </Field>
          <Field label={t('agent.timeout')}>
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
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button variant="primary" onClick={() => void submit()}>
          {editing ? t('common.save') : kind === 'prompt' ? t('agent.generate') : t('agent.add')}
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
        p.active ? 'border-accent/50 bg-accent/[0.08] shadow-[0_0_24px_-8px_rgba(34,211,238,.6)]' : 'border-line hover:border-accent/25 hover:bg-tint/[0.02]'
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
  const t = useT()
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
    <Modal title={t('prompt.title', { name: agent.name })} onClose={onClose} width={720}>
      <p className="mb-3 text-sm text-muted">
        {t('prompt.desc')}
      </p>
      <pre className="selectable max-h-[46vh] overflow-auto whitespace-pre-wrap rounded-xl border border-accent/15 bg-field p-4 font-mono text-xs leading-relaxed text-accent/85 shadow-[inset_0_0_40px_rgba(34,211,238,.05)]">
        {prompt}
      </pre>
      <div className="mt-4 flex justify-end gap-2">
        <Button onClick={onClose}>{t('common.close')}</Button>
        <Button variant="primary" onClick={() => void copy()}>
          {copied ? <Check size={15} /> : <Copy size={15} />}
          {copied ? t('prompt.copied') : t('prompt.copy')}
        </Button>
      </div>
    </Modal>
  )
}

const THEMES: { id: ThemeSetting; swatch: [string, string] }[] = [
  { id: 'system', swatch: ['#f4f7fb', '#05070d'] },
  { id: 'dark', swatch: ['#05070d', '#22d3ee'] },
  { id: 'light', swatch: ['#f4f7fb', '#0891b2'] },
  { id: 'midnight', swatch: ['#0b0716', '#c084fc'] },
  { id: 'forest', swatch: ['#050d0b', '#34d399'] }
]

export function SettingsDialog({ state, onClose }: { state: AppState; onClose: () => void }): ReactNode {
  const t = useT()
  const [port, setPort] = useState(state.settings.port)
  const [lan, setLan] = useState(state.settings.lan)
  const [language, setLanguage] = useState<LangSetting>(state.settings.language)
  const [autoUpdate, setAutoUpdate] = useState(state.settings.autoUpdate)
  const [saving, setSaving] = useState(false)
  const u = state.update

  const save = async (): Promise<void> => {
    setSaving(true)
    await window.api.updateSettings({ port, lan, language, autoUpdate })
    setSaving(false)
    onClose()
  }

  const updateText = ((): string => {
    switch (u.status) {
      case 'disabled':
        return t('update.disabled')
      case 'checking':
        return t('update.checking')
      case 'none':
        return t('update.none')
      case 'available':
        return t('update.available', { v: displayVersion(u.version) })
      case 'downloading':
        return t('update.downloading', { v: displayVersion(u.version), p: u.percent })
      case 'ready':
        return t('update.readyIdle', { v: displayVersion(u.version) })
      case 'installing':
        return t('update.installing')
      case 'error':
        return t('update.error', { e: u.error ?? '' })
      default:
        return ''
    }
  })()

  return (
    <Modal title={t('settings.title')} onClose={onClose} width={520}>
      <Field label={t('settings.language')}>
        <div className="flex flex-wrap gap-1.5">
          {([{ id: 'system', label: t('settings.langSystem') }, ...LANGS] as { id: LangSetting; label: string }[]).map(
            (l) => (
              <button
                key={l.id}
                onClick={() => setLanguage(l.id)}
                className={cx(
                  'rounded-lg border px-3 py-1.5 text-sm cursor-pointer',
                  language === l.id ? 'border-accent/50 bg-accent/10 text-accent' : 'border-line text-muted hover:text-fg'
                )}
              >
                {l.label}
              </button>
            )
          )}
        </div>
      </Field>

      <Field label={t('settings.theme')}>
        <div className="flex flex-wrap gap-1.5">
          {[
            ...THEMES.map((th) => ({ id: th.id, label: t(`theme.${th.id}` as MessageKey), swatch: th.swatch, plugin: undefined })),
            ...state.themes
              .filter((p) => p.available)
              .map((p) => ({ id: p.id, label: p.name[state.lang] ?? p.name.en, swatch: p.swatch, plugin: p }))
          ].map((th) => (
            <div key={th.id} className="group relative">
              <button
                onClick={() => void window.api.updateSettings({ theme: th.id })}
                className={cx(
                  'flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm cursor-pointer',
                  (state.settings.theme ?? 'dark') === th.id
                    ? 'border-accent/50 bg-accent/10 text-accent'
                    : 'border-line text-muted hover:text-fg'
                )}
              >
                <span
                  className="size-3.5 rounded-full border border-line"
                  style={{ background: `linear-gradient(135deg, ${th.swatch[0]} 50%, ${th.swatch[1]} 50%)` }}
                />
                {th.label}
                {th.plugin?.window && (
                  <span className="rounded bg-bad/15 px-1 text-[10px] font-medium text-bad">{t('theme.limited')}</span>
                )}
              </button>
              {th.plugin && !th.plugin.builtin && (
                <button
                  title={t('common.delete')}
                  onClick={() => {
                    if (confirm(t('theme.confirmRemove', { name: th.label }))) void window.api.removeTheme(th.id)
                  }}
                  className="absolute -top-1.5 -right-1.5 hidden size-4 place-items-center rounded-full border border-line bg-panel text-muted group-hover:grid hover:text-bad cursor-pointer"
                >
                  <X size={10} />
                </button>
              )}
            </div>
          ))}
          <button
            onClick={() => {
              void window.api
                .importThemes()
                .then((n) => n && alert(t('theme.imported', { n })))
                .catch((e: unknown) => alert(e instanceof Error ? e.message : String(e)))
            }}
            className="flex items-center gap-1.5 rounded-lg border border-dashed border-line px-3 py-1.5 text-sm text-muted hover:border-accent/40 hover:text-fg cursor-pointer"
          >
            <FolderInput size={14} /> {t('theme.import')}
          </button>
        </div>
      </Field>

      <Field label={t('settings.port')} hint={state.hubError ?? t('settings.address', { url: state.hubUrl })}>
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
        <input type="checkbox" checked={lan} onChange={(e) => setLan(e.target.checked)} className="mt-1 accent-[var(--color-accent)]" />
        <div>
          <div className="text-sm">{t('settings.lan')}</div>
          <div className="text-xs text-muted">{t('settings.lanHint')}</div>
        </div>
      </label>

      <div className="mb-5 border-t border-line pt-4">
        <div className="mb-2 flex items-center justify-between">
          <div className="text-[12.5px] text-muted">{t('settings.updates')}</div>
          <div className="font-mono text-[11px] text-muted">{t('settings.version', { v: displayVersion(u.current) })}</div>
        </div>
        <label className="mb-3 flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={autoUpdate}
            onChange={(e) => setAutoUpdate(e.target.checked)}
            className="mt-1 accent-[var(--color-accent)]"
          />
          <div>
            <div className="text-sm">{t('settings.autoUpdate')}</div>
            <div className="text-xs text-muted">{t('settings.autoUpdateHint')}</div>
          </div>
        </label>
        <div className="flex items-center gap-3">
          <Button
            className="shrink-0 whitespace-nowrap border border-line"
            disabled={u.status === 'disabled' || u.status === 'checking' || u.status === 'downloading'}
            onClick={() => void window.api.checkForUpdates()}
          >
            <RefreshCw size={14} className={u.status === 'checking' ? 'animate-spin' : ''} /> {t('settings.checkNow')}
          </Button>
          <span className={cx('min-w-0 truncate text-xs', u.status === 'error' ? 'text-bad' : 'text-muted')} title={updateText}>
            {updateText}
          </span>
        </div>
      </div>

      <div className="mb-5 border-t border-line pt-4">
        <Button
          variant="danger"
          className="-ml-3"
          onClick={() => {
            if (confirm(t('settings.confirmClear'))) void window.api.clearHistory()
          }}
        >
          {t('settings.clear')}
        </Button>
      </div>
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button variant="primary" disabled={saving} onClick={() => void save()}>
          {t('common.save')}
        </Button>
      </div>
    </Modal>
  )
}
