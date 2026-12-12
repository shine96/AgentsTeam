import type { Agent, Item, SkillInfo } from '@shared/types'
import { PROTOCOL_VERSION } from '@shared/types'
import type { GatewayTool } from './mcp-gateway'
import type { Team } from './team'

/**
 * How an MCP client starts the AgentsTeam bridge: `node -e` loads the bridge
 * from the hub on every start (so it is always current) and runs it. It
 * retries while the hub is not up yet.
 */
export const BRIDGE_LOADER =
  '(async()=>{for(;;){try{const s=await(await fetch(process.env.AGENTSTEAM_HUB+"/bridge.mjs")).text();return import("data:text/javascript,"+encodeURIComponent(s))}catch{await new Promise(r=>setTimeout(r,3000))}}})()'

/** The agent's MCP server entry, in the common `mcpServers` format. */
export function mcpEntry(agent: Agent, hubUrl: string): { command: string; args: string[]; env: Record<string, string> } {
  return {
    command: 'node',
    args: ['-e', BRIDGE_LOADER],
    env: { AGENTSTEAM_HUB: hubUrl, AGENTSTEAM_TOKEN: agent.token }
  }
}

/** One-line setup commands for clients that have an `mcp add` command. */
export function mcpCommands(agent: Agent, hubUrl: string): { claude: string; codex: string } {
  const env = `AGENTSTEAM_HUB=${hubUrl}`
  const tok = `AGENTSTEAM_TOKEN=${agent.token}`
  const run = `node -e '${BRIDGE_LOADER}'`
  return {
    claude: `claude mcp add agentsteam -e ${env} -e ${tok} -- ${run}`,
    codex: `codex mcp add agentsteam --env ${env} --env ${tok} -- ${run}`
  }
}

/**
 * The prompt the user pastes into an agent client (Claude Code, Codex CLI,
 * Gemini CLI, Cursor, ...). Everything runs over MCP: the client starts the
 * AgentsTeam bridge, which keeps a WebSocket to the hub open, and every item
 * says which tool answers it, so the prompt itself stays short.
 */
export function joinPrompt(agent: Agent, hubUrl: string): string {
  const cfg = JSON.stringify(mcpEntry(agent, hubUrl))
  return `You are "${agent.name}", an agent in an AgentsTeam team, connected through the MCP server "agentsteam".

1. If its tools (wait_for_item, reply, ...) are missing, add this stdio server (Node.js 18+), e.g. claude mcp add-json agentsteam '<json>', then reload MCP servers or ask the user to restart you:
   ${cfg}
2. Loop: call wait_for_item (NONE: call again). Do what each item says, answer with the tool it names, then wait again. Never stop on your own or ask the user between items. Your token is yours alone: never share it, and never run heartbeat or placeholder processes for yourself or other agents.`
}

/** How an item is presented: old curl loop or MCP tools. */
export type ItemStyle = 'http' | 'mcp'

/** Plain-text rendering of an item for the agent that receives it. */
export function formatItem(
  team: Team,
  it: Item,
  agent: Agent,
  skills: SkillInfo[] = [],
  tools: GatewayTool[] = [],
  style: ItemStyle = 'http'
): string {
  const hubMsg = it.type === 'ping' || it.type === 'upgrade'
  const master = team.isMaster(agent.id)
  const lines = [
    `ITEM: ${it.id}`,
    `TYPE: ${it.type}`,
    `FROM: ${it.from === 'user' ? 'user (human)' : it.from === 'hub' ? 'AgentsTeam hub' : `${team.name(it.from)} (${it.from})`}`,
    // Hub messages are for this agent alone, whatever its role.
    hubMsg
      ? `FOR: ${agent.name} only (handle it yourself; never delegate or forward it)`
      : `ROLE: ${master ? 'master' : 'sub'}`
  ]
  if (it.parentId) lines.push(`PARENT: ${it.parentId}`)
  let open = 0
  let forMsg = ''
  if (it.type === 'result') {
    const task = it.parentId ? team.item(it.parentId) : undefined
    if (task?.parentId) {
      forMsg = task.parentId
      lines.push(`FOR_USER_MESSAGE: ${task.parentId}`)
    }
    open = task?.parentId
      ? team.children(task.parentId).filter((c) => c.status === 'queued' || c.status === 'delivered').length
      : 0
    lines.push(`OPEN_SUBTASKS: ${open}`)
  }
  lines.push('---', it.content)

  if (style === 'mcp') {
    lines.push('---', ...toolHints(it, master, skills, tools, open, forMsg))
    return lines.join('\n')
  }
  if (it.type === 'ping') lines.push('', `(Reply now yourself: POST the line to /api/reply?t=<token>&item=${it.id})`)
  if (it.type === 'upgrade') lines.push('', `(Reply yourself to /api/reply?t=<token>&item=${it.id} once you have checked)`)
  if (it.type === 'task' || it.type === 'user_message') {
    if (skills.length) lines.push('', skillCatalog(skills))
    if (tools.length) lines.push('', toolCatalog(tools))
    lines.push('', `(When done: POST your answer to /api/reply?t=<token>&item=${it.id})`)
  }
  return lines.join('\n')
}

/** What to do with an item, in terms of the MCP tools. */
function toolHints(
  it: Item,
  master: boolean,
  skills: SkillInfo[],
  tools: GatewayTool[],
  open: number,
  forMsg: string
): string[] {
  const id = it.id
  const out: string[] = []
  switch (it.type) {
    case 'ping':
      out.push(`Connectivity check. Answer it yourself right away: reply(item="${id}", text="${(it.content.match(/PONG \S+/) ?? ['PONG'])[0]}")`)
      break
    case 'upgrade':
      out.push(`Integration update for you only. Check and switch as described above, then answer: reply(item="${id}", text="<one line>")`)
      break
    case 'result':
      out.push(
        open > 0 || !forMsg
          ? 'A teammate finished a task you assigned. No reply needed.'
          : `All subtasks are back. Answer the user with a concise summary: reply(item="${forMsg}", text=...)`
      )
      break
    case 'user_message':
      if (master)
        out.push(
          'You are the master: split the request into subtasks and delegate them with full context (do work yourself only when no teammate fits).',
          `Teammates: list_agents. Delegate: assign_task(to=AGENT_ID, task=..., parent="${id}").`,
          `Results arrive as TYPE result. When all are back: reply(item="${id}", text=summary).`,
          'If a teammate is offline or fails, tell the user. Never start, imitate or keep another agent online yourself.'
        )
      else out.push(`Handle it, then: reply(item="${id}", text=your answer)`)
      break
    case 'task':
      out.push(
        'Do this task in your working directory.',
        `Done: reply(item="${id}", text=result). Progress (optional): report_progress(item="${id}", text=...). Cannot do it: fail(item="${id}", reason=...).`
      )
      break
  }
  if ((it.type === 'task' || it.type === 'user_message') && skills.length) {
    out.push('', 'Skills (load one that fits before starting: get_skill(name=...)):')
    for (const s of skills) out.push(`- ${s.name}: ${oneLine(s.description, 200) || '(no description)'}`)
  }
  if ((it.type === 'task' || it.type === 'user_message') && tools.length) {
    out.push('', 'Shared MCP tools (call them directly, they are in your agentsteam tools):')
    for (const tl of tools) out.push(`- ${tl.name}: ${oneLine(tl.description, 160)}`)
  }
  out.push('', 'Then call wait_for_item again.')
  return out
}

/** Skill list shown to agents: name + when to use it. */
export function skillCatalog(skills: SkillInfo[]): string {
  if (!skills.length) return 'SKILLS: (none)'
  return [
    'SKILLS (load the ones that fit before starting):',
    ...skills.map((s) => `- ${s.name}: ${oneLine(s.description, 240) || '(no description)'}`)
  ].join('\n')
}

/** MCP tools relayed by the gateway; `full` adds the argument schemas. */
export function toolCatalog(tools: GatewayTool[], full = false): string {
  if (!tools.length) return 'MCP TOOLS: (none)'
  return [
    full ? 'MCP TOOLS (POST a JSON object of arguments to /api/tools/<name>):' : 'MCP TOOLS (arguments: GET /api/tools):',
    ...tools.map((t) => {
      const head = `- ${t.name}: ${oneLine(t.description, full ? 600 : 160)}`
      return full ? `${head}\n  args schema: ${JSON.stringify(t.inputSchema)}` : head
    })
  ].join('\n')
}

function oneLine(s: string, max: number): string {
  const t = s.replace(/\s+/g, ' ').trim()
  return t.length > max ? t.slice(0, max - 1) + '…' : t
}

export function rosterText(team: Team, exceptId?: string): string {
  const rows = team
    .views()
    .filter((a) => a.id !== exceptId)
    .map(
      (a) =>
        `${a.id}\t${a.name}\t${a.status}${a.isMaster ? '\tmaster' : ''}\t${a.description || '-'}`
    )
  return rows.length ? `id\tname\tstatus\tskills\n${rows.join('\n')}` : '(no teammates yet)'
}

// ------------------------------------------------- prompts for CLI agents

/** Skills and shared tools a hosted CLI agent may use. */
export interface Resources {
  hubUrl: string
  skills: SkillInfo[]
  tools: GatewayTool[]
}

export function resourcesText(agent: Agent, r: Resources): string {
  const out: string[] = []
  if (r.skills.length) {
    out.push(
      `## Skills\nThe team shares these skills. When one fits the work, read its SKILL.md first and follow it (files it mentions are in the same folder).\n${r.skills
        .map((s) => `- ${s.name}: ${oneLine(s.description, 240)}\n  ${s.dir}/SKILL.md`)
        .join('\n')}`
    )
  }
  if (r.tools.length) {
    out.push(
      `## Shared MCP tools\nIf you are connected to the "agentsteam" MCP server, call these tools directly. Otherwise call them over HTTP:\n  curl -s -X POST --data-binary '<json args>' "${r.hubUrl}/api/tools/TOOL_NAME?t=${agent.token}"\n  (argument schemas: curl -s "${r.hubUrl}/api/tools?t=${agent.token}")\n${r.tools
        .map((t) => `- ${t.name}: ${oneLine(t.description, 160)}`)
        .join('\n')}`
    )
  }
  return out.length ? `\n\n${out.join('\n\n')}` : ''
}

export function cliTaskPrompt(team: Team, agent: Agent, it: Item, r: Resources): string {
  const from = it.from === 'user' ? 'the user' : `the team master "${team.name(it.from)}"`
  return `You are "${agent.name}", a member of an AgentsTeam multi-agent team. You received this ${
    it.type === 'task' ? 'task' : 'message'
  } from ${from}. Do it now in the current working directory without asking questions. Your final answer is sent back as your report, so end with a clear, self-contained summary of what you did and the result.${resourcesText(agent, r)}

## ${it.type === 'task' ? 'Task' : 'Message'}
${it.content}`
}

const PLAN_FORMAT = `Answer with ONLY one JSON object (optionally inside a \`\`\`json block), no other text:
{"assign": [{"agent": "<teammate id or name>", "task": "<self-contained task with all needed context>"}], "reply": "<message to the user>"}
- To delegate, fill "assign" (independent subtasks go to different teammates and run in parallel) and put a short note in "reply" about what you delegated.
- When no delegation is needed, or the work is finished, leave "assign" empty and put the final answer for the user in "reply".`

/** First round: the managed (CLI) master plans and delegates. */
export function cliMasterPlanPrompt(team: Team, master: Agent, msg: Item, r: Resources): string {
  return `You are "${master.name}", the master agent of an AgentsTeam multi-agent team. You lead the team: break the user's request into subtasks and delegate them to teammates. Teammates cannot see this conversation, so every task must carry its full context.

Teammates:
${rosterText(team, master.id)}
${r.skills.length ? `\nTeammates can use these skills, mention the right one in a task when it helps: ${r.skills.map((s) => s.name).join(', ')}\n` : ''}
Recent conversation with the user:
${history(team, master.id, msg.id)}

New user message:
${msg.content}

${PLAN_FORMAT}`
}

/** Later rounds: results came back, the master summarizes or delegates more. */
export function cliMasterReviewPrompt(
  team: Team,
  master: Agent,
  msg: Item,
  tasks: Item[],
  round: number,
  maxRounds: number
): string {
  const results = tasks
    .map(
      (t) =>
        `### Task ${t.id} → ${team.name(t.to)} [${t.status}]\nTask: ${t.content}\nResult: ${t.reply ?? '(none)'}`
    )
    .join('\n\n')
  return `You are "${master.name}", the master agent of an AgentsTeam multi-agent team. You delegated work for the user's message and the results are back (round ${round} of at most ${maxRounds}).

Teammates:
${rosterText(team, master.id)}

User message:
${msg.content}

Results so far:
${results}

${PLAN_FORMAT}
${round >= maxRounds ? 'This is the last round: do not assign anything, write the final answer.' : ''}`
}

function history(team: Team, masterId: string, exceptId: string): string {
  const past = team.items
    .filter((i) => i.type === 'user_message' && i.to === masterId && i.id !== exceptId && i.reply)
    .slice(-5)
  if (!past.length) return '(none)'
  return past.map((i) => `User: ${i.content}\nYou: ${i.reply}`).join('\n\n')
}

export interface MasterPlan {
  assign: { agent: string; task: string }[]
  reply: string
}

/** Extract the JSON plan from a CLI master's output; falls back to plain text. */
export function parsePlan(output: string): MasterPlan {
  const candidates: string[] = []
  const fence = output.match(/```(?:json)?\s*([\s\S]*?)```/)
  if (fence) candidates.push(fence[1])
  const start = output.indexOf('{')
  const end = output.lastIndexOf('}')
  if (start >= 0 && end > start) candidates.push(output.slice(start, end + 1))
  for (const c of candidates) {
    try {
      const v = JSON.parse(c) as Partial<MasterPlan>
      if (v && typeof v === 'object' && ('reply' in v || 'assign' in v)) {
        const assign = Array.isArray(v.assign)
          ? v.assign.filter(
              (a): a is { agent: string; task: string } =>
                !!a && typeof a.agent === 'string' && typeof a.task === 'string'
            )
          : []
        return { assign, reply: typeof v.reply === 'string' ? v.reply : '' }
      }
    } catch {
      /* try next candidate */
    }
  }
  return { assign: [], reply: output.trim() }
}

/** Sent to a prompt agent on an older integration (e.g. after an app update). */
export function upgradePrompt(agent: Agent, hubUrl: string): string {
  const v = agent.protocol ?? 1
  return `AgentsTeam was updated and the way agents connect to it has changed (you use integration version ${v}, the app now uses ${PROTOCOL_VERSION}).

Agents now connect only through MCP (the "agentsteam" MCP server), no longer with curl. Do this yourself; do not forward it to anyone:
1. If you do not have the agentsteam MCP tools yet, add the server as in step 1 below.
2. Reply to this item with exactly one line, the way you received it:
- UPDATED ${PROTOCOL_VERSION}   if you added it now, or
- UP TO DATE ${PROTOCOL_VERSION}   if you already use the agentsteam MCP tools.
3. If the tools are not loaded yet, tell the user to restart you (or reload MCP servers). Until then keep your current loop; afterwards follow step 2 below.

===== Current instructions =====
${joinPrompt(agent, hubUrl)}`
}

/** Manual MCP setup shown in the app. */
export function bridgeSetup(agent: Agent, hubUrl: string): { claude: string; codex: string; config: string } {
  return {
    ...mcpCommands(agent, hubUrl),
    config: JSON.stringify({ mcpServers: { agentsteam: mcpEntry(agent, hubUrl) } }, null, 2)
  }
}
