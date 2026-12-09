# 技術選定の記録（ADR）

重要な技術判断を、決定・理由・却下した案とともに残す。判断を変えるときは、既存の記録を書き換えずに新しい番号で追加し、古い記録の状態を「置き換え済み」にする。

| 番号 | 題名 | 状態 |
|---|---|---|
| [0001](0001-electron.md) | デスクトップ基盤に Electron を使う | 採用 |
| [0002](0002-node-sqlite.md) | SQLite ドライバに `node:sqlite` を使い、ORM を使わない | 採用 |
| [0003](0003-content-separation.md) | 教材をユーザー DB から分離し、ファイルで管理する | 採用 |
| [0004](0004-java-execution.md) | Java は同梱 JDK を OS サンドボックス内で実行する | 採用 |
| [0005](0005-python-runner.md) | Python は Pyodide を Web Worker で実行する | 採用 |
| [0006](0006-editor.md) | コードエディタに Monaco を同梱する | 採用 |
| [0007](0007-css-grading.md) | CSS は計算済みスタイルとレイアウトで採点する | 採用 |
| [0008](0008-ai-tutor.md) | AI 講師は Claude を main プロセスから呼び、API キーは学習者が登録する | 採用 |
