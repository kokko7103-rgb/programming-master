---
id: java.l1.variables.input
title: 入力を受け取る
theme: IO.readln() で入力を受け取り、計算に使う
objectives:
  - IO.readln() でキーボードからの入力を受け取れる
  - 入力を Integer.parseInt() で整数に変換して計算できる
  - String.format() で小数の桁数をそろえて表示できる
estimatedMinutes: 15
---

## 基礎解説

`IO.readln()` を使うと、入力された 1 行を文字列（`String`）として受け取れます。入力によって結果が変わるプログラムを作れるようになります。

```java
String name = IO.readln();
```

数を入力しても、`IO.readln()` の結果は文字列です。計算に使うときは、前のレッスンで学んだ `Integer.parseInt()` や `Double.parseDouble()` で変換します。

```java
int age = Integer.parseInt(IO.readln());
```

### 小数の桁数をそろえる

`double` の計算結果は `83.33333333333333` のように桁がたくさん表示されます。`String.format("%.1f", 値)` と書くと、小数点以下 1 桁（2 桁目を四捨五入）の文字列を作れます。`%.2f` なら 2 桁です。

> このアプリでは、入力はエディタの下の「標準入力」の欄に、実行する前に書いておきます。`IO.readln()` を 2 回使うときは、2 行に分けて書きます。

> `IO.readln()` は Java 25 から使える書き方です。それより前の Java では、`Scanner` というクラスを使って入力を受け取ります。

## コード例

```java Main.java
void main() {
    String name = IO.readln();                    // 1 行目（文字列のまま）
    int math = Integer.parseInt(IO.readln());     // 2 行目を整数に変換
    int english = Integer.parseInt(IO.readln());  // 3 行目を整数に変換
    int total = math + english;
    double average = total / 2.0;
    IO.println(name + "さんの合計: " + total + " 点");
    IO.println("平均: " + String.format("%.1f", average) + " 点");
}
```

```text 入力
さくら
78
85
```

```output
さくらさんの合計: 163 点
平均: 81.5 点
```

## コードの解説

- **2 行目**：入力の 1 行目 `さくら` が、文字列として `name` に入ります。
- **3〜4 行目**：入力の 2・3 行目を `Integer.parseInt()` で整数に変換しています。変換しないと、`math + english` が文字列の連結（`"7885"`）になってしまいます。
- **6 行目**：`2.0` で割ると、結果は `double` になります。`2` で割ると、整数の割り算で `81` になってしまいます。
- **8 行目**：`String.format("%.1f", average)` で、小数点以下 1 桁の文字列 `"81.5"` を作っています。

入力を `ゆうと`・`90`・`67` にすると、`ゆうとさんの合計: 157 点`、`平均: 78.5 点` と表示されます。

## まとめ

- `IO.readln()` は入力された 1 行を `String` で返す
- 数として使うときは `Integer.parseInt(IO.readln())` のように変換する
- `String.format("%.1f", 値)` で小数点以下の桁数をそろえられる
