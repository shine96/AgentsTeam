import { spawn, type ChildProcess } from 'node:child_process'
import { rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Agent, Item } from '@shared/types'
import { fetchCard, sendAndWait } from './a2a'
import { a2aTaskPrompt, cliMasterPlanPrompt, cliMasterReviewPrompt, cliTaskPrompt, parsePlan, type Resources } from './prompts'
import { t } from './i18n'
import type { Team } from './team'

/** How many plan → delegate → review rounds a managed master may run. */
const MAX_ROUNDS = 3

/**
 * Drives agents of kind `cli`: AgentsTeam launches the agent's CLI
 * (`claude -p`, `codex exec -`, `gemini`, ...) once per item, feeds the prompt
 * on stdin and uses stdout as the reply.
 *
 * Agents of kind `a2a` are driven the same way, except that each prompt is
 * sent to the remote agent as an A2A message and its task's answer is used.
 *
 * A CLI or A2A agent set as master cannot call the hub itself, so it is asked for a
 * JSON plan instead; the runner dispatches the tasks, waits for their results
 * and asks the master to review them, for up to MAX_ROUNDS rounds.
 */
export class CliRunner {
  private busy = new Set<string>()
  private procs = new Map<string, ChildProcess>()
  /** Running A2A calls by item id, to cancel them. */
  private calls = new Map<string, AbortController>()
  /** user_message id → current round of a managed master. */
  private rounds = new Map<string, number>()

  constructor(
    private team: Team,
    private resources: () => Resources
  ) {
    team.on('enqueue', (agentId: string) => this.pump(agentId))
    team.on('cancel', (itemId: string) => {
      this.procs.get(itemId)?.kill()
      this.calls.get(itemId)?.abort()
    })
  }

  /** Process anything left in CLI inboxes (e.g. after a restart). */
  start(): void {
    for (const a of this.team.agents) if (hosted(a)) this.pump(a.id)
    // Managed masters that were waiting on subtasks when the app quit.
    for (const it of this.team.items) {
      if (it.type === 'user_message' && it.status === 'delivered') {
        const a = this.team.agent(it.to)
        if (a && hosted(a) && this.team.children(it.id).length) void this.review(a, it)
      }
    }
  }

  private pump(agentId: string): void {
    const agent = this.team.agent(agentId)
    if (!agent || !hosted(agent) || this.busy.has(agentId)) return
    const it = this.team.take(agentId)
    if (!it) return
    this.busy.add(agentId)
    this.handle(agent, it)
      .catch((e: unknown) => {
        const msg = e instanceof Error ? e.message : String(e)
        if (it.status === 'delivered') this.team.fail(agent.id, it.id, msg)
      })
      .finally(() => {
        this.busy.delete(agentId)
        this.pump(agentId)
      })
  }

  private async handle(agent: Agent, it: Item): Promise<void> {
    if (it.type === 'result') {
      // A subtask of a managed master finished: maybe time to review.
      const task = it.parentId ? this.team.item(it.parentId) : undefined
      const msg = task?.parentId ? this.team.item(task.parentId) : undefined
      if (msg && msg.status === 'delivered' && msg.to === agent.id) await this.review(agent, msg)
      return
    }
    if (it.type === 'upgrade') {
      // Hosted CLIs are driven by the app itself and are always current.
      if (it.status === 'delivered') this.team.reply(agent.id, it.id, 'UP TO DATE')
      return
    }
    if (it.type === 'ping' && agent.kind === 'a2a') {
      // Reading the Agent Card proves the agent is reachable without
      // spending a task (and model calls) on it.
      const cfg = agent.a2a
      if (!cfg) throw new Error('missing A2A config')
      const card = await fetchCard(cfg.url, cfg.auth)
      this.team.noteA2a(agent.id, { card })
      if (it.status === 'delivered') this.team.reply(agent.id, it.id, (it.content.match(/PONG \S+/) ?? ['PONG'])[0])
      return
    }
    if (it.type === 'ping') {
      // Connectivity check: the CLI only has to echo the code.
      const out = await this.run(agent, it, it.content)
      if (it.status === 'delivered') this.team.reply(agent.id, it.id, out || '(no output)')
      return
    }
    if (it.type === 'user_message' && this.team.isMaster(agent.id)) {
      this.rounds.set(it.id, 1)
      const out = await this.run(agent, it, cliMasterPlanPrompt(this.team, agent, it, this.resources()))
      this.applyPlan(agent, it, out)
      return
    }
    const prompt =
      agent.kind === 'a2a' ? a2aTaskPrompt(this.team, agent, it) : cliTaskPrompt(this.team, agent, it, this.resources())
    const out = await this.run(agent, it, prompt)
    if (it.status === 'delivered') this.team.reply(agent.id, it.id, out || '(no output)')
  }

  private async review(agent: Agent, msg: Item): Promise<void> {
    const tasks = this.team.children(msg.id)
    const open = tasks.some((t) => t.status === 'queued' || t.status === 'delivered')
    if (open || msg.status !== 'delivered') return
    const round = (this.rounds.get(msg.id) ?? 1) + 1
    this.rounds.set(msg.id, round)
    const out = await this.run(
      agent,
      msg,
      cliMasterReviewPrompt(this.team, agent, msg, tasks, round, MAX_ROUNDS)
    )
    this.applyPlan(agent, msg, out, round >= MAX_ROUNDS)
  }

  private applyPlan(agent: Agent, msg: Item, output: string, final = false): void {
    if (msg.status !== 'delivered') return
    const plan = parsePlan(output)
    const created: string[] = []
    const errors: string[] = []
    if (!final) {
      for (const a of plan.assign) {
        try {
          const t = this.team.assign(agent.id, a.agent, a.task, msg.id)
          created.push(`${this.team.name(t.to)}: ${a.task.slice(0, 80)}`)
        } catch (e) {
          errors.push(`${a.agent}: ${e instanceof Error ? e.message : String(e)}`)
        }
      }
    }
    if (created.length) {
      const note = [plan.reply, t('plan.assigned', { n: created.length }), ...created.map((c) => `• ${c}`)]
      if (errors.length) note.push(t('plan.assignFailed'), ...errors.map((e) => `• ${e}`))
      this.team.progress(agent.id, msg.id, note.filter(Boolean).join('\n'))
      return
    }
    let reply = plan.reply || output.trim() || '(no output)'
    if (errors.length) reply += `\n\n${t('plan.assignFailed')}\n${errors.map((e) => `• ${e}`).join('\n')}`
    this.rounds.delete(msg.id)
    this.team.reply(agent.id, msg.id, reply)
  }

  /** Send `prompt` to an A2A agent and wait for its answer. */
  private async runA2a(agent: Agent, it: Item, prompt: string): Promise<string> {
    const cfg = agent.a2a
    if (!cfg) throw new Error('missing A2A config')
    const card = cfg.card ?? (await fetchCard(cfg.url, cfg.auth))
    if (!cfg.card) this.team.noteA2a(agent.id, { card })
    const ac = new AbortController()
    this.calls.set(it.id, ac)
    try {
      const out = await sendAndWait(card, cfg.auth, prompt, {
        contextId: cfg.contextId,
        signal: ac.signal,
        onProgress: (text) => {
          if (it.status === 'delivered') this.team.progress(agent.id, it.id, text)
        }
      })
      if (out.contextId && out.contextId !== cfg.contextId) this.team.noteA2a(agent.id, { contextId: out.contextId })
      if (out.state === 'completed') return out.text
      if (out.state === 'input-required' || out.state === 'auth-required')
        return `${t('a2a.needsInput')}\n\n${out.text}`.trim()
      throw new Error(`A2A ${out.state}${out.text ? `: ${out.text}` : ''}`)
    } catch (e) {
      if (it.status === 'cancelled') return ''
      throw e
    } finally {
      this.calls.delete(it.id)
    }
  }

  /** Run the agent once with `prompt`; resolve with its answer. */
  private run(agent: Agent, it: Item, prompt: string): Promise<string> {
    if (agent.kind === 'a2a') return this.runA2a(agent, it, prompt)
    const cfg = agent.cli
    if (!cfg) return Promise.reject(new Error('missing CLI config'))
    const usesArg = cfg.args.some((a) => a.includes('{prompt}'))
    const isWin = process.platform === 'win32'
    // A multi-line prompt cannot pass through cmd.exe (Windows) and may hit
    // the per-argument size limit elsewhere: hand it over in a file instead.
    let promptFile: string | null = null
    let promptArg = prompt
    if (usesArg && (isWin || prompt.length > 100_000)) {
      promptFile = join(tmpdir(), `agentsteam-${it.id}-${Date.now()}.md`)
      writeFileSync(promptFile, prompt, 'utf8')
      promptArg = `Read the UTF-8 file ${promptFile} and do exactly what it says. Your final message is your reply.`
    }
    // {mcp_url} / {mcp_config} connect the CLI to AgentsTeam's MCP endpoint,
    // which carries the team tools, skills and every shared MCP tool.
    const mcpUrl = `${this.resources().hubUrl}/mcp?t=${agent.token}`
    const mcpConfig = JSON.stringify({ mcpServers: { agentsteam: { type: 'http', url: mcpUrl } } })
    const args = cfg.args.map((a) =>
      a
        .replaceAll('{prompt}', promptArg)
        .replaceAll('{mcp_url}', mcpUrl)
        .replaceAll('{mcp_config}', mcpConfig)
    )

    return new Promise((resolve, reject) => {
      const child = spawn(cfg.command, isWin ? args.map(winQuote) : args, {
        cwd: cfg.cwd.trim() || homedir(),
        env: { ...process.env, AGENTSTEAM_AGENT: agent.name },
        // .cmd/.bat shims (npm global installs) need a shell on Windows.
        shell: isWin,
        windowsHide: true
      })
      this.procs.set(it.id, child)
      let out = ''
      let err = ''
      child.stdout?.on('data', (d: Buffer) => (out += d.toString()))
      child.stderr?.on('data', (d: Buffer) => (err += d.toString()))
      const timer =
        cfg.timeoutSec > 0 ? setTimeout(() => child.kill(), cfg.timeoutSec * 1000) : undefined
      const done = (): void => {
        clearTimeout(timer)
        this.procs.delete(it.id)
        if (promptFile) rmSync(promptFile, { force: true })
      }
      child.on('error', (e: NodeJS.ErrnoException) => {
        done()
        reject(
          new Error(
            e.code === 'ENOENT' ? t('err.commandNotFound', { cmd: cfg.command }) : e.message
          )
        )
      })
      child.on('close', (code, signal) => {
        done()
        if (it.status === 'cancelled') return resolve('')
        if (code === 0) return resolve(out.trim())
        const why = signal ? t('err.killed', { signal }) : t('err.exitCode', { code: String(code) })
        reject(new Error(`${cfg.command} ${why}\n${(err || out).trim().slice(-4000)}`))
      })
      // The CLI may exit without reading stdin; ignore EPIPE instead of crashing.
      child.stdin?.on('error', () => {})
      if (usesArg) child.stdin?.end()
      else child.stdin?.end(prompt)
    })
  }
}

function winQuote(a: string): string {
  if (a && !/[\s"&|<>^%]/.test(a)) return a
  return `"${a.replace(/"/g, '""')}"`
}

/** Agents AgentsTeam drives itself (as opposed to prompt agents that poll). */
function hosted(a: Agent): boolean {
  return a.kind === 'cli' || a.kind === 'a2a'
}
