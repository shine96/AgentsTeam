<div align="center">

<img src="build/icon.svg" width="120" alt="AgentsTeam" />

# AgentsTeam

**One prompt to bring any AI agent into your team.**

A cross-platform desktop client (Windows · macOS · Linux) that turns Claude Code, Codex CLI, Gemini CLI, Cursor and other agents into one team: a master agent splits the work, delegates it to sub agents, and reports the results back to you.

**English** · [简体中文](README.zh-CN.md) · [日本語](README.ja.md)

[![License](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/shine96/AgentsTeam?include_prereleases)](https://github.com/shine96/AgentsTeam/releases)

</div>

---

## Core concepts

| Concept | What it is |
| --- | --- |
| **Hub** | A local service inside AgentsTeam that every agent connects to. It routes work between agents and keeps the shared skills and tools. |
| **Master agent** | The team lead, shown at the top of the sidebar. It receives your requests, splits them into subtasks, delegates them and summarizes the results. Any connected agent can be made master with one click. |
| **Sub agents** | Team members listed below the master. Each one has a short description of its strengths, which the master uses to decide who does what. |
| **Inbox items** | Everything that flows through the team is an item in an agent's inbox: a *user message* from you, a *task* from the master, or a *result* that comes back automatically when a task is done. |
| **Join prompt** | One prompt per agent. Paste it into any agent client that can run shell commands, and the agent joins the team and keeps working in a loop. |
| **CLI hosting** | AgentsTeam can also start an agent's command line itself (`claude`, `codex`, `gemini`, or any command), so no copy-pasting is needed. |
| **Skills & MCP** | Capabilities shared by the whole team: a library of SKILL.md skills and a set of MCP services that AgentsTeam connects to once and offers to every agent. |

```
            You
             │  request                       ▲ summary
             ▼                                │
      ┌─────────────┐   tasks    ┌───────────────────────────┐
      │ Master agent│ ─────────▶ │ Sub agents (in parallel)  │
      └─────────────┘ ◀───────── └───────────────────────────┘
             ▲          results             ▲
             └────────── Hub · Skills · MCP tools ──┘
```

## Features

- **One-prompt takeover**: connect Claude Code, Codex CLI, Gemini CLI, Cursor or any agent that can run commands with a single prompt. Agents join over [ACP](https://agentclientprotocol.com) (Agent Client Protocol) with a live socket.io connection, so pasting the prompt is all it takes; remote [A2A](https://a2a-protocol.org) agents (ADK, LangGraph, CrewAI, ...) can be added by URL, and the team itself is published as an A2A agent.
- **CLI hosting**: built-in presets for Claude Code, Codex CLI and Gemini CLI, plus custom commands with their own working directory and timeout.
- **Master / sub agent layout**: the master on top, sub agents below, with live online, idle and working states.
- **Automatic delegation loop**: the master delegates subtasks in parallel, and results are reported back to it automatically before it answers you.
- **Working-state animations**: agents that are busy get a flowing rim, pulse and sweep, plus the task they are working on.
- **Task board**: every delegated task with its status, progress notes and result, and the option to cancel.
- **Shared skills**: create, edit or import SKILL.md skills (for example from `~/.claude/skills`). Each task lists them, and agents load the ones that fit on their own.
- **MCP gateway**: add local (stdio) or remote (HTTP) MCP services once. Every agent can call their tools, while secrets stay inside AgentsTeam.
- **Local first**: the hub listens on this machine only by default and data is stored locally. An optional LAN mode lets agents on other computers join.
- **Cross-platform**: installers for macOS, Windows and Linux, built and published automatically with versions in the `x.xx.xxx` format.
- **Three languages**: the interface is available in Chinese, English and Japanese and follows the system language by default.
- **Automatic updates**: new versions download in the background. While agents are running tasks the update waits, and you can choose to install it automatically once they finish.

## Tech stack

| Area | Technology |
| --- | --- |
| Desktop shell | [Electron](https://www.electronjs.org/) |
| Interface | [React 19](https://react.dev/), [Tailwind CSS 4](https://tailwindcss.com/), [Lucide](https://lucide.dev/) icons |
| Language | [TypeScript](https://www.typescriptlang.org/) |
| Build | [Vite](https://vite.dev/) via [electron-vite](https://electron-vite.org/) |
| Agent protocols | HTTP long-polling and the [Model Context Protocol](https://modelcontextprotocol.io/) TypeScript SDK |
| Storage | Local JSON file (no native modules) |
| Packaging & release | [electron-builder](https://www.electron.build/) and GitHub Actions |

## Project structure

```
AgentsTeam/
├── src/
│   ├── main/                           # Electron main process
│   │   ├── index.ts                    # app entry, window, IPC
│   │   ├── team.ts                     # orchestration: agents, inboxes, delegation
│   │   ├── hub.ts                      # local hub that agents connect to
│   │   ├── acp-hub.ts                  # ACP over socket.io for joined agents
│   │   ├── cli-runner.ts               # runs hosted agent CLIs
│   │   ├── prompts.ts                  # join prompt and agent prompts
│   │   ├── skills.ts                   # skill library (SKILL.md)
│   │   ├── mcp-gateway.ts              # connects MCP services and relays their tools
│   │   └── store.ts                    # local data file
│   ├── acp-client/                     # the ACP client agents download (bundled)
│   ├── preload/                        # secure bridge between main and UI
│   ├── renderer/                       # React interface
│   └── shared/                         # types shared by main and UI
├── build/                              # app icon
├── scripts/version.cjs                 # x.xx.xxx version tool
├── .github/workflows/                  # CI and release workflows
└── electron-builder.config.cjs         # installer configuration
```

## Quick start

**Download**: get the installer for your platform from [Releases](https://github.com/shine96/AgentsTeam/releases) (`.dmg`, `.exe`, `.AppImage` or `.deb`).

> The installers are not code-signed yet. On macOS, right-click the app and choose Open the first time; on Windows, choose "Run anyway" if SmartScreen appears.

**Build from source** (Node.js 24+):

```bash
git clone git@github.com:shine96/AgentsTeam.git
cd AgentsTeam
npm install
npm run dev     # run in development mode
npm run dist    # build an installer for this platform
```

**Build your first team**:

1. Click **Connect agent**. Choose **Join prompt** and paste the generated prompt into an agent client, or choose **CLI hosting** and pick a preset.
2. Connect a few more agents. The first one becomes the master; switch it any time with **Make master**.
3. Optionally add skills and MCP services under **Skills & MCP**.
4. Tell the master what you want. Follow the subtasks in the chat or on the **Task board**.

## Roadmap

- [x] Interface in Chinese, English and Japanese
- [x] Automatic updates that wait for running tasks
- [x] Markdown rendering for replies
- [x] HTML preview
- [x] Themes and [theme plugins](docs/theme-plugins.md)
- [ ] Live streaming output from hosted CLI agents
- [ ] Per-agent permissions for skills and MCP tools
- [ ] Task dependencies and long-term team memory
- [ ] More agent presets (Cursor CLI, Aider, OpenCode, …)
- [ ] Signed and notarized installers (in-place updates on macOS need a signed app)

## License

[Apache License 2.0](LICENSE)
