# 教材の書き方

教材は `npm run content` で検証され、問題があるとビルドが止まります。

## フォルダの構成

```
content/
├─ glossary.yaml                 用語集
├─ concepts.yaml                 概念（苦手分野の判定に使う。問題の concepts から参照）
├─ achievements.yaml             実績（バッジ）
├─ missions.yaml                 デイリーミッションのテンプレート
├─ projects/<言語>/
│  └─ 01-<slug>.yaml             プロジェクト（番号順に並ぶ）
└─ <言語>/                       python・java・css
   ├─ course.yaml                コースの説明と、5 レベル分の学習項目（ユニット）
   └─ l<レベル>/<ユニット>/
      ├─ 01-<slug>.md            レッスン（番号順に並ぶ）
      └─ q01-<slug>.yaml         問題（番号順に並ぶ）
```

- ユニットのフォルダ名は `course.yaml` の `slug` と同じにします。
- レッスンがまだないユニットは、アプリに「教材準備中」と表示されます。

## レッスンファイル

```markdown
---
id: python.l1.intro.hello        # <言語>.l<レベル>.<ユニット>.<slug>。公開後は変えない
title: はじめてのプログラム        # 40 文字以内
theme: print() で画面に文字を表示する
objectives:                      # 学習目標（1〜5 個）
  - print() を使って、画面に文字を表示できる
estimatedMinutes: 10
---

## 基礎解説
## コード例
## コードの解説
## まとめ                         # 省略可
```

- 見出し（`## `）は上の 4 種類だけを、この順番で使います。`基礎解説`・`コード例`・`コードの解説` は必須です。
- 小見出しには `### ` を使えます。

## 書き方の決まり

| 書きたいもの | 書き方 |
|---|---|
| 用語（クリックで説明） | `[[変数]]`。用語は `glossary.yaml` に登録が必要 |
| コード | ` ```python hello.py ` のように、言語名とファイル名（省略可）を書く。使える言語：`python` `java` `css` `html` `text` |
| 実行結果 | ` ```output `。入力を使うコード例は、コードと実行結果の間に ` ```text 入力 ` で入力を書く |
| 注意・補足 | `> ` で始める引用 |
| リンク | `https://` のみ |

使えないもの：生の HTML（コードはコードブロックに書く）、画像（まだ対応していません）。

## コード例の注意

- 行末のコメントは、**全角文字を 2 桁として** 位置をそろえます（アプリのコード用フォントは全角が半角のちょうど 2 倍の幅）。そろっていないと単体テストが失敗します。
- 実行結果は、実際に実行して確かめたものを書きます。エラーメッセージは本物の出力を使います（javac の日本語メッセージは `-J-Duser.language=ja -J-Dstderr.encoding=UTF-8` で取得）。
- `npm run test:content` は、Python・Java のコード例（直後に ` ```output ` があるもの）を実際に実行し、実行結果と一致するかを確かめます。エラーの例は、エラーメッセージの行が出力に含まれるかを確かめます。
- 専門用語は初めて出てきたときに説明します。

## YAML の注意

- 値に `: `（コロンと空白）を含むときや、値が `{`・`[`・`'`・`"` で始まるときは、引用符で囲みます。
- 値が `&`・`*`・`!` で始まるとき（`&& と ||`、`! で反対に` など）も引用符で囲みます。囲まないと YAML の記号として読まれて文字が消えるため、ビルドが止まります。
- 値の途中の ` #` 以降はコメントとして消えます。コードは `|` のブロックに書きます。

## 問題ファイル

問題は `q<2 桁の番号>-<slug>.yaml` に 1 問ずつ書きます。`prompt`・`explanation`・`hints` は Markdown で書けます（レッスンと同じ決まり）。

```yaml
id: python.l1.intro.q-print-quote   # <ユニットの ID>.q-<slug>。公開後は変えない
title: 文字を表示する書き方            # 40 文字以内
type: choice                         # choice・fill・order・code・fix・practical
lesson: python.l1.intro.hello        # 関連するレッスン（省略可）。レッスン画面に表示される
difficulty: 1                        # 1〜3。初めて正解したときの XP が 5・10・20 になる
concepts: [python.print, python.string]  # 1〜3 個。concepts.yaml にある、同じ言語の概念
estimatedMinutes: 2
prompt: |
  問題文
explanation: |
  解説（正解したとき・2 回採点したとき・確認して見たときに表示）
hints:                               # 3 つまで。1 つずつ開く
  - ヒント
```

### 形式ごとの項目

| 形式 | 項目 |
|---|---|
| `choice` 選択式 | `choices`：`text`、`correct: true`（2 つ以上なら複数選択）、`feedback`（その選択肢を選んで間違えたときの説明） |
| `fill` 穴埋め | `language`、`code`（空欄は `___1___` のように書く）、`blanks`：`answers`（正解の候補）、`width`（省略可）。`ignoreQuoteStyle`（既定 `true`：`'` と `"` を区別しない） |
| `order` 並び替え | `language`、`lines`（**正しい順番**で書く。画面では並べ替えて出す） |
| `code` コード記述・`fix` エラー修正・`practical` 実践課題 | `files`：`path`、`starter`（初期コード）、`solution`（模範解答）、`readonly`（変更できないファイル。`solution` を省略でき、`starter` と同じ内容になる）。`entry`（実行するファイル。省略すると `main.py`・`Main.java`・`index.html`）、`tests`、`wrongAnswers`、`checklist`（実践課題の自己チェック。採点しない） |

### テストケース（`tests`）

| 言語 | 書き方 |
|---|---|
| Python・Java | `expected`（期待する出力）、`stdin`（標準入力、省略可）、`hidden: true`（隠しテスト）、`strict: true`（行末の空白・最後の改行も比べる）、`contains: true`（`expected` の各行が、出力に順番どおりに含まれていればよい。でたらめな値を含む出力に使う。`strict` とは同時に使えない）、`name` |
| Python | 式の値を比べるテスト：`expr`（例 `add(2, 3)`）と `expected`（例 `5`）。ユーザーのコードを実行した後に評価する |
| CSS | `name`、`selector`、`viewport`（画面の幅、省略すると 1280）、`hidden` と、次のどれか 1 つ：`exists: true`・`count`・`text`・`style`（例 `color: navy`。計算済みの値で比べるので `red` と `#f00` は同じ）・`layout`（`row`・`column`・`centered-x`・`centered-y`）・`size`（例 `{ width: 300, height: 48 }`。padding と border を含む、画面に表示された全体の大きさ。許容誤差 2px） |

- 公開するテストが 1 つ以上必要です。出力をそのまま書くだけで通らないよう、入力を変えた隠しテストも用意しましょう。
- CSS の `style` は、ブラウザの初期スタイルと同じ値だと何もしなくても通ります（例：`h1` の `font-size: 32px`）。初期値と違う値を選びましょう。
- `wrongAnswers` には、よくある間違いを書きます（`note` と、書き換えるファイルの内容）。書かなかったファイルは初期コードのままです。
- `npm run test:content` で、すべての問題について **模範解答はすべてのテストに合格し、初期コードと誤答例は少なくとも 1 つのテストに落ちる** ことを、実際に実行して確かめます。`fix` 形式は、初期コードと模範解答が同じだとビルドが止まります。

## プロジェクト（`projects/<言語>/NN-<slug>.yaml`）

学んだことを組み合わせて 1 つの作品を作る教材です。手順ごとにテストがあり、学習者は「この手順を確かめる」で進み具合を確かめます。

```yaml
id: python.janken              # <言語>.<ファイル名の slug>。公開後は変えない
title: じゃんけんゲーム          # 40 文字以内
difficulty: 2                  # 1〜5
estimatedMinutes: 45
summary: 一覧に出す 1 文（80 文字以内）
overview: |                    # 制作目的と完成イメージ（Markdown）
  …
requires:                      # 必要な知識：同じ言語のレッスン（省略可）
  - python.l2.functions.return
stdin: |                       # Python だけ：式のテストの前にプログラムを実行するときの入力（省略可）
  グー
files:                         # 問題の files と同じ（path・starter・solution・readonly）
  - path: main.py
    starter: |
      …
    solution: |
      …
steps:                         # 制作手順（10 個まで）
  - id: judge                  # 英小文字・数字・ハイフン。公開後は変えない（進み具合の記録に使う）
    title: 勝ち負けを判定する
    body: |                    # 課題（Markdown）
      …
    hints:                     # 4 つまで
      - …
    tests:                     # 問題の tests と同じ書き方
      - expr: judge("グー", "チョキ")
        expected: "'勝ち'"
checklist:                     # 自分で確かめる項目（採点しない。8 つまで）
  - 間違った入力をいくつか試した
wrongAnswers:                  # 教材の検証用：その手順までのテストに落ちるはずのコード
  - note: あいこを判定していない
    step: judge
    files:
      main.py: |
        …
```

- 手順を確かめると、**その手順までのすべての手順のテスト**をまとめて実行します。最後の手順で全部に合格したら完成です（100 XP。完成する前に完成例を見たら 20 XP）。
- Python の式のテスト（`expr`）は、`stdin` を入力にしてプログラムを一度実行し、その後で評価します。プログラムの最後に決まる変数（`wins` など）も確かめられます。出力のテストは、テストごとの `stdin` で実行します。
- 初期コードは、そのまま実行してもエラーにならないようにします（例：最初の手順で作る関数を `pass` だけで用意しておく）。学習者が何も書かないうちに、どのテストが落ちているかを見られるようにするためです。
- CSS のプロジェクトの HTML は 1 つだけです（プレビューは HTML を 1 つ表示するため）。
- `npm run test:content` で、**完成例はすべての手順に合格し、初期コードは最初の手順に落ち、誤答例はその手順までのどこかで落ちる** ことを、実際に実行して確かめます。誤答例に書かなかったファイルは完成例のままです。

## 概念（`concepts.yaml`）

問題がどの学習内容を確かめるかを表します。概念ごとの正答率から「学習進捗」画面の正答率と苦手分野を出し、`lesson` のレッスンを読み直すよう勧めます。

```yaml
- id: python.print              # <言語>.<スラッグ>。公開後は変えない
  label: print() で表示          # 画面に出す名前
  description: print() で文字や計算結果を画面に表示する
  lesson: python.l1.intro.hello  # 苦手なときに勧めるレッスン（省略可）。同じ言語のレッスンにする
```

- 問題の `concepts` には 1〜3 個を書きます。どの問題からも使われない概念があってもかまいません（未挑戦と表示）。
- ないレッスン・別の言語のレッスンを指定するとビルドが止まります。

## 実績（`achievements.yaml`）

条件を満たすと自動で獲得し、一度獲得したら消えません。`icon` に使える名前は `src/shared/types.ts` の `ACHIEVEMENT_ICONS` です。

```yaml
- id: first-lesson
  title: はじめの一歩
  description: レッスンを 1 つ完了した
  icon: footprints
  condition: { type: lessons_completed, count: 1 }
```

| `type` | 項目 | 意味 |
|---|---|---|
| `lessons_completed` | `count`、`language`（省略可） | レッスンを完了した数 |
| `questions_solved` | `count`、`language`・`questionTypes`（省略可） | 正解した問題の数（`questionTypes` で形式を絞る） |
| `first_try` | `count` | 1 回目の採点で正解した問題の数（解答例を見てからの正解は数えない） |
| `streak` | `days` | 連続して学習した日数（これまでの最長記録で判定） |
| `study_minutes` | `minutes` | 累計の学習時間（分） |
| `level` | `level` | レベル（2〜99） |
| `review_mastered` | `count` | 復習で「習得済み」にした問題の数 |
| `mission_days` | `count` | デイリーミッションをすべて達成した日の数 |
| `unit_completed` | `unit` | その学習項目のレッスンと問題をすべて終えた（`course.yaml` にある ID） |
| `level_completed` | `language`、`level` | その言語のレベルにある、すべての学習項目のレッスンと問題を終えた（教材準備中の学習項目があるレベルは指定できない） |
| `languages` | `count` | レッスンを完了した言語の数 |
| `projects_completed` | `count`、`language`（省略可） | 完成させた教材のプロジェクトの数（教材にあるプロジェクトの数より多くはできない） |

## デイリーミッション（`missions.yaml`）

毎日、学習日の最初に 3 つを選んで固定します（同じ日は何度開いても同じ）。

```yaml
- id: review
  title: 復習の問題に {target} 問正解する   # {target} は目標の数に置き換わる（必須）
  metric: reviews_correct
  target: 2                                # goal は設定の「1 日の学習目標（分）」（study_minutes だけ）
  when: reviews_due                        # 出す条件（省略可）
  pick: priority                           # always・priority・random（省略すると random）
```

| 項目 | 値 |
|---|---|
| `metric` | `study_minutes`（学習時間・分）、`lessons_completed`、`new_questions_solved`（その日に初めて正解した問題）、`questions_correct`（その日に正解した問題。解き直しも数える）、`reviews_correct`（復習で正解）、`code_submissions`（コードの問題の採点） |
| `when` | `lessons_remaining`（未完了のレッスンがある）、`questions_remaining`（未正解の問題がある）、`reviews_due`（今日復習する問題がある）、`code_questions_remaining`（未正解のコードの問題がある） |
| `pick` | `always`：毎日出す。`priority`：`when` を満たせばほかより先に出す。`random`：残りの枠をユーザーと日付から決まる順番で選ぶ |

- 目標の数は、残りの数（未完了のレッスンの数など）が少ないときは自動で減らします。
- ミッションを 1 つ達成するごとに 15 XP。数値は `src/shared/gamification.ts` で調整します。

