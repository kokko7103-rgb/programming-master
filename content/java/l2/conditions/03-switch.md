---
id: java.l2.conditions.switch
title: 値で分ける（switch）
theme: switch で、1 つの値に応じて処理を分ける
objectives:
  - switch で、値ごとに処理を分けられる
  - case に複数の値を書いたり、default を使ったりできる
  - switch の結果を変数に代入できる
estimatedMinutes: 15
---

## 基礎解説

「1 なら月曜、2 なら火曜、…」のように、1 つの値がどれと等しいかで処理を分けるときは、`if` を並べるより `switch` を使うとすっきり書けます。

```java
switch (値) {
    case 候補1 -> 処理1;
    case 候補2, 候補3 -> 処理2;
    default -> どれにも当てはまらないときの処理;
}
```

- `( )` の中の値と等しい `case` の処理が実行されます
- `case` には、`,` で区切って複数の候補を書けます
- `default` は、どの `case` にも当てはまらないときに実行されます
- 候補には、整数・文字列などを書けます（文字列も `equals()` と同じように比べてくれます）
- 処理を 2 行以上書くときは、`->` の後ろを `{ }` で囲みます

### switch の結果を代入する

`switch` は、結果の値を変数に代入する形でも書けます。このときは、最後の `}` の後ろに `;` が必要です。また、どの値が来ても結果が決まるように、ふつうは `default` を書きます。

```java
String name = switch (n) {
    case 1 -> "月";
    default -> "？";
};
```

> 古い Java の解説では、`case 1:` のように `:` と `break` を使う書き方も見かけます。`->` を使う書き方のほうが、`break` の書き忘れによる間違いが起きないので、このコースではこちらを使います。

## コード例

```java Main.java
void main() {
    int month = Integer.parseInt(IO.readln());
    String season = switch (month) {
        case 3, 4, 5 -> "春";
        case 6, 7, 8 -> "夏";
        case 9, 10, 11 -> "秋";
        case 12, 1, 2 -> "冬";
        default -> "（1〜12 を入力してください）";
    };
    IO.println(month + " 月は" + season);
    String command = IO.readln();
    switch (command) {
        case "start" -> IO.println("ゲームを始めます");
        case "stop" -> {
            IO.println("ゲームを止めます");
            IO.println("おつかれさまでした");
        }
        default -> IO.println("知らない命令です: " + command);
    }
}
```

```text 入力
8
stop
```

```output
8 月は夏
ゲームを止めます
おつかれさまでした
```

## コードの解説

- **3〜9 行目**：`month` が `8` なので、`case 6, 7, 8` の `"夏"` が `season` に代入されます。結果を代入する形なので、9 行目の `}` の後ろに `;` があります。
- **8 行目**：`default` があるので、13 のような値が来ても `season` の値が決まります。
- **12〜19 行目**：文字列で分けています。`command` が `"stop"` なので、14〜17 行目のブロックが実行されます。
- **14 行目**：2 行以上の処理は、`->` の後ろを `{ }` で囲みます。

## まとめ

- `switch (値)` で、値と等しい `case` の処理を実行する
- `case` には `,` で複数の候補を書ける。`default` はどれにも当てはまらないとき
- `String 変数 = switch (値) { … };` の形で、結果を代入できる
- 範囲（〜以上など）で分けるときは `if` を使う
