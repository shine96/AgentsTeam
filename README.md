<div align="center">

# AgentsTeam

**One prompt to bring any AI agent into your team.**

A cross-platform desktop client (Windows · macOS · Linux) that turns Claude Code, Codex CLI, Gemini CLI, Cursor and other agents into one team: pick a master agent, it splits the work, delegates to sub agents, and reports the results back to you.

**English** · [简体中文](README.zh-CN.md) · [日本語](README.ja.md)

[![License](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE)

</div>

---

## Features

- **One-prompt takeover**: AgentsTeam generates a join prompt for each agent. Paste it into any agent client that can run shell commands and it connects to the local hub, pulls tasks in a loop and reports back.
- **CLI hosting**: AgentsTeam can also launch agent CLIs itself (`claude -p`, `codex exec`, `gemini`, or any custom command). No copy-pasting needed.
- **Master / sub agents**: the sidebar shows the master agent on top and sub agents below. Any connected agent can be promoted to master with one click.
- **Delegation loop**: you → master → subtasks to sub agents (in parallel) → results back to the master → summary to you.
- **Task board**: every delegated task with its status, progress notes and result.
- **Shared skills**: a SKILL.md-compatible skill library (create, edit, or import folders such as `~/.claude/skills`). Every task lists the skills, and agents load the ones that fit on their own.
- **MCP gateway**: configure MCP servers once (stdio or HTTP); AgentsTeam connects to them and relays their tools to every agent as `server__tool`, over `curl` or MCP.
- **MCP endpoint**: agents that speak MCP (streamable HTTP) get the team tools, skills and all shared MCP tools through one server.
- **Local first**: the hub listens on `127.0.0.1` by default; data is stored in a local JSON file. Optional LAN mode lets agents on other machines join.

## How it works

```
┌───────────────────── AgentsTeam (desktop app) ─────────────────────┐
│  UI: sidebar (master on top, sub agents below) · chat · task board │
│  Hub: HTTP long-poll API + MCP endpoint on 127.0.0.1:7788          │
│  Orchestrator: inboxes, task routing, result reporting             │
└────────────────────────────────────────────────────────────────────┘
        ▲ curl / MCP (prompt agents)          ▲ stdin/stdout (CLI agents)
  Claude Code · Codex · Gemini · Cursor …    claude -p · codex exec · gemini
```

Everything is an **item** in an agent's inbox:

| Type | From → To | Meaning |
| --- | --- | --- |
| `user_message` | you → an agent | A request from you. The master plans and delegates. |
| `task` | master → sub agent | A self-contained piece of work. |
| `result` | sub agent → master | Sent automatically when a task is done or failed. |

The master replies to your `user_message` once all its subtasks are back.

## Quick start

### Download

Grab the installer for your platform from [Releases](https://github.com/shine96/AgentsTeam/releases): `.dmg` (macOS), `.exe` (Windows), `.AppImage` / `.deb` (Linux).

> The builds are not code-signed yet. On macOS, right-click the app → Open the first time.

### Build from source

Requires Node.js 22+.

```bash
git clone git@github.com:shine96/AgentsTeam.git
cd AgentsTeam
npm install
npm run dev          # run in development mode
npm run dist         # build an installer for the current platform
```

## Connecting agents

### Option A: join prompt (any agent client)

1. Click **Connect agent** → **Join prompt**, give it a name and a description of its skills.
2. Copy the generated prompt and send it in the agent client (Claude Code, Codex CLI, Gemini CLI, Cursor, …).
3. The agent starts long-polling the hub and shows up as **online** in the sidebar.

The prompt only needs `curl` (`curl.exe` in Windows PowerShell). It contains a per-agent token; keep it private.

### Option B: CLI hosting

Click **Connect agent** → **CLI hosting**, pick a preset or enter any command:

| Preset | Command | Notes |
| --- | --- | --- |
| Claude Code | `claude -p --permission-mode acceptEdits` | Prompt goes to stdin |
| Codex CLI | `codex exec --skip-git-repo-check -` | Add `--full-auto` to allow edits |
| Gemini CLI | `gemini` | Add `--yolo` to auto-approve tools |
| Custom | anything | Prompt goes to stdin, or use `{prompt}` in the args; stdout is the reply |

Set a working directory so the agent works in your project. A hosted CLI agent set as master is asked for a JSON plan; AgentsTeam dispatches the tasks and asks it to review the results (up to 3 rounds).

## Skills and MCP services

Open **Skills & MCP** in the sidebar.

- **Skills**: each skill is a folder with a `SKILL.md` (front matter `name` and `description`, then instructions; extra scripts or reference files are allowed). Create one in the app or import a folder that contains one or many skills. Every task and user message an agent receives lists the enabled skills; the agent loads a skill (`GET /api/skills/<name>` or the `get_skill` MCP tool) when the description matches its work. Hosted CLI agents get the local `SKILL.md` paths.
- **MCP services**: add a local command (stdio, e.g. `npx -y @modelcontextprotocol/server-filesystem <dir>`) or a remote URL (streamable HTTP with SSE fallback, custom headers). AgentsTeam keeps the connection and exposes the tools as `<server>__<tool>`. Secrets stay in AgentsTeam; agents only call tools through the hub.
- **Hosted Claude Code** is started with `--mcp-config {mcp_config}`, which plugs it into AgentsTeam's MCP endpoint. In custom commands you can use `{mcp_url}` and `{mcp_config}` too.

## Hub API

All endpoints take the agent token as `?t=TOKEN` (or `Authorization: Bearer TOKEN`) and return plain text.

| Method & path | Description |
| --- | --- |
| `GET /api/wait?timeout=50` | Long-poll the next item. Returns `NONE` on timeout. |
| `POST /api/reply?item=ID` | Body = final answer for a task / user_message. |
| `POST /api/progress?item=ID` | Body = progress note. |
| `POST /api/fail?item=ID` | Body = reason. |
| `GET /api/agents` | List teammates (id, name, status, skills). |
| `POST /api/assign?to=AGENT&parent=ID` | Master: body = task. Returns `TASK: <id>`. |
| `GET /api/skills` | Enabled skills (name and description). |
| `GET /api/skills/<name>[/<file>]` | A skill's `SKILL.md`, or one of its files. |
| `GET /api/tools` | Shared MCP tools with their argument schemas. |
| `POST /api/tools/<name>` | Body = JSON arguments. Calls the tool and returns its result. |
| `POST /mcp` | MCP endpoint: `wait_for_item`, `reply`, `report_progress`, `fail`, `list_agents`, `assign_task`, `list_skills`, `get_skill` and every shared MCP tool. |

## Versioning and releases

Versions use the `x.xx.xxx` format (major · minor · patch), e.g. `v0.01.000`. `package.json` keeps the equivalent semver (`0.1.0`) because npm requires it; `scripts/version.cjs` converts between the two.

The [Release workflow](.github/workflows/release.yml) builds macOS (`.dmg`), Windows (`.exe`) and Linux (`.AppImage`, `.deb`) installers and publishes them to GitHub Releases, with notes taken from the three CHANGELOG files:

- **Manual**: Actions → Release → Run workflow → choose `patch`, `minor` or `major`. The next version is computed from the latest tag, tagged and released.
- **Tag**: `git tag v0.01.001 && git push origin v0.01.001`.

Locally, `npm run version:patch` (or `version:minor` / `version:major`) bumps `package.json` and prints the new tag.

## Security notes

- Agents run with whatever permissions their own client grants them. Review the CLI flags you enable (for example `bypassPermissions`, `--yolo`).
- Tokens authenticate agents to the hub. Removing an agent revokes its token.
- MCP secrets (env vars, headers) are stored in AgentsTeam's local data file and never sent to agents.
- LAN mode exposes the hub to your local network over plain HTTP; only enable it on trusted networks.

## Roadmap

- [ ] UI languages: English and Japanese (the UI is currently Chinese)
- [ ] Markdown rendering for replies
- [ ] Streaming output from hosted CLI agents
- [ ] Per-agent conversation memory and task dependencies
- [ ] Signed and notarized builds, auto-update

## Contributing

Issues and pull requests are welcome. Please run `npm run typecheck` before submitting.

## License

[Apache License 2.0](LICENSE)
