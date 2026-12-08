---
id: java.l2.arrays.array-loops
title: 配列と繰り返し
theme: 繰り返しで配列の全要素を処理する
objectives:
  - for 文と length で、配列のすべての要素を処理できる
  - 拡張 for 文で、要素を順番に取り出せる
  - 配列の合計・平均・最大を求められる
estimatedMinutes: 20
---

## 基礎解説

配列は、繰り返しと組み合わせると力を発揮します。

### for 文で添字を動かす

添字を `0` から `length - 1` まで動かせば、すべての要素を順番に処理できます。

```java
for (int i = 0; i < scores.length; i++) {
    IO.println(scores[i]);
}
```

条件を `i < scores.length` にするのがポイントです。`i <= scores.length` と書くと、最後に範囲外の添字を使ってエラーになります。

### 拡張 for 文

添字が必要なく、要素を順番に取り出したいだけなら、**拡張 for 文** が便利です。

```java
for (int s : scores) {
    IO.println(s);
}
```

「`scores` の要素を 1 つずつ `s` に入れて繰り返す」という意味です。Python の `for s in scores:` と同じ考え方です。

### Arrays の便利な機能

| 書き方 | 働き |
|---|---|
| `Arrays.toString(配列)` | `[72, 85, 90]` のような、中身がわかる文字列にする |
| `Arrays.sort(配列)` | 小さい順に並べ替える（配列そのものが変わる） |

`IO.println(scores)` のように配列をそのまま表示すると、`[I@7344699f` のような、中身とは関係のない文字が表示されます。中身を確かめたいときは `Arrays.toString()` を使いましょう。

## コード例

```java Main.java
void main() {
    int[] scores = {72, 85, 90, 64, 88};
    int total = 0;
    int max = scores[0];      // 最初の要素を「今までの最大」にする
    for (int i = 0; i < scores.length; i++) {
        total += scores[i];
        if (scores[i] > max) {
            max = scores[i];  // もっと大きければ入れ替える
        }
    }
    IO.println("合計: " + total);
    IO.println("平均: " + (double) total / scores.length);
    IO.println("最高: " + max);
    int over80 = 0;
    for (int s : scores) {    // 拡張 for 文
        if (s >= 80) {
            over80++;
        }
    }
    IO.println("80 点以上: " + over80 + " 人");
    Arrays.sort(scores);
    IO.println(Arrays.toString(scores));
}
```

```output
合計: 399
平均: 79.8
最高: 90
80 点以上: 3 人
[64, 72, 85, 88, 90]
```

## コードの解説

- **4 行目**：最大を求めるときは、最初の要素を「今までの最大」として始めます。`0` から始めると、全部の要素がマイナスのときに正しく求められません。
- **5〜10 行目**：添字 `i` を `0` から `4` まで動かし、合計を足しながら、より大きい要素があれば `max` を入れ替えます。
- **12 行目**：`(double)` でキャストしてから割るので、平均は小数の `79.8` になります。
- **15〜19 行目**：拡張 for 文で、要素を 1 つずつ `s` に取り出して数えています。添字を使わないので、範囲外のエラーが起きる心配がありません。
- **20〜21 行目**：`Arrays.sort()` で小さい順に並べ替え、`Arrays.toString()` で中身を表示しています。

## まとめ

- `for (int i = 0; i < 配列.length; i++)` で全要素を処理する
- 添字がいらなければ、拡張 for 文 `for (型 変数 : 配列)` が便利
- 最大は、最初の要素から始めて、大きい要素が来たら入れ替える
- 中身の表示は `Arrays.toString()`、並べ替えは `Arrays.sort()`
