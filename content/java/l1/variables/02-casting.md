---
id: java.l1.variables.casting
title: 型の変換
theme: int と double の計算、キャスト、文字列と数の変換
objectives:
  - int と double を混ぜた計算の結果の型がわかる
  - キャストで double を int に変換できる
  - Integer.parseInt() で文字列を整数に変換できる
estimatedMinutes: 15
---

## 基礎解説

### int と double を混ぜた計算

`int` と `double` を混ぜて計算すると、結果は `double` になります。`int` の値が、自動で `double` に変換されるからです。小さい入れ物（`int`）から大きい入れ物（`double`）への変換は、情報が失われないので自動で行われます。

### キャスト

反対に、`double` を `int` の変数に入れようとすると、小数点以下が失われるので、コンパイルエラーになります。それでも変換したいときは、値の前に `(int)` と書きます。これを **キャスト** といいます。キャストすると、小数点以下は **切り捨て** られます（四捨五入ではありません）。

```java
int n = (int) 3.9;   // n は 3
```

キャストは、整数どうしの割り算で小数の結果がほしいときにも使います。`(double) total / 3` と書くと、`total` が先に `double` に変換されてから割り算されます。

### 文字列と数の変換

| したいこと | 書き方 | 例 |
|---|---|---|
| 文字列 → 整数 | `Integer.parseInt(文字列)` | `Integer.parseInt("42")` → `42` |
| 文字列 → 小数 | `Double.parseDouble(文字列)` | `Double.parseDouble("2.5")` → `2.5` |
| 数 → 文字列 | `"" + 数` や `String.valueOf(数)` | `String.valueOf(42)` → `"42"` |

`Integer.parseInt("abc")` のように、数として読めない文字列を変換しようとすると、実行時に `NumberFormatException` というエラーになります。

## コード例

```java Main.java
void main() {
    int total = 250;
    int people = 3;
    double price = 1.5;
    IO.println(total * price);            // int × double は double
    IO.println(total / people);           // int ÷ int は切り捨て
    IO.println((double) total / people);  // 先に double にしてから割る
    int rounded = (int) 3.9;              // キャストは切り捨て
    IO.println(rounded);
    int year = Integer.parseInt("2026");  // 文字列を整数に変換
    IO.println(year + 1);
    String text = "" + year;              // 整数を文字列に変換
    IO.println(text + 1);
}
```

```output
375.0
83
83.33333333333333
3
2027
20261
```

## コードの解説

- **5 行目**：`total`（int）×`price`（double）なので、結果は `double` の `375.0` です。
- **6 行目**：整数どうしの割り算なので、`83.33…` の小数点以下が切り捨てられて `83` になります。
- **7 行目**：`(double) total` で `250.0` に変換してから割るので、小数の結果になります。`(double) (total / people)` と書くと、先に整数の割り算 `83` が計算されてから変換されるので `83.0` になってしまいます。
- **8 行目**：`(int) 3.9` は切り捨てで `3` になります。
- **10〜11 行目**：`"2026"` を整数の `2026` に変換したので、`+ 1` で足し算になります。
- **12〜13 行目**：`text` は文字列の `"2026"` なので、`+ 1` は文字列の連結になり `20261` になります。

### キャストを忘れたとき

```java Main.java
void main() {
    int price = 3.5;
}
```

```output
Main.java:2: エラー: 不適合な型: 精度が失われる可能性があるdoubleからintへの変換
    int price = 3.5;
                ^
```

## まとめ

- `int` と `double` を混ぜて計算すると、結果は `double`
- `double` を `int` にするにはキャスト `(int)` が必要。小数点以下は切り捨て
- 小数の割り算の結果がほしいときは `(double) a / b`
- 文字列を整数にするには `Integer.parseInt()`
