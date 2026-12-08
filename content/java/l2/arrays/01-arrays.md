---
id: java.l2.arrays.arrays
title: 配列でまとめて扱う
theme: 配列を作り、番号で要素を読み書きする
objectives:
  - 配列を作り、番号（添字）で要素を取り出せる
  - length で配列の長さを調べられる
  - 範囲外の番号を使うとエラーになることを説明できる
estimatedMinutes: 15
---

## 基礎解説

テストの点数が 30 人分あるとき、変数を 30 個作るのは大変です。同じ型の値をまとめて 1 つの名前で扱えるのが[[配列]]です。

### 配列の作り方

```java
int[] scores = {72, 85, 90};     // 最初から値を決めて作る
String[] names = new String[5];  // 5 個分の入れ物を作る（中身はあとで入れる）
```

- 型の後ろに `[]` を付けると、「その型の配列」という意味になります
- `{ }` に値を `,` で区切って書くと、その値が入った配列ができます
- `new 型[個数]` で、決まった個数の配列ができます。最初は `int` なら `0`、`String` なら `null`（何も入っていない）が入っています

配列の 1 つ 1 つの値を **要素** といいます。

### 添字

要素は、`scores[0]` のように番号を付けて取り出します。この番号を **添字**（インデックス）といい、**0 から始まります**。3 個の要素がある配列の添字は `0`・`1`・`2` で、最後の要素は `[2]` です。

`scores[1] = 100;` のように書くと、その要素を書き換えられます。

### 長さ

配列の要素の数は `配列名.length` で調べられます。一度作った配列の長さは変えられません。

存在しない添字（たとえば長さ 3 の配列の `[3]`）を使うと、実行時に `ArrayIndexOutOfBoundsException` というエラーになります。

## コード例

```java Main.java
void main() {
    int[] scores = {72, 85, 90};
    IO.println(scores[0]);           // 最初の要素（添字は 0 から）
    IO.println(scores[2]);           // 3 番目の要素
    IO.println("人数: " + scores.length);
    scores[1] = 100;                 // 2 番目の要素を書き換える
    IO.println(scores[0] + scores[1] + scores[2]);
    String[] names = new String[3];  // 3 個分の入れ物
    names[0] = "さくら";
    names[1] = "ゆうと";
    IO.println(names[0] + "・" + names[1] + "・" + names[2]);
    IO.println(scores[3]);           // 添字の範囲外
}
```

```output
72
90
人数: 3
262
さくら・ゆうと・null
Exception in thread "main" java.lang.ArrayIndexOutOfBoundsException: Index 3 out of bounds for length 3
	at Main.main(Main.java:12)
```

## コードの解説

- **3〜4 行目**：添字は 0 から始まるので、`scores[0]` は 1 番目の `72`、`scores[2]` は 3 番目の `90` です。
- **6 行目**：2 番目の要素（添字 `1`）を `100` に書き換えています。
- **7 行目**：`72 + 100 + 90 = 262` です。
- **8〜11 行目**：`names[2]` には何も入れていないので、最初に入っていた `null` が表示されます。
- **12 行目**：長さ 3 の配列の添字は `0〜2` なので、`[3]` は範囲外です。エラーメッセージの `Index 3 out of bounds for length 3` は「長さ 3 の配列で、添字 3 は範囲外」という意味です。`Main.java:12` から、12 行目で起きたことがわかります。

## まとめ

- `型[] 名前 = {値, 値, …};` や `new 型[個数]` で配列を作る
- 要素は `名前[添字]` で読み書きする。添字は 0 から始まる
- 長さは `名前.length`。最後の要素の添字は `length - 1`
- 範囲外の添字を使うと `ArrayIndexOutOfBoundsException` になる
