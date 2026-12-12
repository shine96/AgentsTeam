import { useEffect, useState, type ReactNode } from 'react'
import { Plus } from 'lucide-react'
import type { AgentView, AppState } from '@shared/types'
import { ChatView } from './components/ChatView'
import { AgentDialog, PromptDialog, SettingsDialog } from './components/Dialogs'
import { Sidebar, type Selection } from './components/Sidebar'
import { ResourcesView } from './components/ResourcesView'
import { TaskBoard } from './components/TaskBoard'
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

  useEffect(() => {
    void window.api.getState().then(setState)
    return window.api.onState(setState)
  }, [])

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

  return (
    <div className="flex h-full">
      <Sidebar
        state={state}
        selected={sel}
        onSelect={setSelected}
        onAdd={() => setDialog({ kind: 'add' })}
        onSettings={() => setDialog({ kind: 'settings' })}
      />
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
  )
}

function Welcome({ onAdd }: { onAdd: () => void }): ReactNode {
  return (
    <div className="drag grid flex-1 place-items-center">
      <div className="no-drag max-w-md text-center">
        <div className="mb-6 flex justify-center">
          <Logo size={96} />
        </div>
        <div className="hud mb-2">// multi-agent command center</div>
        <h1 className="mb-3 text-3xl font-semibold tracking-tight">
          组建你的 <span className="text-neon">Agent 团队</span>
        </h1>
        <p className="mb-6 text-sm leading-relaxed text-muted">
          接入 Claude Code、Codex、Gemini 等任意 Agent。只需一条提示词，或由 AgentsTeam 直接托管它们的命令行。指定一个主 Agent，由它拆分任务、分派给子 Agent，并把结果汇总给你。
        </p>
        <Button variant="primary" onClick={onAdd} className="px-4 py-2">
          <Plus size={16} /> 接入第一个 Agent
        </Button>
      </div>
    </div>
  )
}
