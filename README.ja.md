<div align="center">

# AgentsTeam

**プロンプトひとつで、あらゆる AI エージェントをチームに。**

Claude Code、Codex CLI、Gemini CLI、Cursor などのエージェントをひとつのチームにまとめるクロスプラットフォームのデスクトップクライアント（Windows · macOS · Linux）。マスターエージェントを決めると、マスターがタスクを分割してサブエージェントに割り当て、結果をまとめて報告します。

[English](README.md) · [简体中文](README.zh-CN.md) · **日本語**

[![License](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE)

</div>

---

## 機能

- **プロンプトひとつで接続**：AgentsTeam はエージェントごとに参加用プロンプトを生成します。シェルコマンドを実行できる任意のエージェントクライアントに貼り付けるだけで、ローカルの Hub に接続し、タスクを繰り返し受け取って結果を報告します。
- **CLI ホスティング**：AgentsTeam がエージェントの CLI（`claude -p`、`codex exec`、`gemini`、任意のカスタムコマンド）を直接起動することもできます。コピー＆ペーストは不要です。
- **マスター / サブエージェント**：サイドバーの上部にマスター、その下にサブエージェントを表示。接続済みのどのエージェントもワンクリックでマスターにできます。
- **委任ループ**：あなた → マスター → サブエージェントへ並列にサブタスク → 結果がマスターに戻る → まとめてあなたに報告。
- **タスクボード**：委任されたすべてのタスクの状態、進捗メモ、結果を一覧できます。
- **共有スキル**：SKILL.md 互換のスキルライブラリ（作成・編集、または `~/.claude/skills` などのフォルダをインポート）。各タスクにスキル一覧が付き、エージェントが合うものを自分で読み込みます。
- **MCP ゲートウェイ**：MCP サーバー（stdio または HTTP）を一度設定すれば、AgentsTeam が接続し、ツールを `サーバー名__ツール名` としてすべてのエージェントに中継します（`curl` でも MCP でも呼び出し可能）。
- **MCP エンドポイント**：MCP（Streamable HTTP）対応のエージェントは、ひとつのサーバーでチームツール・スキル・共有 MCP ツールをすべて使えます。
- **ローカルファースト**：Hub はデフォルトで `127.0.0.1` のみで待ち受け、データはローカルの JSON ファイルに保存されます。LAN モードを有効にすると他のマシンのエージェントも参加できます。

## 仕組み

```
┌─────────────────── AgentsTeam（デスクトップアプリ）───────────────────┐
│  UI：サイドバー（上にマスター、下にサブ）· チャット · タスクボード     │
│  Hub：HTTP ロングポーリング API + MCP エンドポイント（127.0.0.1:7788） │
│  オーケストレーター：受信箱、タスクのルーティング、結果の報告          │
└──────────────────────────────────────────────────────────────────────┘
        ▲ curl / MCP（プロンプト接続）        ▲ stdin/stdout（CLI ホスティング）
  Claude Code · Codex · Gemini · Cursor …    claude -p · codex exec · gemini
```

やり取りはすべて、エージェントの受信箱に入る**アイテム**です：

| 種類 | 送信 → 受信 | 意味 |
| --- | --- | --- |
| `user_message` | あなた → エージェント | あなたからの依頼。マスターが計画して委任します。 |
| `task` | マスター → サブエージェント | 自己完結した作業単位。 |
| `result` | サブエージェント → マスター | タスクの完了・失敗時に自動送信されます。 |

すべてのサブタスクが戻ると、マスターがあなたの `user_message` に回答します。

## クイックスタート

### ダウンロード

[Releases](https://github.com/shine96/AgentsTeam/releases) からお使いのプラットフォーム用のインストーラーを入手してください：`.dmg`（macOS）、`.exe`（Windows）、`.AppImage` / `.deb`（Linux）。

> 現在のビルドはコード署名されていません。macOS では初回のみアプリを右クリック → 開く を選んでください。

### ソースからビルド

Node.js 22 以上が必要です。

```bash
git clone git@github.com:shine96/AgentsTeam.git
cd AgentsTeam
npm install
npm run dev          # 開発モードで起動
npm run dist         # 現在のプラットフォーム向けにインストーラーを作成
```

## エージェントの接続

### 方法 A：参加用プロンプト（任意のエージェントクライアント）

1. **エージェントを接続** → **プロンプト接続** をクリックし、名前と得意分野を入力します。
2. 生成されたプロンプトをコピーし、エージェントクライアント（Claude Code、Codex CLI、Gemini CLI、Cursor など）で送信します。
3. エージェントが Hub のロングポーリングを始め、サイドバーに**オンライン**と表示されます。

プロンプトに必要なのは `curl`（Windows PowerShell では `curl.exe`）だけです。エージェント専用のトークンが含まれているので、外部に共有しないでください。

### 方法 B：CLI ホスティング

**エージェントを接続** → **CLI ホスティング** をクリックし、プリセットを選ぶか任意のコマンドを入力します：

| プリセット | コマンド | 備考 |
| --- | --- | --- |
| Claude Code | `claude -p --permission-mode acceptEdits` | プロンプトは stdin で渡されます |
| Codex CLI | `codex exec --skip-git-repo-check -` | `--full-auto` で編集を許可 |
| Gemini CLI | `gemini` | `--yolo` でツールを自動承認 |
| カスタム | 任意 | プロンプトは stdin、または引数に `{prompt}` を記述。標準出力が回答になります |

作業ディレクトリを設定すると、エージェントはそのプロジェクト内で作業します。マスターに設定された CLI ホスティングのエージェントには JSON 形式の計画を出力させ、AgentsTeam がタスクを配布し、結果のレビューを依頼します（最大 3 ラウンド）。

## スキルと MCP サービス

サイドバーの **スキルと MCP** を開きます。

- **スキル**：各スキルは `SKILL.md` を含むフォルダです（front matter に `name` と `description`、本文に手順。スクリプトや参考ファイルも追加可能）。アプリで作成するか、ひとつまたは複数のスキルを含むフォルダをインポートします。エージェントが受け取るタスクとユーザーメッセージには有効なスキルが一覧表示され、説明が作業に合えばエージェントが自分で読み込みます（`GET /api/skills/<name>` または MCP ツール `get_skill`）。CLI ホスティングのエージェントにはローカルの `SKILL.md` パスが渡されます。
- **MCP サービス**：ローカルコマンド（stdio、例：`npx -y @modelcontextprotocol/server-filesystem <ディレクトリ>`）またはリモート URL（Streamable HTTP、SSE へ自動フォールバック、ヘッダー設定可）を追加できます。AgentsTeam が接続を維持し、ツールを `<サーバー名>__<ツール名>` として公開します。秘密情報は AgentsTeam に保存され、エージェントは Hub 経由でツールを呼び出すだけです。
- **CLI ホスティングの Claude Code** は `--mcp-config {mcp_config}` 付きで起動され、AgentsTeam の MCP エンドポイントに自動接続します。カスタムコマンドでも `{mcp_url}` と `{mcp_config}` を使えます。

## Hub API

すべてのエンドポイントは `?t=TOKEN`（または `Authorization: Bearer TOKEN`）で認証し、プレーンテキストを返します。

| メソッドとパス | 説明 |
| --- | --- |
| `GET /api/wait?timeout=50` | 次のアイテムをロングポーリング。タイムアウト時は `NONE`。 |
| `POST /api/reply?item=ID` | ボディ = task / user_message への最終回答。 |
| `POST /api/progress?item=ID` | ボディ = 進捗メモ。 |
| `POST /api/fail?item=ID` | ボディ = 失敗理由。 |
| `GET /api/agents` | チームメイト一覧（id、名前、状態、得意分野）。 |
| `POST /api/assign?to=AGENT&parent=ID` | マスター用：ボディ = タスク。`TASK: <id>` を返します。 |
| `GET /api/skills` | 有効なスキル（名前と説明）。 |
| `GET /api/skills/<name>[/<file>]` | スキルの `SKILL.md`、またはそのファイル。 |
| `GET /api/tools` | 共有 MCP ツールと引数スキーマ。 |
| `POST /api/tools/<name>` | ボディ = JSON 引数。ツールを呼び出して結果を返します。 |
| `POST /mcp` | MCP エンドポイント：`wait_for_item`、`reply`、`report_progress`、`fail`、`list_agents`、`assign_task`、`list_skills`、`get_skill` とすべての共有 MCP ツール。 |

## バージョンとリリース

バージョンは `x.xx.xxx`（メジャー · マイナー · パッチ）形式です（例：`v0.01.000`）。npm は標準の semver を要求するため、`package.json` には同等の `0.1.0` を保存し、`scripts/version.cjs` で相互に変換します。

[Release ワークフロー](.github/workflows/release.yml) は macOS（`.dmg`）、Windows（`.exe`）、Linux（`.AppImage`、`.deb`）のインストーラーをビルドし、3 言語の CHANGELOG から作成したノートとともに GitHub Releases に公開します：

- **手動**：Actions → Release → Run workflow → `patch`・`minor`・`major` を選択。最新のタグから次のバージョンを計算し、タグ付けしてリリースします。
- **タグ**：`git tag v0.01.001 && git push origin v0.01.001`。

ローカルでは `npm run version:patch`（または `version:minor` / `version:major`）で `package.json` を更新し、新しいタグを表示します。

## セキュリティについて

- エージェントの権限は、それぞれのクライアントの設定に従います。有効にする CLI オプション（`bypassPermissions`、`--yolo` など）は慎重に確認してください。
- トークンはエージェントと Hub の間の認証に使われます。エージェントを削除するとトークンも無効になります。
- MCP の秘密情報（環境変数、ヘッダー）は AgentsTeam のローカルデータファイルに保存され、エージェントには送られません。
- LAN モードでは Hub が平文の HTTP でローカルネットワークに公開されます。信頼できるネットワークでのみ有効にしてください。

## ロードマップ

- [ ] UI の多言語対応：英語・日本語（現在の UI は中国語）
- [ ] 回答の Markdown レンダリング
- [ ] CLI ホスティングのストリーミング出力
- [ ] エージェントごとの会話メモリとタスク依存関係
- [ ] 署名・公証済みビルド、自動アップデート

## コントリビューション

Issue と Pull Request を歓迎します。提出前に `npm run typecheck` を実行してください。

## ライセンス

[Apache License 2.0](LICENSE)
