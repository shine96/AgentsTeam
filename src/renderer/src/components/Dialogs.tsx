import { useEffect, useState, type ReactNode } from 'react'
import { Check, Copy, Database, FolderInput, Languages, Link2, Network, Palette, RefreshCw, Terminal, Trash2 } from 'lucide-react'
import { displayVersion, LANGS, type LangSetting, type MessageKey } from '@shared/i18n'
import type { AgentKind, AgentView, AppState, CliConfig, ThemePlugin, ThemeSetting } from '@shared/types'
import { useT } from '../i18n'
import { Button, cx, Dropdown, Field, inputCls, joinArgs, Modal, splitArgs, type DropdownOption } from '../ui'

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
  const [tab, setTab] = useState<'prompt' | 'bridge'>('prompt')
  const [prompt, setPrompt] = useState('')
  const [bridge, setBridge] = useState<{ claude: string; codex: string; config: string } | null>(null)
  const [copied, setCopied] = useState('')

  useEffect(() => {
    void window.api.getJoinPrompt(agent.id).then(setPrompt)
    void window.api.getBridgeSetup(agent.id).then(setBridge)
  }, [agent.id])

  const copy = async (key: string, text: string): Promise<void> => {
    await window.api.copy(text)
    setCopied(key)
    setTimeout(() => setCopied(''), 1500)
  }
  const pre =
    'selectable overflow-auto whitespace-pre-wrap rounded-xl border border-accent/15 bg-field p-4 font-mono text-xs leading-relaxed text-accent/85'
  const CopyBtn = ({ k, text, primary }: { k: string; text: string; primary?: boolean }): ReactNode => (
    <Button variant={primary ? 'primary' : 'ghost'} className={primary ? '' : 'border border-line'} onClick={() => void copy(k, text)}>
      {copied === k ? <Check size={15} /> : <Copy size={15} />}
      {copied === k ? t('prompt.copied') : primary ? t('prompt.copy') : t('bridge.copy')}
    </Button>
  )

  return (
    <Modal title={t('prompt.title', { name: agent.name })} onClose={onClose} width={720}>
      <div className="mb-3 flex gap-1 rounded-lg border border-line p-1 text-sm">
        {(['prompt', 'bridge'] as const).map((k) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={cx(
              'flex-1 rounded-md px-3 py-1.5 cursor-pointer',
              tab === k ? 'bg-accent/10 text-accent' : 'text-muted hover:text-fg'
            )}
          >
            {t(k === 'prompt' ? 'prompt.tabPrompt' : 'prompt.tabBridge')}
          </button>
        ))}
      </div>
      {tab === 'prompt' ? (
        <>
          <p className="mb-3 text-sm text-muted">{t('prompt.desc')}</p>
          <pre className={cx(pre, 'max-h-[42vh]')}>{prompt}</pre>
          <div className="mt-4 flex justify-end gap-2">
            <Button onClick={onClose}>{t('common.close')}</Button>
            <CopyBtn k="prompt" text={prompt} primary />
          </div>
        </>
      ) : (
        bridge && (
          <>
            <p className="mb-3 text-sm text-muted">{t('bridge.desc')}</p>
            {(
              [
                ['claude', 'Claude Code', bridge.claude],
                ['codex', 'Codex CLI', bridge.codex]
              ] as const
            ).map(([k, label, cmd]) => (
              <div key={k}>
                <div className="mb-1.5 text-[12.5px] text-muted">{label}</div>
                <div className="mb-4 flex items-start gap-2">
                  <pre className={cx(pre, 'flex-1 break-all')}>{cmd}</pre>
                  <CopyBtn k={k} text={cmd} />
                </div>
              </div>
            ))}
            <div className="mb-1.5 text-[12.5px] text-muted">{t('bridge.step2')}</div>
            <div className="flex items-start gap-2">
              <pre className={cx(pre, 'max-h-[30vh] flex-1')}>{bridge.config}</pre>
              <CopyBtn k="cfg" text={bridge.config} />
            </div>
            <p className="mt-3 text-xs text-muted">{t('bridge.note')}</p>
            <div className="mt-4 flex justify-end">
              <Button onClick={onClose}>{t('common.close')}</Button>
            </div>
          </>
        )
      )}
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

type SettingsTab = 'general' | 'appearance' | 'hub' | 'updates' | 'data'

const SETTINGS_TABS: { id: SettingsTab; icon: ReactNode }[] = [
  { id: 'general', icon: <Languages size={15} /> },
  { id: 'appearance', icon: <Palette size={15} /> },
  { id: 'hub', icon: <Network size={15} /> },
  { id: 'updates', icon: <RefreshCw size={15} /> },
  { id: 'data', icon: <Database size={15} /> }
]

const Swatch = ({ c }: { c: [string, string] }): ReactNode => (
  <span
    className="size-3.5 shrink-0 rounded-full border border-line"
    style={{ background: `linear-gradient(135deg, ${c[0]} 50%, ${c[1]} 50%)` }}
  />
)

function Section({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }): ReactNode {
  return (
    <div className="mb-5">
      <div className="mb-1.5 text-[12.5px] text-muted">{title}</div>
      {children}
      {hint && <div className="mt-1 text-xs text-muted/80">{hint}</div>}
    </div>
  )
}

export function SettingsDialog({ state, onClose }: { state: AppState; onClose: () => void }): ReactNode {
  const t = useT()
  const [tab, setTab] = useState<SettingsTab>('general')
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

  const plugins = state.themes.filter((p) => p.available)
  const userThemes = state.themes.filter((p) => !p.builtin)
  const themeName = (p: ThemePlugin): string => p.name[state.lang] ?? p.name.en
  const limitedTag = (
    <span className="shrink-0 rounded bg-bad/15 px-1 text-[10px] font-medium text-bad">{t('theme.limited')}</span>
  )
  const themeOptions: DropdownOption<string>[] = [
    ...THEMES.map((th) => ({ value: th.id, label: t(`theme.${th.id}` as MessageKey), icon: <Swatch c={th.swatch} /> })),
    ...plugins.map((p) => ({
      value: p.id,
      label: themeName(p),
      icon: <Swatch c={p.swatch} />,
      extra: p.window ? limitedTag : undefined
    }))
  ]
  const langOptions: DropdownOption<LangSetting>[] = [
    { value: 'system', label: t('settings.langSystem') },
    ...LANGS.map((l) => ({ value: l.id as LangSetting, label: l.label }))
  ]

  const importThemes = (): void => {
    void window.api
      .importThemes()
      .then((n) => n && alert(t('theme.imported', { n })))
      .catch((e: unknown) => alert(e instanceof Error ? e.message : String(e)))
  }

  const pane = ((): ReactNode => {
    switch (tab) {
      case 'general':
        return (
          <Section title={t('settings.language')}>
            <Dropdown value={language} options={langOptions} onChange={setLanguage} />
          </Section>
        )
      case 'appearance':
        return (
          <>
            <Section title={t('settings.theme')} hint={t('theme.applyNow')}>
              <Dropdown
                value={state.settings.theme ?? 'dark'}
                options={themeOptions}
                onChange={(theme) => void window.api.updateSettings({ theme })}
              />
            </Section>
            <Section title={t('theme.plugins')} hint={t('theme.importHint')}>
              <div className="overflow-hidden rounded-lg border border-line">
                {state.themes.map((p) => (
                  <div key={p.id} className="flex items-center gap-2.5 border-b border-line px-3 py-2 text-sm last:border-b-0">
                    <Swatch c={p.swatch} />
                    <span className={cx('min-w-0 flex-1 truncate', !p.available && 'text-muted')}>{themeName(p)}</span>
                    {p.window && limitedTag}
                    <span className="shrink-0 text-xs text-muted">
                      {p.builtin ? t('theme.builtin') : p.available ? '' : t('theme.outOfSeason')}
                    </span>
                    {!p.builtin && (
                      <button
                        title={t('common.delete')}
                        onClick={() => {
                          if (confirm(t('theme.confirmRemove', { name: themeName(p) }))) void window.api.removeTheme(p.id)
                        }}
                        className="shrink-0 text-muted hover:text-bad cursor-pointer"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ))}
                {!userThemes.length && (
                  <div className="border-t border-line px-3 py-2 text-xs text-muted">{t('theme.noPlugins')}</div>
                )}
              </div>
              <Button className="mt-2.5 border border-dashed border-line" onClick={importThemes}>
                <FolderInput size={14} /> {t('theme.import')}
              </Button>
            </Section>
          </>
        )
      case 'hub':
        return (
          <>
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
          </>
        )
      case 'updates':
        return (
          <>
            <div className="mb-4 font-mono text-xs text-muted">{t('settings.version', { v: displayVersion(u.current) })}</div>
            <label className="mb-4 flex cursor-pointer items-start gap-3">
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
          </>
        )
      case 'data':
        return (
          <Section title={t('settings.clear')} hint={t('settings.clearHint')}>
            <Button
              variant="danger"
              className="border border-bad/30"
              onClick={() => {
                if (confirm(t('settings.confirmClear'))) void window.api.clearHistory()
              }}
            >
              <Trash2 size={14} /> {t('settings.clear')}
            </Button>
          </Section>
        )
    }
  })()

  return (
    <Modal title={t('settings.title')} onClose={onClose} width={720} flush>
      <div className="flex h-[440px]">
        <nav className="w-44 shrink-0 space-y-0.5 border-r border-line p-2.5">
          {SETTINGS_TABS.map((c) => (
            <button
              key={c.id}
              onClick={() => setTab(c.id)}
              className={cx(
                'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm cursor-pointer',
                tab === c.id ? 'bg-accent/10 text-accent' : 'text-muted hover:bg-tint/[0.05] hover:text-fg'
              )}
            >
              {c.icon}
              {t(`settings.cat.${c.id}` as MessageKey)}
            </button>
          ))}
        </nav>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-auto p-5">
            <h3 className="mb-4 text-sm font-semibold">{t(`settings.cat.${tab}` as MessageKey)}</h3>
            {pane}
          </div>
          <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
            <Button onClick={onClose}>{t('common.cancel')}</Button>
            <Button variant="primary" disabled={saving} onClick={() => void save()}>
              {t('common.save')}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  )
}
