import { useEffect, useState, type ReactNode } from 'react'
import { Check, Copy, Database, Eye, EyeOff, FolderInput, Globe, Languages, Link2, Network, Palette, RefreshCw, Terminal, Trash2 } from 'lucide-react'
import { displayVersion, LANGS, type LangSetting, type MessageKey } from '@shared/i18n'
import type { A2aCard, AgentKind, AgentView, AppState, CliConfig, ThemePlugin, ThemeSetting } from '@shared/types'
import { useT } from '../i18n'
import { Button, cx, Dropdown, Field, inputCls, joinArgs, Modal, splitArgs, Toggle, type DropdownOption } from '../ui'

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
  const [a2aUrl, setA2aUrl] = useState(agent?.a2a?.url ?? '')
  const [a2aAuth, setA2aAuth] = useState(agent?.a2a?.auth ?? '')
  const [card, setCard] = useState<A2aCard | undefined>(agent?.a2a?.card)
  const [fetching, setFetching] = useState(false)
  const [err, setErr] = useState('')

  const clean = (e: unknown): string =>
    e instanceof Error ? e.message.replace(/^Error invoking remote method '\w+': (Error: )?/, '') : String(e)
  const readCard = async (): Promise<A2aCard | undefined> => {
    setFetching(true)
    setErr('')
    try {
      const c = await window.api.fetchA2aCard(a2aUrl.trim(), a2aAuth.trim() || undefined)
      setCard(c)
      if (!name.trim()) setName(c.name)
      if (!description.trim()) setDescription(c.description || c.skills.map((s) => s.name).join(', '))
      return c
    } catch (e) {
      setCard(undefined)
      setErr(t('a2a.cardFailed', { error: clean(e) }))
      return undefined
    } finally {
      setFetching(false)
    }
  }

  const pick = (p: Preset): void => {
    setPreset(p)
    setCommand(p.command)
    setArgs(joinArgs(p.args))
    if (!name || PRESETS.some((x) => x.name === name)) setName(p.name)
  }

  const submit = async (): Promise<void> => {
    const cli: CliConfig | undefined =
      kind === 'cli' ? { command: command.trim(), args: splitArgs(args), cwd: cwd.trim(), timeoutSec } : undefined
    let a2a
    if (kind === 'a2a') {
      const c = card && agent?.a2a?.url === a2aUrl.trim() ? card : card ?? (await readCard())
      if (!c) return
      a2a = { url: a2aUrl.trim(), auth: a2aAuth.trim() || undefined, card: c }
    }
    try {
      if (agent) {
        await window.api.updateAgent(agent.id, { name, description, cli, a2a })
        onClose()
      } else {
        const a = await window.api.addAgent({ name, kind, description, cli, a2a })
        onCreated?.(a)
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message.replace(/^Error invoking remote method '\w+': (Error: )?/, '') : String(e))
    }
  }

  return (
    <Modal title={editing ? t('agent.editTitle', { name: agent.name }) : t('agent.connect')} onClose={onClose}>
      {!editing && (
        <div className="mb-5 grid grid-cols-3 gap-2">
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
          <KindCard
            active={kind === 'a2a'}
            onClick={() => setKind('a2a')}
            icon={<Globe size={18} />}
            title={t('agent.a2aTitle')}
            desc={t('agent.a2aDesc')}
          />
        </div>
      )}

      {kind === 'a2a' && (
        <>
          <Field label={t('a2a.url')} hint={t('a2a.urlHint')}>
            <div className="flex gap-2">
              <input
                className={cx(inputCls, 'font-mono')}
                value={a2aUrl}
                onChange={(e) => {
                  setA2aUrl(e.target.value)
                  setCard(undefined)
                }}
                placeholder="https://agent.example.com"
              />
              <Button className="border border-line" onClick={() => void readCard()} disabled={!a2aUrl.trim() || fetching}>
                <RefreshCw size={14} className={fetching ? 'animate-spin' : ''} /> {t('a2a.readCard')}
              </Button>
            </div>
          </Field>
          <Field label={t('a2a.auth')} hint={t('a2a.authHint')}>
            <input
              type="password"
              className={cx(inputCls, 'font-mono')}
              value={a2aAuth}
              onChange={(e) => setA2aAuth(e.target.value)}
              placeholder={t('a2a.authPh')}
            />
          </Field>
          {card && (
            <div className="-mt-1 mb-4 rounded-xl border border-good/25 bg-good/5 px-3 py-2 text-xs leading-relaxed">
              <div className="text-good">
                {t('a2a.cardOk', { name: card.name, version: card.version })}
              </div>
              <div className="break-all font-mono text-muted">{card.endpoint}</div>
              {card.skills.length > 0 && (
                <div className="mt-1 text-muted">
                  {t('a2a.skills')}: {card.skills.map((sk) => sk.name).join(' · ')}
                </div>
              )}
            </div>
          )}
        </>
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
  const [tab, setTab] = useState<'prompt' | 'acp'>('prompt')
  const [prompt, setPrompt] = useState('')
  const [setup, setSetup] = useState<{ url: string; namespace: string; token: string; client: string } | null>(null)
  const [copied, setCopied] = useState('')

  useEffect(() => {
    void window.api.getJoinPrompt(agent.id).then(setPrompt)
    void window.api.getAcpSetup(agent.id).then(setSetup)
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
  const Line = ({ k, label, value }: { k: string; label: string; value: string }): ReactNode => (
    <>
      <div className="mb-1.5 text-[12.5px] text-muted">{label}</div>
      <div className="mb-4 flex items-start gap-2">
        <pre className={cx(pre, 'flex-1 break-all py-2.5')}>{value}</pre>
        <CopyBtn k={k} text={value} />
      </div>
    </>
  )

  return (
    <Modal title={t('prompt.title', { name: agent.name })} onClose={onClose} width={720}>
      <div className="mb-3 flex gap-1 rounded-lg border border-line p-1 text-sm">
        {(['prompt', 'acp'] as const).map((k) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={cx(
              'flex-1 rounded-md px-3 py-1.5 cursor-pointer',
              tab === k ? 'bg-accent/10 text-accent' : 'text-muted hover:text-fg'
            )}
          >
            {t(k === 'prompt' ? 'prompt.tabPrompt' : 'prompt.tabAcp')}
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
        setup && (
          <>
            <p className="mb-3 text-sm text-muted">{t('acpJoin.desc')}</p>
            <Line k="url" label={t('acpJoin.url')} value={setup.url} />
            <Line k="ns" label={t('acpJoin.namespace')} value={setup.namespace} />
            <Line k="tok" label={t('acpJoin.token')} value={setup.token} />
            <Line k="cl" label={t('acpJoin.client')} value={setup.client} />
            <p className="text-xs leading-relaxed text-muted">{t('acpJoin.ops')}</p>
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
            <A2aSettings state={state} />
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

/** The team as an A2A agent: on/off, Agent Card URL and key. */
function A2aSettings({ state }: { state: AppState }): ReactNode {
  const t = useT()
  const [show, setShow] = useState(false)
  const [copied, setCopied] = useState('')
  const on = state.settings.a2aEnabled
  const key = state.settings.a2aKey
  const cardUrl = `${state.hubUrl}/.well-known/agent-card.json`
  const copy = async (k: string, text: string): Promise<void> => {
    await window.api.copy(text)
    setCopied(k)
    setTimeout(() => setCopied(''), 1500)
  }
  const Row = ({ k, label, value, mono = true, secret = false }: { k: string; label: string; value: string; mono?: boolean; secret?: boolean }): ReactNode => (
    <div className="mb-2.5">
      <div className="mb-1 text-xs text-muted">{label}</div>
      <div className="flex items-center gap-2">
        <div className={cx('selectable min-w-0 flex-1 truncate rounded-lg border border-line bg-field px-3 py-1.5 text-xs', mono && 'font-mono')}>
          {secret && !show ? '•'.repeat(24) : value}
        </div>
        {secret && (
          <Button variant="ghost" className="border border-line" onClick={() => setShow(!show)} title={t(show ? 'a2a.hideKey' : 'a2a.showKey')}>
            {show ? <EyeOff size={14} /> : <Eye size={14} />}
          </Button>
        )}
        <Button variant="ghost" className="border border-line" onClick={() => void copy(k, value)} title={t('bridge.copy')}>
          {copied === k ? <Check size={14} /> : <Copy size={14} />}
        </Button>
      </div>
    </div>
  )
  return (
    <div className="mt-2 border-t border-line pt-4">
      <div className="mb-3 flex items-start gap-3">
        <Toggle on={on} onChange={(v) => void window.api.updateSettings({ a2aEnabled: v })} />
        <div>
          <div className="text-sm">{t('a2a.serve')}</div>
          <div className="text-xs text-muted">{t('a2a.serveHint')}</div>
        </div>
      </div>
      {on && (
        <>
          <Row k="card" label={t('a2a.cardUrl')} value={cardUrl} />
          <Row k="key" label={t('a2a.key')} value={key} secret />
          <div className="flex items-center justify-between gap-3">
            <div className="text-xs text-muted/80">{t('a2a.keyHint')}</div>
            <Button className="border border-line" onClick={() => window.confirm(t('a2a.resetConfirm')) && void window.api.resetA2aKey()}>
              <RefreshCw size={14} /> {t('a2a.resetKey')}
            </Button>
          </div>
        </>
      )}
    </div>
  )
}
