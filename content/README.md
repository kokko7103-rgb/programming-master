# 教材の書き方

教材は `npm run content` で検証され、問題があるとビルドが止まります。

## フォルダの構成

```
content/
├─ glossary.yaml                 用語集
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
| 実行結果 | ` ```output ` |
| 注意・補足 | `> ` で始める引用 |
| リンク | `https://` のみ |

使えないもの：生の HTML（コードはコードブロックに書く）、画像（まだ対応していません）。

## コード例の注意

- 行末のコメントは、**全角文字を 2 桁として** 位置をそろえます（アプリのコード用フォントは全角が半角のちょうど 2 倍の幅）。そろっていないと単体テストが失敗します。
- 実行結果は、実際に実行して確かめたものを書きます。エラーメッセージは本物の出力を使います（javac の日本語メッセージは `-J-Duser.language=ja -J-Dstderr.encoding=UTF-8` で取得）。
- 専門用語は初めて出てきたときに説明します。

## 問題ファイル

問題は `q<2 桁の番号>-<slug>.yaml` に 1 問ずつ書きます。`prompt`・`explanation`・`hints` は Markdown で書けます（レッスンと同じ決まり）。

```yaml
id: python.l1.intro.q-print-quote   # <ユニットの ID>.q-<slug>。公開後は変えない
title: 文字を表示する書き方            # 40 文字以内
type: choice                         # choice・fill・order・code・fix・practical
lesson: python.l1.intro.hello        # 関連するレッスン（省略可）。レッスン画面に表示される
difficulty: 1                        # 1〜3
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
| `code` コード記述・`fix` エラー修正・`practical` 実践課題 | `files`：`path`、`starter`（初期コード）、`solution`（模範解答）、`readonly`（変更できないファイル）。`entry`（実行するファイル。省略すると `main.py`・`Main.java`・`index.html`）、`tests`、`wrongAnswers`、`checklist`（実践課題の自己チェック。採点しない） |

### テストケース（`tests`）

| 言語 | 書き方 |
|---|---|
| Python・Java | `expected`（期待する出力）、`stdin`（標準入力、省略可）、`hidden: true`（隠しテスト）、`strict: true`（行末の空白・最後の改行も比べる）、`name` |
| Python | 式の値を比べるテスト：`expr`（例 `add(2, 3)`）と `expected`（例 `5`）。ユーザーのコードを実行した後に評価する |
| CSS | `name`、`selector`、`viewport`（画面の幅、省略すると 1280）と、次のどれか 1 つ：`exists: true`・`count`・`text`・`style`（例 `color: navy`）・`layout`（`row`・`column`・`centered-x`・`centered-y`） |

- 公開するテストが 1 つ以上必要です。出力をそのまま書くだけで通らないよう、入力を変えた隠しテストも用意しましょう。
- `wrongAnswers` には、よくある間違いを書きます（`note` と、書き換えるファイルの内容）。書かなかったファイルは初期コードのままです。
- `npm run test:content` で、すべての問題について **模範解答はすべてのテストに合格し、初期コードと誤答例は少なくとも 1 つのテストに落ちる** ことを、実際に実行して確かめます。`fix` 形式は、初期コードと模範解答が同じだとビルドが止まります。
