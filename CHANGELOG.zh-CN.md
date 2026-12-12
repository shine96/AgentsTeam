# 更新日志

[English](CHANGELOG.md) · **简体中文** · [日本語](CHANGELOG.ja.md)

本项目的所有重要变更都记录在此。格式遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号格式为 `x.xx.xxx`（主版本 · 次版本 · 补丁号，例如 `0.01.000`）。

## [未发布]

## [0.01.012] - 2026-12-12

### 变更

- Agent 统一通过 ACP 协议（Agent Client Protocol）接入，底层用 socket.io 实时通讯，复制提示词给 Agent 就能接入。AgentsTeam 是 ACP 客户端，每个 Agent 是 ACP Agent：任务以 `session/prompt` 下发，进度和答复通过 `session/update` 返回。本身支持 ACP 的 Agent 可以直接连接（见接入提示词里的“ACP 详情”）。接入版本为 6。
- 删除了原有的接入方式（curl、MCP、桥接和 A2A 客户端）。还在用旧方式的 Agent 会收到新的接入说明。按地址添加远程 A2A Agent、CLI 托管和团队自身的 A2A 端点保持不变。

## [0.01.011] - 2026-12-12

### 修复

- 通过 A2A 接入的 Agent 在 AgentsTeam 关闭或重启后会一直离线：客户端约 15 秒连不上就报错，Agent 随之停止循环。现在客户端会一直等到 AgentsTeam 重新打开，Agent 会在应用打开后马上恢复在线。接入版本升为 5：仍在用旧客户端的 Agent 会收到一次重新下载的提示。

## [0.01.010] - 2026-12-12

### 修复

- 设置、接入 Agent 等对话框打开后画面可能不再刷新（点击其实有效），看起来像窗口卡死、CLI 预设选不了，在圣诞主题、右侧预览窗格打开或 Agent 忙碌时尤其明显。对话框不再对整个窗口做背景模糊。

## [0.01.009] - 2026-12-12

### 新增

- A2A Agent：可以按 A2A 地址添加远程 Agent（ADK、LangGraph、CrewAI、Gemini CLI 的 A2A 服务等）。AgentsTeam 会读取它的 Agent Card，用 SendMessage 下发任务并跟进到完成，过程中同步进度；通讯验证通过读取 Agent Card 完成。同时支持 A2A 1.0 和 0.3。
- 团队作为 A2A Agent：Hub 在 `/.well-known/agent-card.json` 发布 Agent Card，并在 `/a2a` 接收 A2A 任务（需要 Bearer 密钥，见“设置 → Hub 与网络”）。任务交给主 Agent，或交给 `message.metadata.agent` 指定的 Agent；支持阻塞和流式发送、GetTask、CancelTask 和 ListTasks。

### 变更

- Agent 统一通过 A2A 接入：接入提示词让 Agent 从 Hub 下载一个小的 A2A 客户端，循环执行 `wait` 即可，无需配置 MCP，也无需重启。每条消息都会给出回复它的完整命令。“A2A 详情”标签页提供该 Agent 的端点和令牌，方便本身支持 A2A 的 Agent 直接调用。
- 对接版本 4：仍在使用 curl 或 MCP 的 Agent 会收到一次更新消息，提示切换到 A2A 客户端；在此之前旧接口继续可用。

### 修复

- 窗口失去响应时不会再一直卡死：几秒后 AgentsTeam 会提示重新加载窗口（Agent 和消息都会保留），并把这次卡顿及之前的最后几次点击记录到数据目录的 `logs/hangs.log`。

## [0.01.008] - 2026-12-12

### 修复

- Agent 对通讯验证回复错误后，消息会一直排队：它的每次请求都会触发新的验证，并排到消息前面。现在只在真正重连或按重试计划时才重新验证。

## [0.01.007] - 2026-12-12

### 修复

- 占位进程不再被当成 Agent：通讯验证回复错误的 Agent（例如被其他 Agent 用心跳进程“挂着”在线的）会显示为离线，即使有进程占着它的连接，也要等验证通过后才恢复在线。用占位内容（如“No task was executed”）回复的任务会标记为失败而不是完成，并通知主 Agent。接入提示词和主 Agent 指引中也明确禁止外传 token、禁止替其他 Agent 启动或冒充其在线。

## [0.01.006] - 2026-12-12

### 变更

- Agent 统一改为通过 MCP 接入：接入提示词让 Agent 添加 `agentsteam` MCP 服务器，它每次启动都从 Hub 加载 bridge，并保持一条 WebSocket 长连接（连接期间即为在线，断开后自动重连；Node.js 22 以下自动改用 HTTP）。接入提示词大幅缩短：每条消息都会说明用哪个工具回复。
- “手动配置 MCP”标签页提供 Claude Code 和 Codex CLI 的一行命令，以及其他客户端可用的 `mcpServers` 配置。
- 对接版本 3：仍在使用 curl 循环的 Agent 会收到一次更新消息，提示添加 MCP 服务器；在此之前旧的 HTTP 接口继续可用。

### 修复

- 通讯验证和对接更新只针对收到它的 Agent：消息中会注明，主 Agent 也无法再把它们作为任务转发给子 Agent，因此验证或更新主 Agent 不会再被下发给子 Agent。

## [0.01.005] - 2026-12-12

### 新增

- HTML 预览支持右侧窗口模式：点「在右侧打开」，页面在对话右边整列显示，可切换预览/代码、重新加载、在浏览器中打开或关闭。拖动左边缘可调整宽度，宽度会被记住。空间较窄时，工具栏和顶部按钮只显示图标。
- 更新后的对接检查：接入提示词带上了对接版本号。已连接的 Agent 若仍在用旧的对接方式，Hub 会给它发一次当前的对接说明，让它对比并切换，界面上会显示是否已切换（可点「更新对接」重新发送）。
- Bridge 连接器：Hub 提供一个 stdio MCP bridge 脚本（`/bridge.mjs`，需要 Node.js 18+），供只支持 stdio MCP 的客户端使用。它只做转发，AgentsTeam 更新后无需改动，Hub 重启时会自动重连。见接入提示词中的「Bridge 连接器」页。

### 变更

- 设置按类别分组（通用、外观、Hub 与网络、软件更新、数据），左侧为分类菜单，右侧为对应内容。皮肤主题和界面语言改为下拉选择；「外观」中列出已安装的主题插件，下方可导入主题。
- 圣诞主题：雪花分远中近三层飘落，有阵风和闪烁的雪晶，落在输入框上沿会越积越厚、自然堆成雪堆。积满后，由一位戴圣诞帽的 Agent 开着铲雪车铲过去，铲斗前推着雪浪、身后扬起雪块，开到尽头后翻落消失。动画参考了 [SnowTale](https://github.com/zeyu-snowtale/SnowTale)。
- 输入框不再占满整个宽度，改为居中显示。

### 修复

- 只要 Agent 的长连接（long-poll）还开着，就算在线。验证失败后，仍连着的 Agent 不会再显示为离线，重试也通过这条连接进行。
- 交给刚断开的长连接（HTTP 或 MCP）的消息会放回队列，不再丢失。

## [0.01.004] - 2026-12-12

### 新增

- 主题插件：在 设置 → 皮肤主题 → 导入主题 中安装包含 `theme.json`（及可选 `theme.css`）的主题文件夹。格式见 [docs/theme-plugins.zh-CN.md](docs/theme-plugins.zh-CN.md)，示例见 `examples/themes/sakura`。
- 限时圣诞主题（12 月 1 日至 1 月 6 日）：飘雪和彩灯串，作为内置主题插件提供。
- 皮肤主题：深色、浅色、午夜紫、森林绿，也可跟随系统（设置 → 皮肤主题）。Windows/Linux 的标题栏颜色随主题变化。
- HTML 预览：```html 代码块和完整的 HTML 回复会显示实时预览（沙盒隔离），可切换查看代码或在浏览器中打开。
- 可直接在侧栏（鼠标悬停）或「等待接入」卡片里删除 Agent，例如一直没接入的子 Agent。

### 变更

- 对话页和「技能与 MCP」页改为占满窗口宽度。

### 修复

- 通讯验证不再无限等待：Agent 一直没取走验证消息时 90 秒后判定失败，取走但没回复时 3 分钟后判定超时。失败后自动重试（30 秒、1、2、4 分钟……最长 10 分钟），离线的 Agent 重新连上后立即重新验证。
- 接入提示词要求 Agent 在连不上 Hub 时持续重试，而不是退出循环。
- 新版本还在发布过程中时，检查更新不再报错，而是视为「暂无更新」。
- macOS：未签名的应用无法原地更新，现在发现新版本时直接提供「前往下载页」，不再下载后报错。更新错误信息精简为一行。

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

[未发布]: https://github.com/shine96/AgentsTeam/compare/v0.01.012...HEAD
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
