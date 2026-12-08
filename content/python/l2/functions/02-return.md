---
id: python.l2.functions.return
title: 結果を返す（return）
theme: return で、関数の結果を呼び出した側に返す
objectives:
  - return で関数の結果を返せる
  - 戻り値を変数に入れたり、計算に使ったりできる
  - print() で表示することと、return で返すことの違いを説明できる
estimatedMinutes: 15
---

## 基礎解説

`input()` が入力された文字列を返すように、関数は計算した結果を、呼び出した側に返すことができます。返す値を[[戻り値]]といい、`return` で返します。

```python
def 関数名(引数):
    処理
    return 返す値
```

戻り値のある関数を呼び出すと、その部分が戻り値に置き換わります。`x = add(2, 3)` なら、`add(2, 3)` が `5` に置き換わって `x = 5` になります。戻り値は変数に入れたり、計算や `if` の条件に使ったりできます。

### print() と return の違い

`print()` は画面に表示するだけで、値は呼び出した側に戻りません。`return` は値を返すだけで、画面には何も表示しません。結果をほかの計算に使いたいときは `return` を使います。

`return` のない関数を呼び出すと、`None`（「何もない」ことを表す特別な値）が返ります。

また、`return` が実行されると、関数はその場で終わります。`return` の後ろに書いた行は実行されません。

## コード例

```python tax.py
def add_tax(price):
    return price * 110 // 100  # 税込みの金額を返す

def is_adult(age):
    return age >= 18           # 比較の結果（True か False）を返す

def show_tax(price):
    print(price * 110 // 100)  # 表示するだけで、何も返さない

total = add_tax(300) + add_tax(500)
print("合計:", total)
if is_adult(20):
    print("大人です")
result = show_tax(300)
print("show_tax の戻り値:", result)
```

```output
合計: 880
大人です
330
show_tax の戻り値: None
```

## コードの解説

- **10 行目**：`add_tax(300)` は `330`、`add_tax(500)` は `550` に置き換わり、`330 + 550 = 880` が `total` に入ります。戻り値があるので、計算に使えます。
- **12 行目**：`is_adult(20)` は `True` を返すので、`if` の条件として使えます。
- **14 行目**：`show_tax(300)` を呼び出すと、関数の中の `print()` で `330` が表示されます。
- **15 行目**：`show_tax` には `return` がないので、戻り値は `None` です。表示した `330` は、変数 `result` には入りません。

## まとめ

- `return 値` で、関数の結果を呼び出した側に返す
- 戻り値のある関数の呼び出しは、その戻り値に置き換わる
- `print()` は表示するだけ。値を使いたいときは `return` で返す
- `return` がない関数は `None` を返す
