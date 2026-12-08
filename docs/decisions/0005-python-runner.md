# 0005 Python は Pyodide を Web Worker で実行する

- 状態：採用（2026-12-08）

## 背景

学習者に Python のインストールを求めず、書いたコードを安全に実行したい（設計書 §6-1）。

## 決定

- **Pyodide 314（CPython 3.14）** をアプリに同梱し（約 13MB）、画面のプロセスの **モジュール Worker** で実行する。CDN からは読み込まない
- 画面はアプリ独自の `app://bundle/` プロトコルで配信し、COOP・COEP・CORP ヘッダで cross-origin isolation を有効にする。これで `SharedArrayBuffer` が使える
- **制限時間**：`SharedArrayBuffer` の割り込み（`setInterruptBuffer`）で `KeyboardInterrupt` を起こす。1.5 秒待っても止まらなければ Worker ごと終了し、作り直す
- **通信の遮断**：Pyodide の読み込みが終わったら、`fetch`・`XMLHttpRequest`・`WebSocket` などを Worker の継承元（`WorkerGlobalScope.prototype` など）から削除してからユーザーのコードを実行する。さらに Electron のセッション設定で、アプリ外への通信をすべて遮断する（二重の対策）
- 標準入力は実行前に与える（「標準入力」欄、採点時はテストケースの入力）
- 採点：出力を比べるテスト（`output`）と、式の値を比べるテスト（`expr`）。出力は改行コードと行末の空白、最後の改行の違いを無視する（`strict` で厳密にも比べられる）
- エラーは本物のトレースバックを見せたうえで（ハーネスや Pyodide の内部の行は除く）、よくあるエラーには日本語の補足を付ける

## 検証結果

- 開発環境（Linux・4 コア）の Electron で、初回は読み込み込みで約 2.4 秒、2 回目以降の簡単なコードは 10ms 未満（Worker 内の計測）
- E2E で確認：入力、実行時エラーの行番号、無限ループの停止と復帰、停止ボタン、Python から `fetch`・`XMLHttpRequest`・`WebSocket` が見えないこと

## 判明したこと

- `fetch` などは `self` ではなく `WorkerGlobalScope.prototype` にあるため、`self` に `undefined` を定義するだけでは名前が残る（`hasattr(js, "fetch")` が `True` になる）。E2E で見つけ、継承元から削除するように直した

## 却下した案

- ローカルにインストールされた Python を使う：インストールが必要で、隔離も難しい
- 予備の Worker を常に用意する：メモリを 2 倍使う。作り直しの約 2 秒は許容した
