---
id: css.l2.display.hide
title: 要素を隠す
theme: 'display: none と visibility: hidden の違い'
objectives:
  - 'display: none で、要素を場所ごと消せる'
  - 'visibility: hidden で、場所を残したまま見えなくできる'
  - 2 つの違いを理解して、目的に合わせて使い分けられる
estimatedMinutes: 15
---

## 基礎解説

ページの一部を表示したくないときは、CSS で隠せます。隠し方は 2 つあり、**場所が残るかどうか** が違います。

| 指定 | 見た目 | 場所 |
|---|---|---|
| `display: none` | 見えない | なくなる（後ろの要素が詰めて表示される） |
| `visibility: hidden` | 見えない | 残る（空白になる） |

`display: none` は、その要素が **最初からなかったかのように** 扱われます。中の要素もすべて表示されません。`visibility: hidden` は、透明になっているだけなので、元の場所に同じ大きさの空白が残ります。

### どんなときに使うか

- 画面が狭いときだけメニューを隠す（レベル 4 で学ぶレスポンシブデザイン）
- ボタンを押したときだけ答えを表示する（JavaScript と組み合わせる）
- 一時的に見えなくしたいが、周りのレイアウトは動かしたくない（`visibility: hidden`）

> CSS で隠しても、HTML には内容が残っていて、ブラウザの「ページのソースを表示」で誰でも見られます。パスワードなど、見せてはいけない情報を隠す目的には使えません。

## コード例

```html index.html
<body>
  <p>1 行目</p>
  <p class="gone">2 行目（display: none）</p>
  <p>3 行目</p>
  <p class="invisible">4 行目（visibility: hidden）</p>
  <p>5 行目</p>
</body>
```

```css style.css
.gone {
  display: none;       /* 場所ごと消える */
}

.invisible {
  visibility: hidden;  /* 見えないが、場所は残る */
}
```

表示すると、次のようになります。

```text
1 行目
3 行目

5 行目
```

## コードの解説

- **style.css の 1〜3 行目**：2 行目の段落は場所ごと消えるので、1 行目のすぐ下に 3 行目が表示されます。
- **style.css の 5〜7 行目**：4 行目の段落は見えなくなりますが、場所は残るので、3 行目と 5 行目の間に 1 行分の空白ができます。

> よくある間違い：`display: hidden` や `visibility: none` という値はありません。「display なら none、visibility なら hidden」と組み合わせを覚えましょう。

## まとめ

- `display: none` は、要素を場所ごと消す
- `visibility: hidden` は、場所を残したまま見えなくする
- CSS で隠しても HTML には残るので、秘密の情報を隠す目的には使えない
