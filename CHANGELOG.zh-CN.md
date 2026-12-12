# 更新日志

[English](CHANGELOG.md) · **简体中文** · [日本語](CHANGELOG.ja.md)

本项目的所有重要变更都记录在此。格式遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号格式为 `x.xx.xxx`（主版本 · 次版本 · 补丁号，例如 `0.01.000`）。

## [未发布]

## [0.01.003] - 2026-12-12

### 新增

- 双向通讯验证：Agent 接入或重新连上时，Hub 会发一个验证码给它，Agent 需原样回复。验证结果（通讯正常及往返耗时，或失败原因）显示在 Agent 旁边，点「通讯验证」可重新验证。
- 回复、消息和进度说明支持 Markdown 渲染（标题、列表、表格、任务列表、代码块、链接）。

### 变更

- Windows 和 Linux：去掉了白色的系统标题栏，窗口按钮改为显示在与界面一致的深色顶栏上。
- 「主节点」「子 Agent」「多 Agent 指挥中心」等分区标签改用内置的圆润字体（Nunito），并加大字号。

### 修复

- Windows 上标签和等宽文字中的中日文显示模糊：字体回退改为微软雅黑 UI / Yu Gothic UI，不再落到宋体。

## [0.01.002] - 2026-12-12

### 新增

- 新增国内 Agent 的 CLI 预设：DeepSeek Harness、WorkBuddy（CodeBuddy Code）、MiniMax Code、Kimi Code、ZCode、Qoder、Qoder CN。

### 修复

- Windows 上以参数接收提示词的 CLI 改为通过临时文件传入，多行提示词不再被 cmd.exe 截断。

## [0.01.001] - 2026-12-12

### 新增

- 界面支持简体中文、English、日本語，默认跟随系统语言（设置 → 界面语言）。
- 基于 GitHub Releases 的自动更新。新版本在后台下载；有 Agent 正在执行任务时暂缓安装，可选择任务完成后自动更新、立即更新或退出时安装。
- 设置页新增：界面语言、自动更新开关、当前版本和“检查更新”按钮。

### 变更

- 发布产物新增 `latest*.yml`、`.blockmap` 和 macOS `.zip`，供自动更新使用。
- macOS 未签名的版本无法自行替换；更新失败时会提供前往下载页的入口。

## [0.01.000] - 2026-12-12

### 新增

- 支持 Windows、macOS、Linux 的桌面客户端（Electron + React + TypeScript）。
- 侧栏顶部为主 Agent、下方为子 Agent，显示在线 / 工作中状态。
- 接入提示词：一条提示词即可让任何能执行 `curl` 的 Agent 客户端连上 Hub。
- CLI 托管，内置 Claude Code、Codex CLI、Gemini CLI 预设，并支持自定义命令。
- 可将任意已接入的 Agent 设为主 Agent；主 Agent 分派任务，结果自动回报。
- 托管 CLI 作为主 Agent 时的编排循环（JSON 计划，最多 3 轮审阅）。
- 内置 Hub（`127.0.0.1:7788`）：纯文本长轮询 REST API 与 MCP 端点。
- 任务看板、进度说明、取消任务、可选的局域网模式。
- 技能库（SKILL.md 格式）：新建、编辑、导入文件夹、启用/停用；每个任务都附带技能目录，Agent 自动加载。
- MCP 网关：连接 stdio 或 HTTP 的 MCP 服务，并把工具转发给所有 Agent（`/api/tools`、`/mcp`）。
- 托管的 Claude Code 自动接入 AgentsTeam 的 MCP 端点（`{mcp_config}` / `{mcp_url}` 占位符）。
- 未来科技风界面（玻璃面板、霓虹配色、六边形头像）与全新应用图标。
- Release 工作流：自动编译 macOS、Windows、Linux 安装包并发布到 GitHub Releases；版本号采用 `x.xx.xxx` 格式。
- 中文、英文、日文三语 README 与 CHANGELOG。
- Apache License 2.0 开源协议。

[未发布]: https://github.com/shine96/AgentsTeam/compare/v0.01.003...HEAD
[0.01.003]: https://github.com/shine96/AgentsTeam/compare/v0.01.002...v0.01.003
[0.01.002]: https://github.com/shine96/AgentsTeam/compare/v0.01.001...v0.01.002
[0.01.001]: https://github.com/shine96/AgentsTeam/compare/v0.01.000...v0.01.001
[0.01.000]: https://github.com/shine96/AgentsTeam/releases/tag/v0.01.000
