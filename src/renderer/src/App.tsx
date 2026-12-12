import { useEffect, useState, type ReactNode } from 'react'
import { Plus } from 'lucide-react'
import type { AgentView, AppState, ThemePlugin } from '@shared/types'
import { ChatView } from './components/ChatView'
import { AgentDialog, PromptDialog, SettingsDialog } from './components/Dialogs'
import { isMac, Sidebar, type Selection } from './components/Sidebar'
import { ResourcesView } from './components/ResourcesView'
import { TaskBoard } from './components/TaskBoard'
import { HtmlSidePane, PreviewPaneContext } from './components/HtmlPreview'
import { Snow } from './components/Snow'
import { UpdateBanner } from './components/UpdateBanner'
import { LangContext, useT } from './i18n'
import { Button, Logo } from './ui'

type Dialog =
  | { kind: 'add' }
  | { kind: 'edit'; agent: AgentView }
  | { kind: 'prompt'; agent: AgentView }
  | { kind: 'settings' }
  | null

export default function App(): ReactNode {
  const [state, setState] = useState<AppState | null>(null)
  const [selected, setSelected] = useState<Selection | null>(null)
  const [dialog, setDialog] = useState<Dialog>(null)
  /** HTML shown in the right-side preview pane, if open. */
  const [paneHtml, setPaneHtml] = useState<string | null>(null)

  useEffect(() => {
    void window.api.getState().then(setState)
    return window.api.onState(setState)
  }, [])

  // Apply the color theme; 'system' follows the OS and updates live. A theme
  // plugin sets data-plugin on top of its base theme and injects its CSS;
  // one that is missing or out of season falls back to dark.
  const themeSetting = state?.settings.theme ?? 'dark'
  const plugin = state?.themes.find((p) => p.id === themeSetting && p.available)
  const pluginCss = plugin ? pluginStyle(plugin) : ''
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const root = document.documentElement
    const apply = (): void => {
      if (themeSetting === 'system') root.dataset.theme = mq.matches ? 'dark' : 'light'
      else if (BUILTIN.includes(themeSetting)) root.dataset.theme = themeSetting
      else root.dataset.theme = plugin?.base ?? 'dark'
      if (plugin) root.dataset.plugin = plugin.id
      else delete root.dataset.plugin
    }
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [themeSetting, plugin?.id, plugin?.base])

  if (!state) return null

  // Default to the master; fall back if the selected agent was removed.
  let sel = selected
  const wantedId = sel?.kind === 'agent' ? sel.id : null
  if (wantedId && !state.agents.some((a) => a.id === wantedId)) sel = null
  if (!sel) {
    const first = state.agents.find((a) => a.isMaster) ?? state.agents[0]
    sel = first ? { kind: 'agent', id: first.id } : null
  }
  const selId = sel?.kind === 'agent' ? sel.id : null
  const agent = state.agents.find((a) => a.id === selId)
  const showPane = paneHtml !== null && !!agent && sel?.kind === 'agent'

  return (
    <LangContext.Provider value={state.lang}>
    <PreviewPaneContext.Provider value={{ open: setPaneHtml, current: showPane ? paneHtml : null }}>
    {pluginCss && <style>{pluginCss}</style>}
    {(plugin?.effects.includes('snow') || plugin?.effects.includes('snowdrift')) && (
      <Snow drift={plugin.effects.includes('snowdrift')} agents={state.agents} />
    )}
    <div className="flex h-full">
      <Sidebar
        state={state}
        selected={sel}
        onSelect={setSelected}
        onAdd={() => setDialog({ kind: 'add' })}
        onSettings={() => setDialog({ kind: 'settings' })}
      />
      <div className="flex min-w-0 flex-1 flex-col">
      {/* Windows/Linux: room for the native window buttons drawn over the
          top-right corner (titleBarOverlay); doubles as the drag area. */}
      {!isMac() && <div className="drag h-9 shrink-0 border-b border-line/60 bg-bg" />}
      <UpdateBanner update={state.update} />
      <div className="flex min-h-0 flex-1">
      {sel?.kind === 'board' ? (
        <TaskBoard state={state} />
      ) : sel?.kind === 'resources' ? (
        <ResourcesView state={state} />
      ) : agent ? (
        <ChatView
          key={agent.id}
          state={state}
          agent={agent}
          onShowPrompt={() => setDialog({ kind: 'prompt', agent })}
          onEdit={() => setDialog({ kind: 'edit', agent })}
        />
      ) : (
        <Welcome onAdd={() => setDialog({ kind: 'add' })} />
      )}
      {showPane && <HtmlSidePane html={paneHtml} onClose={() => setPaneHtml(null)} />}
      </div>
      </div>

      {dialog?.kind === 'add' && (
        <AgentDialog
          onClose={() => setDialog(null)}
          onCreated={(a) => {
            setSelected({ kind: 'agent', id: a.id })
            setDialog(a.kind === 'prompt' ? { kind: 'prompt', agent: a } : null)
          }}
        />
      )}
      {dialog?.kind === 'edit' && <AgentDialog agent={dialog.agent} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'prompt' && <PromptDialog agent={dialog.agent} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'settings' && <SettingsDialog state={state} onClose={() => setDialog(null)} />}
    </div>
    </PreviewPaneContext.Provider>
    </LangContext.Provider>
  )
}

function Welcome({ onAdd }: { onAdd: () => void }): ReactNode {
  const t = useT()
  return (
    <div className="drag grid flex-1 place-items-center">
      <div className="no-drag max-w-md text-center">
        <div className="mb-6 flex justify-center">
          <Logo size={96} />
        </div>
        <div className="hud mb-2">{t('welcome.hud')}</div>
        <h1 className="mb-3 text-3xl font-semibold tracking-tight">
          {t('welcome.title')} <span className="text-neon">{t('welcome.titleAccent')}</span>
        </h1>
        <p className="mb-6 text-sm leading-relaxed text-muted">
          {t('welcome.desc')}
        </p>
        <Button variant="primary" onClick={onAdd} className="px-4 py-2">
          <Plus size={16} /> {t('welcome.cta')}
        </Button>
      </div>
    </div>
  )
}

const BUILTIN: string[] = ['dark', 'light', 'midnight', 'forest']

/** CSS for the active theme plugin: its variables, then its own CSS. */
function pluginStyle(p: ThemePlugin): string {
  const vars = Object.entries(p.vars)
    .map(([k, v]) => `  ${k}: ${v};`)
    .join('\n')
  return `:root[data-theme][data-plugin='${p.id}'] {\n${vars}\n}\n${p.css}`
}
