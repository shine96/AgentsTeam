import type { Agent, Item, SkillInfo } from '@shared/types'
import { PROTOCOL_VERSION } from '@shared/types'
import type { GatewayTool } from './mcp-gateway'
import { a2aClientFile } from './a2a-client'
import type { Team } from './team'

/**
 * The prompt the user pastes into an agent client (Claude Code, Codex CLI,
 * Gemini CLI, Cursor, ...). Agents join over A2A: the hub serves each agent
 * a small A2A client script, and every item says which command answers it,
 * so the prompt itself stays short.
 */
export function joinPrompt(agent: Agent, hubUrl: string): string {
  const f = a2aClientFile(agent)
  return `You are "${agent.name}", an agent in an AgentsTeam team, connected over the A2A protocol. Work in a loop; never stop on your own or ask the user between items.

1. Once (Node.js 18+), in your working directory:
   node -e "fetch('${hubUrl}/a2a/client.mjs?t=${agent.token}').then(r=>r.text()).then(s=>require('fs').writeFileSync('${f}',s))"
2. Run: node ${f} wait
   NONE: run it again. Otherwise it prints an item and the exact command that answers it. Do that, then run step 2 again.
If a command fails, wait a few seconds and retry. Your token is yours alone: never share it or run heartbeat/placeholder processes for anyone.`
}

/** Details for agents and frameworks that speak A2A themselves. */
export function a2aSetup(agent: Agent, hubUrl: string): { endpoint: string; token: string; example: string } {
  const endpoint = `${hubUrl}/a2a/agent`
  return {
    endpoint,
    token: agent.token,
    example: `curl -s ${endpoint} -H "A2A-Version: 1.0" -H "Authorization: Bearer ${agent.token}" -H "content-type: application/json" -d '{"jsonrpc":"2.0","id":1,"method":"SendMessage","params":{"message":{"messageId":"m1","role":"ROLE_USER","parts":[{"text":""}],"metadata":{"op":"wait"}}}}'`
  }
}

/** How an item is presented: old curl loop, MCP tools, or the A2A client. */
export type ItemStyle = 'http' | 'mcp' | 'a2a'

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

  if (style === 'mcp' || style === 'a2a') {
    const how = style === 'a2a' ? a2aCommands(agent) : MCP_COMMANDS
    lines.push('---', ...toolHints(it, master, skills, tools, open, forMsg, how))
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
/** How an agent issues each operation: MCP tool calls or A2A client commands. */
interface Commands {
  reply: (id: string, text: string) => string
  progress: (id: string) => string
  fail: (id: string) => string
  agents: string
  assign: (parent: string) => string
  skill: string
  tools: string
  next: string
}

const MCP_COMMANDS: Commands = {
  reply: (id, text) => `reply(item="${id}", text=${text})`,
  progress: (id) => `report_progress(item="${id}", text=...)`,
  fail: (id) => `fail(item="${id}", reason=...)`,
  agents: 'list_agents',
  assign: (parent) => `assign_task(to=AGENT_ID, task=..., parent="${parent}")`,
  skill: 'get_skill(name=...)',
  tools: 'Shared MCP tools (call them directly, they are in your agentsteam tools):',
  next: 'Then call wait_for_item again.'
}

function a2aCommands(agent: Agent): Commands {
  const c = `node ${a2aClientFile(agent)}`
  return {
    reply: (id, text) => `${c} reply ${id} ${text.startsWith('"') ? text : 'answer.md'}`,
    progress: (id) => `${c} progress ${id} "short note"`,
    fail: (id) => `${c} fail ${id} "reason"`,
    agents: `${c} agents`,
    assign: (parent) => `${c} assign AGENT_ID task.md --parent ${parent}`,
    skill: `${c} skill NAME`,
    tools: `Shared tools (arguments: ${c} tools; call: ${c} tool NAME args.json):`,
    next: `Then: ${c} wait`
  }
}

function toolHints(
  it: Item,
  master: boolean,
  skills: SkillInfo[],
  tools: GatewayTool[],
  open: number,
  forMsg: string,
  how: Commands
): string[] {
  const id = it.id
  const out: string[] = []
  const file = how !== MCP_COMMANDS
  switch (it.type) {
    case 'ping':
      out.push(`Connectivity check. Answer it yourself right away: ${how.reply(id, `"${(it.content.match(/PONG \S+/) ?? ['PONG'])[0]}"`)}`)
      break
    case 'upgrade':
      out.push(`Integration update for you only. Check and switch as described above, then answer: ${how.reply(id, '"<one line>"')}`)
      break
    case 'result':
      out.push(
        open > 0 || !forMsg
          ? 'A teammate finished a task you assigned. No reply needed.'
          : `All subtasks are back. Answer the user with a concise summary${file ? ' (write it to answer.md)' : ''}: ${how.reply(forMsg, 'summary')}`
      )
      break
    case 'user_message':
      if (master)
        out.push(
          'You are the master: split the request into subtasks and delegate them with full context (do work yourself only when no teammate fits).',
          `Teammates: ${how.agents}. Delegate${file ? ' (task with full context in task.md)' : ''}: ${how.assign(id)}`,
          `Results arrive as TYPE result. When all are back${file ? ' (summary in answer.md)' : ''}: ${how.reply(id, 'summary')}`,
          'If a teammate is offline or fails, tell the user. Never start, imitate or keep another agent online yourself.'
        )
      else out.push(`Handle it${file ? ', write your answer to answer.md' : ''}, then: ${how.reply(id, 'your answer')}`)
      break
    case 'task':
      out.push(
        'Do this task in your working directory.',
        `Done${file ? ' (result in answer.md)' : ''}: ${how.reply(id, 'result')}`,
        `Progress (optional): ${how.progress(id)}. Cannot do it: ${how.fail(id)}`
      )
      break
  }
  if ((it.type === 'task' || it.type === 'user_message') && skills.length) {
    out.push('', `Skills (load one that fits before starting: ${how.skill}):`)
    for (const s of skills) out.push(`- ${s.name}: ${oneLine(s.description, 200) || '(no description)'}`)
  }
  if ((it.type === 'task' || it.type === 'user_message') && tools.length) {
    out.push('', how.tools)
    for (const tl of tools) out.push(`- ${tl.name}: ${oneLine(tl.description, 160)}`)
  }
  out.push('', how.next)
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

/**
 * What an A2A agent is sent for a task: the work itself, with just enough
 * context. Remote agents have their own tools, so no local paths or hub
 * instructions.
 */
export function a2aTaskPrompt(team: Team, agent: Agent, it: Item): string {
  if (it.from === 'user') return it.content
  return `Task from "${team.name(it.from)}", the coordinator of an AgentsTeam multi-agent team you are part of as "${agent.name}". Do it without asking questions and end with a clear, self-contained answer.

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
  const onA2a = agent.via === 'a2a'
  return `AgentsTeam was updated and ${onA2a ? 'your A2A client has a new version' : 'the way agents connect to it has changed'} (you use integration version ${v}, the app now uses ${PROTOCOL_VERSION}).

${onA2a ? 'The new client keeps waiting while AgentsTeam is closed or restarting, instead of failing.' : 'Agents now connect over the A2A protocol (no longer curl or the agentsteam MCP server).'} Do this yourself; do not forward it to anyone:
1. Download your A2A client again, as in step 1 below (it replaces the old file).
2. Answer this item the way you received it, with exactly one line:
- UPDATED ${PROTOCOL_VERSION}   if you downloaded it now${onA2a ? '.' : `, or
- UP TO DATE ${PROTOCOL_VERSION}   if you already use the A2A client.`}
3. From then on use the loop in step 2 below instead of your old one (no restart needed).

===== Current instructions =====
${joinPrompt(agent, hubUrl)}`
}

