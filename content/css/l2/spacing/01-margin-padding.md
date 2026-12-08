---
id: css.l2.spacing.margin-padding
title: 外側と内側の余白
theme: margin と padding の使い分けと、まとめた書き方
objectives:
  - margin と padding の違いを説明し、使い分けられる
  - 上・右・下・左の余白を、1 辺ずつ指定できる
  - 値を 1〜4 個並べた、まとめた書き方を読み書きできる
estimatedMinutes: 20
---

## 基礎解説

余白は、ページを読みやすくするための大切な道具です。CSS の余白には、枠線の内側の **padding** と、外側の **margin** の 2 種類があります。

| | padding（内側の余白） | margin（外側の余白） |
|---|---|---|
| 場所 | 内容と枠線の間 | 枠線の外側 |
| 背景色 | 塗られる | 塗られない（透明） |
| 使う場面 | 箱の中の文字と、箱の縁の間を空ける | 箱と、ほかの要素の間を空ける |

ボタンの文字のまわりを広げたいなら padding、ボタンとボタンの間を空けたいなら margin、と考えましょう。

### 1 辺ずつ指定する

`margin-top`・`margin-right`・`margin-bottom`・`margin-left` のように、`-top`（上）・`-right`（右）・`-bottom`（下）・`-left`（左）を付けると、1 辺だけを指定できます。padding も同じです。

### まとめて指定する

`margin` と `padding` には、値を 1〜4 個まとめて書けます。

| 書き方 | 意味 |
|---|---|
| `padding: 10px;` | 上下左右すべて 10px |
| `padding: 10px 20px;` | 上下 10px、左右 20px |
| `padding: 10px 20px 30px;` | 上 10px、左右 20px、下 30px |
| `padding: 10px 20px 30px 40px;` | 上 10px、右 20px、下 30px、左 40px |

4 つのときは、**上から時計回り**（上 → 右 → 下 → 左）と覚えましょう。

### ブラウザが付ける余白

何も指定しなくても、ブラウザは `body` に 8px の margin を、`h1` や `p` には上下の margin を付けています。ページの端まで背景を塗りたいときなどは、`body { margin: 0; }` のように自分で消します。

## コード例

```html index.html
<body>
  <div class="message">
    <p>パスワードを変更しました。</p>
  </div>
  <div class="message">
    <p>メールアドレスを確認してください。</p>
  </div>
</body>
```

```css style.css
body {
  margin: 0;           /* ブラウザが付ける余白を消す */
}

.message {
  background-color: #e6f4ea;
  border-left: 6px solid #1e8e3e;
  padding: 12px 24px;  /* 上下 12px・左右 24px */
  margin: 16px;        /* 上下左右 16px */
}

.message p {
  margin: 0;           /* 段落の上下の余白を消す */
}
```

## コードの解説

- **style.css の 1〜3 行目**：`body` の 8px の margin を消しています。代わりに、7 行目の `.message` の margin で余白を調整します。
- **style.css の 7 行目**：左にだけ緑の太い線を引いて、お知らせらしい見た目にしています。
- **style.css の 8 行目**：文字と箱の縁の間を、上下 12px・左右 24px 空けます。この部分にも背景の薄い緑が塗られます。
- **style.css の 9 行目**：箱のまわりを 16px 空けます。この部分は透明で、ページの背景が見えます。
- **style.css の 12〜14 行目**：`p` には上下の margin が付いているので、0 にして、余白を `.message` の padding だけで決めています。

> 2 つのお知らせの間は、16px ＋ 16px ＝ 32px ではなく、16px になります。上下に並んだ margin は重なるという決まりがあるからです。詳しくは次のレッスンで学びます。

## まとめ

- padding は枠線の内側の余白（背景色が塗られる）、margin は外側の余白（透明）
- `-top`・`-right`・`-bottom`・`-left` で 1 辺ずつ指定できる
- 4 つの値は「上 → 右 → 下 → 左」の時計回り。2 つなら「上下・左右」
- ブラウザが付ける余白は、`margin: 0` で消せる
