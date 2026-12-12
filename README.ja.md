<div align="center">

<img src="build/icon.svg" width="120" alt="AgentsTeam" />

# AgentsTeam

**プロンプトひとつで、あらゆる AI エージェントをチームに。**

Claude Code、Codex CLI、Gemini CLI、Cursor などのエージェントをひとつのチームにまとめるクロスプラットフォームのデスクトップクライアント（Windows · macOS · Linux）。マスターエージェントが作業を分割してサブエージェントに割り当て、結果をまとめて報告します。

[English](README.md) · [简体中文](README.zh-CN.md) · **日本語**

[![License](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/shine96/AgentsTeam?include_prereleases)](https://github.com/shine96/AgentsTeam/releases)

</div>

---

## コアコンセプト

| コンセプト | 説明 |
| --- | --- |
| **Hub（ハブ）** | AgentsTeam に内蔵されたローカルサービスで、すべてのエージェントが接続します。エージェント間で作業を受け渡し、共有スキルとツールを管理します。 |
| **マスターエージェント** | サイドバー上部に表示されるチームリーダー。依頼を受け取り、サブタスクに分割して割り当て、結果をまとめます。接続済みのどのエージェントもワンクリックでマスターにできます。 |
| **サブエージェント** | マスターの下に並ぶチームメンバー。それぞれ得意分野の説明を持ち、マスターはそれをもとに担当を決めます。 |
| **受信箱アイテム** | チーム内を流れるものはすべて、エージェントの受信箱に入るアイテムです。あなたからの*ユーザーメッセージ*、マスターからの*タスク*、タスク完了時に自動で戻る*結果*の 3 種類があります。 |
| **参加用プロンプト** | エージェントごとのプロンプト。シェルコマンドを実行できる任意のエージェントクライアントに貼り付けると、エージェントがチームに参加し、ループで作業を続けます。 |
| **CLI ホスティング** | AgentsTeam がエージェントのコマンドライン（`claude`、`codex`、`gemini`、任意のコマンド）を直接起動することもでき、コピー＆ペーストは不要です。 |
| **スキルと MCP** | チーム全体で共有する機能。SKILL.md 形式のスキルライブラリと、AgentsTeam が一度接続してすべてのエージェントに提供する MCP サービスです。 |

```
            あなた
             │  依頼                          ▲ まとめ
             ▼                                │
      ┌─────────────┐  タスク    ┌───────────────────────────┐
      │  マスター   │ ─────────▶ │ サブエージェント（並列）   │
      └─────────────┘ ◀───────── └───────────────────────────┘
             ▲           結果              ▲
             └──────── Hub · スキル · MCP ツール ──┘
```

## 機能

- **プロンプトひとつで接続**：Claude Code、Codex CLI、Gemini CLI、Cursor など、コマンドを実行できる任意のエージェントをプロンプトひとつで接続。接続は [ACP](https://agentclientprotocol.com)（Agent Client Protocol）に統一され、socket.io でリアルタイムに通信するので、プロンプトを貼るだけで接続できます。リモートの [A2A](https://a2a-protocol.org) エージェント（ADK、LangGraph、CrewAI など）も URL で追加でき、チーム自体も A2A エージェントとして公開されます。
- **CLI ホスティング**：Claude Code・Codex CLI・Gemini CLI のプリセットに加え、作業ディレクトリとタイムアウトを設定できるカスタムコマンドに対応。
- **マスター / サブのレイアウト**：上にマスター、下にサブエージェント。オンライン・待機中・作業中の状態をリアルタイムに表示。
- **自動委任ループ**：マスターがサブタスクを並列に委任し、結果は自動でマスターに戻ってからあなたに回答されます。
- **作業中アニメーション**：作業中のエージェントには流れるリング、パルス、スキャン光が付き、現在のタスク内容も表示されます。
- **タスクボード**：委任されたすべてのタスクの状態、進捗メモ、結果を一覧でき、キャンセルも可能。
- **共有スキル**：SKILL.md 形式のスキルを作成・編集・インポート（例：`~/.claude/skills`）。各タスクにスキル一覧が付き、エージェントが合うものを自分で読み込みます。
- **MCP ゲートウェイ**：ローカル（stdio）またはリモート（HTTP）の MCP サービスを一度追加すれば、すべてのエージェントがツールを呼び出せます。秘密情報は AgentsTeam 内に保持されます。
- **ローカルファースト**：Hub はデフォルトでこのマシンのみで待ち受け、データはローカルに保存。LAN モードを有効にすると他のコンピューターのエージェントも参加できます。
- **クロスプラットフォーム**：macOS・Windows・Linux 用インストーラーを自動でビルド・公開。バージョンは `x.xx.xxx` 形式。
- **3 言語対応**：UI は中国語・英語・日本語に対応し、デフォルトでシステムの言語に合わせます。
- **自動アップデート**：新しいバージョンをバックグラウンドでダウンロード。エージェントがタスク実行中の間は更新を保留し、全員の完了後に自動インストールすることもできます。

## 技術スタック

| 分野 | 技術 |
| --- | --- |
| デスクトップ | [Electron](https://www.electronjs.org/) |
| UI | [React 19](https://react.dev/)、[Tailwind CSS 4](https://tailwindcss.com/)、[Lucide](https://lucide.dev/) アイコン |
| 言語 | [TypeScript](https://www.typescriptlang.org/) |
| ビルド | [Vite](https://vite.dev/)（[electron-vite](https://electron-vite.org/) 経由） |
| エージェント通信 | HTTP ロングポーリングと [Model Context Protocol](https://modelcontextprotocol.io/) TypeScript SDK |
| ストレージ | ローカル JSON ファイル（ネイティブモジュール不要） |
| パッケージングとリリース | [electron-builder](https://www.electron.build/) と GitHub Actions |

## プロジェクト構成

```
AgentsTeam/
├── src/
│   ├── main/                           # Electron メインプロセス
│   │   ├── index.ts                    # アプリのエントリー、ウィンドウ、IPC
│   │   ├── team.ts                     # オーケストレーション：エージェント、受信箱、委任
│   │   ├── hub.ts                      # エージェントが接続するローカル Hub
│   │   ├── acp-hub.ts                  # 接続エージェント向けの socket.io 上の ACP
│   │   ├── cli-runner.ts               # CLI ホスティングの実行
│   │   ├── prompts.ts                  # 参加用プロンプトとエージェント向けプロンプト
│   │   ├── skills.ts                   # スキルライブラリ（SKILL.md）
│   │   ├── mcp-gateway.ts              # MCP サービスに接続してツールを中継
│   │   └── store.ts                    # ローカルデータファイル
│   ├── acp-client/                     # エージェントがダウンロードする ACP クライアント（バンドル）
│   ├── preload/                        # メインと UI の安全なブリッジ
│   ├── renderer/                       # React UI
│   └── shared/                         # メインと UI で共有する型
├── build/                              # アプリアイコン
├── scripts/version.cjs                 # x.xx.xxx バージョンツール
├── .github/workflows/                  # CI とリリースのワークフロー
└── electron-builder.config.cjs         # インストーラー設定
```

## クイックスタート

**ダウンロード**：[Releases](https://github.com/shine96/AgentsTeam/releases) からお使いのプラットフォーム用のインストーラー（`.dmg`、`.exe`、`.AppImage`、`.deb`）を入手してください。

> インストーラーはまだコード署名されていません。macOS では初回のみアプリを右クリックして「開く」を選び、Windows で SmartScreen が表示された場合は「実行」を選んでください。

**ソースからビルド**（Node.js 24 以上）：

```bash
git clone git@github.com:shine96/AgentsTeam.git
cd AgentsTeam
npm install
npm run dev     # 開発モードで起動
npm run dist    # このプラットフォーム向けのインストーラーを作成
```

**最初のチームを作る**：

1. **エージェントを接続** をクリック。**プロンプト接続** を選んで生成されたプロンプトをエージェントクライアントに貼り付けるか、**CLI ホスティング** を選んでプリセットを選択します。
2. さらにいくつかエージェントを接続します。最初のエージェントがマスターになり、**マスターに設定** でいつでも切り替えられます。
3. 必要に応じて **スキルと MCP** でスキルと MCP サービスを追加します。
4. マスターにやりたいことを伝え、チャットまたは **タスクボード** でサブタスクの進捗を確認します。

## 開発計画

- [x] UI の中国語・英語・日本語対応
- [x] タスク実行中は待機する自動アップデート
- [x] 回答の Markdown レンダリング
- [x] HTML プレビュー
- [x] テーマと[テーマプラグイン](docs/theme-plugins.ja.md)
- [ ] CLI ホスティングのリアルタイムストリーミング出力
- [ ] エージェントごとのスキル・MCP ツールの権限設定
- [ ] タスクの依存関係とチームの長期メモリ
- [ ] エージェントのプリセット追加（Cursor CLI、Aider、OpenCode など）
- [ ] 署名・公証済みインストーラー（macOS でのその場更新には署名が必要）

## ライセンス

[Apache License 2.0](LICENSE)
