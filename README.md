# CODE QUEST

Python・Java・CSS を、読んで・書いて・動かして身につけるための PC 向け学習アプリです。

> **現在の状態：Phase 1（基本アプリ）完了。** レッスンを読んで進捗を記録できます。コードの実行・問題演習は Phase 2 で実装します。各機能の予定は [docs/design.md](docs/design.md) を参照してください。

## 必要なもの

- Node.js 22.13 以上
- Windows / macOS / Linux

## 使い方

```bash
npm install
```

```bash
npm run dev
```

`npm run dev` は教材をビルドしてから、開発モードでアプリを起動します。

| コマンド | 内容 |
|---|---|
| `npm run dev` | 開発モードで起動（変更を自動で反映） |
| `npm run content` | 教材（`content/`）を検証して `resources/content.json` を生成 |
| `npm run build` | 教材とアプリをビルド |
| `npm run start` | ビルドしたアプリを起動 |
| `npm run dist` | インストーラを作成（`release/`） |
| `npm test` | 単体テスト |
| `npm run test:e2e` | E2E テスト（ビルド後に Electron を起動して操作） |
| `npm run typecheck` | 型チェック |
| `npm run lint` | ESLint |

Linux の CI など画面のない環境では、E2E テストを `xvfb-run -a npm run test:e2e` で実行します。

## フォルダ構成

```
content/          教材（Markdown + YAML）。書き方は content/README.md
docs/             設計書・技術選定の記録（ADR）・変更履歴
scripts/          教材ビルダー
src/main/         Electron メインプロセス（DB・サービス・IPC・セキュリティ）
src/preload/      画面に公開する API（型付き・許可したチャンネルのみ）
src/renderer/     画面（React）
src/shared/       main と画面で共有する型・スキーマ・機能の実装状況
tests/unit/       単体テスト（Vitest）
tests/e2e/        E2E テスト（Playwright）
```

画面は DB やファイルに直接触れず、必ず `window.codeQuest.invoke` → IPC → サービス → リポジトリの順に通ります。IPC の入力は `src/shared/ipc-contract.ts` のスキーマで検証します。

## 学習データ

学習データは OS のユーザーデータフォルダの `code-quest.db`（SQLite）に保存されます。場所はアプリの「設定 → データ」で確認できます。外部には送信しません。

## ドキュメント

- [設計書](docs/design.md)
- [技術選定の記録](docs/decisions/README.md)
- [変更履歴](docs/CHANGELOG.md)
- [教材の書き方](content/README.md)
