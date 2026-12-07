---
id: python.l1.intro.errors
title: エラーと仲良くなる
theme: エラーメッセージを読んで、自分で直す
objectives:
  - トレースバックから、エラーが起きた行を見つけられる
  - SyntaxError と NameError の違いがわかる
  - エラーを読んで、自分でプログラムを直せる
estimatedMinutes: 15
---

## 基礎解説

プログラムを書いていると、必ず[[エラー]]に出会います。エラーは「失敗」ではなく、**どこを直せばよいかを教えてくれるヒント** です。プロのプログラマーも毎日エラーを読みながら仕事をしています。

Python のエラー表示を[[トレースバック]]といいます。慣れないうちは英語に驚くかもしれませんが、読む場所は 2 つだけです。

1. **`line ○`**：エラーが起きた行の番号
2. **最後の行**：エラーの種類と、その内容

初心者がよく出会うエラーは次の 2 つです。

| エラーの種類 | 意味 | よくある原因 |
|---|---|---|
| `SyntaxError` | [[構文]]（書き方の決まり）が間違っている | `"` や `)` の閉じ忘れ、全角の記号 |
| `NameError` | その名前が見つからない | スペルミス（`pritn` など） |

## コード例

`"` を閉じ忘れたプログラムです。

```python mistake1.py
print("こんにちは)
```

```output
  File "mistake1.py", line 1
    print("こんにちは)
          ^
SyntaxError: unterminated string literal (detected at line 1)
```

`print` のスペルを間違えたプログラムです。

```python mistake2.py
print("1 行目")
pritn("2 行目")
```

```output
1 行目
Traceback (most recent call last):
  File "mistake2.py", line 2, in <module>
    pritn("2 行目")
    ^^^^^
NameError: name 'pritn' is not defined. Did you mean: 'print'?
```

## コードの解説

**1 つ目のエラー**

- `line 1` から、1 行目に問題があるとわかります。
- `^` の記号は、問題が始まった位置を指しています。
- `unterminated string literal` は「文字列が終わっていない」という意味です。`"` を閉じ忘れていることがわかります。
- `SyntaxError` は、実行を始める前に見つかるエラーです。そのため、1 行も実行されていません。

**2 つ目のエラー**

- 1 行目は正しいので、`1 行目` が表示されてから止まっています。Python の[[インタプリタ]]は上から順に実行し、エラーが起きた所で止まります。
- `name 'pritn' is not defined` は「`pritn` という名前は定義されていません」という意味です。
- 最後の `Did you mean: 'print'?` は「`print` のことですか？」という Python からの提案です。

> よくある落とし穴：日本語入力のまま `（` `）` `”` を打つと、見た目は似ていても全角の記号になり、`SyntaxError` になります。記号は必ず半角で入力しましょう。

## まとめ

- エラーはどこを直せばよいかを教えてくれるヒント
- 見る場所は「行番号」と「最後の行」の 2 つ
- `SyntaxError` は書き方の間違い、`NameError` は名前の間違い
- 記号は半角で入力する
