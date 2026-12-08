import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const shared = resolve(import.meta.dirname, 'src/shared')

export default defineConfig({
  main: {
    resolve: { alias: { '@shared': shared } },
    build: {
      // main プロセスは dependencies を外部化（node_modules から読む）
      externalizeDeps: true
    }
  },
  preload: {
    resolve: { alias: { '@shared': shared } },
    build: {
      // sandbox: true の preload は npm パッケージを require できないため、すべてバンドルする
      externalizeDeps: false,
      rollupOptions: {
        output: { format: 'cjs', entryFileNames: '[name].cjs' }
      }
    }
  },
  renderer: {
    resolve: {
      alias: {
        '@shared': shared,
        '@renderer': resolve(import.meta.dirname, 'src/renderer/src')
      }
    },
    plugins: [react(), tailwindcss()],
    // 開発サーバーでも cross-origin isolation を有効にする（本番は main/protocol.ts で同じヘッダを付ける）
    server: {
      headers: {
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp',
        'Cross-Origin-Resource-Policy': 'same-origin'
      }
    },
    worker: { format: 'es' },
    // Pyodide は自分で WebAssembly などを読み込むので、事前バンドルの対象から外す
    optimizeDeps: { exclude: ['pyodide'] }
  }
})
