# CODE QUEST

Python・Java・CSS を、読んで・書いて・動かして身につけるための PC 向け学習アプリです。

> **現在の状態：Phase 5（AI 講師）完了。** 教材は 3 言語の LEVEL 1（入門）・LEVEL 2（基礎）の 48 レッスン・128 問と、プロジェクト 3 個です（LEVEL 3 以降は準備中）。レッスンを読み、Python・Java・HTML/CSS のコードを書いて実行し、問題を解いて自動採点できます。プロジェクトでは、じゃんけんゲーム（Python）・成績表（Java）・自己紹介ページ（HTML/CSS）を手順ごとに確かめながら作れ、自由制作で自分の作品を作ってフォルダに書き出せます。経験値とレベル、デイリーミッション、実績・バッジ、学習時間のグラフ、概念ごとの正答率と苦手分野、学習データのバックアップにも対応しています。AI 講師（Claude）に、段階的なヒント・エラーの説明・コードの解説・質問・似た問題の作成・学習アドバイスを頼めます（自分の API キーが必要です）。詳しくは [docs/design.md](docs/design.md) と [変更履歴](docs/CHANGELOG.md) を参照してください。

## Windows にインストールする

1. [Releases](https://github.com/kokko7103-rgb/programming-master/releases/latest) の **Assets** から `CODE-QUEST-Setup-….exe`（約 170MB）をダウンロードします。リリースがまだ無いときは、下の「公開せずに試す」の方法で入手できます。
2. ダウンロードしたファイルをダブルクリックします。管理者の権限は不要です（ユーザーのフォルダにインストールします）。
3. 「Windows によって PC が保護されました」と表示されたら、**詳細情報** → **実行** を押します（このアプリはコード署名をしていないため表示されます）。
4. インストールが終わると CODE QUEST が起動します。デスクトップとスタートメニューにショートカットができます。

学習データは `%APPDATA%\CODE QUEST` に保存され、アンインストールしても消えません。Windows では Java のコードを OS の仕組みで隔離できないため、API の検査と時間・メモリの制限だけで実行します（設定画面の「隔離のレベル」に表示されます）。

インストーラは GitHub Actions（`.github/workflows/release.yml`）が Windows でテストしてから作ります。

- **リリースとして公開する**：GitHub の **Releases → Draft a new release** で、タグに `v` ＋ `package.json` の版（例：`v0.4.0`）を入力して **Publish release** を押すと、インストーラが作られ、そのリリースに添付されます（15 分ほどかかります）。
- **公開せずに試す**：**Actions → Windows インストーラ → Run workflow** で実行すると、実行結果の **Artifacts** からダウンロードできます（GitHub へのログインが必要）。

## 開発に必要なもの

- Node.js 22.13 以上
- Windows / macOS / Linux
- Java の実行を試すには、開発する PC に **JDK 25 以上**（`npm run java:prepare` で縮小版を作るため）。無くてもアプリは動き、Java は「使えません」と表示されます
- Linux では、Java を OS レベルで隔離するために **bubblewrap**（`bwrap`）。無い場合は基本の制限だけで実行し、設定画面にそう表示します

## 使い方

```bash
npm install
```

```bash
npm run java:prepare
```

```bash
npm run dev
```

`npm run java:prepare` は Java の実行環境を作ります（1 回だけで十分。JDK を探す順番：環境変数 `CODE_QUEST_JDK`・`JAVA_HOME`・`PATH` の `javac`）。`npm run dev` は教材をビルドし、Pyodide をコピーしてから、開発モードでアプリを起動します。

| コマンド | 内容 |
|---|---|
| `npm run dev` | 開発モードで起動（変更を自動で反映） |
| `npm run content` | 教材（`content/`）を検証して `resources/content.json` を生成 |
| `npm run build` | 教材とアプリをビルド |
| `npm run start` | ビルドしたアプリを起動 |
| `npm run java:prepare` | jlink で JDK 25 を縮小して `resources/jdk` と採点用ツール `resources/java-tools` を作る |
| `npm run assets` | Pyodide を `src/renderer/public/pyodide` にコピー |
| `npm run dist` | インストーラを作成（`release/`）。Java の実行環境はビルドする OS 用に作られるので、OS ごとにビルドする |
| `npm test` | 単体テストと教材の検証 |
| `npm run test:content` | 教材の問題・プロジェクトとレッスンのコード例を実際に実行して検証（模範解答・完成例が合格し、初期コード・誤答例が不合格になるか。コード例の実行結果が本文と一致するか） |
| `npm run test:e2e` | E2E テスト（ビルド後に Electron を起動して操作） |
| `npm run typecheck` | 型チェック |
| `npm run lint` | ESLint |

Linux の CI など画面のない環境では、E2E テストを `xvfb-run -a npm run test:e2e` で実行します。

開発とテストで使う環境変数：

| 環境変数 | 内容 |
|---|---|
| `CODE_QUEST_USER_DATA` | 学習データ・API キーを保存するフォルダを変える（E2E テストで、テストごとに空のフォルダを使う） |
| `CODE_QUEST_AI_FAKE=1` | AI 講師に、通信しないテスト用の仮の AI を使う（画面に「テスト用の仮の AI」と表示。パッケージ版では無効） |
| `CODE_QUEST_JDK` | `npm run java:prepare` で使う JDK の場所 |

## フォルダ構成

```
content/          教材（Markdown + YAML）。書き方は content/README.md
docs/             設計書・技術選定の記録（ADR）・変更履歴
java/             Java の採点用ツール（コンパイルとバイトコードの検査）
scripts/          教材ビルダー、Pyodide のコピー、JDK の準備
src/main/         Electron メインプロセス（DB・サービス・IPC・セキュリティ）
src/main/ai/      AI 講師（AI のサービスとのやり取り、AI に渡す文章、API キーの保存）
src/main/java/    Java の実行（サンドボックス・プロセス管理）
src/preload/      画面に公開する API（型付き・許可したチャンネルのみ）
src/renderer/     画面（React）。コードの実行は src/renderer/src/runners/
src/shared/       main と画面で共有する型・スキーマ・採点・機能の実装状況
tests/unit/       単体テスト（Vitest）
tests/content/    教材の問題・プロジェクトとレッスンのコード例の検証（Pyodide・JDK・Chromium で実際に実行）
tests/e2e/        E2E テスト（Playwright）
tests/packaged/   インストーラに入るアプリそのものの確認（CODE_QUEST_EXECUTABLE で実行ファイルを指定）
```

画面は DB やファイルに直接触れず、必ず `window.codeQuest.invoke` → IPC → サービス → リポジトリの順に通ります。IPC の入力は `src/shared/ipc-contract.ts` のスキーマで検証します。

## AI 講師

問題・プロジェクト・「コードを試す」画面で、AI 講師（Anthropic の Claude）に次のことを頼めます。

- **ヒント**（段階 1 考え方 → 2 問題のある箇所 → 3 疑似コード。順番に見られます）
- **エラーを説明**・**コードを解説**・**質問する**
- **解答例を解説**（問題を 2 回以上採点した後か、解答例を見た後）
- **似た問題を作る**（Python・Java の問題。AI が作った問題は、完成例がテストに合格することを実際に実行して確かめてから表示します。「問題演習」の「AI の練習問題」タブで解き直せます）
- **学習アドバイス**（学習進捗の画面。正答率などの集計から、次に取り組むとよいレッスンや問題を選びます）

使い始める手順：

1. [Claude Console](https://console.anthropic.com) で API キーを作ります。**利用料金は、そのキーのアカウントに請求されます。**
2. アプリの「設定 → AI 講師」で、AI に送る内容の説明を読み、同意のチェックを入れます。
3. API キーを貼り付けて「保存」し、「接続を確かめる」を押します（料金はかかりません）。

AI に送るのは、ボタンを押したときの問題文・公開されているテストケース・エディタのコード・直前の実行結果・これまでに学んだレッスンの名前と目標です。隠しテストの中身、プロフィールの名前、API キーは送りません。質問と回答の文章は PC に保存しません。API キーは OS の暗号化の仕組みで暗号化して保存し、学習データの書き出しには含めません（Linux で OS の鍵の保管庫が無いときは簡易的な暗号化になり、設定画面に警告を表示します）。インターネットにつながっていないときは、AI のボタンは使えません。

AI の回答は間違えることがあります。ヒントでは正解のコードを示さないように指示していますが、必ずそうなるとは限りません。

## 学習データ

学習データは OS のユーザーデータフォルダの `code-quest.db`（SQLite）に保存されます。場所はアプリの「設定 → データ」で確認できます。AI 講師を使ったときに上の内容を送るほかは、外部に送信しません。

「設定 → データ」から、学習データを 1 つの JSON ファイルに書き出したり、書き出したファイルを読み込んだりできます（別の PC への移行やバックアップに使えます）。プロジェクトのファイルも含まれます。

プロジェクトの画面の「書き出す」「フォルダに書き出す」で、作ったファイルを選んだフォルダに保存できます（プロジェクトの名前のフォルダを作ります。同じ名前のフォルダがあれば別の名前にし、既存のファイルは上書きしません）。

## コードの実行の安全性

学習者が書いたコードは、アプリの本体（main プロセス）の中では実行しません。

| 言語 | 実行する場所 | 主な制限 |
|---|---|---|
| Python | 画面のプロセスの Worker（Pyodide） | 制限時間・出力量。実ファイルとネットワークには触れない |
| Java | 毎回新しい JVM（Linux は bubblewrap の中） | 制限時間・メモリ・出力量。ファイル・ネットワーク・プロセスなどの API はバイトコードの検査で止める |
| HTML/CSS | スクリプトを動かさない iframe | 外部のファイルを読み込まない |

Windows では Java の OS サンドボックスがまだありません（設計書 §0-5）。

## ドキュメント

- [設計書](docs/design.md)
- [技術選定の記録](docs/decisions/README.md)
- [変更履歴](docs/CHANGELOG.md)
- [教材の書き方](content/README.md)
