/**
 * @file 本地磁盘存储适配器测试
 * @description 在临时目录中验证读写往返、覆盖写入、缺失返回 null、文件大小、按范围流式读取、从本地文件复制写入、相对根目录解析，以及越出根目录的非法 key 被拒绝。
 */
import { mkdtemp, readdir, readFile, rm, writeFile } from 'fs/promises'
import type { Readable } from 'stream'
import { tmpdir } from 'os'
import { join, resolve } from 'path'
import { LocalStorageAdapter } from '../storage/adapters/local.adapter'
import { IntegrationError } from '../integration.error'

async function readAll(stream: Readable | null): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of stream ?? []) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks).toString()
}

describe('LocalStorageAdapter', () => {
  let root: string
  let storage: LocalStorageAdapter

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'knowframe-storage-'))
    storage = new LocalStorageAdapter(root)
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  it('写入后可读出，自动创建父目录且不留临时文件', async () => {
    const key = 'video-studio/renders/abc/attempt-1.mp4'
    expect(
      await storage.put({ key, body: Buffer.from('video'), contentType: 'video/mp4' }),
    ).toEqual({ key })
    expect((await storage.get(key))?.toString()).toBe('video')
    expect(await readdir(join(root, 'video-studio', 'renders', 'abc'))).toEqual(['attempt-1.mp4'])
  })

  it('重复写入同一 key 覆盖原内容', async () => {
    await storage.put({ key: 'a/b.txt', body: Buffer.from('v1'), contentType: 'text/plain' })
    await storage.put({ key: 'a/b.txt', body: Buffer.from('v2'), contentType: 'text/plain' })
    expect((await storage.get('a/b.txt'))?.toString()).toBe('v2')
  })

  it('不存在的 key 返回 null', async () => {
    expect(await storage.get('missing/file.png')).toBeNull()
  })

  it('允许以 .. 开头但不是 .. 的文件名', async () => {
    await storage.put({ key: '..hidden', body: Buffer.from('x'), contentType: 'text/plain' })
    expect((await storage.get('..hidden'))?.toString()).toBe('x')
  })

  it('stat 返回文件大小，缺失或目录返回 null', async () => {
    await storage.put({ key: 'a/b.mp4', body: Buffer.from('0123456789'), contentType: 'video/mp4' })
    expect(await storage.stat('a/b.mp4')).toEqual({ size: 10 })
    expect(await storage.stat('a')).toBeNull()
    expect(await storage.stat('missing.mp4')).toBeNull()
  })

  it('getStream 读取完整内容或闭区间字节范围，缺失返回 null', async () => {
    await storage.put({ key: 'a/b.mp4', body: Buffer.from('0123456789'), contentType: 'video/mp4' })
    expect(await readAll(await storage.getStream('a/b.mp4'))).toBe('0123456789')
    expect(await readAll(await storage.getStream('a/b.mp4', { start: 2, end: 4 }))).toBe('234')
    expect(await readAll(await storage.getStream('a/b.mp4', { start: 9, end: 9 }))).toBe('9')
    expect(await storage.getStream('missing.mp4')).toBeNull()
  })

  it('putFile 复制本地文件到 key，保留源文件且不留临时文件', async () => {
    const source = join(root, 'upload-source')
    await writeFile(source, 'uploaded')
    expect(
      await storage.putFile({ key: 'v/u.mp4', filePath: source, contentType: 'video/mp4' }),
    ).toEqual({ key: 'v/u.mp4' })
    expect((await storage.get('v/u.mp4'))?.toString()).toBe('uploaded')
    expect(await readFile(source, 'utf8')).toBe('uploaded')
    expect(await readdir(join(root, 'v'))).toEqual(['u.mp4'])
  })

  it('putFile 源文件不存在时报告不可重试错误且不留临时文件', async () => {
    const error = await storage
      .putFile({ key: 'v/u.mp4', filePath: join(root, 'missing'), contentType: 'video/mp4' })
      .then(
        () => undefined,
        (e: unknown) => e,
      )
    expect(error).toBeInstanceOf(IntegrationError)
    expect((error as IntegrationError).retryable).toBe(false)
    expect(await readdir(join(root, 'v'))).toEqual([])
  })
  it('相对根目录按进程工作目录解析', () => {
    expect(new LocalStorageAdapter('storage').rootDir).toBe(resolve(process.cwd(), 'storage'))
  })

  it.each([
    '',
    '../escape.txt',
    'a/../../escape.txt',
    'a/./b.txt',
    '/etc/passwd',
    'a//b.txt',
    'a/b/',
    'a\\b.txt',
    'C:/Windows/win.ini',
    'a/b.txt:stream',
  ])('拒绝非法 key %p', async key => {
    const errors = await Promise.all([
      storage.get(key).then(
        () => undefined,
        (e: unknown) => e,
      ),
      storage.put({ key, body: Buffer.from('x'), contentType: 'text/plain' }).then(
        () => undefined,
        (e: unknown) => e,
      ),
      storage.stat(key).then(
        () => undefined,
        (e: unknown) => e,
      ),
      storage.getStream(key).then(
        () => undefined,
        (e: unknown) => e,
      ),
    ])
    for (const error of errors) {
      expect(error).toBeInstanceOf(IntegrationError)
      expect((error as IntegrationError).retryable).toBe(false)
      expect((error as IntegrationError).capability).toBe('storage')
    }
    expect(await readdir(root)).toEqual([])
  })
})
