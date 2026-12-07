# 0004 Java は同梱 JDK を OS サンドボックス内で実行する

- 状態：提案（Phase 2 の最初の技術検証の後に確定する）

## 背景

学習者が書いた Java コードを安全に実行する必要がある。Java の SecurityManager は JDK 17 で非推奨（JEP 411）、JDK 24 で恒久的に無効化（JEP 486）されたため、JVM の内部でファイルやネットワークへのアクセスを制限できない。

## 決定（案）

Eclipse Temurin JDK 25 LTS を jlink で縮小して同梱し、次の多層防御で実行する（詳細は設計書 §6-2）。

1. 資源制限（メモリ・実行時間・出力量・プロセス数）
2. 使い捨ての作業フォルダと空の環境変数
3. OS サンドボックス（Windows：Job Object ＋ AppContainer、macOS：sandbox-exec、Linux：bubblewrap）
4. 禁止 API の静的チェック（補助）

## 検証すること

- Hello World のコンパイルと実行が 2 秒以内に終わるか（常駐コンパイルサーバ、CDS アーカイブ込み）
- 3 OS でネットワークと作業フォルダ外への書き込みを遮断できるか
- 代替案（ブラウザ内 JVM、WebAssembly 版 javac）のライセンス・対応バージョン・速度

## 判明していること

- javac の日本語メッセージを受け取るには `-J-Duser.language=ja -J-Dstderr.encoding=UTF-8 -J-Dstdout.encoding=UTF-8` が必要（JDK 21 で確認）。
