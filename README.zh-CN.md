<div align="center">

# AgentsTeam

**一条提示词，让任意 AI Agent 加入你的团队。**

跨平台桌面客户端（Windows · macOS · Linux），把 Claude Code、Codex CLI、Gemini CLI、Cursor 等 Agent 组成一个团队：指定一个主 Agent，由它拆分任务、分派给子 Agent，再把结果汇总给你。

[English](README.md) · **简体中文** · [日本語](README.ja.md)

[![License](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE)

</div>

---

## 功能

- **一条提示词接管**：AgentsTeam 为每个 Agent 生成一条接入提示词。粘贴到任何能执行命令的 Agent 客户端里，它就会连上本地 Hub，循环领取任务并汇报结果。
- **CLI 托管**：AgentsTeam 也可以直接启动 Agent 的命令行（`claude -p`、`codex exec`、`gemini` 或任意自定义命令），无需复制粘贴。
- **主 / 子 Agent**：侧栏顶部是主 Agent，下面是子 Agent 列表。任何已接入的 Agent 都能一键设为主 Agent。
- **分派闭环**：你 → 主 Agent → 并行分派子任务给子 Agent → 结果回传主 Agent → 主 Agent 汇总后回复你。
- **任务看板**：查看所有分派出去的任务、状态、进度和结果。
- **共享技能**：兼容 SKILL.md 格式的技能库（可新建、编辑，或导入 `~/.claude/skills` 之类的文件夹）。每个任务都会附带技能目录，Agent 自行加载合适的技能。
- **MCP 网关**：MCP 服务只需配置一次（stdio 或 HTTP），由 AgentsTeam 统一连接，并以 `服务名__工具名` 的形式把工具转发给所有 Agent，可通过 `curl` 或 MCP 调用。
- **MCP 端点**：支持 MCP（Streamable HTTP）的 Agent 通过一个服务即可使用团队工具、技能和全部共享 MCP 工具。
- **本地优先**：Hub 默认只监听 `127.0.0.1`，数据保存在本地 JSON 文件。可选开启局域网模式，让其他电脑上的 Agent 加入。

## 工作原理

```
┌──────────────────── AgentsTeam（桌面客户端）────────────────────┐
│  界面：侧栏（主 Agent 置顶，子 Agent 在下）· 对话 · 任务看板      │
│  Hub：HTTP 长轮询 API + MCP 端点，监听 127.0.0.1:7788            │
│  编排器：收件箱、任务路由、结果回报                              │
└─────────────────────────────────────────────────────────────────┘
        ▲ curl / MCP（提示词接入）           ▲ stdin/stdout（CLI 托管）
  Claude Code · Codex · Gemini · Cursor …   claude -p · codex exec · gemini
```

所有往来都是放进 Agent 收件箱的**条目**：

| 类型 | 发送 → 接收 | 含义 |
| --- | --- | --- |
| `user_message` | 你 → 某个 Agent | 你的需求。主 Agent 会规划并分派。 |
| `task` | 主 Agent → 子 Agent | 一项自包含的任务。 |
| `result` | 子 Agent → 主 Agent | 任务完成或失败时自动发送。 |

所有子任务回来后，主 Agent 回复你的 `user_message`。

## 快速开始

### 下载安装

从 [Releases](https://github.com/shine96/AgentsTeam/releases) 下载对应平台的安装包：`.dmg`（macOS）、`.exe`（Windows）、`.AppImage` / `.deb`（Linux）。

> 目前安装包未签名。macOS 首次打开请右键应用 → 打开。

### 从源码构建

需要 Node.js 22+。

```bash
git clone git@github.com:shine96/AgentsTeam.git
cd AgentsTeam
npm install
npm run dev          # 开发模式运行
npm run dist         # 为当前平台打包安装程序
```

## 接入 Agent

### 方式 A：接入提示词（任意 Agent 客户端）

1. 点击 **接入 Agent** → **提示词接入**，填写名称和擅长的方向。
2. 复制生成的提示词，在 Agent 客户端（Claude Code、Codex CLI、Gemini CLI、Cursor 等）里发送。
3. Agent 开始长轮询 Hub，侧栏中显示为**在线**。

提示词只依赖 `curl`（Windows PowerShell 中为 `curl.exe`）。其中包含该 Agent 专属的 token，请勿外传。

### 方式 B：CLI 托管

点击 **接入 Agent** → **CLI 托管**，选择预设或填写任意命令：

| 预设 | 命令 | 说明 |
| --- | --- | --- |
| Claude Code | `claude -p --permission-mode acceptEdits` | 提示词通过 stdin 传入 |
| Codex CLI | `codex exec --skip-git-repo-check -` | 加 `--full-auto` 允许改文件 |
| Gemini CLI | `gemini` | 加 `--yolo` 自动批准工具调用 |
| 自定义 | 任意命令 | 提示词走 stdin，或在参数中写 `{prompt}`；标准输出即回复 |

设置工作目录，让 Agent 在你的项目里干活。被设为主 Agent 的托管 CLI 会被要求输出 JSON 计划，由 AgentsTeam 分派任务，再请它审阅结果（最多 3 轮）。

## 技能与 MCP 服务

在侧栏打开 **技能与 MCP**。

- **技能（Skills）**：每个技能是一个包含 `SKILL.md` 的文件夹（front matter 写 `name` 和 `description`，正文是使用说明，可附带脚本和参考文件）。可以在应用里新建，也可以导入包含一个或多个技能的文件夹。Agent 收到的每个任务和用户消息都会列出已启用的技能；描述与当前工作匹配时，Agent 会自行加载（`GET /api/skills/<name>` 或 MCP 工具 `get_skill`）。托管的 CLI Agent 会拿到本地 `SKILL.md` 路径。
- **MCP 服务**：可添加本地命令（stdio，例如 `npx -y @modelcontextprotocol/server-filesystem <目录>`）或远程地址（Streamable HTTP，自动回退 SSE，可设置请求头）。AgentsTeam 负责维持连接，并把工具以 `<服务名>__<工具名>` 的形式开放。密钥只保存在 AgentsTeam，Agent 只能通过 Hub 调用工具。
- **托管的 Claude Code** 会带上 `--mcp-config {mcp_config}` 启动，自动接入 AgentsTeam 的 MCP 端点。自定义命令也可以使用 `{mcp_url}` 和 `{mcp_config}` 占位符。

## Hub API

所有端点用 `?t=TOKEN`（或 `Authorization: Bearer TOKEN`）鉴权，返回纯文本。

| 方法与路径 | 说明 |
| --- | --- |
| `GET /api/wait?timeout=50` | 长轮询下一个条目，超时返回 `NONE`。 |
| `POST /api/reply?item=ID` | 请求体为 task / user_message 的最终答复。 |
| `POST /api/progress?item=ID` | 请求体为进度说明。 |
| `POST /api/fail?item=ID` | 请求体为失败原因。 |
| `GET /api/agents` | 列出队友（id、名称、状态、擅长方向）。 |
| `POST /api/assign?to=AGENT&parent=ID` | 主 Agent 专用：请求体为任务内容，返回 `TASK: <id>`。 |
| `GET /api/skills` | 已启用的技能（名称和描述）。 |
| `GET /api/skills/<name>[/<file>]` | 技能的 `SKILL.md` 或其中某个文件。 |
| `GET /api/tools` | 共享的 MCP 工具及参数 schema。 |
| `POST /api/tools/<name>` | 请求体为 JSON 参数，调用工具并返回结果。 |
| `POST /mcp` | MCP 端点：`wait_for_item`、`reply`、`report_progress`、`fail`、`list_agents`、`assign_task`、`list_skills`、`get_skill` 以及全部共享 MCP 工具。 |

## 版本号与发布

版本号格式为 `x.xx.xxx`（主版本 · 次版本 · 补丁号），例如 `v0.01.000`。npm 要求标准 semver，所以 `package.json` 里保存等价的 `0.1.0`，两者由 `scripts/version.cjs` 互相换算。

[Release 工作流](.github/workflows/release.yml) 会编译 macOS（`.dmg`）、Windows（`.exe`）、Linux（`.AppImage`、`.deb`）安装包并发布到 GitHub Releases，发布说明取自三语 CHANGELOG：

- **手动发布**：Actions → Release → Run workflow → 选择 `patch`、`minor` 或 `major`。工作流根据最新 tag 计算下一个版本号，自动打 tag 并发布。
- **推送 tag**：`git tag v0.01.001 && git push origin v0.01.001`。

本地可运行 `npm run version:patch`（或 `version:minor` / `version:major`）更新 `package.json` 并输出新的 tag。

## 安全说明

- Agent 的权限取决于它自己的客户端。请自行评估启用的 CLI 参数（例如 `bypassPermissions`、`--yolo`）。
- token 用于 Agent 与 Hub 之间的鉴权，移除 Agent 即吊销其 token。
- MCP 的密钥（环境变量、请求头）保存在 AgentsTeam 的本地数据文件中，不会发给 Agent。
- 局域网模式会通过明文 HTTP 把 Hub 暴露在局域网中，只在可信网络中开启。

## 路线图

- [ ] 界面多语言：英文、日文（当前界面为中文）
- [ ] 回复的 Markdown 渲染
- [ ] 托管 CLI 的流式输出
- [ ] 每个 Agent 的对话记忆与任务依赖
- [ ] 签名与公证的安装包、自动更新

## 参与贡献

欢迎提交 Issue 和 Pull Request。提交前请运行 `npm run typecheck`。

## 许可证

[Apache License 2.0](LICENSE)
