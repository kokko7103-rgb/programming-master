/**
 * 使い方: npm run java:prepare
 *
 * Java の実行環境を resources/ に用意する（docs/decisions/0004-java-execution.md）。
 *  1. 手元の JDK 25 以上から jlink で必要なモジュールだけの小さな JDK を作る → resources/jdk
 *  2. 起動を速くするクラスデータ共有（CDS）のアーカイブを作る
 *  3. コンパイルと API の検査を行うツール（java/src）をコンパイルする → resources/java-tools
 *
 * JDK は環境変数 CODE_QUEST_JDK または JAVA_HOME、無ければ PATH の javac から探す。
 * 配布用のビルドでは、OS・CPU ごとにこのスクリプトを実行する（CI の 3 OS マトリクス）。
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const MIN_VERSION = 25
const MODULES = ['java.base', 'java.compiler', 'jdk.compiler', 'jdk.localedata']
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outJdk = join(root, 'resources', 'jdk')
const outTools = join(root, 'resources', 'java-tools')
const exe = process.platform === 'win32' ? '.exe' : ''

// JAVA_TOOL_OPTIONS などの設定が出力に混ざらないようにする
const env = { ...process.env }
for (const key of ['JAVA_TOOL_OPTIONS', '_JAVA_OPTIONS', 'JDK_JAVA_OPTIONS']) delete env[key]

function fail(message: string): never {
  console.error(`\nJava の実行環境を用意できませんでした: ${message}`)
  console.error(
    `JDK ${MIN_VERSION} 以上をインストールし、環境変数 CODE_QUEST_JDK に JDK のフォルダを指定してください。`
  )
  process.exit(1)
}

/** java.specification.version（例: 25）を読む。-XshowSettings は標準エラー出力に書く */
function specVersion(javaHome: string): number | null {
  const java = join(javaHome, 'bin', `java${exe}`)
  if (!existsSync(java)) return null
  const r = spawnSync(java, ['-XshowSettings:properties', '-version'], { env, encoding: 'utf8' })
  const m = /java\.specification\.version = (\d+)/.exec(`${r.stdout}\n${r.stderr}`)
  return m ? Number(m[1]) : null
}

function candidates(): string[] {
  const list: string[] = []
  for (const key of ['CODE_QUEST_JDK', 'JAVA_HOME']) {
    const v = process.env[key]
    if (v) list.push(v)
  }
  const which = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['javac'], {
    encoding: 'utf8'
  })
  const javac = which.status === 0 ? which.stdout.split(/\r?\n/)[0]?.trim() : undefined
  if (javac) list.push(dirname(dirname(realpathSync(javac))))
  // Linux のパッケージの置き場所（/usr/lib/jvm/java-25-…）
  if (existsSync('/usr/lib/jvm')) {
    for (const d of readdirSync('/usr/lib/jvm').sort().reverse()) {
      const p = join('/usr/lib/jvm', d)
      if (statSync(p).isDirectory()) list.push(p)
    }
  }
  return [...new Set(list)]
}

function findJdk(): { home: string; version: number } {
  const tried: string[] = []
  for (const home of candidates()) {
    if (!existsSync(join(home, 'bin', `jlink${exe}`))) {
      tried.push(`${home}（jlink がありません）`)
      continue
    }
    const version = specVersion(home)
    if (version !== null && version >= MIN_VERSION) return { home, version }
    tried.push(`${home}（バージョン ${version ?? '不明'}）`)
  }
  fail(`JDK ${MIN_VERSION} 以上が見つかりません。\n調べた場所:\n  ${tried.join('\n  ') || 'なし'}`)
}

function run(command: string, args: string[]): void {
  execFileSync(command, args, { env, stdio: 'inherit' })
}

const jdk = findJdk()
console.log(`JDK ${jdk.version} を使います: ${jdk.home}`)

rmSync(outJdk, { recursive: true, force: true })
run(join(jdk.home, 'bin', `jlink${exe}`), [
  '--add-modules',
  MODULES.join(','),
  '--include-locales=ja,en',
  '--strip-debug',
  '--no-man-pages',
  '--no-header-files',
  '--compress=zip-6',
  '--output',
  outJdk
])

// クラスデータ共有のアーカイブ（JVM の起動を速くする）。作れなくても実行はできる
const dump = spawnSync(join(outJdk, 'bin', `java${exe}`), ['-Xshare:dump'], {
  env,
  encoding: 'utf8'
})
if (dump.status !== 0) console.warn('CDS アーカイブを作れませんでした（起動が少し遅くなります）')

rmSync(outTools, { recursive: true, force: true })
const sources = readdirSync(join(root, 'java', 'src', 'codequest'))
  .filter((f) => f.endsWith('.java'))
  .map((f) => join(root, 'java', 'src', 'codequest', f))
run(join(jdk.home, 'bin', `javac${exe}`), [
  '--release',
  String(MIN_VERSION),
  '-encoding',
  'UTF-8',
  '-Xlint:all',
  '-Werror',
  '-d',
  outTools,
  ...sources
])

function dirSize(path: string): number {
  return readdirSync(path, { withFileTypes: true }).reduce((sum, e) => {
    const p = join(path, e.name)
    return sum + (e.isDirectory() ? dirSize(p) : e.isFile() ? statSync(p).size : 0)
  }, 0)
}
const mb = (dirSize(outJdk) / 1024 / 1024).toFixed(0)
console.log(`Java の実行環境を用意しました: ${outJdk}（${mb} MB）`)
