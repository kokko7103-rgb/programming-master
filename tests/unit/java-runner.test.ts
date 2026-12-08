import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildLaunch, candidateSandbox } from '../../src/main/java/java-sandbox'
import { JavaRunner } from '../../src/main/java/java-runner'
import { runProcess } from '../../src/main/java/process'
import type { RunRequest, TestCase } from '../../src/shared/runner-types'

const javaHome = resolve(__dirname, '../../resources/jdk')
const toolsDir = resolve(__dirname, '../../resources/java-tools')
const prepared =
  existsSync(join(javaHome, 'bin', 'java')) || existsSync(join(javaHome, 'bin', 'java.exe'))

if (!prepared) {
  console.warn(
    'resources/jdk がないため Java のテストを飛ばします（npm run java:prepare で用意できます）'
  )
}

const req = (code: string, extra: Partial<RunRequest> = {}): RunRequest => ({
  language: 'java',
  files: [{ path: 'Main.java', content: code }],
  entry: 'Main.java',
  stdin: '',
  ...extra
})

describe.skipIf(!prepared)('Java の実行', () => {
  const runner = new JavaRunner({ javaHome, toolsDir }, { timeZone: 'Asia/Tokyo' })

  it('実行環境と OS サンドボックスを確かめる', async () => {
    const s = await runner.status()
    expect(s.available).toBe(true)
    // この環境に bubblewrap があれば、OS サンドボックスを使っている
    expect(s.sandbox).toBe(candidateSandbox())
  }, 30_000)

  it('コンパクトソースファイル（void main）と日本語の入出力', async () => {
    const r = await runner.run(
      req(
        'void main() {\n    var sc = new java.util.Scanner(System.in);\n    IO.println("こんにちは、" + sc.nextLine());\n}',
        {
          stdin: '太郎\n'
        }
      )
    )
    expect(r.status).toBe('ok')
    expect(r.stdout).toBe('こんにちは、太郎\n')
  }, 30_000)

  it('従来の public class Main も動く', async () => {
    const r = await runner.run(
      req(
        'public class Main {\n  public static void main(String[] args) {\n    System.out.println(7 / 2);\n  }\n}'
      )
    )
    expect(r.stdout).toBe('3\n')
  }, 30_000)

  it('改行は OS によらず LF にそろえる（Windows の Java は CRLF を出力する）', async () => {
    const r = await runner.run(
      req('void main() {\n    System.out.print("a\\r\\nb" + System.lineSeparator());\n}')
    )
    expect(r.stdout).toBe('a\nb\n')
  }, 30_000)

  it('コンパイルエラーは日本語のメッセージ・行番号・補足を返す', async () => {
    const r = await runner.run(req('void main() {\n    int x = 1\n    IO.println(x);\n}'))
    expect(r.status).toBe('compile_error')
    expect(r.stderr).toContain("';'がありません")
    expect(r.diagnostics[0]).toMatchObject({ file: 'Main.java', line: 2, severity: 'error' })
    expect(r.hint?.title).toContain('「;」')
  }, 30_000)

  it('実行時エラーは行番号と補足を返す', async () => {
    const r = await runner.run(req('void main() {\n    IO.println("a");\n    int x = 1 / 0;\n}'))
    expect(r.status).toBe('runtime_error')
    expect(r.stdout).toBe('a\n')
    expect(r.stderr).toContain('ArithmeticException')
    expect(r.diagnostics[0]?.line).toBe(3)
    expect(r.hint?.title).toContain('0 で割り算')
  }, 30_000)

  it('無限ループは制限時間で止める', async () => {
    const r = await runner.run(
      req('void main() { while (true) {} }', { limits: { timeoutMs: 1500 } })
    )
    expect(r.status).toBe('timeout')
    expect(r.durationMs).toBeLessThan(10_000)
  }, 30_000)

  it('出力が多すぎたら止める', async () => {
    const r = await runner.run(
      req('void main() { for (int i = 0; ; i++) IO.println(i); }', {
        limits: { maxOutputLines: 200 }
      })
    )
    expect(r.status).toBe('output_exceeded')
  }, 30_000)

  it('メモリの使いすぎを検出する', async () => {
    const r = await runner.run(
      req(
        'void main() { var l = new java.util.ArrayList<long[]>(); while (true) l.add(new long[1_000_000]); }',
        {
          limits: { memoryMb: 64 }
        }
      )
    )
    expect(r.status).toBe('memory_exceeded')
  }, 30_000)

  it('ファイル・ネットワーク・外部プログラムの API は実行前に止める', async () => {
    const r = await runner.run(
      req(
        'void main() throws Exception {\n    new java.net.Socket("example.com", 80);\n    java.nio.file.Files.readString(java.nio.file.Path.of("/etc/passwd"));\n    Runtime.getRuntime().exec("ls");\n}'
      )
    )
    expect(r.status).toBe('blocked')
    expect(r.diagnostics.map((d) => d.line)).toEqual(expect.arrayContaining([2, 3, 4]))
    expect(r.stderr).toContain('ネットワーク')
  }, 30_000)

  it('出力のテストで採点する', async () => {
    const tests: TestCase[] = [
      {
        kind: 'output',
        id: 'a',
        name: '2 と 3',
        stdin: '2 3\n',
        expected: '5',
        hidden: false,
        strict: false
      },
      {
        kind: 'output',
        id: 'b',
        name: '隠し',
        stdin: '-1 1\n',
        expected: '0',
        hidden: true,
        strict: false
      }
    ]
    const ok = await runner.run(
      req(
        'void main() { var sc = new java.util.Scanner(System.in); IO.println(sc.nextInt() + sc.nextInt()); }',
        { tests }
      )
    )
    expect(ok.status).toBe('ok')
    expect(ok.tests?.map((t) => t.passed)).toEqual([true, true])
    const ng = await runner.run(
      req(
        'void main() { var sc = new java.util.Scanner(System.in); IO.println(sc.nextInt() - sc.nextInt()); }',
        { tests }
      )
    )
    expect(ng.tests?.map((t) => t.passed)).toEqual([false, false])
  }, 30_000)

  it('不正なファイル名を拒否する', async () => {
    const r = await runner.run({ ...req('x'), files: [{ path: '../evil.java', content: 'x' }] })
    expect(r.status).toBe('internal_error')
  }, 30_000)
})

// OS サンドボックスそのものを確かめる（API の検査を通さずに、直接クラスファイルを実行する）
describe.skipIf(!prepared || candidateSandbox() !== 'bubblewrap')('bubblewrap の隔離', () => {
  let workDir: string
  beforeAll(() => {
    workDir = mkdtempSync(join(tmpdir(), 'cq-sandbox-test-'))
    mkdirSync(join(workDir, 'classes'))
    writeFileSync(
      join(workDir, 'Escape.java'),
      `public class Escape {
  public static void main(String[] a) {
    try { new java.net.Socket("1.1.1.1", 80); System.out.println("NET OPEN"); } catch (Exception e) { System.out.println("NET BLOCKED"); }
    try { java.nio.file.Files.writeString(java.nio.file.Path.of("${workDir}/escape.txt"), "x"); System.out.println("WRITE OPEN"); } catch (Exception e) { System.out.println("WRITE BLOCKED"); }
    System.out.println(java.nio.file.Files.exists(java.nio.file.Path.of("/home")) ? "HOME VISIBLE" : "HOME HIDDEN");
  }
}`
    )
    const javac = join(javaHome, 'bin', 'javac')
    execFileSync(
      existsSync(javac) ? javac : 'javac',
      ['-d', join(workDir, 'classes'), join(workDir, 'Escape.java')],
      {
        env: { PATH: process.env['PATH'] ?? '' }
      }
    )
  })
  afterAll(() => rmSync(workDir, { recursive: true, force: true }))

  it('ネットワーク・作業フォルダへの書き込み・ホームフォルダを遮断する', async () => {
    const launch = buildLaunch('bubblewrap', { javaHome, workDir, toolsDir }, false, (p) => [
      '-cp',
      `${p.work}/classes`,
      'Escape'
    ])
    const r = await runProcess({
      ...launch,
      stdin: '',
      cwd: workDir,
      env: {},
      timeoutMs: 10_000,
      maxOutputBytes: 100_000,
      maxOutputLines: 1000
    })
    expect(r.stdout.split('\n').filter(Boolean)).toEqual([
      'NET BLOCKED',
      'WRITE BLOCKED',
      'HOME HIDDEN'
    ])
    expect(existsSync(join(workDir, 'escape.txt'))).toBe(false)
  }, 30_000)
})
