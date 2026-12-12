# テーマプラグイン

[English](theme-plugins.md) · [简体中文](theme-plugins.zh-CN.md) · [日本語](theme-plugins.ja.md)

テーマプラグインは `theme.json` と任意の `theme.css` を含むフォルダです。**設定 → テーマ → テーマをインポート** でインストールします（テーマのフォルダ、または複数のテーマを含むフォルダを選択）。テーマが変更できるのは色と CSS だけで、スクリプトは実行できません。

完全な例は [`examples/themes/sakura`](../examples/themes/sakura) を参照してください。

## theme.json

| フィールド | 必須 | 説明 |
| --- | --- | --- |
| `id` | はい | 小文字英字、数字、`-`、`_`。この名前のフォルダとしてインストールされます。 |
| `name` | はい | `{ "en": "...", "zh": "...", "ja": "..." }`。省略時は `en` を使用。 |
| `base` | いいえ | `dark`（既定）または `light`：元にする内蔵パレット。 |
| `swatch` | いいえ | テーマ選択に表示する 2 色。 |
| `vars` | いいえ | 元のパレットを上書きする CSS 変数（下記参照）。 |
| `titleBar` | いいえ | `{ "color", "symbolColor" }`：Windows/Linux のウィンドウボタン帯の色。 |
| `effects` | いいえ | 装飾効果：`snow`（ウィンドウに降る雪）、`snowdrift`（入力欄の上に雪が降り積もり、いっぱいになるとエージェントが運転する除雪車が片付ける。[SnowTale](https://github.com/zeyu-snowtale/SnowTale)（MIT）を参考にしています）。 |
| `window` | いいえ | `{ "from": "MM-DD", "to": "MM-DD" }`：毎年この期間だけ提供（年をまたいでも可）。期間外は非表示になり、使用中の場合はダークに戻ります。 |
| `css` | いいえ | `theme.css` を分けない場合の追加 CSS。 |

## 変数

パレット：`--color-bg`、`--color-panel`、`--color-panel-2`、`--color-line`、`--color-muted`、`--color-fg`、`--color-accent`、`--color-accent-2`、`--color-ok`、`--color-warn`、`--color-bad`、`--color-field`（入力欄とカード）、`--color-sunken`、`--color-tint`（ホバー色）、`--color-overlay`（ダイアログの背景）。

装飾：`--glow-1`、`--glow-2`（背景の光）、`--grid`、`--glass-a`、`--glass-b`、`--glass-line`、`--glass-strong-a`、`--glass-strong-b`、`--glass-strong-line`、`--neon-a`、`--neon-b`（グラデーション）、`--hud`（見出しラベル）、`--thumb`（スクロールバー）、`--avatar-a`、`--avatar-b`、`--logo-core`、`--code-bg`、`--code-fg`、`--code-inline`。

## 内蔵プラグイン

期間限定の **クリスマス** テーマ（雪、イルミネーション、入力欄を除雪する除雪車、赤と緑の配色）は、同じ形式のテーマプラグインとして AgentsTeam に内蔵されています。毎年 12 月 1 日から 1 月 6 日まで提供されます。
