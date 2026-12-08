/**
 * Java を OS のサンドボックスの中で動かすためのコマンドを組み立てる（docs/decisions/0004-java-execution.md）。
 *
 *  - Linux: bubblewrap（bwrap）。ネットワーク・プロセス番号などを分離し、
 *    JDK と作業フォルダ以外のファイルを見えなくする
 *  - macOS: sandbox-exec のプロファイル（ネットワークと、作業フォルダの外への書き込みを拒否）
 *  - Windows・上記が使えない環境: OS サンドボックスなし（資源制限・使い捨ての作業フォルダ・API の検査で守る）
 *
 * 実際に使えるかは起動時の試験（java-runner.ts の probe）で確かめ、使えなければ none に切り替えて、
 * 設定画面にその状態を正直に表示する。
 */
import { existsSync, lstatSync } from 'node:fs'
import { join } from 'node:path'

export type SandboxKind = 'bubblewrap' | 'macos-sandbox' | 'none'

export const SANDBOX_LABEL: Record<SandboxKind, string> = {
  bubblewrap: 'OS サンドボックス（bubblewrap）',
  'macos-sandbox': 'OS サンドボックス（macOS sandbox-exec）',
  none: '基本の制限のみ（OS サンドボックスなし）'
}

export interface SandboxPaths {
  javaHome: string
  workDir: string
  toolsDir: string
}

/** サンドボックスの中から見たパス */
export interface InnerPaths {
  java: string
  work: string
  tools: string
  tmp: string
}

export interface Launch {
  command: string
  args: string[]
  inner: InnerPaths
}

const exe = process.platform === 'win32' ? '.exe' : ''

export function candidateSandbox(): SandboxKind {
  if (process.platform === 'linux') {
    return ['/usr/bin/bwrap', '/bin/bwrap'].some((p) => existsSync(p)) ? 'bubblewrap' : 'none'
  }
  if (process.platform === 'darwin') {
    return existsSync('/usr/bin/sandbox-exec') ? 'macos-sandbox' : 'none'
  }
  return 'none'
}

function bwrapPath(): string {
  return existsSync('/usr/bin/bwrap') ? '/usr/bin/bwrap' : '/bin/bwrap'
}

/** /lib などがシンボリックリンクか実体かで、bwrap の指定を変える */
function systemMounts(): string[] {
  const args = ['--ro-bind', '/usr', '/usr']
  for (const dir of ['/lib', '/lib64', '/lib32', '/bin', '/sbin']) {
    if (!existsSync(dir)) continue
    const st = lstatSync(dir)
    if (st.isSymbolicLink()) args.push('--symlink', `usr${dir}`, dir)
    else if (st.isDirectory()) args.push('--ro-bind', dir, dir)
  }
  args.push('--ro-bind-try', '/etc/ld.so.cache', '/etc/ld.so.cache')
  return args
}

function sbString(s: string): string {
  return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

function macProfile(p: SandboxPaths, writable: boolean): string {
  return [
    '(version 1)',
    '(deny default)',
    `(allow process-exec (subpath ${sbString(p.javaHome)}))`,
    '(allow process-fork)',
    `(allow file-read* (subpath ${sbString(p.javaHome)}) (subpath ${sbString(p.workDir)}) (subpath ${sbString(p.toolsDir)})` +
      ' (subpath "/System") (subpath "/usr/lib") (subpath "/private/var/db/dyld") (subpath "/private/var/db/timezone")' +
      ' (literal "/dev/null") (literal "/dev/random") (literal "/dev/urandom") (literal "/private/etc/localtime"))',
    '(allow file-read-metadata)',
    writable ? `(allow file-write* (subpath ${sbString(p.workDir)}))` : '',
    '(allow file-write-data (literal "/dev/null"))',
    '(allow sysctl-read)',
    '(allow signal (target self))',
    '(allow process-info* (target self))',
    '(allow mach-lookup (global-name "com.apple.system.logger"))',
    '(allow ipc-posix-shm)',
    '(deny network*)'
  ]
    .filter(Boolean)
    .join('\n')
}

/**
 * java を起動するコマンドを組み立てる。
 * @param writable 作業フォルダに書き込めるか（コンパイル時のみ true）
 */
export function buildLaunch(
  kind: SandboxKind,
  p: SandboxPaths,
  writable: boolean,
  javaArgs: (inner: InnerPaths) => string[]
): Launch {
  if (kind === 'bubblewrap') {
    const inner: InnerPaths = { java: '/jdk/bin/java', work: '/work', tools: '/tools', tmp: '/tmp' }
    const args = [
      '--unshare-all',
      '--die-with-parent',
      '--new-session',
      '--cap-drop',
      'ALL',
      ...systemMounts(),
      '--ro-bind',
      p.javaHome,
      '/jdk',
      '--ro-bind',
      p.toolsDir,
      '/tools',
      writable ? '--bind' : '--ro-bind',
      p.workDir,
      '/work',
      '--proc',
      '/proc',
      '--dev',
      '/dev',
      '--tmpfs',
      '/tmp',
      '--chdir',
      '/work',
      '--clearenv',
      '--setenv',
      'PATH',
      '/jdk/bin',
      '--setenv',
      'LANG',
      'C.UTF-8',
      inner.java,
      ...javaArgs(inner)
    ]
    return { command: bwrapPath(), args, inner }
  }
  const java = join(p.javaHome, 'bin', `java${exe}`)
  const inner: InnerPaths = { java, work: p.workDir, tools: p.toolsDir, tmp: p.workDir }
  if (kind === 'macos-sandbox') {
    return {
      command: '/usr/bin/sandbox-exec',
      args: ['-p', macProfile(p, writable), java, ...javaArgs(inner)],
      inner
    }
  }
  return { command: java, args: javaArgs(inner), inner }
}
