---
id: java.l2.methods.return
title: 結果を返すメソッド
theme: 戻り値の型と return で、計算結果を返す
objectives:
  - 戻り値の型を決めて、return で結果を返せる
  - 戻り値を変数に入れたり、計算や条件に使ったりできる
  - 表示するメソッドと、結果を返すメソッドを使い分けられる
estimatedMinutes: 15
---

## 基礎解説

メソッドが計算した結果を、呼び出した側に返すこともできます。返す値を[[戻り値]]といいます。

```java
int add(int a, int b) {
    return a + b;
}
```

- メソッド名の前の `int` は、**戻り値の型** です。`void` の代わりに、返す値の型を書きます
- `return 値;` で結果を返します。`return` が実行されると、メソッドはそこで終わります
- 戻り値の型が `void` でないメソッドは、必ず `return` で値を返さなければなりません（返さないとコンパイルエラーになります）

戻り値のあるメソッドの呼び出しは、その戻り値に置き換わります。`int x = add(2, 3);` は `int x = 5;` と同じです。戻り値は、変数に入れたり、計算や `if` の条件に使ったりできます。

### 表示するか、返すか

結果を画面に表示するだけのメソッド（`void`）は、その結果をほかの計算に使えません。結果を使いたいときは、表示せずに `return` で返し、表示は呼び出した側で行います。

## コード例

```java Main.java
int withTax(int price) {
    return price * 110 / 100;  // 税込みの金額を返す
}

boolean isEven(int n) {
    return n % 2 == 0;         // true か false を返す
}

String grade(int score) {
    if (score >= 80) {
        return "A";            // ここで終わる
    }
    if (score >= 60) {
        return "B";
    }
    return "C";
}

void main() {
    int total = withTax(300) + withTax(500);
    IO.println("合計: " + total + " 円");
    if (isEven(total)) {
        IO.println(total + " は偶数");
    }
    IO.println("72 点は " + grade(72));
    IO.println("45 点は " + grade(45));
}
```

```output
合計: 880 円
880 は偶数
72 点は B
45 点は C
```

## コードの解説

- **1〜3 行目**：戻り値の型が `int` なので、`return` で整数を返します。
- **5〜7 行目**：`n % 2 == 0` の結果（`true` か `false`）を返すので、戻り値の型は `boolean` です。
- **9〜17 行目**：`return` が実行されるとメソッドはそこで終わるので、80 点以上なら 11 行目で `"A"` を返して終わります。最後の `return "C";` は、どの `if` にも当てはまらなかったときだけ実行されます。
- **20 行目**：`withTax(300)` は `330`、`withTax(500)` は `550` に置き換わり、合計 `880` になります。
- **22 行目**：`boolean` を返すメソッドは、そのまま `if` の条件に使えます。

## まとめ

- メソッド名の前に戻り値の型を書き、`return 値;` で結果を返す
- 戻り値のあるメソッドの呼び出しは、その戻り値に置き換わる
- `return` が実行されると、メソッドはそこで終わる
- 結果を使いたいときは、表示せずに返す
