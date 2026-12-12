<div align="center">

<img src="build/icon.svg" width="120" alt="AgentsTeam" />

# AgentsTeam

**一条提示词，让任意 AI Agent 加入你的团队。**

跨平台桌面客户端（Windows · macOS · Linux），把 Claude Code、Codex CLI、Gemini CLI、Cursor 等 Agent 组成一个团队：主 Agent 拆分任务、分派给子 Agent，再把结果汇总给你。

[English](README.md) · **简体中文** · [日本語](README.ja.md)

[![License](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/shine96/AgentsTeam?include_prereleases)](https://github.com/shine96/AgentsTeam/releases)

</div>

---

## 核心概念

| 概念 | 说明 |
| --- | --- |
| **Hub（中枢）** | AgentsTeam 内置的本地服务，所有 Agent 都连接到它。它负责在 Agent 之间传递工作，并统一管理共享的技能和工具。 |
| **主 Agent** | 团队负责人，显示在侧栏顶部。它接收你的需求，拆分成子任务分派出去，再汇总结果。任何已接入的 Agent 都能一键设为主 Agent。 |
| **子 Agent** | 主 Agent 下方的团队成员。每个子 Agent 都有一段擅长方向的描述，主 Agent 据此决定谁做什么。 |
| **收件箱条目** | 团队中流转的一切都是某个 Agent 收件箱里的条目：你发出的*用户消息*、主 Agent 分派的*任务*，以及任务结束后自动回传的*结果*。 |
| **接入提示词** | 每个 Agent 一条专属提示词。粘贴到任何能执行命令的 Agent 客户端，它就会加入团队并持续循环工作。 |
| **CLI 托管** | AgentsTeam 也可以直接启动 Agent 的命令行（`claude`、`codex`、`gemini` 或任意命令），无需复制粘贴。 |
| **技能与 MCP** | 整个团队共享的能力：一个 SKILL.md 技能库，以及一组由 AgentsTeam 统一连接、提供给所有 Agent 的 MCP 服务。 |

```
             你
             │  需求                         ▲ 汇总
             ▼                               │
      ┌─────────────┐   任务     ┌───────────────────────────┐
      │   主 Agent  │ ─────────▶ │     子 Agent（并行）       │
      └─────────────┘ ◀───────── └───────────────────────────┘
             ▲          结果               ▲
             └──────── Hub · 技能 · MCP 工具 ───┘
```

## 功能特性

- **一条提示词接管**：只需一条提示词，就能接入 Claude Code、Codex CLI、Gemini CLI、Cursor 或任何能执行命令的 Agent，统一通过 [ACP 协议](https://agentclientprotocol.com)（Agent Client Protocol）接入，底层用 socket.io 实时通讯，粘贴提示词即可接入；远程 [A2A](https://a2a-protocol.org) Agent（ADK、LangGraph、CrewAI 等）可以按地址添加，团队本身也会发布为 A2A Agent。
- **CLI 托管**：内置 Claude Code、Codex CLI、Gemini CLI 预设，也支持自定义命令，可单独设置工作目录和超时时间。
- **主 / 子 Agent 布局**：主 Agent 置顶，子 Agent 在下，实时显示在线、空闲和工作中状态。
- **自动分派闭环**：主 Agent 并行分派子任务，结果自动回传给主 Agent，汇总后再回复你。
- **工作中动画**：正在执行任务的 Agent 会显示流动光环、脉冲和扫描光效，并展示当前任务内容。
- **任务看板**：查看所有分派出去的任务、状态、进度说明和结果，并可取消任务。
- **共享技能**：新建、编辑或导入 SKILL.md 技能（例如 `~/.claude/skills`）。每个任务都会附带技能目录，Agent 自行加载合适的技能。
- **MCP 网关**：本地（stdio）或远程（HTTP）MCP 服务只需添加一次，所有 Agent 都能调用其工具，密钥只保存在 AgentsTeam 中。
- **本地优先**：Hub 默认只在本机监听，数据保存在本地。可选开启局域网模式，让其他电脑上的 Agent 加入。
- **跨平台**：提供 macOS、Windows、Linux 安装包，自动编译发布，版本号采用 `x.xx.xxx` 格式。
- **三种语言**：界面支持简体中文、English、日本語，默认跟随系统语言。
- **自动更新**：新版本在后台下载。有 Agent 正在执行任务时暂缓更新，可选择在所有 Agent 完成后自动安装。

## 技术栈

| 领域 | 技术 |
| --- | --- |
| 桌面框架 | [Electron](https://www.electronjs.org/) |
| 界面 | [React 19](https://react.dev/)、[Tailwind CSS 4](https://tailwindcss.com/)、[Lucide](https://lucide.dev/) 图标 |
| 语言 | [TypeScript](https://www.typescriptlang.org/) |
| 构建 | [Vite](https://vite.dev/)（通过 [electron-vite](https://electron-vite.org/)） |
| Agent 通信协议 | HTTP 长轮询与 [Model Context Protocol](https://modelcontextprotocol.io/) TypeScript SDK |
| 存储 | 本地 JSON 文件（无原生模块） |
| 打包与发布 | [electron-builder](https://www.electron.build/) 与 GitHub Actions |

## 项目结构

```
AgentsTeam/
├── src/
│   ├── main/                           # Electron 主进程
│   │   ├── index.ts                    # 应用入口、窗口、IPC
│   │   ├── team.ts                     # 编排核心：Agent、收件箱、任务分派
│   │   ├── hub.ts                      # Agent 连接的本地 Hub
│   │   ├── acp-hub.ts                  # 通过 socket.io 承载 ACP，供接入的 Agent 使用
│   │   ├── cli-runner.ts               # 启动托管的 Agent 命令行
│   │   ├── prompts.ts                  # 接入提示词与 Agent 提示词
│   │   ├── skills.ts                   # 技能库（SKILL.md）
│   │   ├── mcp-gateway.ts              # 连接 MCP 服务并转发工具
│   │   └── store.ts                    # 本地数据文件
│   ├── acp-client/                     # Agent 下载的 ACP 客户端（打包）
│   ├── preload/                        # 主进程与界面之间的安全桥接
│   ├── renderer/                       # React 界面
│   └── shared/                         # 主进程与界面共享的类型
├── build/                              # 应用图标
├── scripts/version.cjs                 # x.xx.xxx 版本号工具
├── .github/workflows/                  # CI 与发布工作流
└── electron-builder.config.cjs         # 安装包配置
```

## 快速开始

**下载安装**：从 [Releases](https://github.com/shine96/AgentsTeam/releases) 下载对应平台的安装包（`.dmg`、`.exe`、`.AppImage` 或 `.deb`）。

> 安装包暂未签名。macOS 首次打开请右键应用选择“打开”；Windows 若出现 SmartScreen 提示，选择“仍要运行”。

**从源码构建**（需要 Node.js 24+）：

```bash
git clone git@github.com:shine96/AgentsTeam.git
cd AgentsTeam
npm install
npm run dev     # 开发模式运行
npm run dist    # 为当前平台打包安装程序
```

**组建第一个团队**：

1. 点击 **接入 Agent**。选择 **提示词接入**，把生成的提示词粘贴到 Agent 客户端；或选择 **CLI 托管**，挑一个预设。
2. 再接入几个 Agent。第一个接入的会成为主 Agent，随时可以用 **设为主 Agent** 切换。
3. 可在 **技能与 MCP** 中添加技能和 MCP 服务（可选）。
4. 告诉主 Agent 你想完成什么，在对话或 **任务看板** 中跟踪子任务进展。

## 开发计划

- [x] 界面支持中文、英文、日文
- [x] 自动更新，并在 Agent 执行任务时暂缓
- [x] 回复内容的 Markdown 渲染
- [x] HTML 预览
- [x] 皮肤主题与[主题插件](docs/theme-plugins.zh-CN.md)
- [ ] 托管 CLI Agent 的实时流式输出
- [ ] 按 Agent 分配技能和 MCP 工具的权限
- [ ] 任务依赖与团队长期记忆
- [ ] 更多 Agent 预设（Cursor CLI、Aider、OpenCode 等）
- [ ] 签名与公证的安装包（macOS 上原地更新需要签名）

## 许可证

[Apache License 2.0](LICENSE)
