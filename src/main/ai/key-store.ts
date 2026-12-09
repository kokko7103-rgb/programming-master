import { existsSync } from 'node:fs'
import { chmod, readFile, rm, writeFile } from 'node:fs/promises'
import { AppError } from '../errors'
import type { AiKeyStorage } from '@shared/ai'

/** Electron の safeStorage のうち使う部分（テストでは差し替える） */
export interface SafeStorageLike {
  isAsyncEncryptionAvailable(): Promise<boolean>
  encryptStringAsync(plainText: string): Promise<Buffer>
  /** shouldReEncrypt：鍵が新しくなったので、暗号化し直すとよい */
  decryptStringAsync(encrypted: Buffer): Promise<{ result: string; shouldReEncrypt: boolean }>
  /** Linux だけ。basic_text は OS の鍵の保管庫が無く、決まった鍵で暗号化する */
  getSelectedStorageBackend?(): string
}

/**
 * AI の API キーを、OS の暗号化の仕組み（Windows は DPAPI、macOS はキーチェーン）で暗号化して保存する。
 * 学習データ（DB）とは別のファイルに置き、バックアップには含めない。画面には渡さない。
 */
export class AiKeyStore {
  private storageCache: Promise<AiKeyStorage> | null = null

  constructor(
    private readonly file: string,
    private readonly safe: SafeStorageLike,
    private readonly platform: NodeJS.Platform = process.platform
  ) {}

  /** 暗号化の方法（起動中は変わらないので、一度だけ調べる） */
  storage(): Promise<AiKeyStorage> {
    this.storageCache ??= this.safe.isAsyncEncryptionAvailable().then(
      (available): AiKeyStorage => {
        if (!available) return 'unavailable'
        if (this.platform === 'linux' && this.safe.getSelectedStorageBackend?.() === 'basic_text') {
          return 'basic'
        }
        return 'os'
      },
      (): AiKeyStorage => 'unavailable'
    )
    return this.storageCache
  }

  has(): boolean {
    return existsSync(this.file)
  }

  async save(apiKey: string): Promise<void> {
    if ((await this.storage()) === 'unavailable') {
      throw new AppError(
        'AI_NOT_READY',
        'この PC では API キーを暗号化して保存できないため、保存しませんでした。'
      )
    }
    await writeFile(this.file, await this.safe.encryptStringAsync(apiKey), { mode: 0o600 })
    // 既にあったファイルにも、本人だけが読める権限を付け直す（Windows では効果がない）
    await chmod(this.file, 0o600).catch(() => undefined)
  }

  /** 保存したキー。無い・読めないときは null */
  async load(): Promise<string | null> {
    if (!this.has() || (await this.storage()) === 'unavailable') return null
    try {
      const { result, shouldReEncrypt } = await this.safe.decryptStringAsync(
        await readFile(this.file)
      )
      if (shouldReEncrypt) await this.save(result).catch(() => undefined)
      return result
    } catch {
      // 別の PC・別のユーザーで暗号化したファイルは読めない
      return null
    }
  }

  async delete(): Promise<void> {
    await rm(this.file, { force: true })
  }
}
