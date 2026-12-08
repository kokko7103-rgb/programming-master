---
id: css.l2.spacing.layout-margin
title: 余白で配置を整える
theme: margin による中央寄せと、上下の margin の重なり
objectives:
  - 'margin: 0 auto で、幅を決めた箱を左右の中央に置ける'
  - 'text-align: center と margin: auto の違いがわかる'
  - 上下に並んだ要素の margin が重なる決まりがわかる
estimatedMinutes: 20
---

## 基礎解説

### 箱を中央に置く

ページの内容を、画面の中央に一定の幅でまとめたいことがよくあります。このときは、箱に `width` を指定して、左右の margin を `auto` にします。

```css
.container {
  width: 600px;
  margin: 0 auto;
}
```

`auto` は「残りの幅をブラウザに決めてもらう」という意味です。左右の両方を `auto` にすると、残りの幅が左右に半分ずつ分けられ、箱が中央に来ます。`margin: 0 auto` は「上下 0、左右 auto」のまとめた書き方です。

`width` を指定しないと、箱は横幅いっぱいに広がるので、中央に寄ったようには見えません。また、画面が 600px より狭いときに横にはみ出さないよう、`width` の代わりに `max-width`（最大の幅）を使うこともよくあります。

### text-align との違い

`text-align: center` も「中央」ですが、中央にそろうのは **箱の中の文字** です。箱そのものの位置は変わりません。

| 指定 | 中央に来るもの |
|---|---|
| `text-align: center` | 箱の中の文字 |
| `margin: 0 auto`（width と一緒に） | 箱そのもの |

### 上下の margin は重なる

上下に並んだ 2 つの要素の間では、上の要素の `margin-bottom` と下の要素の `margin-top` が **足されずに重なり、大きいほうだけ** が使われます。これを「margin の相殺」といいます。左右の margin は重なりません。

## コード例

```html index.html
<body>
  <div class="container">
    <p class="post">1 つ目の記事です。</p>
    <p class="post">2 つ目の記事です。</p>
  </div>
</body>
```

```css style.css
.container {
  width: 600px;
  margin: 0 auto;      /* 上下 0・左右 auto で中央に */
  padding: 10px 24px;
  background-color: #f5f7fa;
  text-align: center;  /* 中の文字も中央にそろえる */
}

.post {
  margin-top: 30px;
  margin-bottom: 20px;
  background-color: white;
}
```

## コードの解説

- **style.css の 2・3 行目**：`width` が 600px の箱を、画面の左右の中央に置きます。画面の幅を変えても、箱は常に中央にあります。
- **style.css の 4 行目**：箱の内側に、上下 10px・左右 24px の余白を付けます。
- **style.css の 6 行目**：`text-align: center` で、箱の中の文字を中央にそろえます。箱の位置を決めているのは 3 行目の margin です。
- **style.css の 10・11 行目**：1 つ目の記事の `margin-bottom`（20px）と、2 つ目の記事の `margin-top`（30px）が重なり、2 つの記事の間は 50px ではなく **30px** になります。

> 「余白を足したのに間隔が変わらない」ときは、margin の相殺を疑いましょう。上下の間隔は、片方の要素の margin だけで決めるようにすると、わかりやすくなります。

## まとめ

- `width` と `margin: 0 auto` で、箱を左右の中央に置ける
- `text-align: center` は箱の中の文字を、`margin: auto` は箱そのものを中央にする
- 上下に並んだ margin は足されず、大きいほうだけが使われる（左右は重ならない）
