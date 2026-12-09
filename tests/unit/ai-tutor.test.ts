/**
 * AI 講師（Phase 5）：Claude との通信と API キーの保存。
 * 通信は fetch を差し替えて、送る内容と、返ってきた内容の扱いを確かめる（実際には送らない）。
 */
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { CLAUDE_MODEL, ClaudeTutor } from '../../src/main/ai/claude-tutor'
import { AiKeyStore } from '../../src/main/ai/key-store'
import { TutorError, type TutorPrompt } from '../../src/main/ai/tutor'
import { AppError } from '../../src/main/errors'
import { fakeSafeStorage } from './handler-deps'

const KEY = 'sk-ant-test-' + 'k'.repeat(32)

const PROMPT: TutorPrompt = {
  system: 'SYSTEM',
  blocks: [
    { text: 'A', cache: true },
    { text: 'B', cache: true },
    { text: 'C', cache: true },
    { text: 'D', cache: true },
    { text: 'E' }
  ],
  effort: 'low'
}

interface Call {
  url: string
  method: string
  headers: Headers
  body: Record<string, unknown> | null
}

/** 決まった応答を返す fetch。送った内容を calls に残す */
function mockFetch(respond: (call: Call, signal?: AbortSignal | null) => Promise<Response>) {
  const calls: Call[] = []
  const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const call: Call = {
      url: String(input),
      method: init?.method ?? 'GET',
      headers: new Headers(init?.headers),
      body:
        typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : null
    }
    calls.push(call)
    return respond(call, init?.signal)
  }) as typeof globalThis.fetch
  return { fetch, calls }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'request-id': 'req_test' }
  })
}

function sse(events: { type: string }[]): Response {
  const body = events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('')
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
}

function message(content: unknown[], stopReason: string | null) {
  return {
    id: 'msg_test',
    type: 'message',
    role: 'assistant',
    model: CLAUDE_MODEL,
    content,
    stop_reason: stopReason,
    stop_sequence: null,
    usage: { input_tokens: 12, output_tokens: 34 }
  }
}

/** 文章を少しずつ返すストリーム。fallback を入れると、途中で別のモデルに切り替わる */
function textStream(parts: string[], opts: { stopReason?: string; fallbackAfter?: number } = {}) {
  const events: { type: string; [k: string]: unknown }[] = [
    { type: 'message_start', message: message([], null) }
  ]
  let index = 0
  events.push({ type: 'content_block_start', index, content_block: { type: 'text', text: '' } })
  parts.forEach((text, i) => {
    events.push({ type: 'content_block_delta', index, delta: { type: 'text_delta', text } })
    if (opts.fallbackAfter === i) {
      events.push({ type: 'content_block_stop', index })
      index++
      events.push({
        type: 'content_block_start',
        index,
        content_block: {
          type: 'fallback',
          from: { model: CLAUDE_MODEL },
          to: { model: 'claude-opus-4-8' },
          trigger: { type: 'refusal', category: null }
        }
      })
      events.push({ type: 'content_block_stop', index })
      index++
      events.push({ type: 'content_block_start', index, content_block: { type: 'text', text: '' } })
    }
  })
  events.push({ type: 'content_block_stop', index })
  events.push({
    type: 'message_delta',
    delta: { stop_reason: opts.stopReason ?? 'end_turn', stop_sequence: null },
    usage: { output_tokens: 34 }
  })
  events.push({ type: 'message_stop' })
  return sse(events)
}

function tutorWith(fetch: typeof globalThis.fetch, key: string | null = KEY) {
  return new ClaudeTutor(() => Promise.resolve(key), { fetch, maxRetries: 0 })
}

function collect() {
  const out = { text: '', restarts: 0 }
  return {
    out,
    handlers: {
      onText: (t: string) => {
        out.text += t
      },
      onRestart: () => {
        out.restarts++
        out.text = ''
      }
    }
  }
}

describe('ClaudeTutor', () => {
  const saved = { ...process.env }
  beforeEach(() => {
    // 環境変数で送り先や認証が変わらないこと
    process.env['ANTHROPIC_BASE_URL'] = 'http://example.invalid'
    process.env['ANTHROPIC_AUTH_TOKEN'] = 'env-token'
  })
  afterEach(() => {
    process.env = { ...saved }
  })

  it('回答を少しずつ受け取り、送る内容は決まった形にする', async () => {
    const { fetch, calls } = mockFetch(() => Promise.resolve(textStream(['こん', 'にちは'])))
    const { out, handlers } = collect()
    const result = await tutorWith(fetch).stream(PROMPT, handlers, new AbortController().signal)

    expect(out.text).toBe('こんにちは')
    expect(result).toEqual({ stopReason: 'end', usage: { inputTokens: 12, outputTokens: 34 } })

    const call = calls[0]!
    expect(call.url).toBe('https://api.anthropic.com/v1/messages')
    expect(call.method).toBe('POST')
    // この SDK は API キーを Authorization ヘッダーで送る。環境変数のトークンには置き換わらない
    expect(call.headers.get('authorization')).toBe(`Bearer ${KEY}`)
    expect(call.headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01')
    const body = call.body!
    expect(body).toMatchObject({
      model: 'claude-opus-5-5',
      stream: true,
      fallbacks: 'default',
      output_config: { effort: 'low' },
      system: [{ type: 'text', text: 'SYSTEM', cache_control: { type: 'ephemeral' } }]
    })
    expect(body).not.toHaveProperty('thinking')
    expect(body).not.toHaveProperty('betas')
    const content = (
      body['messages'] as { content: { text: string; cache_control?: unknown }[] }[]
    )[0]!.content
    // キャッシュの目印は system と合わせて 4 か所まで
    expect(content.map((c) => [c.text, c.cache_control !== undefined])).toEqual([
      ['A', true],
      ['B', true],
      ['C', true],
      ['D', false],
      ['E', false]
    ])
  })

  it('途中で別のモデルに切り替わったら、それまでの文章を捨てる', async () => {
    const { fetch } = mockFetch(() =>
      Promise.resolve(textStream(['途中まで', '続き'], { fallbackAfter: 0 }))
    )
    const { out, handlers } = collect()
    await tutorWith(fetch).stream(PROMPT, handlers, new AbortController().signal)
    expect(out.restarts).toBe(1)
    expect(out.text).toBe('続き')
  })

  it('長すぎて途中で終わったときと、答えられなかったとき', async () => {
    const long = mockFetch(() => Promise.resolve(textStream(['…'], { stopReason: 'max_tokens' })))
    const r = await tutorWith(long.fetch).stream(
      PROMPT,
      collect().handlers,
      new AbortController().signal
    )
    expect(r?.stopReason).toBe('max_tokens')

    const refusal = mockFetch(() => Promise.resolve(textStream([], { stopReason: 'refusal' })))
    await expect(
      tutorWith(refusal.fetch).stream(PROMPT, collect().handlers, new AbortController().signal)
    ).rejects.toMatchObject({ code: 'REFUSED' })
  })

  it('止めたら null を返す（エラーにしない）', async () => {
    const { fetch } = mockFetch(
      (_call, signal) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
        })
    )
    const controller = new AbortController()
    const pending = tutorWith(fetch).stream(PROMPT, collect().handlers, controller.signal)
    setTimeout(() => controller.abort(), 10)
    await expect(pending).resolves.toBeNull()
  })

  it.each([
    [401, 'authentication_error', 'AUTH'],
    [403, 'permission_error', 'AUTH'],
    [429, 'rate_limit_error', 'RATE_LIMIT'],
    [400, 'invalid_request_error', 'REJECTED'],
    [500, 'api_error', 'UNAVAILABLE'],
    [529, 'overloaded_error', 'UNAVAILABLE'],
    [404, 'not_found_error', 'FAILED']
  ])('HTTP %i は %s として %s にする', async (status, type, code) => {
    const { fetch } = mockFetch(() =>
      Promise.resolve(json({ type: 'error', error: { type, message: 'x' } }, status))
    )
    await expect(
      tutorWith(fetch).stream(PROMPT, collect().handlers, new AbortController().signal)
    ).rejects.toMatchObject({ code })
  })

  it('つながらないときは OFFLINE、API キーが無いときは NOT_READY', async () => {
    const offline = mockFetch(() => Promise.reject(new TypeError('fetch failed')))
    await expect(tutorWith(offline.fetch).verify()).rejects.toMatchObject({ code: 'OFFLINE' })

    const none = mockFetch(() => Promise.resolve(json({})))
    const err = await tutorWith(none.fetch, null)
      .verify()
      .catch((e: unknown) => e)
    expect(err).toBeInstanceOf(TutorError)
    expect(err).toMatchObject({ code: 'NOT_READY' })
    expect(none.calls).toHaveLength(0)
  })

  it('API キーの確認は、モデルの情報を取るだけ', async () => {
    const { fetch, calls } = mockFetch(() =>
      Promise.resolve(
        json({
          type: 'model',
          id: CLAUDE_MODEL,
          display_name: 'Claude',
          created_at: '2026-01-01T00:00:00Z'
        })
      )
    )
    await tutorWith(fetch).verify()
    expect(calls[0]!.method).toBe('GET')
    expect(calls[0]!.url).toBe('https://api.anthropic.com/v1/models/claude-opus-5-5')
  })

  it('決まった形の JSON で答えてもらう', async () => {
    const schema = z.object({ answer: z.number() })
    const { fetch, calls } = mockFetch(() =>
      Promise.resolve(
        json(message([{ type: 'text', text: JSON.stringify({ answer: 4 }) }], 'end_turn'))
      )
    )
    const r = await tutorWith(fetch).generate({ ...PROMPT, effort: 'medium' }, schema)
    expect(r).toEqual({ value: { answer: 4 }, usage: { inputTokens: 12, outputTokens: 34 } })
    const call = calls[0]!
    expect(call.headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01')
    expect(call.body).toMatchObject({
      model: 'claude-opus-5-5',
      fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema' } }
    })
    expect(call.body).not.toHaveProperty('stream', true)
  })

  it('JSON の回答が途中で終わったときと、答えられなかったとき', async () => {
    const schema = z.object({ answer: z.number() })
    const cut = mockFetch(() =>
      Promise.resolve(json(message([{ type: 'text', text: '{"answer":' }], 'max_tokens')))
    )
    await expect(tutorWith(cut.fetch).generate(PROMPT, schema)).rejects.toMatchObject({
      code: 'FAILED'
    })
    const refused = mockFetch(() => Promise.resolve(json(message([], 'refusal'))))
    await expect(tutorWith(refused.fetch).generate(PROMPT, schema)).rejects.toMatchObject({
      code: 'REFUSED'
    })
  })
})

// ---------- API キーの保存 ----------

describe('AiKeyStore', () => {
  const file = () => join(mkdtempSync(join(tmpdir(), 'cq-key-')), 'ai-key.bin')

  it('暗号化して保存し、読み出せる。削除できる', async () => {
    const path = file()
    const store = new AiKeyStore(path, fakeSafeStorage())
    expect(store.has()).toBe(false)
    expect(await store.load()).toBeNull()
    await store.save(KEY)
    expect(store.has()).toBe(true)
    expect(readFileSync(path, 'utf8')).toBe(`enc:${KEY}`)
    if (process.platform !== 'win32') expect(statSync(path).mode & 0o777).toBe(0o600)
    expect(await store.load()).toBe(KEY)
    await store.delete()
    expect(store.has()).toBe(false)
    await store.delete()
  })

  it('暗号化の方法：OS の仕組み・簡易的な方法・使えない', async () => {
    expect(await new AiKeyStore(file(), fakeSafeStorage(), 'win32').storage()).toBe('os')
    expect(
      await new AiKeyStore(file(), fakeSafeStorage(true, 'basic_text'), 'linux').storage()
    ).toBe('basic')
    expect(
      await new AiKeyStore(file(), fakeSafeStorage(true, 'basic_text'), 'darwin').storage()
    ).toBe('os')
    expect(await new AiKeyStore(file(), fakeSafeStorage(false)).storage()).toBe('unavailable')
    const broken = {
      ...fakeSafeStorage(),
      isAsyncEncryptionAvailable: () => Promise.reject(new Error('no'))
    }
    expect(await new AiKeyStore(file(), broken).storage()).toBe('unavailable')
  })

  it('暗号化できない PC では保存しない', async () => {
    const path = file()
    const store = new AiKeyStore(path, fakeSafeStorage(false))
    await expect(store.save(KEY)).rejects.toBeInstanceOf(AppError)
    expect(store.has()).toBe(false)
  })

  it('読めないファイルは null。鍵が新しくなったら暗号化し直す', async () => {
    const path = file()
    writeFileSync(path, 'garbage')
    expect(await new AiKeyStore(path, fakeSafeStorage()).load()).toBeNull()

    const safe = fakeSafeStorage()
    let encrypted = 0
    const rotating = {
      ...safe,
      encryptStringAsync: (s: string) => {
        encrypted++
        return safe.encryptStringAsync(s)
      },
      decryptStringAsync: async (b: Buffer) => ({
        ...(await safe.decryptStringAsync(b)),
        shouldReEncrypt: true
      })
    }
    const store = new AiKeyStore(path, rotating)
    await store.save(KEY)
    expect(encrypted).toBe(1)
    expect(await store.load()).toBe(KEY)
    expect(encrypted).toBe(2)
  })
})
