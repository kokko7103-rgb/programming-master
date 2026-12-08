# 0004 Java は同梱 JDK を OS サンドボックス内で実行する

- 状態：採用（2026-12-08、Phase 2 の検証で確定。下の「検証結果と確定した内容」を参照）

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

## 検証結果と確定した内容（2026-12-08）

### 速度

| 計測 | 結果（Linux・4 コア・bubblewrap） |
|---|---|
| Hello World のコンパイル＋実行（アプリからの 1 回の実行） | 約 0.5 秒（5 回の計測で 486〜554ms） |
| 初回の実行環境の確認（サンドボックスで Hello World を動かす） | 約 0.5 秒 |
| 同梱する JDK の大きさ | 69MB（jlink：`java.base`・`java.compiler`・`jdk.compiler`・`jdk.localedata`（ja・en のみ）＋ CDS アーカイブ） |

目標（2 秒以内）を大きく下回ったため、**常駐のコンパイルサーバは作らない**。コンパイルも実行も、毎回サンドボックスの中の新しい JVM で行う。長く動き続けるプロセスがないので、前の実行の影響が残らない。

### 確定した方式

1. 使い捨ての作業フォルダにソースを書き出す（ファイル名は英数字のみ）。環境変数は引き継がない（`JAVA_TOOL_OPTIONS` などで JVM の設定を変えられないようにする）
2. **コンパイルとバイトコードの検査**（`codequest.Compile`）：`javax.tools` で `-proc:none` を付けてコンパイルし（注釈処理でコンパイル中にコードが動くのを防ぐ）、できたクラスファイルを `java.lang.classfile` API で読んで、使っている API を**許可リスト**と照らし合わせる。ファイル・ネットワーク・プロセス・リフレクション・クラスローダ・`System.exit`・環境変数などを使っていたら、実行せずに「安全のため実行できません」と表示する
3. **実行**：`-Xmx256m -Xss1m -XX:MaxMetaspaceSize=96m -XX:ReservedCodeCacheSize=32m -XX:ActiveProcessorCount=2`、制限時間（既定 5 秒）、出力量の上限（1MB・1 万行）。テストケースごとに JVM を起動する
4. **OS サンドボックス**：
   - Linux：bubblewrap（`--unshare-all`（ネットワークを含む）、`--cap-drop ALL`、`--clearenv`、システムと JDK は読み取り専用、作業フォルダはコンパイル時だけ書き込み可、ホームフォルダは見えない）。ネットワーク・書き込み・ホームフォルダの遮断を単体テストで確認した
   - macOS：`sandbox-exec` のプロファイル（ネットワークと作業フォルダ外への書き込みを拒否）。**実機では未検証**
   - Windows：**未実装**（Job Object・AppContainer は今後の課題）
   - 起動時に各方式で Hello World を動かして確かめ、使えなければ次の方式に切り替える。設定画面に、実際に使っている隔離のレベルを表示する
5. javac・実行時のメッセージは日本語で受け取る（`-Duser.language=ja`、`-Dstdout.encoding=UTF-8` など）。よくあるエラーには初心者向けの補足を付ける

### 見送ったこと

- 代替案（ブラウザ内 JVM、WebAssembly 版 javac）の比較：A 案が速度の目標を満たし、最新の構文（JDK 25 のコンパクトソースファイル）も使えるため、調査していない
- システムにインストールされている JDK の利用：Ubuntu の JDK は `conf/security` が `/etc` へのシンボリックリンクになっていて、サンドボックスの中で起動できなかった。同梱の jlink 版なら自己完結している
