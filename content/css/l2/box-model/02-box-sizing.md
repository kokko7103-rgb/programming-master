---
id: css.l2.box-model.box-sizing
title: box-sizing で大きさを決めやすくする
theme: border-box と、枠線の部分的な指定・角の丸め
objectives:
  - 'box-sizing: border-box で、width に padding と border を含められる'
  - ページ全体に box-sizing を指定する書き方がわかる
  - border-bottom や border-radius で、枠線を部分的に付けたり角を丸めたりできる
estimatedMinutes: 20
---

## 基礎解説

前のレッスンでは、`width: 200px` と書いても、padding と border の分だけ箱が大きくなることを学びました。これは少し不便です。「全体の幅を 300px にしたい」とき、毎回 padding と border を引き算しなければならないからです。

### box-sizing: border-box

`box-sizing` は、`width` と `height` がどこまでの大きさを表すかを決める[[プロパティ]]です。

| 値 | width・height が表す大きさ |
|---|---|
| `content-box`（初期値） | 内容の部分だけ |
| `border-box` | 内容 ＋ padding ＋ border（箱全体） |

`border-box` にすると、`width: 300px` と書けば、padding や border を付けても **全体の幅が 300px のまま** になります。その分、内容の部分が自動で狭くなります。

### ページ全体に指定する

`border-box` のほうが大きさを考えやすいので、多くの Web サイトでは、最初に全称セレクタ `*`（すべての要素）でまとめて指定しています。

```css
* {
  box-sizing: border-box;
}
```

### 枠線を部分的に付ける・角を丸める

`border-top`・`border-right`・`border-bottom`・`border-left` を使うと、1 辺だけに枠線を付けられます。見出しの下線のように使えます。また、`border-radius` で箱の角を丸くできます。

## コード例

```html index.html
<body>
  <h2>2 つの箱の比較</h2>
  <div class="a">content-box（初期値）</div>
  <div class="b">border-box</div>
</body>
```

```css style.css
h2 {
  border-bottom: 3px solid teal;  /* 下だけに線を引く */
}

.a, .b {
  width: 300px;
  padding: 20px;
  border: 5px solid teal;
  margin-bottom: 16px;
}

.b {
  box-sizing: border-box;         /* width に padding と border を含める */
  border-radius: 12px;            /* 角を丸くする */
}
```

| 箱 | 全体の幅 | 内容の幅 |
|---|---|---|
| `.a`（content-box） | 300 ＋ 20 × 2 ＋ 5 × 2 ＝ 350px | 300px |
| `.b`（border-box） | 300px | 300 − 20 × 2 − 5 × 2 ＝ 250px |

## コードの解説

- **style.css の 1〜3 行目**：`border-bottom` で、見出しの下にだけ青緑の線を引きます。
- **style.css の 5〜10 行目**：2 つの箱に同じ幅・余白・枠線を指定します。`margin-bottom` は下だけの外側の余白で、2 つの箱の間を 16px 空けています。
- **style.css の 13 行目**：`.b` だけを `border-box` にしています。同じ `width: 300px` でも、`.a` は全体が 350px、`.b` は全体が 300px になり、`.b` のほうが 50px 狭く表示されます。
- **style.css の 14 行目**：`border-radius: 12px` で、`.b` の角を丸くします。値が大きいほど丸くなります。

> よくある間違い：`border-box` は全体の大きさを固定するので、padding と border の合計が width より大きいと、内容の幅が 0 になってしまいます。余白を大きくしたら、width も見直しましょう。

## まとめ

- `box-sizing: border-box` にすると、width・height が padding と border を含む全体の大きさになる
- `* { box-sizing: border-box; }` で、ページ全体をまとめて指定するのが一般的
- `border-bottom` などで 1 辺だけに枠線を付けられる
- `border-radius` で角を丸くできる
