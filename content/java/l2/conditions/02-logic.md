---
id: java.l2.conditions.logic
title: 条件の組み合わせと文字列の比較
theme: '&& ・ || ・ ! と、文字列を比べる equals()'
objectives:
  - '&& と || で条件を組み合わせられる'
  - '! で条件を反対にできる'
  - 文字列を equals() で比べられる
estimatedMinutes: 15
---

## 基礎解説

### 論理演算子

複数の条件を組み合わせるときは[[論理演算子]]を使います。

| 演算子 | 意味 | true になるとき |
|---|---|---|
| `&&` | かつ | 両方の条件が `true` のとき |
| `\|\|` | または | どちらか一方でも `true` のとき |
| `!` | 〜ではない | 条件が `false` のとき（反対にする） |

「6 歳以上 12 歳以下」は `age >= 6 && age <= 12` と書きます。Python のように `6 <= age <= 12` とまとめて書くことはできません。

### 文字列の比較は equals()

文字列（`String`）が同じかどうかを比べるときは、`==` ではなく `equals()` を使います。

```java
if (answer.equals("はい")) {
```

`==` は「同じ文字が並んでいるか」ではなく「同じ入れ物（オブジェクト）か」を比べるため、入力された文字列などでは、同じ文字でも `false` になることがあります。数（`int` や `double`）の比較には `==` を使い、文字列の比較には `equals()` を使う、と覚えておきましょう。

## コード例

```java Main.java
void main() {
    int age = Integer.parseInt(IO.readln());
    String day = IO.readln();
    int price;
    if (age <= 5 || age >= 65) {
        price = 0;     // 5 歳以下か 65 歳以上
    } else if (age >= 6 && age <= 12) {
        price = 300;   // 6〜12 歳
    } else {
        price = 800;
    }
    boolean isWeekend = day.equals("土") || day.equals("日");
    if (isWeekend) {
        price += 100;  // 土日は 100 円高い
    }
    IO.println(age + " 歳・" + day + "曜日：" + price + " 円");
    if (!isWeekend) {
        IO.println("平日割引の日です");
    }
}
```

```text 入力
8
水
```

```output
8 歳・水曜日：300 円
平日割引の日です
```

## コードの解説

- **5 行目**：`age <= 5 || age >= 65` は、どちらか一方が `true` なら `true` です。`8` はどちらにも当てはまらないので `false` です。
- **7 行目**：`age >= 6 && age <= 12` は、両方が `true` のときだけ `true` です。`8` は当てはまるので、`price` は `300` になります。
- **12 行目**：`day.equals("土")` は、`day` の文字列が `"土"` と同じなら `true` を返します。比べた結果を `boolean` の変数に入れています。
- **17 行目**：`!isWeekend` は「週末ではない」という意味です。`isWeekend` が `false` なので、`!isWeekend` は `true` になります。

## まとめ

- `&&` は両方、`||` はどちらか一方が `true` のときに `true`
- `!` は `true` と `false` を反対にする
- 範囲は `age >= 6 && age <= 12` のように 2 つの比較を組み合わせて書く
- 文字列は `==` ではなく `equals()` で比べる
