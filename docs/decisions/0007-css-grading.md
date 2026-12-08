# 0007 CSS は計算済みスタイルとレイアウトで採点する

- 状態：採用（2026-12-08）

## 背景

CSS は出力の文字列で採点できない。画像の比較はフォントや OS の違いで不安定になる。

## 決定

- 学習者の HTML と CSS を 1 枚の文書に組み立てる。`<script>`・外部を読み込む要素・`on〜` 属性を取り除き、CSP（`default-src 'none'; style-src 'unsafe-inline'; img-src data:`…）を先頭に入れる
- プレビューも採点も `sandbox="allow-same-origin"` の iframe で表示する（`allow-scripts` を付けないので、スクリプトは動かない）。同じオリジンなので、親から中身を検査できる
- 採点は画面に見えない iframe で、画面の幅ごと（既定 1280px）に行う。検査の種類：
  - `exists`・`count`：要素があるか、いくつあるか
  - `text`：要素の文字
  - `style`：計算済みスタイル。期待値も同じ文書の中で計算した値に直して比べる（`navy` → `rgb(0, 0, 128)`、`1rem` → `16px`）
  - `layout`：横一列（`row`）・縦一列（`column`）・左右の中央（`centered-x`）・上下の中央（`centered-y`）。誤差 2px まで許す
- 教材の検証では、同じ採点プログラムを esbuild でまとめて Playwright の Chromium に読み込み、模範解答・初期コード・誤答例を採点する

## 却下した案

- ピクセル単位の画像比較：フォントや OS の違いで不安定になる
