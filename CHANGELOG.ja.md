# 変更履歴

[English](CHANGELOG.md) · [简体中文](CHANGELOG.zh-CN.md) · **日本語**

このプロジェクトの主な変更はすべてここに記録されます。形式は [Keep a Changelog](https://keepachangelog.com/ja/1.1.0/) に従い、バージョン番号は `x.xx.xxx`（メジャー · マイナー · パッチ、例：`0.01.000`）形式です。

## [未リリース]

## [0.01.000] - 2026-12-12

### 追加

- Windows、macOS、Linux 対応のデスクトップクライアント（Electron + React + TypeScript）。
- サイドバー上部にマスター、下部にサブエージェントを表示し、オンライン / 作業中の状態を表示。
- 参加用プロンプト：`curl` を実行できる任意のエージェントクライアントをプロンプトひとつで Hub に接続。
- CLI ホスティング（Claude Code、Codex CLI、Gemini CLI のプリセットとカスタムコマンド）。
- 接続済みの任意のエージェントをマスターに設定可能。マスターがタスクを委任し、結果は自動で報告される。
- CLI ホスティングのエージェントがマスターの場合のオーケストレーション（JSON 計画、最大 3 ラウンドのレビュー）。
- 内蔵 Hub（`127.0.0.1:7788`）：プレーンテキストのロングポーリング REST API と MCP エンドポイント。
- タスクボード、進捗メモ、タスクのキャンセル、LAN モード（任意）。
- スキルライブラリ（SKILL.md 形式）：作成・編集・フォルダのインポート・有効/無効。各タスクにスキル一覧が付き、エージェントが自動で読み込む。
- MCP ゲートウェイ：stdio または HTTP の MCP サーバーに接続し、ツールをすべてのエージェントに中継（`/api/tools`、`/mcp`）。
- CLI ホスティングの Claude Code が AgentsTeam の MCP エンドポイントに自動接続（`{mcp_config}` / `{mcp_url}` プレースホルダー）。
- 近未来的な UI（ガラスパネル、ネオンカラー、六角形アバター）と新しいアプリアイコン。
- macOS・Windows・Linux のインストーラーをビルドして GitHub Releases に公開する Release ワークフロー。バージョンは `x.xx.xxx` 形式。
- 英語・簡体字中国語・日本語の README と CHANGELOG。
- Apache License 2.0。

[未リリース]: https://github.com/shine96/AgentsTeam/compare/v0.01.000...HEAD
[0.01.000]: https://github.com/shine96/AgentsTeam/releases/tag/v0.01.000
