/**
 * @file 本地磁盘存储适配器测试
 * @description 在临时目录中验证读写往返、覆盖写入、缺失返回 null、相对根目录解析，以及越出根目录的非法 key 被拒绝。
 */
import { mkdtemp, readdir, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join, resolve } from 'path'
import { LocalStorageAdapter } from '../storage/adapters/local.adapter'
import { IntegrationError } from '../integration.error'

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
    ])
    for (const error of errors) {
      expect(error).toBeInstanceOf(IntegrationError)
      expect((error as IntegrationError).retryable).toBe(false)
      expect((error as IntegrationError).capability).toBe('storage')
    }
    expect(await readdir(root)).toEqual([])
  })
})
