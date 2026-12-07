# 0002 SQLite ドライバに node:sqlite を使い、ORM を使わない

- 状態：採用（2026-12-07）。設計書 v0.1 の「better-sqlite3 ＋ Drizzle ORM」を置き換える。

## 背景

better-sqlite3 はネイティブモジュールのため、Electron のバージョンと OS・CPU ごとに再ビルド（または対応するビルド済みバイナリ）が必要になる。

## 検証

- Electron 45.6.1（内蔵 Node 24.23）で `node:sqlite` の `DatabaseSync` が動作し、SQLite 3.54.1 を使えることを確認した。
- electron-builder でパッケージ化したアプリでも、DB の作成・読み書きができることを確認した。

## 決定

- Electron 内蔵の `node:sqlite` を使う。
- ORM は使わず、SQL はリポジトリ層（`src/main/db/repositories/`）に集約する。マイグレーションは `src/main/db/migrations.ts` に、バージョン番号付きの SQL として追加する。

## 理由

- ネイティブモジュールがなくなり、OS ごとの配布と CI が単純になる。
- テーブル数が少なく、クエリも単純なので、ORM の利点より依存を増やさない利点が大きい。
- 単体テストは Node 22 の `node:sqlite`（メモリ DB）でそのまま実行できる。

## 注意

- Node 22 では `node:sqlite` に ExperimentalWarning が出る（テスト時のみ）。API が変わった場合の影響はリポジトリ層と `db/database.ts` に限られる。
