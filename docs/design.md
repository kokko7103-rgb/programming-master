# CODE QUEST 設計書 v0.3

> 本書は「開発企画書・基本仕様書 v0.1」に対する設計です。v0.1 の確認事項（§10）は依頼者から判断を一任されたため、§0-3 のとおり確定し、**Phase 1 と Phase 2 を実装しました**。実装で設計から変えた点は §0-4（Phase 1）と §0-5（Phase 2）にまとめています。
> 「要検証」は Phase 0 の技術検証で実測・確認する項目です。実装の変更履歴は [CHANGELOG.md](CHANGELOG.md)、技術選定の理由は [decisions/](decisions/) にあります。

---

## 0. 現状確認と仕様との差分

### 0-1. 既存プロジェクトの状況

| 項目 | 状況 |
|---|---|
| 既存ファイル | なし（空ディレクトリ） |
| Git リポジトリ | 未初期化・リモートなし |
| 結論 | 新規作成。既存コードの削除・上書きは発生しない |

### 0-2. 仕様を読んで整理した論点（不足・技術的問題・改善点）

| # | 論点 | 種別 | 提案 |
|---|---|---|---|
| 1 | **Java コードの隔離実行**。Java の SecurityManager は JDK 17 で非推奨（JEP 411）、JDK 24 で恒久的に無効化（JEP 486）された。JVM 内部でファイル・ネットワークを制限する標準手段がない | 技術的問題（最大リスク） | OS レベルの隔離＋資源制限＋静的チェックの多層防御（§6-2）。代替方式も Phase 0 で比較 |
| 2 | **Python をローカルのインタプリタで実行**すると、学習者に Python のインストールが必要になり、隔離も難しい | 技術的問題 | Pyodide（WebAssembly 版 CPython）をアプリに同梱し、Web Worker 内で実行（§6-1） |
| 3 | 仕様の DB 案では **教材（courses / lessons / questions）がユーザー DB に入る**。教材を更新するたびにユーザー DB のマイグレーションが必要になり、連番 ID だと進捗との対応が壊れやすい | 設計改善 | 教材は「読み取り専用コンテンツ」としてアプリに同梱し、ユーザーデータと分離する。教材 ID は `python.l1.intro.hello` のような安定した文字列にする（§5） |
| 4 | 「ログイン後に表示」とあるが、オフラインのデスクトップアプリに認証は不要 | 仕様の解釈 | ローカルのプロフィール選択で代替（複数人で 1 台を使う場合に対応）。将来のクラウド同期に備えて `user_id` は全テーブルに保持 |
| 5 | 「累計学習時間」の定義がない。画面を開いているだけの時間を数えると不正確 | 不足 | 操作があった時間だけを数える「アクティブ時間」で計測（無操作 3 分で停止） |
| 6 | 「連続学習日数」の日付境界が未定義（タイムゾーン、深夜学習） | 不足 | ローカル日付で判定。日付の切り替え時刻を設定可能にする（初期値は午前 4 時） |
| 7 | Python「ライブラリ」「ファイル操作」、Java「簡易ゲーム」などは、実行方式の制約（ネットワーク不可・GUI 不可）を考慮した教材設計が必要 | 不足 | 制約を教材側で吸収（§6、§9）。例：ファイル操作は仮想ファイルシステム、ゲームはコンソール版 |
| 8 | **CSS は出力一致で採点できない** | 不足 | 計算済みスタイルとレイアウト（要素の位置・大きさ）を複数の画面幅で検査する方式（§6-3） |
| 9 | 自動採点の品質保証がない。テストの誤りは学習者に「正しいのに不正解」という最悪の体験を与える | 不足 | 全問題の「模範解答がテストに通ること」「典型的な誤答がテストに落ちること」を CI で自動検証する（§7-5） |
| 10 | 出力をハードコードした解答（`print(5)` など）で通ってしまう | 不足 | 学習者に見せない「隠しテスト」を問題ごとに用意 |
| 11 | 仕様ルール 11「未実装機能を実装済みのように見せない」の仕組み | 不足 | フィーチャーフラグで管理し、未実装メニューは「準備中（Phase N で実装予定）」と明示。ダミーの数値は表示しない |
| 12 | 教材の量が最大の作業量になる（3 言語 × 5 レベル × 約 11 項目） | リスク | 教材をコードから分離し、スキーマ検証付きの Markdown/YAML で量産できる形式にする（§5-2） |

### 0-3. v0.2 で確定した事項（§10 の回答）

依頼者から判断を一任されたため、次のとおり決定しました。

| # | 確認事項 | 決定 | 理由 |
|---|---|---|---|
| 1 | デスクトップ基盤 | **Electron** | §1。CSS の表示を OS 間でそろえられる（[ADR-0001](decisions/0001-electron.md)） |
| 2 | Java の実行方式 | **案 A（同梱 JDK ＋ OS サンドボックス）を基本**とし、Phase 2 の最初に代替案と比較する | §6-2（[ADR-0004](decisions/0004-java-execution.md)） |
| 3 | 対象 OS | **Windows・macOS を主な配布対象**、Linux は開発・CI 用に動作を保証 | 学習者の利用が多い 2 OS を優先。Java の OS サンドボックスは Windows → macOS → Linux の順に実装 |
| 4 | Java のバージョン | **JDK 25 LTS** | LEVEL 1 を簡略構文で始め、LEVEL 1 の「基本構文」で従来の構文に移行する |
| 5 | Phase 0 | **Phase 1 と並行**。Phase 1 に必要な SQLite の検証は完了。残り（Pyodide・Java・Monaco・CSS 採点）は Phase 2 の最初に行う | Phase 1 は実行環境に依存しないため |
| 6 | 教材の作成 | **こちらで作成**。Phase 1 では各言語 3 レッスン（計 9 レッスン） | — |
| 7 | 保存先 | **未解決**。このセッションでは GitHub の認証が無効で、リポジトリを作成・push できなかった。ローカルの git にはコミット済み | 依頼者によるリポジトリの用意（または連携の設定）が必要 |

### 0-4. Phase 1 の実装で設計から変えた点

| 項目 | v0.1 の設計 | 実装 | 理由 |
|---|---|---|---|
| SQLite ドライバ | better-sqlite3 ＋ Drizzle ORM | **Electron 45 内蔵の `node:sqlite`**、ORM なし（リポジトリ層に SQL を書く） | ネイティブモジュールの再ビルドが不要になり、OS ごとの配布が簡単になる。Electron 45（Node 24）で動作を確認済み（[ADR-0002](decisions/0002-node-sqlite.md)） |
| 状態管理 | Zustand ＋ TanStack Query | TanStack Query のみ | Phase 1 には Zustand が必要な画面状態がない。必要になった時点で導入する |
| フォント | 未定 | 本文：**BIZ UDPゴシック**、コード：**M PLUS 1 Code**（どちらも同梱） | BIZ UD は教育向けに読みやすさを重視した書体。コード用は全角が半角のちょうど 2 倍幅で、日本語を含むコードでも桁がそろう |
| CSS のサンプル教材 | LEVEL 1 の最初の学習項目に 3 レッスン | 「HTML の基礎」2 レッスン ＋「CSS の基礎」1 レッスン | HTML だけでは CSS コースで CSS に触れられないため |
| DB テーブル | §5-3 の全テーブル | Phase 1 で使う `users`・`app_state`（追加）・`lesson_progress`・`learning_sessions`・`daily_activity` のみ | 残りは各 Phase のマイグレーションで追加する（未使用のテーブルを先に作らない） |

### 0-5. Phase 2 の実装で設計から変えた点・まだできていないこと

| 項目 | v0.2 の設計 | 実装 | 理由 |
|---|---|---|---|
| 画面の読み込み方 | （記載なし） | `file://` ではなくアプリ独自の **`app://bundle/`** プロトコルで配信し、COOP・COEP・CORP ヘッダを付ける | `SharedArrayBuffer`（Python の割り込み）に必要な cross-origin isolation を有効にするため。ファイルごとに CSP も付け分ける（Pyodide の Worker だけ `wasm-unsafe-eval`） |
| Java のコンパイル | 常駐の「コンパイルサーバ」 | **実行のたびに、サンドボックス内で新しい JVM を起動してコンパイル**（CDS アーカイブ付き） | 実測でコンパイル＋実行が約 0.5 秒（4 コア・bubblewrap）。目標の 2 秒を大きく下回るため、常駐プロセスを持たない単純で安全な方式にした（[ADR-0004](decisions/0004-java-execution.md)） |
| Java の静的チェック | ソースの文字列から禁止 API を検出し、警告またはブロック | **コンパイル後のバイトコードを許可リストで検査し、違反があれば実行しない**（`java.lang.classfile` API） | ソースの文字列検査は書き方を変えると簡単にすり抜けられるため。許可リスト方式なら、知らない API も既定で止まる |
| Windows の Java の隔離 | Job Object ＋ AppContainer | **未実装**。資源制限・環境の分離・バイトコード検査の 3 層のみ | 補助プログラムの実装量が大きいため後回しにした。設定画面に「基本の制限のみ（OS サンドボックスなし）」と表示する |
| macOS の Java の隔離 | `sandbox-exec` | プロファイルを実装済み。**実機の macOS では未検証** | 開発環境が Linux のため。起動時の確認で使えなければ「基本の制限のみ」に切り替え、設定画面に表示する |
| Python の `input()` | 実行中に 1 行ずつ入力を受け取る | **実行前に「標準入力」欄にまとめて書く方式** | 問題の採点は入力を事前に与える方式で足りるため。対話的な入力はプロジェクト制作（Phase 4）で必要になった時点で実装する |
| Python の予備 Worker | 予備の Worker を常に 1 つ起動しておく | 強制終了した後に Worker を作り直す（約 2 秒） | 予備を持つとメモリを常に 2 倍使うため。止める場面（無限ループ）は多くないので、待ち時間を許容した |
| 仮想ファイルのパネル | ファイル操作の教材で使う | 未実装 | ファイル操作は LEVEL 3 の内容。教材を作るときに実装する |
| 入力補完の切り替え | 設定でオンにできる | 入力補完はオフのまま（設定は未実装）。設定画面ではエディタの文字の大きさを変えられる | 初心者向けの既定値を優先した |
| リセット | 直前のコードを 1 回分保持して元に戻せる | Monaco の「元に戻す」（Ctrl + Z）の履歴に残る形で初期コードに置き換える。確認のダイアログも出す | 専用の仕組みを作らずに同じことができるため |
| 穴埋めの採点 | 正規化して比較、またはコードとして実行して判定 | 正規化（前後の空白・連続する空白・引用符の種類）して、正解の候補と比較する方式のみ | LEVEL 1 の問題では十分なため |
| `submissions` の列 | `submitted_code` | `answer_json`（選択式などの解答も同じ列に保存） | 6 形式の解答を 1 つのテーブルに記録するため |
| 復習の段階 | 5 回正解したら習得済み | 1〜5 段のライトナー方式。予定日以降に正解するたびに段が上がり（間隔は 1 → 3 → 7 → 14 日）、5 段目で正解したら習得済み。間違えたら 1 段目に戻る | 同じ日に何度も解き直して段が上がらないようにするため |
| 隠しテスト | 学習者に見せない | Python・CSS は画面側で実行するため、隠しテストの期待値も画面に渡す（表示はしない）。Java は main プロセスで実行するため、隠しテストの入力と期待値を画面に渡さない | Python・CSS の採点結果は画面から受け取って記録する。ローカルの学習アプリなので、結果の改ざんは対策の対象外とした |

---

## 1. 推奨する技術スタック

| 領域 | 推奨 | 理由 | 比較した候補 |
|---|---|---|---|
| デスクトップ基盤 | **Electron** | ①Chromium を同梱するため **CSS のプレビュー結果が OS によって変わらない**（CSS 学習アプリでは重要）②Java プロセスの管理を TypeScript で書ける ③Pyodide・SharedArrayBuffer の動作が全 OS で揃う ④React + TS の知識だけで全体を書ける | Tauri：配布サイズは小さいが、macOS では WebKit、Linux では WebKitGTK でページを描画するため CSS の表示や採点結果が OS ごとに変わりうる。Pyodide と JDK を同梱するのでサイズ面の利点も縮む |
| ビルド | electron-vite ＋ electron-builder | 開発時の高速リロード、OS ごとのインストーラ作成 | Electron Forge |
| UI | React ＋ TypeScript（strict）＋ Tailwind CSS | 仕様どおり | — |
| UI 部品 | Radix UI（アクセシビリティ対応の部品）＋ 自前スタイル | キーボード操作・スクリーンリーダー対応を自作しなくてよい | MUI（見た目の自由度が低い） |
| 画面遷移 | React Router（Hash/Memory Router） | カスタムプロトコル配下でも動く | — |
| 状態管理 | TanStack Query（DB データの取得とキャッシュ）。画面をまたぐ状態が必要になったら Zustand | 役割を分けて単純に保つ | Redux（この規模では過剰） |
| フォント | BIZ UDPゴシック（本文）、M PLUS 1 Code（コード）。@fontsource で同梱 | オフラインでも同じ表示。コードは全角 = 半角 2 文字分 | — |
| エディタ | **Monaco Editor**（ローカル同梱、CDN は使わない） | 仕様どおり。シンタックスハイライト、自動インデント、行番号、エラー位置の表示（マーカー）が標準で使える | CodeMirror 6（軽量だが、VS Code に近い見た目は Monaco が有利） |
| 教材の表示 | Markdown ＋ ビルド時のコードハイライト（Shiki） | 実行時の処理が不要で表示が速い | — |
| DB | **SQLite**（Electron 内蔵の `node:sqlite`）。ORM は使わず、リポジトリ層に SQL を集約 | ネイティブモジュールが不要。メインプロセスからのみアクセス（v0.2 で変更、§0-4） | better-sqlite3 ＋ Drizzle（v0.1 の案） |
| 入力検証 | zod | 教材ファイルのスキーマ検証と IPC の入力検証を同じ仕組みで行う | — |
| グラフ | Recharts（Phase 3） | 進捗グラフ用 | visx |
| Python 実行 | **Pyodide**（同梱） | §6-1 | ローカルの Python（インストールが必要、隔離が困難） |
| Java 実行 | **Eclipse Temurin JDK 25 LTS** を jlink で縮小して同梱 | §6-2。JDK 25 の「コンパクトソースファイル」（JEP 512）により、LEVEL 1 では `class` を書かずに `void main() { IO.println("Hello"); }` から始められる | JDK 21 LTS（教材は従来構文のみになる）、ブラウザ内 JVM（§6-2-5） |
| CSS 実行 | サンドボックス化した iframe（`srcdoc`） | §6-3 | WebView タグ（Electron が非推奨） |
| テスト | Vitest（単体）、Playwright の Electron 対応（E2E）、教材検証スクリプト | — | — |
| 品質 | ESLint、Prettier、TypeScript strict | — | — |
| CI | GitHub Actions（Windows / macOS / Linux のマトリクス） | JDK 同梱物が OS ごとに異なるため 3 OS でのビルドと検証が必要 | — |

---

## 2. アプリケーション全体のアーキテクチャ

### 2-1. プロセス構成

```mermaid
flowchart LR
  subgraph Renderer["レンダラープロセス（React UI・サンドボックス有効）"]
    UI["画面 features/*"]
    RC["RunnerClient（共通の実行インターフェース）"]
    PyW["Python Worker（Pyodide）"]
    CssF["CSS プレビュー iframe（スクリプト無効）"]
    UI --> RC
    RC --> PyW
    RC --> CssF
  end
  subgraph Preload["プリロード"]
    API["window.api（型付き API・contextBridge）"]
  end
  subgraph Main["メインプロセス（Node.js）"]
    IPC["IPC ルーター（zod で入力検証）"]
    SVC["サービス層（進捗・提出・XP・学習時間・実績）"]
    REPO["リポジトリ層（Drizzle）"]
    DB[("user.db（SQLite）")]
    CNT["コンテンツ読込"]
    CB[("content.json（同梱・読み取り専用）")]
    JR["Java ランナー"]
  end
  JVM["JVM（OS サンドボックス内・使い捨て）"]
  UI --> API --> IPC
  RC -- "Java のみ IPC 経由" --> API
  IPC --> SVC --> REPO --> DB
  IPC --> CNT --> CB
  IPC --> JR --> JVM
```

### 2-2. 責任範囲の分離（仕様ルール 6・7）

| 層 | 責任 | してはいけないこと |
|---|---|---|
| 画面（`renderer/features`） | 表示と操作 | DB・ファイル・プロセスへの直接アクセス |
| API クライアント（`preload`） | 型付きの窓口を公開するだけ | ロジックを持つこと |
| IPC ハンドラ（`main/ipc`） | 入力検証とサービスの呼び出し | ビジネスロジックを持つこと |
| サービス（`main/services`） | XP の付与規則、連続日数の計算などのビジネスロジック | SQL を直接書くこと |
| リポジトリ（`main/db/repositories`） | SQL・永続化 | 規則の判断 |
| ランナー（`runners/*`） | コードの実行と、テスト結果の構造化 | 採点結果の保存や XP の付与 |
| 採点（`shared/grading`） | 選択式・穴埋め・並び替えの正誤判定（純粋関数） | 副作用 |

### 2-3. 共通の実行インターフェース

3 言語の実行方式は異なりますが、画面からは同じ形で呼び出せるようにします。

```ts
// src/shared/runner-types.ts（案）
export type Language = 'python' | 'java' | 'css';

export interface RunRequest {
  language: Language;
  files: { path: string; content: string }[];   // 複数ファイル対応（Phase 4）
  entry?: string;                                // 例: "main.py", "Main.java", "index.html"
  stdin?: string;                                // 事前に与える標準入力（採点用）
  interactive?: boolean;                         // input() / Scanner を対話で受け取るか
  tests?: TestCase[];                            // 指定時は採点モード
  limits?: { timeoutMs: number; memoryMb: number; maxOutputBytes: number };
}

export interface RunResult {
  status: 'ok' | 'compile_error' | 'runtime_error' | 'timeout' | 'memory_exceeded' | 'output_exceeded' | 'internal_error';
  stdout: string;
  stderr: string;
  diagnostics: Diagnostic[];     // エディタ上に波線を出すための行・列・メッセージ
  tests?: TestResult[];          // 各テストの合否、期待値、実際の値（隠しテストは値を伏せる）
  durationMs: number;
}

export interface CodeRunner {
  prepare(): Promise<void>;                       // 事前起動（Pyodide の読み込み、JVM の準備）
  run(req: RunRequest, signal: AbortSignal): Promise<RunResult>;
  sendStdin?(line: string): void;                 // 対話入力
  dispose(): void;
}
```

---

## 3. ディレクトリ構成

```
code-quest/
├─ docs/
│  ├─ design.md                 本書
│  ├─ decisions/                技術選定の記録（ADR：決定・理由・却下した案）
│  └─ CHANGELOG.md              変更履歴（仕様ルール 12）
├─ content/                     教材（コードとは分離。Markdown + YAML）
│  ├─ python/
│  │  ├─ course.yaml            コースの説明・レベル構成
│  │  └─ level-1/
│  │     └─ 01-intro/
│  │        ├─ unit.yaml
│  │        ├─ 01-hello.md      レッスン本文
│  │        └─ 01-hello.quiz.yaml 問題・テストケース・模範解答・誤答例
│  ├─ java/
│  ├─ css/                      HTML の基礎ユニットを含む
│  ├─ projects/                 プロジェクト課題
│  ├─ achievements.yaml         実績・バッジの定義
│  └─ missions.yaml             デイリーミッションの定義
├─ scripts/
│  ├─ build-content.ts          教材の検証 → resources/content.json を生成
│  ├─ verify-solutions.ts       模範解答がテストに通るか、誤答例が落ちるかを検証
│  └─ fetch-runtimes.ts         Pyodide の取得、JDK の取得と jlink による縮小
├─ resources/                   同梱物（git 管理外。スクリプトで生成）
│  ├─ pyodide/
│  ├─ jdk/<os>-<arch>/
│  └─ fonts/                    日本語フォント・等幅フォント（オフライン用）
├─ java-helpers/                Java 側の補助プログラム（Java ソース）
│  ├─ compile-server/           常駐してコンパイルを高速化する補助プロセス
│  └─ test-harness/             テスト実行と結果の JSON 出力
├─ src/
│  ├─ main/                     Electron メインプロセス
│  │  ├─ index.ts
│  │  ├─ window.ts
│  │  ├─ security.ts            CSP、画面遷移の制限、外部通信の遮断
│  │  ├─ ipc/                   IPC ハンドラ（機能ごとにファイルを分ける）
│  │  ├─ services/              progress / submission / xp / session / achievement / review
│  │  ├─ db/
│  │  │  ├─ schema.ts
│  │  │  ├─ migrations/
│  │  │  └─ repositories/
│  │  ├─ content/               content.json の読み込みと索引
│  │  └─ runners/java/          JVM の起動、OS 別サンドボックス、資源制限
│  ├─ preload/
│  │  └─ index.ts               contextBridge で型付き API を公開
│  ├─ renderer/
│  │  ├─ index.html
│  │  └─ src/
│  │     ├─ app/                ルーティング、レイアウト、テーマ
│  │     ├─ components/         汎用 UI（Card、ProgressRing など）
│  │     ├─ features/
│  │     │  ├─ home/  courses/  lesson/  editor/  exercises/
│  │     │  └─ projects/  progress/  achievements/  settings/
│  │     ├─ runners/
│  │     │  ├─ python/          Pyodide Worker と通信部
│  │     │  ├─ css/             プレビューと採点
│  │     │  ├─ java/            IPC 経由の代理
│  │     │  └─ runner-client.ts
│  │     └─ lib/                API クライアント、共通フック
│  └─ shared/                   main と renderer で共有する型・スキーマ
│     ├─ content-schema.ts      教材の zod スキーマ
│     ├─ ipc-contract.ts        IPC のチャンネル名と入出力の型
│     ├─ runner-types.ts
│     ├─ grading/               選択式・穴埋め・並び替えの判定（純粋関数）
│     └─ feature-flags.ts       実装済み機能の管理
├─ tests/
│  ├─ unit/
│  ├─ e2e/
│  └─ fixtures/
├─ electron.vite.config.ts
├─ electron-builder.yml
├─ package.json
└─ tsconfig.json
```

---

## 4. 画面遷移図

### 4-1. 全体の遷移

```mermaid
flowchart TD
  Start([アプリ起動]) --> Profile{プロフィールあり?}
  Profile -- なし --> Create[プロフィール作成<br/>名前・学習目標・最初の言語]
  Profile -- あり --> Home
  Create --> Home[ホーム]

  Home --> Courses[学習コース]
  Courses --> Lang[言語選択<br/>Python / Java / CSS]
  Lang --> Level[レベル選択<br/>LEVEL 1〜5]
  Level --> Unit[学習項目の選択<br/>例: 条件分岐]
  Unit --> Lesson[レッスン<br/>テーマ・目標・解説・コード例]
  Lesson --> Practice[コード演習<br/>エディタ]
  Practice --> Grade[採点]
  Grade -- 不正解 --> Practice
  Grade -- 正解 --> Check[理解度チェック]
  Check --> Result[結果・解説]
  Result --> Next[次のレッスン]
  Next --> Lesson

  Home --> Exercises[問題演習]
  Exercises --> Review[復習<br/>間違えた問題]
  Exercises --> Practice

  Home --> Projects[プロジェクト]
  Projects --> ProjDetail[課題の詳細<br/>目的・完成イメージ・必要な知識]
  ProjDetail --> Workspace[制作ワークスペース<br/>複数ファイル・プレビュー]
  Workspace --> ProjCheck[完成度チェック]

  Home --> Progress[学習進捗]
  Home --> Badges[実績・バッジ]
  Home --> Settings[設定]
  Home -- おすすめ・続きから --> Lesson
```

サイドバー（ホーム、学習コース、問題演習、プロジェクト、学習進捗、実績・バッジ、設定）からは、どの画面にも直接移動できます。

### 4-2. コード演習画面のレイアウト（仕様④）

```
┌──────┬────────────────────┬────────────────────────────────┬──────────────┐
│      │ 問題文             │ main.py ▾        [▶ 実行] [採点]│ 補助情報      │
│ サイ │ ──────────         │ ─────────────────────────────── │（折りたたみ可）│
│ ドバ │ 解説               │  1  def add(a, b):              │ ・用語解説    │
│ ー   │                    │  2      return a + b            │ ・テスト一覧  │
│      │ ヒント（段階表示）  │  3                              │ ・関連レッスン│
│      │  ▸ ヒント1         │        Monaco Editor            │              │
│      │  ▸ ヒント2         ├────────────────────────────────┤              │
│      │  ▸ 解答例          │ [実行結果] [エラー] [テスト結果] │              │
│      │                    │ > 5                             │              │
└──────┴────────────────────┴────────────────────────────────┴──────────────┘
```

- 各ペインの境界はドラッグで幅を変えられ、変更した幅は保存する
- エラーはエディタ上の該当行にも波線で表示する
- ショートカット：Ctrl/⌘+Enter で実行、Ctrl/⌘+Shift+Enter で採点
- CSS の場合は下部ペインをライブプレビューに置き換え、375 / 768 / 1280px の画面幅を切り替えられるようにする

---

## 5. データベース設計

### 5-1. 基本方針：教材とユーザーデータを分ける

| 種類 | 保存先 | 変更 | 理由 |
|---|---|---|---|
| 教材（コース、レベル、項目、レッスン、問題、プロジェクト、実績の定義） | `content/*.md, *.yaml` → ビルド時に `content.json` を生成してアプリに同梱 | アプリの更新時のみ | Git で差分を管理でき、レビューと自動検証ができる。ユーザー DB のマイグレーションが不要になる |
| ユーザーデータ（進捗、提出、下書き、学習時間、XP、実績） | `user.db`（SQLite、OS のユーザーデータ領域） | 学習のたびに | 小さく保てる。バックアップとエクスポートが容易 |

ユーザーデータは教材を **安定した文字列 ID**（例：`python.l2.loop.for-basic`）で参照します。教材の並び順を変えても進捗は壊れません。ID を変更する必要がある場合は、`content/aliases.yaml` に旧 ID → 新 ID の対応を書きます。

### 5-2. 教材の構造（コンテンツスキーマ）

```
Course（言語）─┬─ Level（1〜5）─┬─ Unit（学習項目。例: 条件分岐）─┬─ Lesson ─┬─ Question
               │                │                                │          └─ （理解度チェック）
               └─ Project       └─ …                             └─ …
```

仕様の `courses / lessons / questions / projects` に `levels` と `units` を加え、5 段階のレベルと学習項目の両方を表現できるようにします。

問題ファイルの例（Python のコード記述問題）：

```yaml
id: python.l2.function.add
type: code                # choice / fill_blank / reorder / code / fix_error / project_task
difficulty: 1
tags: [python.function.return]      # 苦手分野の分析に使う概念タグ
prompt: |
  2 つの数を受け取り、合計を返す関数 add を完成させましょう。
starter:
  main.py: |
    def add(a, b):
        # ここにコードを書く
        pass
solution:
  main.py: |
    def add(a, b):
        return a + b
wrong_examples:           # CI で「この解答は不正解になること」を確認する
  - main.py: |
      def add(a, b):
          print(a + b)
tests:
  - name: 2 + 3 は 5
    call: add(2, 3)
    expect: 5
  - name: 負の数も足せる
    call: add(-1, 1)
    expect: 0
hidden_tests:             # 学習者には内容を見せない
  - call: add(100, 23)
    expect: 123
hints:                    # 段階的に開く
  - 関数の結果を呼び出し元に返すには、ある予約語を使います。
  - print は画面に表示するだけで、値を返しません。
explanation: |
  return は関数の結果を呼び出し元に返します。……
```

### 5-3. ユーザー DB のテーブル

仕様のテーブル案を元に、変更・追加した点に ★ を付けています。

| テーブル | 主な列 | 備考 |
|---|---|---|
| `users` | id (UUID), username, created_at, settings_json | 仕様どおり。settings にテーマ、エディタ設定、1 日の目標、日付の切り替え時刻を入れる |
| `lesson_progress` | user_id, lesson_id, status (`not_started`/`in_progress`/`completed`), started_at, completed_at, last_viewed_at | 仕様の `progress`。主キーは (user_id, lesson_id) |
| `submissions` | id, user_id, question_id, ★content_version, submitted_code (JSON：複数ファイル), is_correct, ★score, ★result_json, ★duration_ms, submitted_at | 仕様の列に加え、テスト結果と教材のバージョンを記録する |
| ★`question_stats` | user_id, question_id, attempts, correct_count, first_correct_at, last_attempt_at | 正答率を毎回集計しないためのキャッシュ |
| ★`review_items` | user_id, question_id, box (1〜5), wrong_count, next_review_on (ローカル日付), status | 間違えた問題の保存と再挑戦。正解するたびに間隔を延ばすライトナー方式 |
| ★`code_drafts` | user_id, target_type (`question`/`project`), target_id, path, content, updated_at | エディタの自動保存。提出とは分ける |
| `learning_history` → ★`learning_sessions` | id, user_id, language, started_at, ended_at, active_seconds, local_date | アクティブ時間で記録する。日別の集計はここから計算する |
| ★`daily_activity` | user_id, local_date, active_seconds, lessons_completed, questions_solved, xp | 連続日数とグラフ用の日別集計 |
| ★`xp_events` | id, user_id, source_type, source_id, amount, created_at, local_date | XP の台帳。(user_id, source_type, source_id) を一意にして二重付与を防ぐ。合計値は保存せず台帳から計算する |
| ★`user_achievements` | user_id, achievement_id, unlocked_at | 実績の定義は教材側に置く |
| ★`daily_missions` | user_id, local_date, mission_id, target, progress, completed_at | ミッションのテンプレートは教材側に置く |
| `user_projects` | id, user_id, project_id, status, ★current_step, created_at, updated_at, completed_at | 仕様の `project_data` は下の 2 表に分ける |
| ★`project_files` | id, user_project_id, path, content, updated_at | 複数ファイル管理（Phase 4） |
| ★`project_checks` | user_project_id, check_id, passed, checked_at | 完成度チェックの結果 |

```mermaid
erDiagram
  users ||--o{ lesson_progress : ""
  users ||--o{ submissions : ""
  users ||--o{ question_stats : ""
  users ||--o{ review_items : ""
  users ||--o{ code_drafts : ""
  users ||--o{ learning_sessions : ""
  users ||--o{ daily_activity : ""
  users ||--o{ xp_events : ""
  users ||--o{ user_achievements : ""
  users ||--o{ daily_missions : ""
  users ||--o{ user_projects : ""
  user_projects ||--o{ project_files : ""
  user_projects ||--o{ project_checks : ""
```

- `lesson_id`・`question_id` などは content.json 内の文字列 ID を参照する（DB 間に外部キーは張らず、起動時に存在しない ID を検出してログに残す）
- WAL モードを使い、書き込み中の異常終了でもデータが壊れにくいようにする
- 設定画面に JSON 形式のバックアップ（エクスポート / インポート）を用意する

---

## 6. 言語ごとの実行方式

すべての言語に共通する制限：

| 制限 | 初期値（調整可能） |
|---|---|
| 実行時間 | Python 5 秒 / Java 実行 5 秒・コンパイル 10 秒 |
| メモリ | 256MB |
| 出力量 | 1MB または 1 万行で打ち切り（無限ループでの画面フリーズを防ぐ） |
| ネットワーク | 遮断 |
| 実ファイルへのアクセス | 不可（仮想ファイルシステムまたは使い捨ての作業フォルダのみ） |

出力の比較は、改行コードを統一し（Windows の CRLF 対策）、各行末の空白を無視して行います。問題ごとに厳密な比較を指定することもできます。

### 6-1. Python：Pyodide を Web Worker で実行

```
画面 ──RunRequest──▶ Python Worker（Pyodide）
                      ├ ユーザーコードを新しい名前空間で実行
                      ├ stdout / stderr を取得
                      ├ テストケースを実行し、結果を JSON で返す
                      └ input() は SharedArrayBuffer + Atomics で同期的に受け取る
監視タイマー ── 制限時間を超えたら Worker を強制終了し、待機中の予備 Worker に切り替える
```

| 項目 | 方式 |
|---|---|
| 隔離 | ブラウザのサンドボックス内で動く。実ファイルには触れない（メモリ上の仮想ファイルシステム）。外部通信は Electron のセッション設定で、アプリ内のリソース以外へのリクエストをすべて遮断する。さらに Worker 内で `fetch` などを無効化してからユーザーコードを実行する |
| 無限ループ | Worker ごと強制終了する。Pyodide の再読み込みには数秒かかるため、予備の Worker を常に 1 つ起動しておく |
| `input()` | SharedArrayBuffer を使うには cross-origin isolation が必要。アプリ独自のプロトコルで COOP/COEP ヘッダを付けて配信する。採点時は stdin を事前に与える |
| ファイル操作の教材 | 問題ごとに仮想ファイル（例：`sales.csv`）を用意し、画面に「仮想ファイル」パネルで表示する。実際のディスクには書き込まない |
| ライブラリの教材 | 標準ライブラリ（random、datetime、json、csv、collections など）と、Pyodide 同梱のパッケージ（numpy、pandas など）を使う。`requests` などネットワークが必要なものは使えないため、教材で扱わない |
| エラー表示 | 本物のトレースバックをそのまま見せたうえで（エラーを読む力を育てる）、`NameError`・`IndentationError` などのよくあるエラーには初心者向けの日本語の補足を付ける。行番号はエディタにマーカーで表示する |
| 制約 | tkinter・turtle などの GUI は使えない → プロジェクト（電卓、じゃんけん、数当て、ToDo、家計簿）はコンソールアプリとして設計する |
| サイズ・速度 | 本体は十数 MB 程度（パッケージで増加）。初回起動は数秒かかるため、アプリ起動後の待ち時間に事前読み込みする（要検証） |

### 6-2. Java：同梱 JDK を OS サンドボックス内で実行

#### 6-2-1. 流れ

```
画面 ─IPC─▶ メインプロセス（Java ランナー）
              ① 静的チェック（禁止 API の検出）
              ② コンパイル：常駐の「コンパイルサーバ」（javax.tools をメモリ上で使用）
                 → 診断（行・列・メッセージ）を JSON で返す
              ③ 実行：使い捨ての作業フォルダで、新しい JVM を OS サンドボックス内で起動
                 （テストハーネスがユーザーのクラスを呼び出し、結果を JSON で出力）
              ④ 制限時間を超えたらプロセスツリーごと終了 → 作業フォルダを削除
```

- （v0.3）実測で毎回の起動でも十分に速かったため、常駐のコンパイルサーバは作らず、コンパイルも実行のたびにサンドボックス内の新しい JVM で行う（§0-5）
- JVM の起動を速くするため、クラスデータ共有（CDS アーカイブ）と `-XX:TieredStopAtLevel=1` を使う
- `-J-Duser.language=ja` で **javac のエラーメッセージを日本語にする**（JDK には日本語のメッセージが含まれている）。「シンボルを見つけられません」などのよくあるエラーには、初心者向けの補足を付ける
- 日本語のメッセージを文字化けさせずに受け取るには、出力の文字コードも指定する必要がある：`-J-Dstderr.encoding=UTF-8 -J-Dstdout.encoding=UTF-8`（JDK 21 で確認。指定しないと「???」になる）

#### 6-2-2. 隔離（多層防御）

| 層 | 内容 | 対応 OS |
|---|---|---|
| 1. 資源制限 | `-Xmx256m`、`-Xss1m`、実行時間の監視、出力量の上限、子プロセス数の制限 | 全 OS |
| 2. 環境の分離 | 使い捨ての作業フォルダ、環境変数を空にする、標準入出力のみで通信 | 全 OS |
| 3. OS サンドボックス | **Linux**：bubblewrap（ネットワーク名前空間を分離し、作業フォルダ以外を読み取り専用にする）<br>**macOS**：`sandbox-exec` のプロファイル（ネットワークと作業フォルダ外への書き込みを拒否）<br>**Windows**：Job Object（メモリ・CPU 時間・プロセス数の制限、親の終了時に自動で終了）＋ AppContainer（ファイル・ネットワークの制限）を小さな補助プログラムで実装 | OS ごと |
| 4. 静的チェック | `java.net`、`ProcessBuilder`、`Runtime.exec`、リフレクション、`System.exit` などを検出したら警告またはブロック（回避可能なので補助的な層） | 全 OS |

注意点：
- macOS の `sandbox-exec` は Apple が非推奨にしているが現在も動作する。将来使えなくなるリスクがあるため、代替を Phase 0 で調査する
- Windows の AppContainer は実装量が大きい。Phase 2 ではまず層 1・2・4 と Job Object を実装し、AppContainer は段階的に導入することを提案する（その間は設定画面に現状の隔離レベルを正直に表示する）

#### 6-2-3. 教材との対応

| レベル | 書き方 |
|---|---|
| LEVEL 1 | コンパクトソースファイル：`void main() { IO.println("こんにちは"); }`（JDK 25） |
| LEVEL 2 以降 | `public class Main { public static void main(String[] args) { … } }` の従来の構文に移行し、なぜ `class` が必要なのかを説明する |

- Swing などの GUI は使わない。「簡易ゲーム」はコンソール版にする
- テストはハーネスクラスがユーザーのメソッドを呼び出して結果を比較する方式と、標準入力を与えて出力を比較する方式の 2 種類

#### 6-2-4. 配布

- Eclipse Temurin（GPLv2 + Classpath Exception で再配布可能）を `jlink` で `java.base` と `jdk.compiler` を中心に縮小する。約 50〜80MB（OS・構成によるため要実測）
- OS・CPU アーキテクチャごとに用意する必要がある（Windows x64、macOS arm64/x64、Linux x64）→ CI で生成

#### 6-2-5. 代替案（Phase 0 で比較）

| 案 | 利点 | 懸念 |
|---|---|---|
| A. 同梱 JDK ＋ OS サンドボックス（**推奨**） | 本物の JDK と同じ動作。最新の Java 構文を使える | OS ごとの隔離の実装が重い。配布サイズが増える |
| B. ブラウザ内で動く JVM（CheerpJ など） | Python と同じブラウザのサンドボックスで動く | ライセンス条件（商用・オフライン配布）の確認が必要。対応する Java のバージョンが限られる |
| C. WebAssembly にコンパイルした javac ＋ TeaVM | オープンソース。ブラウザのサンドボックスで動く | 標準ライブラリの対応範囲、成熟度が不明 |
| D. 実行サーバ（Judge0 など） | 隔離はサーバ側で完結 | オフラインで使えない（基本方針に反する） |

### 6-3. CSS：サンドボックス化した iframe でプレビューと採点

| 項目 | 方式 |
|---|---|
| プレビュー | HTML と CSS を組み立てて `<iframe sandbox srcdoc>` に入れる。`allow-scripts` を付けないので、ユーザーのページ内のスクリプトは動かない。入力から 300ms 後に反映する |
| 外部読み込み | iframe 内に CSP（`default-src 'none'; style-src 'unsafe-inline'; img-src data:`）を挿入し、さらにセッション設定でも外部通信を遮断する。教材用の画像やフォントはアプリ内に同梱する |
| 採点 | 採点用の非表示 iframe（同一オリジンにしてスクリプトは無効）を作り、親側から検査する：<br>① **計算済みスタイル**：例 `.card` の `display` が `flex`、`gap` が `16px`<br>② **レイアウト**：要素の位置・大きさ（例「3 つの項目が横 1 列に並んでいる」「中央に配置されている」）を許容誤差付きで判定<br>③ **レスポンシブ**：iframe の幅を 375 / 768 / 1280px に変えて同じ検査を行う<br>④ **HTML 構造**：指定の要素・クラスがあるか |
| 採点で避けること | ピクセル単位の画像比較（フォントや OS の差で不安定になる）。プロジェクトの完成度チェックで参考として使う程度にする |
| HTML の基礎 | CSS コースの LEVEL 1 に HTML の基礎ユニット（要素、属性、見出し、リスト、リンク、画像、ブロック要素とインライン要素）を置く |
| 表示の一貫性 | Electron が Chromium を同梱するため、OS によらず同じ表示になる。フォントも同梱する |

---

## 7. 各機能の実装方法

### 7-1. ホーム（Dashboard）

| 表示項目 | データの出どころ | 実装 Phase |
|---|---|---|
| ユーザー名 | `users` | 1 |
| 学習中のコース・続きから | `lesson_progress` の最新 | 1 |
| 総合進捗率 | 完了レッスン数 ÷ 全レッスン数（言語ごと・全体） | 1 |
| 最近の学習履歴 | `lesson_progress`、`submissions` | 1 |
| 累計学習時間・学習継続日数 | `learning_sessions`、`daily_activity` | 1（記録のみ）→ 3（グラフ） |
| おすすめの学習内容 | 規則ベース：①復習の期限が来た問題 ②現在のコースの次のレッスン ③正答率が低い概念タグの関連レッスン | 1（②のみ）→ 3 |
| 今日の学習目標・現在のレベル | `daily_missions`、`xp_events` | 3 |

Phase 1 の時点では、まだ記録していない項目に数値を出さず「Phase 3 で実装予定」と表示します。

### 7-2. 学習コース

言語 → レベル → 学習項目 → レッスンの階層で表示します。仕様の学習項目を 5 段階に割り当てる案：

| レベル | Python | Java | CSS |
|---|---|---|---|
| LEVEL 1 入門 | 入門、変数・データ型 | 入門、基本構文、変数・データ型 | HTML の基礎、CSS の基礎、セレクタ |
| LEVEL 2 基礎 | 条件分岐、繰り返し処理、関数 | 条件分岐、繰り返し処理、配列、メソッド | 色・文字・背景、ボックスモデル、margin・padding、display |
| LEVEL 3 応用 | リスト・辞書、ファイル操作、例外処理 | クラス・インスタンス、例外処理、コレクション | Flexbox、Grid、position |
| LEVEL 4 実践 | オブジェクト指向、ライブラリ | 継承・インターフェース | レスポンシブデザイン、アニメーション |
| LEVEL 5 発展 | 実践的なアプリケーション開発 | 実践的なアプリケーション開発 | 実践的な Web デザイン |

前のレベルを修了しなくても先に進めるようにします（ロックはしない）。ただし「前提となる項目」を表示して推奨順を示します。

### 7-3. レッスン

- 仕様の 8 項目（テーマ、目標、基礎解説、コード例、コードの解説、実践問題、理解度チェック、次へ）を、Markdown の決まった見出しとして教材に書かせ、ビルド時にスキーマで欠けがないか検証する
- 専門用語は `[[変数]]` のような記法で書き、用語集へのポップアップにする
- コード例には「エディタで開く」ボタンを付け、その場で実行して試せるようにする（Phase 2）
- レッスンの最後までスクロールし、理解度チェックに回答したら「完了」にする（Phase 1 は「読了」ボタンで完了にする）

### 7-4. コードエディタ

| 仕様の必要機能 | 実装 |
|---|---|
| 入力・編集、シンタックスハイライト、自動インデント、行番号 | Monaco 標準機能 |
| コード実行・結果表示・エラー表示 | `RunnerClient` → 下部ペイン。エラーは Monaco のマーカーとして該当行にも表示 |
| コード保存 | 入力が止まってから 1 秒後に `code_drafts` へ自動保存 |
| リセット | 初期コードに戻す（直前のコードは 1 回分保持し、元に戻せる） |
| 解答例表示 | 2 回以上採点した後、または確認ダイアログを経て表示（すぐに答えを見る癖を防ぐ） |
| ヒント表示 | 段階的に 1 つずつ開く |
| 初心者向け設定 | 入力補完は初期状態でオフ（答えを補完してしまうため）。設定でオンにできる |

日本語入力（IME）で Monaco に文字列やコメントを入力したときの不具合がないか、Phase 0 で確認します。

### 7-5. 問題演習と自動採点

| 形式 | UI | 採点 |
|---|---|---|
| 選択式 | ラジオボタン / チェックボックス | `shared/grading` の純粋関数 |
| 穴埋め | コード内の空欄に入力 | 正規化（空白・引用符の種類）後に、複数の正解候補と比較。コードとして実行して判定する方式も選べる |
| 並び替え | ドラッグ＆ドロップ（キーボードでも操作可能） | 順序の一致。インデントも並び替え対象にできる（Python 向け） |
| コード記述 | エディタ | ランナーでテストケースを実行（公開テスト＋隠しテスト） |
| エラー修正 | 誤りを含むコードから開始 | テストケース。修正前のコードが失敗することを CI で確認 |
| 実践課題 | エディタ（複数ファイル） | テストケース＋チェックリスト |

- 結果は `submissions` に保存し、`question_stats` を更新する
- 不正解の問題は `review_items` に登録する。正解するたびに次の復習までの間隔を 1 → 3 → 7 → 14 日と延ばし、5 回正解したら「習得済み」にする
- 教材の CI 検証：全問題で「模範解答が全テストに通る」「誤答例が少なくとも 1 つのテストに落ちる」「初期コードが通らない」を確認する

### 7-6. プロジェクト制作（Phase 4）

- 仕様の 8 要素（制作目的、完成イメージ、必要な知識、制作手順、課題、ヒント、完成例、完成度チェック）を教材のスキーマにする
- 制作手順をステップに分け、各ステップにテストまたはチェックを付ける（例：じゃんけんゲームの「ステップ 2：コンピュータの手をランダムに決める」）
- 複数ファイルはファイルツリーとタブで編集する。CSS のプロジェクトは HTML・CSS の複数ファイルとライブプレビュー
- 「必要な知識」に未完了のレッスンがあれば、そのレッスンへのリンクを表示する
- 完成した作品はフォルダに書き出せるようにする（学習者が自分の作品を持ち出せるように）
- 最終段階として、課題文のない「オリジナル作品」用の自由制作ワークスペースを用意する

### 7-7. 学習進捗・実績（Phase 3）

| 要素 | 規則（案） |
|---|---|
| XP | レッスン完了 +10、問題の初回正解 +5〜20（難易度による）、復習で正解 +2、プロジェクト完成 +100、デイリーミッション +15。同じ問題を何度解いても XP は 1 回だけ（`xp_events` の一意制約で保証） |
| レベル | 必要 XP は緩やかに増える曲線。数値は設定ファイルで調整できるようにする |
| 苦手分野 | 概念タグごとの正答率と、最近の誤答回数から算出 |
| バッジ | 定義は教材側（例：「初めてのプログラム」「7 日連続」「Python LEVEL 1 修了」） |
| デイリーミッション | 例：「レッスンを 1 つ完了」「復習問題を 3 問解く」。1 日の目標時間は設定で変更できる |
| グラフ | 日別の学習時間（棒グラフ）、言語別の進捗、概念タグ別の正答率 |

ゲーム要素は学習の補助にとどめます（仕様どおり）。XP は「理解したこと」にだけ付与し、同じ問題を繰り返して稼げないようにします。

### 7-8. AI 学習支援（Phase 5）

- **AI プロバイダの抽象化**：`AiTutor` インターフェースを用意し、特定の API に依存しない作りにする
- **段階的ヒントの方針**：①考え方の方向を示す → ②問題のある箇所を示す → ③疑似コード。正解のコードは、学習者が明示的に求め、かつ一定回数挑戦した後に限る（仕様の「重要な方針」）
- AI に渡すのは問題文、学習者のコード、実行結果、テスト結果、そのレッスンで学んだ範囲（まだ習っていない構文を使った説明を避けるため）
- API キーは OS の暗号化ストレージ（Electron の safeStorage）に保存する。オフライン時は AI ボタンを無効にし、理由を表示する
- 送信される内容を初回に説明し、同意を得てから使う
- 類似問題の生成は、生成した問題の模範解答をランナーで実行して検証してから出題する

### 7-9. 設定

テーマ（ダーク / ライト / OS に合わせる）、エディタの文字サイズ・フォント・入力補完の有無、1 日の目標時間、日付の切り替え時刻、データのバックアップと復元、プロフィール管理、隔離レベルの表示（Java）。

### 7-10. デザイン方針への対応

- ダークモードを基本とし、ライトモードも用意する。配色は長時間見ても疲れにくいコントラストにする（本文は純粋な白・黒を避ける）
- 日本語本文用のフォントとコード用の等幅フォントを同梱する（オフラインでも同じ表示）
- 情報はカードで整理し、進捗はグラフで表示する
- 最低ウィンドウサイズを 1024×640 とし、それより狭い場合は補助パネルを自動で折りたたむ

### 7-11. セキュリティの基本設定（Electron）

- `contextIsolation: true`、`sandbox: true`、`nodeIntegration: false`
- アプリ外のページへの遷移と新規ウィンドウを禁止する。外部リンクは OS のブラウザで開く
- CSP を設定し、アプリ外からのスクリプト読み込みを禁止する
- IPC の入力はすべて zod で検証する
- ネットワークは原則すべて遮断する（Phase 5 の AI API のみ、許可したホストへの通信を例外にする）

---

## 8. 開発フェーズごとの作業計画

規模は S（小）/ M（中）/ L（大）の相対値です。

### Phase 0：技術検証（★追加提案）

仕様にはありませんが、Phase 2 で手戻りが起きないよう、リスクの高い部分を先に小さく試すことを提案します。

| 検証項目 | 合格基準 | 規模 |
|---|---|---|
| Pyodide を Electron の Worker でオフライン実行 | 初回起動 3 秒以内、2 回目以降の実行 200ms 以内、`input()` が動く、無限ループを止められる | M（**完了**：開発環境（Linux・4 コア）で初回は読み込み込みで約 2.4 秒、2 回目以降の簡単なコードの実行時間は 10ms 未満（Worker 内の計測）。無限ループは割り込みで止め、止まらなければ Worker を作り直す。`input()` は事前に与える方式（§0-5）。[ADR-0005](decisions/0005-python-runner.md)） |
| Java：jlink 版 JDK、OS サンドボックス | Hello World のコンパイルと実行が 2 秒以内、3 OS でネットワークと作業フォルダ外への書き込みが遮断される | L（**一部完了**：約 0.5 秒。Linux（bubblewrap）でネットワーク・書き込み・ホームフォルダの遮断を確認。macOS は未検証、Windows は OS サンドボックス未実装（§0-5）。[ADR-0004](decisions/0004-java-execution.md)） |
| Java の代替方式（§6-2-5 B・C）の調査 | ライセンス、対応バージョン、速度の比較表を作る | S（**未実施**：A 案が速度の目標を満たしたため、比較表は作っていない） |
| Monaco のオフライン同梱と日本語入力 | 文字列・コメントに日本語を入力しても不具合がない | S（**完了**：IME の変換中・確定の入力で文字が重複しないことを E2E で確認。[ADR-0006](decisions/0006-editor.md)） |
| CSS 採点の試作 | Flexbox の課題 1 問を、計算済みスタイルとレイアウトで判定できる | S（**完了**：計算済みスタイル・要素の数・文字・レイアウト（横並び・縦並び・中央）を判定。[ADR-0007](decisions/0007-css-grading.md)） |
| SQLite ドライバの比較 | better-sqlite3 と `node:sqlite` を Electron でパッケージ化して動くか | S（**完了**：`node:sqlite` を採用。パッケージ版でも動作を確認） |

成果物：`docs/decisions/` に検証結果と採用判断を記録。

### Phase 1：基本アプリ

| 作業 | 内容 |
|---|---|
| 土台 | electron-vite、React、TS strict、Tailwind、ESLint・Prettier、Vitest、Playwright |
| セキュリティ | §7-11 の設定 |
| 画面 | サイドバー（7 メニュー。未実装の画面は「準備中・Phase N で実装予定」）、ダーク / ライトテーマ、プロフィール作成 |
| ホーム | ユーザー名、続きから、総合進捗率、最近の学習履歴、学習時間の記録（表示は合計のみ） |
| 学習コース | 3 言語 → レベル → 学習項目 → レッスン一覧 |
| レッスン表示 | Markdown の表示、コードのハイライト、読了ボタン、次のレッスンへ |
| 教材 | 教材のスキーマとビルドスクリプト。サンプル教材として、各言語の LEVEL 1 の最初の学習項目を 3 レッスンずつ |
| データ保存 | SQLite、マイグレーション、`users`・`lesson_progress`・`learning_sessions`・`daily_activity` |
| 完了条件 | 単体テスト（リポジトリ・サービス・教材スキーマ）、E2E（起動 → レッスンを開く → 読了 → 再起動しても進捗が残る）がすべて通る |

### Phase 2：学習機能

| 作業 | 規模 |
|---|---|
| Monaco エディタと演習画面のレイアウト | M |
| Python ランナー（Pyodide、input()、テスト、エラーの日本語補足） | L |
| CSS ランナー（ライブプレビュー、画面幅の切り替え、採点） | M |
| Java ランナー（コンパイル、OS サンドボックス、テスト） | L |
| 問題演習 6 形式と自動採点、提出履歴、復習 | L |
| 教材の CI 検証（模範解答・誤答例） | M |
| 完了条件：各ランナーで正常系、コンパイルエラー、実行時エラー、タイムアウト、出力の上限超過、ネットワーク遮断を確認するテスト | — |

### Phase 3：学習管理

学習時間のグラフ、連続日数、XP と台帳、レベル、実績・バッジ、デイリーミッション、苦手分野、おすすめの拡充。規模 M。
完了条件：XP の二重付与がないこと、日付の境界（深夜・切り替え時刻）での連続日数の計算をテストで確認。

### Phase 4：プロジェクト制作

プロジェクトのスキーマ、ステップ形式の課題、複数ファイル編集、プレビュー、完成度チェック、書き出し、自由制作。規模 L。

### Phase 5：AI 機能・拡張

AI プロバイダの抽象化、段階的ヒント、コード解説、エラー分析、類似問題の生成と検証、学習内容の個別最適化。規模 L。

### 全フェーズ共通

- 各 Phase の終わりに動作確認とテストを行い、`docs/CHANGELOG.md` に変更点を記録する（仕様ルール 10・12）
- 教材の作成は Phase 1 以降、実装と並行して継続する（最大の作業量のため）

---

## 9. 想定される技術的課題と解決策

| # | 課題 | 解決策 |
|---|---|---|
| 1 | Java の SecurityManager がなく、JVM 内で制限できない | OS サンドボックス＋資源制限＋静的チェックの多層防御。代替方式を Phase 0 で比較（§6-2） |
| 2 | JDK の同梱でサイズが増え、OS ごとにビルドが必要 | jlink で縮小、CI の 3 OS マトリクスで生成 |
| 3 | JVM の起動が遅い（1 回 1〜2 秒） | コンパイルは常駐プロセスで行う。実行用 JVM は CDS アーカイブで高速化 |
| 4 | Pyodide の初回読み込みが遅い | アプリ起動後の待ち時間に事前読み込み。予備 Worker を常駐させる。パッケージは必要なときだけ読み込む |
| 5 | 無限ループ・メモリの使いすぎ | Worker の強制終了、JVM の `-Xmx` とプロセスツリーの終了、出力量の上限 |
| 6 | `input()` / `Scanner` の対話入力 | Python は SharedArrayBuffer + Atomics（COOP/COEP ヘッダが必要）、Java は標準入力のパイプ。採点時は stdin を事前に与える |
| 7 | ネットワークや GUI が必要な教材を扱えない | 教材をコンソール・仮想ファイル前提で設計する。使えない理由もレッスン内で説明する |
| 8 | CSS 採点が不安定になりやすい | ピクセル比較を避け、計算済みスタイルとレイアウトを許容誤差付きで検査する。フォントを同梱 |
| 9 | 教材の誤り（正しい解答が不正解になる） | 模範解答・誤答例・初期コードを CI で自動検証する |
| 10 | 出力のハードコードで正解してしまう | 隠しテスト、複数のテストケース |
| 11 | Windows の改行コード（CRLF）で出力比較が失敗する | 比較前に正規化する |
| 12 | 学習時間・連続日数が不正確になる | アクティブ時間で計測。ローカル日付と日付の切り替え時刻で判定し、境界条件をテストする |
| 13 | 教材の構成変更で進捗が壊れる | 安定した文字列 ID、教材のバージョン記録、旧 ID → 新 ID の対応表 |
| 14 | 異常終了によるデータの消失 | SQLite の WAL モード、下書きの自動保存、バックアップ機能 |
| 15 | Electron のセキュリティ | §7-11 の設定。ユーザーコードはメインプロセスで実行しない |
| 16 | 日本語入力と Monaco の相性 | Phase 0 で検証。問題があれば CodeMirror 6 に切り替えられるよう、エディタ部分をラップしておく |
| 17 | 未実装機能を実装済みに見せない | フィーチャーフラグで管理し、画面に「準備中」と表示する。ダミー数値は出さない |
| 18 | ゲーム要素が学習の質を損なう | XP は初回の理解にだけ付与し、繰り返しで稼げないようにする |
| 19 | AI がすぐに答えを出してしまう | 段階的ヒントを強制し、学習範囲を AI に渡す。正解コードは条件付きでのみ表示 |

---

## 10. 確認していただきたい事項

1. **デスクトップ基盤**：Electron で進めてよいか（Tauri を推奨しない理由は §1）
2. **Java の実行方式**：案 A（同梱 JDK ＋ OS サンドボックス）を基本とし、Phase 0 で代替案と比較する進め方でよいか
3. **対象 OS**：Windows / macOS / Linux のどれを対象にするか（JDK の同梱とサンドボックスの実装量が OS ごとに変わる）
4. **Java のバージョン**：JDK 25 LTS（LEVEL 1 で簡略構文を使える）でよいか。学校や資格試験に合わせて JDK 21 や従来構文が必要か
5. **Phase 0（技術検証）の追加**：Phase 1 の前に行うか、Phase 1 と並行して行うか
6. **教材の作成**：教材本文もこちらで作成するか（Phase 1 では各言語 3 レッスンのサンプルを作成予定）
7. **保存先**：このセッションの作業環境は一時的なため、コードを保存する GitHub リポジトリが必要

---

## 変更履歴

| 版 | 日付 | 内容 |
|---|---|---|
| v0.1 | 2026-12-07 | 初版（実装前の設計提案） |
| v0.2 | 2026-12-07 | §10 の確認事項を確定（§0-3）。Phase 1 の実装に合わせて SQLite ドライバ・状態管理・フォント・DB テーブルを更新（§0-4）。javac の文字コードの注意を追記 |
| v0.3 | 2026-12-08 | Phase 2 を実装。設計から変えた点と未実装の点を §0-5 に記録。Phase 0 の検証結果を §8 に記録 |
