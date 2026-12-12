# 主题插件

[English](theme-plugins.md) · [简体中文](theme-plugins.zh-CN.md) · [日本語](theme-plugins.ja.md)

主题插件是一个文件夹，包含 `theme.json` 和可选的 `theme.css`。在 **设置 → 皮肤主题 → 导入主题** 中安装（选择主题文件夹，或包含多个主题的文件夹）。主题只能修改颜色和 CSS，不能运行脚本。

完整示例见 [`examples/themes/sakura`](../examples/themes/sakura)。

## theme.json

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `id` | 是 | 小写字母、数字、`-` 和 `_`，安装时以此作为文件夹名。 |
| `name` | 是 | `{ "en": "...", "zh": "...", "ja": "..." }`，缺省时使用 `en`。 |
| `base` | 否 | `dark`（默认）或 `light`：在哪套内置配色的基础上修改。 |
| `swatch` | 否 | 主题选择器里显示的两种颜色。 |
| `vars` | 否 | 覆盖基础配色的 CSS 变量（见下文）。 |
| `titleBar` | 否 | `{ "color", "symbolColor" }`：Windows/Linux 窗口按钮栏的颜色。 |
| `effects` | 否 | 装饰效果：`snow`（窗口飘雪）、`snowdrift`（雪花落在输入框上沿越积越厚，积满后由你的 Agent 开着铲雪车铲走；参考了 [SnowTale](https://github.com/zeyu-snowtale/SnowTale)，MIT）。 |
| `window` | 否 | `{ "from": "MM-DD", "to": "MM-DD" }`：只在每年这段时间提供（可以跨年）。期间之外主题会隐藏，正在使用的用户自动回到深色。 |
| `css` | 否 | 额外的 CSS，不想单独写 `theme.css` 时使用。 |

## 变量

配色：`--color-bg`、`--color-panel`、`--color-panel-2`、`--color-line`、`--color-muted`、`--color-fg`、`--color-accent`、`--color-accent-2`、`--color-ok`、`--color-warn`、`--color-bad`、`--color-field`（输入框和卡片）、`--color-sunken`、`--color-tint`（悬停色）、`--color-overlay`（对话框遮罩）。

装饰：`--glow-1`、`--glow-2`（背景光晕）、`--grid`、`--glass-a`、`--glass-b`、`--glass-line`、`--glass-strong-a`、`--glass-strong-b`、`--glass-strong-line`、`--neon-a`、`--neon-b`（渐变强调色）、`--hud`（分区标签）、`--thumb`（滚动条）、`--avatar-a`、`--avatar-b`、`--logo-core`、`--code-bg`、`--code-fg`、`--code-inline`。

## 内置插件

限时 **圣诞** 主题（飘雪、彩灯串、铲雪车清理输入框积雪、红绿配色）以同样的格式作为主题插件内置在 AgentsTeam 中，每年 12 月 1 日到 1 月 6 日提供。
