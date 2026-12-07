# 0001 デスクトップ基盤に Electron を使う

- 状態：採用（2026-12-07）

## 背景

PC 向けの学習アプリとして、Electron と Tauri が候補だった（仕様書 §5）。

## 決定

Electron を使う。

## 理由

- **CSS 学習の結果を OS 間でそろえられる。** Electron は Chromium を同梱する。Tauri は macOS で WebKit、Linux で WebKitGTK を使うため、同じ CSS でも OS によって表示や採点結果が変わりうる。
- Java のプロセス管理を含め、すべて TypeScript で書ける。
- Pyodide（WebAssembly）と SharedArrayBuffer の動作が全 OS で同じになる。
- Pyodide と JDK を同梱するため、Tauri の「配布サイズが小さい」利点が相対的に小さい。

## 影響

- 配布サイズとメモリ使用量は Tauri より大きい。
- セキュリティ設定（contextIsolation・sandbox・CSP・外部通信の遮断）を自分で正しく行う必要がある → `src/main/security.ts`、E2E テストで確認。
