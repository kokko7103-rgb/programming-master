---
id: css.l2.text-color.text
title: 文字の見た目を整える
theme: 大きさ・太さ・字体・行の高さ・そろえ方・下線
objectives:
  - font-size・font-weight・font-family で文字の大きさ・太さ・字体を指定できる
  - text-align で文字を左・中央・右にそろえられる
  - line-height と text-decoration で、読みやすさや下線を調整できる
estimatedMinutes: 20
---

## 基礎解説

Web ページの大部分は文字です。文字の見た目を整えるだけで、ページはぐっと読みやすくなります。よく使う[[プロパティ]]を覚えましょう。

| プロパティ | 意味 | 値の例 |
|---|---|---|
| `font-size` | 文字の大きさ | `16px`・`24px` |
| `font-weight` | 文字の太さ | `normal`（普通）・`bold`（太字） |
| `font-family` | 文字の種類（字体） | `sans-serif`（ゴシック体）・`serif`（明朝体） |
| `text-align` | 横方向のそろえ方 | `left`（左）・`center`（中央）・`right`（右） |
| `line-height` | 行の高さ | `1.8`（文字の大きさの 1.8 倍） |
| `text-decoration` | 下線などの線 | `underline`（下線）・`none`（なし） |

### 文字の大きさと太さ

ブラウザの標準の文字の大きさは `16px` です。`font-weight` は `bold` のほか、`400`（普通）・`700`（太字）のように数値でも指定できます。`bold` と `700` は同じ太さです。

### 字体の指定

`font-family` には、カンマで区切って複数の字体を書けます。左から順に、使える字体が選ばれます。最後には `sans-serif` のような **字体の種類** を書いておくと、どのパソコンでも近い見た目になります。

### 行の高さ

`line-height: 1.8` のように単位を付けない数値を書くと、文字の大きさの 1.8 倍の高さになります。日本語の文章は、`1.6`〜`2` くらいにすると読みやすくなります。

### 文字の指定は body にまとめる

`font-family` や `line-height` は[[継承]]されるので、`body` に指定すればページ全体に効きます。見出しなど、変えたい部分だけを個別に指定しましょう。

## コード例

```html index.html
<body>
  <h1>週末のレシピ</h1>
  <p class="date">2026 年 5 月 10 日</p>
  <p>今日は、かんたんなホットケーキの作り方を紹介します。材料は 4 つだけです。</p>
  <p>詳しくは<a href="https://example.com">レシピのページ</a>へ。</p>
</body>
```

```css style.css
body {
  font-family: "Hiragino Sans", "Meiryo", sans-serif;
  line-height: 1.8;       /* 行の高さを文字の 1.8 倍に */
}

h1 {
  font-size: 32px;
  text-align: center;     /* 中央にそろえる */
}

.date {
  text-align: right;      /* 右にそろえる */
  font-weight: bold;
}

a {
  text-decoration: none;  /* リンクの下線を消す */
}
```

## コードの解説

- **style.css の 1〜4 行目**：`body` に字体と行の高さを指定すると、継承によってページ全体の文字に効きます。字体は「ヒラギノ角ゴシック（Mac）→ メイリオ（Windows）→ どちらもなければゴシック体」の順に選ばれます。字体の名前に空白が入るときは `"` で囲みます。
- **style.css の 6〜9 行目**：見出しを 32px にして、中央にそろえます。
- **style.css の 11〜14 行目**：日付を右にそろえて、太字にします。
- **style.css の 16〜18 行目**：リンクには標準で下線が付いています。`text-decoration: none` で下線を消せます。

> `text-align` は、要素の **中の文字** のそろえ方を決めます。`h1` に `text-align: center` を指定すると、`h1` の中の文字が中央にそろいます。画像や箱そのものを中央に置く方法は、別のユニットで学びます。

## まとめ

- `font-size` で大きさ、`font-weight` で太さ、`font-family` で字体を指定する
- `text-align` で文字を左・中央・右にそろえる
- `line-height` は単位なしの数値（倍率）で書くと扱いやすい
- `text-decoration: none` でリンクの下線を消せる
- 字体や行の高さは `body` にまとめて指定する
