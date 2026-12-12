# Changelog

**English** · [简体中文](CHANGELOG.zh-CN.md) · [日本語](CHANGELOG.ja.md)

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions are numbered `x.xx.xxx` (major · minor · patch, e.g. `0.01.000`).

## [Unreleased]

## [0.01.012] - 2026-12-12

### Changed

- Agents join over ACP (Agent Client Protocol) with a live socket.io connection; pasting the join prompt is all it takes. AgentsTeam is the ACP client and each agent an ACP agent: work arrives as `session/prompt`, progress and answers come back as `session/update`. Agents that speak ACP themselves can connect directly (see the ACP details tab of the join prompt). Integration version 6.
- The older join methods (curl, MCP, the bridge and the A2A client) are removed. An agent still using one is answered with the new join instructions. Adding remote A2A agents by URL, CLI hosting and the team's own A2A endpoint stay.

## [0.01.011] - 2026-12-12

### Fixed

- Agents that joined over A2A went offline for good when AgentsTeam was closed or restarted: their client gave up after about 15 seconds and the agent stopped its loop. The client now keeps waiting until AgentsTeam is back, so agents show up online again right after it reopens. Integration version 5: agents on the old client are asked once to download it again.

## [0.01.010] - 2026-12-12

### Fixed

- Dialogs (Settings, Connect agent, ...) could stop updating on screen while still taking clicks, which made the window look frozen and CLI presets look unselectable, especially with the Christmas theme, a preview pane or busy agents. Dialogs no longer blur the whole window behind them.

## [0.01.009] - 2026-12-12

### Added

- A2A agents: add a remote agent by its A2A URL (ADK, LangGraph, CrewAI, Gemini CLI's A2A server, ...). AgentsTeam reads its Agent Card, sends it tasks with SendMessage and follows them to the end, reporting progress; link checks read the card. A2A 1.0 and 0.3 are both supported.
- The team as an A2A agent: the hub publishes an Agent Card at `/.well-known/agent-card.json` and accepts A2A tasks at `/a2a` (Bearer key, shown in Settings → Hub & network). Tasks go to the master, or to the agent named in `message.metadata.agent`; blocking and streaming sends, GetTask, CancelTask and ListTasks are supported.

### Changed

- Agents join over A2A: the join prompt has the agent download a small A2A client from the hub and loop on `wait`; no MCP setup or restart. Each item prints the exact command that answers it. The “A2A details” tab gives the agent's endpoint and token for agents that speak A2A themselves.
- Integration version 4: agents still on curl or MCP get a one-time message asking them to switch to the A2A client. The old endpoints keep working meanwhile.

### Fixed

- A window that stops responding no longer stays frozen: after a few seconds AgentsTeam offers to reload it (agents and messages are kept) and notes the hang, with the last clicks before it, in `logs/hangs.log` in the data folder.

## [0.01.008] - 2026-12-12

### Fixed

- Messages stayed queued forever after an agent answered a link check wrongly: every request sent it a new check, which jumped ahead of the messages. Checks are now only resent on a real reconnect or on the retry schedule.

## [0.01.007] - 2026-12-12

### Fixed

- Placeholder processes no longer pass as agents: an agent that answers a link check wrongly (e.g. a heartbeat another agent started to keep it “online”) is shown offline until a check passes, even while something holds its connection. A task answered with a placeholder (“no task was executed”) is marked failed, not done, and the master is told. Join prompts and master instructions now forbid sharing tokens and starting or imitating other agents.

## [0.01.006] - 2026-12-12

### Changed

- Agents now connect only through MCP: the join prompt has the agent add the `agentsteam` MCP server, which loads the bridge from the hub on every start and keeps one WebSocket connection open (online while connected, reconnects by itself; Node.js before 22 falls back to HTTP). The join prompt is much shorter: each item now says which tool answers it.
- The “Manual MCP setup” tab gives ready commands for Claude Code and Codex CLI and an `mcpServers` entry for other clients.
- Integration version 3: agents still on the curl loop get a one-time message asking them to add the MCP server. The old HTTP endpoints keep working meanwhile.

### Fixed

- Link checks and integration updates are for the agent that receives them: items say so, and a master can no longer forward them to its teammates as tasks, so checking or updating a master no longer goes to its sub-agents.

## [0.01.005] - 2026-12-12

### Added

- HTML preview in a side pane: “Open on the right” shows the page next to the chat at full height, with preview/code, reload, open in browser and close. Drag its left edge to resize; the width is remembered. Toolbar and header buttons collapse to icons when space is tight.
- Integration check after updates: join prompts now carry an integration version. When a connected agent still uses an older way of connecting, the hub sends it the current instructions once, asks it to compare and switch, and the app shows whether it did (with an “Update integration” button to resend).
- Bridge connector: the hub serves a small stdio MCP bridge (`/bridge.mjs`, Node.js 18+) for clients that only run stdio MCP servers. It relays to the hub, so it never needs updating and reconnects when the hub restarts. See the “Bridge connector” tab of the join prompt.

### Changed

- Settings are grouped into categories (General, Appearance, Hub & network, Updates, Data) with a menu on the left. Theme and language are dropdowns; Appearance lists installed theme plugins with an import button.
- Christmas theme: falling snow (three depth layers, gusty wind, sparkling flakes) lands on the top edge of the message box and piles up into soft drifts. When the pile is full, one of your agents, in a Santa hat, drives a snowplow across it, pushing a wave of snow and throwing clumps before tumbling off the end. Inspired by [SnowTale](https://github.com/zeyu-snowtale/SnowTale).
- The message box is centered at a comfortable width instead of spanning the whole window.

### Fixed

- An agent counts as online while its long-poll connection is open, so an agent that is still connected is no longer shown as offline after a failed check, and checks are retried over that connection.
- A message handed to a long-poll (HTTP or MCP) that had just disconnected is put back in the queue instead of being lost.

## [0.01.004] - 2026-12-12

### Added

- Theme plugins: install a theme from a folder with a `theme.json` (+ optional `theme.css`) in Settings → Theme → Import theme. See [docs/theme-plugins.md](docs/theme-plugins.md) and the example in `examples/themes/sakura`.
- Limited-time Christmas theme (Dec 1 – Jan 6) with snowfall and a string of lights, shipped as a built-in theme plugin.
- Themes: Dark, Light, Midnight and Forest, or follow the system (Settings → Theme). The Windows/Linux title bar follows the theme.
- HTML preview: ```html code blocks and full HTML replies show a live, sandboxed preview with a code view and “Open in browser”.
- Delete an agent straight from the sidebar (hover) or from its “waiting to connect” card, e.g. one that never connected.

### Changed

- The chat and Skills & MCP pages use the full width of the window.

### Fixed

- Connectivity checks no longer wait forever: a check the agent never picks up fails after 90 s, an unanswered one after 3 minutes. Failed checks are retried automatically (30 s, 1, 2, 4 … up to 10 minutes), and an offline agent is checked again as soon as it reconnects.
- The join prompt tells agents to keep retrying when the hub is unreachable instead of leaving the loop.
- Update checks no longer fail while a new release is still being published; it counts as “no update yet”.
- macOS: unsigned builds cannot install updates in place, so a new version is now offered as a download (“Open downloads”) instead of failing after the download. Update errors are shortened to one line.

## [0.01.003] - 2026-12-12

### Added

- Two-way connectivity check: when an agent joins or reconnects, the hub sends it a code and the agent has to echo it back. The result (OK with round-trip time, or the reason it failed) shows next to the agent, and a “Check link” button runs it again.
- Replies, messages and progress notes are rendered as Markdown (headings, lists, tables, task lists, code blocks, links).

### Changed

- Windows and Linux: the white native title bar is gone; the window buttons now sit on a dark strip that matches the app.
- Section labels (master node, sub agents, command center…) use a bundled rounded font (Nunito) at a larger size.

### Fixed

- Blurry Chinese and Japanese text on Windows in labels and monospace text: font stacks now fall back to Microsoft YaHei UI / Yu Gothic UI instead of SimSun.

## [0.01.002] - 2026-12-12

### Added

- CLI presets for agents from China: DeepSeek Harness, WorkBuddy (CodeBuddy Code), MiniMax Code, Kimi Code, ZCode, Qoder and Qoder CN.

### Fixed

- On Windows, CLIs that take the prompt as an argument now receive it through a temporary file, so multi-line prompts survive cmd.exe.

## [0.01.001] - 2026-12-12

### Added

- Interface in Chinese, English and Japanese, following the system language by default (Settings → Language).
- Automatic updates from GitHub Releases. Updates download in the background; while agents are running tasks the install is put on hold, with options to update automatically once they finish, update now, or install on quit.
- Settings: language, automatic update toggle, current version and a “Check for updates” button.

### Changed

- Releases now include `latest*.yml`, `.blockmap` and macOS `.zip` files for the updater.
- On macOS, unsigned builds cannot replace themselves; when an update fails, AgentsTeam offers to open the downloads page.

## [0.01.000] - 2026-12-12

### Added

- Desktop client for Windows, macOS and Linux (Electron + React + TypeScript).
- Sidebar with the master agent on top and sub agents below, showing online / working status.
- Join prompt: one prompt that connects any agent client able to run `curl` to the hub.
- CLI hosting with presets for Claude Code, Codex CLI, Gemini CLI and custom commands.
- Set any connected agent as master; the master delegates tasks and results are reported back automatically.
- Managed master loop for hosted CLI agents (JSON plan, up to 3 review rounds).
- Built-in hub on `127.0.0.1:7788`: plain-text long-poll REST API and an MCP endpoint.
- Task board, progress notes, task cancellation and optional LAN mode.
- Skill library (SKILL.md format): create, edit, import folders, enable/disable; skills are listed with every task so agents load them automatically.
- MCP gateway: connect stdio or HTTP MCP servers and relay their tools to all agents (`/api/tools`, `/mcp`).
- Hosted Claude Code joins AgentsTeam's MCP endpoint automatically (`{mcp_config}` / `{mcp_url}` placeholders).
- Futuristic interface (glass panels, neon accents, hexagon avatars) and a new app icon.
- Release workflow that builds macOS, Windows and Linux installers and publishes them to GitHub Releases; `x.xx.xxx` version format.
- README and CHANGELOG in English, Simplified Chinese and Japanese.
- Apache License 2.0.

[Unreleased]: https://github.com/shine96/AgentsTeam/compare/v0.01.012...HEAD
[0.01.012]: https://github.com/shine96/AgentsTeam/compare/v0.01.011...v0.01.012
[0.01.011]: https://github.com/shine96/AgentsTeam/compare/v0.01.010...v0.01.011
[0.01.010]: https://github.com/shine96/AgentsTeam/compare/v0.01.009...v0.01.010
[0.01.009]: https://github.com/shine96/AgentsTeam/compare/v0.01.008...v0.01.009
[0.01.008]: https://github.com/shine96/AgentsTeam/compare/v0.01.007...v0.01.008
[0.01.007]: https://github.com/shine96/AgentsTeam/compare/v0.01.006...v0.01.007
[0.01.006]: https://github.com/shine96/AgentsTeam/compare/v0.01.005...v0.01.006
[0.01.005]: https://github.com/shine96/AgentsTeam/compare/v0.01.004...v0.01.005
[0.01.004]: https://github.com/shine96/AgentsTeam/compare/v0.01.003...v0.01.004
[0.01.003]: https://github.com/shine96/AgentsTeam/compare/v0.01.002...v0.01.003
[0.01.002]: https://github.com/shine96/AgentsTeam/compare/v0.01.001...v0.01.002
[0.01.001]: https://github.com/shine96/AgentsTeam/compare/v0.01.000...v0.01.001
[0.01.000]: https://github.com/shine96/AgentsTeam/releases/tag/v0.01.000
