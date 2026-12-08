---
id: java.l2.loops.while
title: 条件が続く間くり返す（while）
theme: while と break・continue で、回数が決まっていない繰り返しを書く
objectives:
  - while 文で、条件が true の間だけ処理を繰り返せる
  - 無限ループにならないように、条件が変わるコードを書ける
  - break と continue の違いを説明できる
estimatedMinutes: 15
---

## 基礎解説

何回繰り返すか前もってわからないときは `while` 文を使います。

```java
while (条件) {
    繰り返す処理
}
```

`while` は、ブロックを実行する前に毎回条件を調べ、`true` の間だけ繰り返します。ブロックの中で条件に使う変数を変えないと、繰り返しが終わらない[[無限ループ]]になるので注意しましょう。

> このアプリでは、実行が 5 秒を超えると自動で止めます。止まったら、条件に使う変数が変わっているかを確かめましょう。

### break と continue

| 文 | 働き |
|---|---|
| `break;` | その場で繰り返しを終える |
| `continue;` | その回の残りの処理を飛ばして、次の回に進む |

`while (true)` と書くと条件がいつも `true` になるので、`break` と組み合わせて「特定の値が入力されたら終わる」処理を書けます。

`break` と `continue` は `for` 文の中でも使えます。

## コード例

```java Main.java
void main() {
    int money = 1000;
    int months = 0;
    while (money < 5000) {  // 5000 円未満の間くり返す
        money *= 2;         // 毎月 2 倍（条件が終わりに近づく）
        months++;
    }
    IO.println(months + " か月で " + money + " 円");
    int total = 0;
    while (true) {
        int n = Integer.parseInt(IO.readln());
        if (n == 0) {
            break;          // 0 で繰り返しを終える
        }
        if (n < 0) {
            continue;       // マイナスは足さずに次へ
        }
        total += n;
    }
    IO.println("合計: " + total);
}
```

```text 入力
30
-5
50
0
```

```output
3 か月で 8000 円
合計: 80
```

## コードの解説

- **4〜7 行目**：`money` は `1000 → 2000 → 4000 → 8000` と変わり、`8000 < 5000` が `false` になったところで終わります。
- **10 行目**：`while (true)` は、そのままでは終わらない繰り返しです。12〜14 行目の `break` で終わらせます。
- **15〜17 行目**：`-5` が入力されたときは `continue` で 18 行目を飛ばし、次の入力に進みます。
- **合計**：`30 + 50 = 80` です（`-5` と `0` は足されません）。

## まとめ

- `while (条件) { … }` は、条件が `true` の間ブロックを繰り返す
- 条件に使う変数をブロックの中で変えないと、無限ループになる
- `break` は繰り返しを終え、`continue` はその回の残りを飛ばす
- 回数が決まっていれば `for`、決まっていなければ `while`
