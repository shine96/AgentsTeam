# Theme plugins

[English](theme-plugins.md) · [简体中文](theme-plugins.zh-CN.md) · [日本語](theme-plugins.ja.md)

A theme plugin is a folder with a `theme.json` and an optional `theme.css`. Install it in **Settings → Theme → Import theme** (pick the folder, or a folder that contains several themes). Themes only change colors and CSS; they cannot run scripts.

See [`examples/themes/sakura`](../examples/themes/sakura) for a complete example.

## theme.json

| Field | Required | Description |
| --- | --- | --- |
| `id` | yes | Lowercase letters, digits, `-` and `_`. The folder is installed under this name. |
| `name` | yes | `{ "en": "...", "zh": "...", "ja": "..." }`; `en` is the fallback. |
| `base` | no | `dark` (default) or `light`: the built-in palette the theme starts from. |
| `swatch` | no | Two colors shown in the theme picker. |
| `vars` | no | CSS custom properties that override the base palette (see below). |
| `titleBar` | no | `{ "color", "symbolColor" }` for the window-button bar on Windows/Linux. |
| `effects` | no | Decorations: `snow` (snowfall over the window), `snowdrift` (snow that lands on the message box piles up, and a snowplow driven by your agents clears it when it is full; inspired by [SnowTale](https://github.com/zeyu-snowtale/SnowTale), MIT). |
| `window` | no | `{ "from": "MM-DD", "to": "MM-DD" }`: offer the theme only in this yearly window (may wrap the new year). Outside it the theme is hidden and anyone using it falls back to Dark. |
| `css` | no | Extra CSS, if you do not want a separate `theme.css`. |

## Variables

Palette: `--color-bg`, `--color-panel`, `--color-panel-2`, `--color-line`, `--color-muted`, `--color-fg`, `--color-accent`, `--color-accent-2`, `--color-ok`, `--color-warn`, `--color-bad`, `--color-field` (inputs and cards), `--color-sunken`, `--color-tint` (hover tint), `--color-overlay` (dialog backdrop).

Decoration: `--glow-1`, `--glow-2` (background glows), `--grid`, `--glass-a`, `--glass-b`, `--glass-line`, `--glass-strong-a`, `--glass-strong-b`, `--glass-strong-line`, `--neon-a`, `--neon-b` (gradient accents), `--hud` (section labels), `--thumb` (scrollbars), `--avatar-a`, `--avatar-b`, `--logo-core`, `--code-bg`, `--code-fg`, `--code-inline`.

## Built-in plugin

The limited-time **Christmas** theme (snowfall, a string of lights, a snowplow clearing the message box, red and green palette) ships with AgentsTeam as a theme plugin in the same format. It is offered from December 1 to January 6.
