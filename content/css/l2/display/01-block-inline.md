---
id: css.l2.display.block-inline
title: ブロックとインライン
theme: 要素の並び方の違いと、display による切り替え
objectives:
  - ブロック要素とインライン要素の並び方の違いがわかる
  - インライン要素には width・height が効かないことがわかる
  - display で block・inline・inline-block を切り替え、横に並べられる
estimatedMinutes: 20
---

## 基礎解説

要素には、並び方の違う 2 つの種類があります。

| | [[ブロック要素]] | [[インライン要素]] |
|---|---|---|
| 例 | `div`・`p`・`h1`・`ul`・`li` | `span`・`a`・`strong` |
| 並び方 | 縦に積み重なる（前後で改行される） | 文章の中で横に並ぶ |
| 幅 | 親要素の横幅いっぱい | 中の文字の分だけ |
| `width`・`height` | 効く | 効かない |
| 上下の `margin` | 効く | 効かない（左右だけ効く） |

`span` は、`div` のインライン要素版で、特別な意味を持たない要素です。文章の一部だけに色を付けたいときなどに使います。

> `img`（画像）は文章の中に並ぶインライン要素ですが、例外的に `width` と `height` が効きます。

### display で並び方を変える

`display` を使うと、要素の並び方を変えられます。

| 値 | 並び方 |
|---|---|
| `block` | ブロック要素として並ぶ |
| `inline` | インライン要素として並ぶ |
| `inline-block` | 横に並ぶが、`width`・`height`・上下の余白も効く（インラインとブロックのよいところ取り） |

たとえば、縦に並ぶ `li` を `display: inline-block` にすると、横に並んだメニューを作れます。逆に、インライン要素の `a` を `display: block` にすると、箱として扱えるので、押せる範囲を広げられます。

## コード例

```html index.html
<body>
  <ul class="menu">
    <li><a href="https://example.com">ホーム</a></li>
    <li><a href="https://example.com">お知らせ</a></li>
    <li><a href="https://example.com">お問い合わせ</a></li>
  </ul>
  <p>この文の<span class="mark">一部だけ</span>に色を付けます。</p>
</body>
```

```css style.css
.menu li {
  display: inline-block;  /* 横に並べる */
  margin-right: 8px;
}

.menu a {
  display: block;         /* 箱にして、押せる範囲を広げる */
  padding: 8px 16px;
  background-color: #2e5bd8;
  color: white;
  text-decoration: none;
}

.mark {
  background-color: yellow;
  width: 300px;           /* インライン要素なので効かない */
}
```

## コードの解説

- **style.css の 1〜4 行目**：`li` は本来ブロック要素なので縦に並びますが、`inline-block` にすると横に並びます。このとき、行頭の点（・）も表示されなくなります。`margin-right` で、項目の間を空けています。
- **style.css の 6〜12 行目**：`a` を `block` にすると、padding の部分を含めた青い箱全体がリンクになり、押しやすくなります。
- **style.css の 14〜17 行目**：`span` はインライン要素なので、黄色の背景は「一部だけ」の文字の分にしか付きません。`width: 300px` を指定しても幅は変わりません。

> よくある間違い：インライン要素に `width` や `height` を指定して「大きさが変わらない」と悩むことがよくあります。そのときは、`display: inline-block` か `display: block` にしましょう。

## まとめ

- ブロック要素は縦に積み重なり、インライン要素は文章の中で横に並ぶ
- インライン要素には `width`・`height`・上下の margin が効かない
- `display` で `block`・`inline`・`inline-block` を切り替えられる
- `inline-block` は、横に並びつつ大きさや余白も指定できる
