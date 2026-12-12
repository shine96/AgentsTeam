# Changelog

**English** · [简体中文](CHANGELOG.zh-CN.md) · [日本語](CHANGELOG.ja.md)

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions are numbered `x.xx.xxx` (major · minor · patch, e.g. `0.01.000`).

## [Unreleased]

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

[Unreleased]: https://github.com/shine96/AgentsTeam/compare/v0.01.003...HEAD
[0.01.003]: https://github.com/shine96/AgentsTeam/compare/v0.01.002...v0.01.003
[0.01.002]: https://github.com/shine96/AgentsTeam/compare/v0.01.001...v0.01.002
[0.01.001]: https://github.com/shine96/AgentsTeam/compare/v0.01.000...v0.01.001
[0.01.000]: https://github.com/shine96/AgentsTeam/releases/tag/v0.01.000
