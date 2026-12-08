---
id: java.l1.syntax.class-main
title: クラスと main メソッド
theme: 従来の Java のプログラムの形を読めるようになる
objectives:
  - class と main メソッドを使う、従来のプログラムの形を読める
  - System.out.println と IO.println が同じ働きをすることがわかる
  - このコースで使う短い書き方との関係を説明できる
estimatedMinutes: 15
---

## 基礎解説

ここまでは、`void main() { … }` という短い書き方でプログラムを書いてきました。これは Java 25 から使えるようになった書き方です。それより前の Java では、どんなに小さなプログラムでも、次の形で書く必要がありました。本や Web の解説では、今でもこの形をよく見かけます。

```java
public class Main {
    public static void main(String[] args) {
        System.out.println("こんにちは");
    }
}
```

1 行ずつ見ていきましょう。

| 部分 | 意味 |
|---|---|
| `public class Main { … }` | `Main` という名前の[[クラス]]を作る。Java のプログラムは、すべてクラスの中に書く |
| `public static void main(String[] args) { … }` | プログラムの入り口になる `main` [[メソッド]]。Java はここから実行を始める |
| `System.out.println(…);` | 画面に表示して改行する。`IO.println` と同じ働き |

`public`・`static`・`String[] args` の意味は、クラスやメソッドを学ぶレベル 2・3 で詳しく説明します。今は「入り口のお決まりの書き方」と覚えておけば十分です。

### 短い書き方との関係

`void main() { … }` だけを書いたとき、Java は裏で自動的にクラスを用意して、その中に `main` を入れてくれます。つまり、2 つの書き方は同じことをしています。短い書き方では、お決まりの部分を省略できるので、学ぶことに集中できます。

このコースでも、引き続き短い書き方を使います。ただし、`System.out.println` を使う従来の形も読めるようにしておきましょう。

> 従来の書き方では、クラスの名前とファイルの名前をそろえる決まりがあります。`public class Main` なら、ファイル名は `Main.java` です。

## コード例

```java Main.java
public class Main {
    public static void main(String[] args) {
        System.out.println("従来の書き方です");
        System.out.println(3 * 4);
        System.out.print("改行しない");      // print は改行しない
        System.out.println("表示");
    }
}
```

```output
従来の書き方です
12
改行しない表示
```

## コードの解説

- **1 行目**：`Main` という名前のクラスを作っています。最後の 8 行目の `}` までがクラスの中身です。
- **2 行目**：`main` メソッドの始まりです。7 行目の `}` までが `main` の中身で、ここに書いた文が上から順に実行されます。
- **3〜4 行目**：`System.out.println` で表示して改行します。`IO.println` と同じように使えます。
- **5 行目**：`System.out.print` は改行しないので、次の `println` の内容が同じ行に続きます。
- **字下げ**：クラスの中は 4 つ、`main` の中はさらに 4 つ（合計 8 つ）の空白で字下げします。`{ }` の中に入るたびに 1 段下げると、どこまでが何の中身なのかが見やすくなります。

## まとめ

- 従来の Java では、`public class Main` の中に `public static void main(String[] args)` を書く
- `System.out.println` は `IO.println` と同じく、表示して改行する
- `void main()` だけの短い書き方では、クラスが自動で用意される
- `{ }` の中に入るたびに、1 段字下げする
