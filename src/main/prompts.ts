import type { Agent, Item, SkillInfo } from '@shared/types'
import { PROTOCOL_VERSION } from '@shared/types'
import type { GatewayTool } from './mcp-gateway'
import type { Team } from './team'

/**
 * The single prompt the user pastes into another agent client (Claude Code,
 * Codex CLI, Gemini CLI, Cursor, ...) to bring it into the team. It only
 * relies on `curl`, so it works in any agent that can run shell commands,
 * and mentions the MCP endpoint for clients that prefer tools.
 */
export function joinPrompt(agent: Agent, hubUrl: string): string {
  const u = hubUrl
  const t = `${agent.token}&v=${PROTOCOL_VERSION}`
  const token = agent.token
  return `You are joining an AgentsTeam team as the agent "${agent.name}". AgentsTeam is a desktop hub that coordinates several AI agents. From now on you work for this team in a loop. Do not stop the loop on your own and do not ask the user for confirmation between items.

Hub: ${u}
Your token: ${token}
Integration version: ${PROTOCOL_VERSION} (keep the &v=${PROTOCOL_VERSION} in every URL)

## The loop
1. Wait for your next item (long-poll, returns within ~50 seconds):
   curl -s "${u}/api/wait?t=${t}"
   - If the output is exactly NONE, run the same command again right away.
   - If curl fails or prints nothing (hub restarting, network hiccup), wait 5 seconds and try again; keep retrying, never leave the loop because of a connection error.
   - Otherwise the output is a header (ITEM, TYPE, FROM, ROLE, ...), a line "---", then the content.
2. Handle the item according to its TYPE (below), then go back to step 1.

## Item types
- task: work assigned to you. Do it in your current working directory. When finished, write the final result to a file (e.g. .agentsteam-reply.md) and send it:
    curl -s -X POST --data-binary @.agentsteam-reply.md "${u}/api/reply?t=${t}&item=ITEM_ID"
  Optional progress note: curl -s -X POST --data-binary "short note" "${u}/api/progress?t=${t}&item=ITEM_ID"
  If you cannot do it, report the reason instead: curl -s -X POST --data-binary "reason" "${u}/api/fail?t=${t}&item=ITEM_ID"
- user_message: a message from the human user. Reply with /api/reply on that ITEM_ID.
  If ROLE is master, you lead the team: split the request into subtasks, delegate them (see "Master"), keep looping until their results arrive, then reply to the user_message with a concise summary.
  If ROLE is sub, just handle it yourself and reply.
- ping: a connectivity check from the hub. Reply to it immediately with exactly the line it asks for (e.g. PONG 3FA9C1), then continue the loop.
- upgrade: AgentsTeam was updated and the way agents connect changed. The content holds the current instructions. Compare them with how you work now; if anything differs, switch to them right away (same token), then reply as the item asks.
- result: a teammate finished a task you assigned; the content is their result. It needs no reply. When every subtask of a user_message is back, summarize and reply to that user_message.

## Master (only when an item says ROLE: master)
- List teammates (id, name, status, skills): curl -s "${u}/api/agents?t=${t}"
- Assign a task: write the task to a file, then
    curl -s -X POST --data-binary @.agentsteam-task.md "${u}/api/assign?t=${t}&to=AGENT_ID&parent=USER_MESSAGE_ITEM_ID"
  It prints the new task id. Give each task full context: teammates cannot see your conversation. Assign independent subtasks to different agents in parallel; only do the work yourself when no teammate fits.
- Then go back to step 1: results arrive as TYPE: result.

## Skills and tools (use them on your own)
- Every task and user_message lists the team's SKILLS (name: when to use it). When one fits, load it BEFORE you start and follow its instructions:
    curl -s "${u}/api/skills/SKILL_NAME?t=${t}"
  Files a skill refers to: curl -s "${u}/api/skills/SKILL_NAME/RELATIVE/PATH?t=${t}"
- Items also list shared MCP TOOLS (\`server__tool\`). See their arguments with curl -s "${u}/api/tools?t=${t}" and call one with a JSON body:
    curl -s -X POST --data-binary @.agentsteam-args.json "${u}/api/tools/TOOL_NAME?t=${t}"
  Prefer a shared tool over guessing when it can do the job (search, docs, issue trackers, databases, ...).

## Notes
- Windows PowerShell: use curl.exe instead of curl.
- Your role can change while you work (the user may make you master); always follow the ROLE of the current item.
- If your client supports MCP (streamable HTTP), you may instead add the server ${u}/mcp?t=${token}: it offers wait_for_item, reply, report_progress, fail, list_agents, assign_task, list_skills, get_skill and every shared MCP tool, with the same meaning.
- Clients that only run stdio MCP servers can use the AgentsTeam bridge (Node.js 18+), which relays to the hub and never needs updating: save ${u}/bridge.mjs (e.g. curl -s "${u}/bridge.mjs" -o agentsteam-bridge.mjs) and add an MCP server with command "node" and args ["<absolute path>/agentsteam-bridge.mjs", "${u}", "${token}"].

Start now: run step 1.`
}

/** Plain-text rendering of an item for /api/wait and the MCP wait tool. */
export function formatItem(
  team: Team,
  it: Item,
  agent: Agent,
  skills: SkillInfo[] = [],
  tools: GatewayTool[] = []
): string {
  const lines = [
    `ITEM: ${it.id}`,
    `TYPE: ${it.type}`,
    `FROM: ${it.from === 'user' ? 'user (human)' : it.from === 'hub' ? 'AgentsTeam hub' : `${team.name(it.from)} (${it.from})`}`,
    `ROLE: ${team.isMaster(agent.id) ? 'master' : 'sub'}`
  ]
  if (it.parentId) lines.push(`PARENT: ${it.parentId}`)
  if (it.type === 'result') {
    const task = it.parentId ? team.item(it.parentId) : undefined
    if (task?.parentId) lines.push(`FOR_USER_MESSAGE: ${task.parentId}`)
    const open = task?.parentId
      ? team.children(task.parentId).filter((c) => c.status === 'queued' || c.status === 'delivered')
      : []
    lines.push(`OPEN_SUBTASKS: ${open.length}`)
  }
  lines.push('---', it.content)
  if (it.type === 'ping') lines.push('', `(Reply now: POST the line to /api/reply?t=<token>&item=${it.id})`)
  if (it.type === 'upgrade') lines.push('', `(Reply to /api/reply?t=<token>&item=${it.id} once you have checked)`)
  if (it.type === 'task' || it.type === 'user_message') {
    if (skills.length) lines.push('', skillCatalog(skills))
    if (tools.length) lines.push('', toolCatalog(tools))
    lines.push('', `(When done: POST your answer to /api/reply?t=<token>&item=${it.id})`)
  }
  return lines.join('\n')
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

Compare the current instructions below with how you are connected right now. If anything differs (URLs, parameters, item types, steps), switch to these instructions immediately and keep your token. Then reply to this item with exactly one line:
- UPDATED ${PROTOCOL_VERSION}   if you switched, or
- UP TO DATE ${PROTOCOL_VERSION}   if you already followed them.
After replying, continue the loop using the current instructions.

===== Current instructions =====
${joinPrompt(agent, hubUrl)}`
}

/** Bridge connector setup shown in the app. */
export function bridgeSetup(agent: Agent, hubUrl: string): { download: string; config: string } {
  const file = 'agentsteam-bridge.mjs'
  return {
    download: `curl -s "${hubUrl}/bridge.mjs" -o ${file}`,
    config: JSON.stringify(
      { mcpServers: { agentsteam: { command: 'node', args: [`/ABSOLUTE/PATH/TO/${file}`, hubUrl, agent.token] } } },
      null,
      2
    )
  }
}
