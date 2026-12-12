/**
 * @file OSS 存储适配器测试
 * @description 离线验证私有对象写入（含从本地文件流式上传）、元数据大小、按范围流式读取、响应校验、错误分类、只读签名及迁移回退（旧本地对象不签名），保证厂商凭据不出现在错误中；SDK 全部为替身，不发起网络请求。
 */
import { Readable } from 'stream'
import {
  OssStorageAdapter,
  type OssClient,
  type OssStorageOptions,
} from '../storage/adapters/oss.adapter'
import { FallbackStorageAdapter } from '../storage/adapters/fallback.adapter'
import { MockStorageAdapter } from '../storage/adapters/mock.adapter'

jest.mock('ali-oss', () => jest.fn())

const options: OssStorageOptions = {
  region: 'oss-cn-hangzhou',
  bucket: 'test-bucket',
  accessKeyId: 'test-id',
  accessKeySecret: 'secret',
  prefix: 'knowframe',
  timeoutMs: 1000,
  signedUrlTtlSec: 900,
}

describe('OSS 存储', () => {
  let client: jest.Mocked<OssClient>
  let storage: OssStorageAdapter
  beforeEach(() => {
    client = {
      put: jest.fn().mockResolvedValue({ res: { status: 200 } }),
      get: jest.fn(),
      getObjectMeta: jest.fn(),
      getStream: jest.fn(),
      signatureUrlV4: jest.fn(),
    }
    storage = new OssStorageAdapter(options, client)
  })
  it('确定性对象前缀、私有 ACL 与内容类型，返回业务 key', async () => {
    const input = {
      key: 'video-studio/a.mp4',
      body: Buffer.from('video'),
      contentType: 'video/mp4',
    }
    expect(await storage.put(input)).toEqual({ key: input.key })
    expect(client.put).toHaveBeenCalledWith('knowframe/video-studio/a.mp4', input.body, {
      headers: { 'Content-Type': 'video/mp4', 'x-oss-object-acl': 'private' },
    })
    client.get.mockResolvedValue({ content: input.body, res: { status: 200 } })
    expect(await storage.get(input.key)).toEqual(input.body)
  })
  it('只将 NoSuchKey 视为缺失，Bucket 和权限错误必须报告', async () => {
    client.get.mockRejectedValueOnce({ status: 404, code: 'NoSuchKey' })
    expect(await storage.get('a')).toBeNull()
    client.get.mockRejectedValueOnce({ status: 404, code: 'NoSuchBucket' })
    await expect(storage.get('a')).rejects.toMatchObject({ retryable: false })
    client.get.mockRejectedValueOnce({
      status: 403,
      code: 'AccessDenied',
      message: 'secret signature',
    })
    await expect(storage.get('a')).rejects.toThrow('OSS 读取失败')
  })
  it('网络和限流可重试，错误不保留厂商消息或 cause', async () => {
    client.put.mockRejectedValue({ status: 503, message: 'secret signature' })
    await expect(
      storage.put({ key: 'a', body: Buffer.from('a'), contentType: 'text/plain' }),
    ).rejects.toMatchObject({ retryable: true, message: 'OSS 写入失败，请检查连接与 Bucket 权限' })
  })
  it('拒绝格式错误的 SDK 响应', async () => {
    client.put.mockResolvedValue({})
    await expect(
      storage.put({ key: 'a', body: Buffer.from('a'), contentType: 'text/plain' }),
    ).rejects.toThrow('响应格式')
    client.get.mockResolvedValue({ content: 'not-buffer', res: { status: 200 } })
    await expect(storage.get('a')).rejects.toThrow('响应格式')
  })
  it.each(['', '../a', '/a', 'a//b', 'a\\b', 'C:/a', 'a/./b', 'a\0b'])(
    '拒绝非法对象 key %s',
    async key => {
      await expect(storage.get(key)).rejects.toThrow('key')
      expect(client.get).not.toHaveBeenCalled()
    },
  )
  it('只签发有限时效 GET 链接，不扩大对象访问范围', async () => {
    client.signatureUrlV4.mockResolvedValue(
      'https://test-bucket.oss-cn-hangzhou.aliyuncs.com/knowframe/a?signature=test',
    )
    await storage.createReadUrl('a', 120)
    expect(client.signatureUrlV4).toHaveBeenCalledWith('GET', 120, undefined, 'knowframe/a')
    await expect(storage.createReadUrl('a', 7200)).rejects.toThrow('有效期')
  })
  it('迁移回退仅处理缺失，新写入只进入 OSS', async () => {
    const legacy = new MockStorageAdapter()
    await legacy.put({ key: 'old', body: Buffer.from('old'), contentType: 'text/plain' })
    const fallback = new FallbackStorageAdapter(storage, legacy)
    client.get.mockRejectedValueOnce({ code: 'NoSuchKey' })
    expect(await fallback.get('old')).toEqual(Buffer.from('old'))
    client.get.mockRejectedValueOnce({ status: 403, code: 'AccessDenied' })
    await expect(fallback.get('old')).rejects.toThrow('OSS')
    await fallback.put({ key: 'new', body: Buffer.from('new'), contentType: 'text/plain' })
    expect(await legacy.get('new')).toBeNull()
  })
  it('从本地文件流式上传：传文件路径给 SDK，保持私有 ACL 与内容类型', async () => {
    expect(
      await storage.putFile({ key: 'a.mp4', filePath: '/tmp/upload-1', contentType: 'video/mp4' }),
    ).toEqual({ key: 'a.mp4' })
    expect(client.put).toHaveBeenCalledWith('knowframe/a.mp4', '/tmp/upload-1', {
      mime: 'video/mp4',
      headers: { 'Content-Type': 'video/mp4', 'x-oss-object-acl': 'private' },
    })
    client.put.mockRejectedValueOnce({ status: 503 })
    await expect(
      storage.putFile({ key: 'a.mp4', filePath: '/tmp/upload-1', contentType: 'video/mp4' }),
    ).rejects.toMatchObject({ retryable: true })
  })
  it('stat 读取对象元数据中的大小，NoSuchKey 视为缺失，其他错误报告', async () => {
    client.getObjectMeta.mockResolvedValueOnce({
      status: 200,
      res: { status: 200, headers: { 'content-length': '1234' } },
    })
    expect(await storage.stat('a')).toEqual({ size: 1234 })
    expect(client.getObjectMeta).toHaveBeenCalledWith('knowframe/a')
    client.getObjectMeta.mockRejectedValueOnce({ status: 404, code: 'NoSuchKey' })
    expect(await storage.stat('a')).toBeNull()
    client.getObjectMeta.mockRejectedValueOnce({ status: 403, code: 'AccessDenied' })
    await expect(storage.stat('a')).rejects.toThrow('OSS 读取失败')
    client.getObjectMeta.mockResolvedValueOnce({ res: { status: 200, headers: {} } })
    await expect(storage.stat('a')).rejects.toThrow('响应格式')
  })
  it('getStream 按范围发送 Range 头并返回 SDK 流；范围被忽略时拒绝并销毁流', async () => {
    const stream = Readable.from([Buffer.from('bc')])
    client.getStream.mockResolvedValueOnce({ stream, res: { status: 206 } })
    expect(await storage.getStream('a', { start: 1, end: 2 })).toBe(stream)
    expect(client.getStream).toHaveBeenCalledWith('knowframe/a', {
      headers: { Range: 'bytes=1-2' },
    })

    const full = Readable.from([Buffer.from('abc')])
    client.getStream.mockResolvedValueOnce({ stream: full, res: { status: 200 } })
    expect(await storage.getStream('a')).toBe(full)
    expect(client.getStream).toHaveBeenLastCalledWith('knowframe/a', {})

    const ignored = Readable.from([Buffer.from('abc')])
    client.getStream.mockResolvedValueOnce({ stream: ignored, res: { status: 200 } })
    await expect(storage.getStream('a', { start: 1, end: 2 })).rejects.toThrow('响应格式')
    expect(ignored.destroyed).toBe(true)

    client.getStream.mockRejectedValueOnce({ status: 404, code: 'NoSuchKey' })
    expect(await storage.getStream('a')).toBeNull()
    client.getStream.mockRejectedValueOnce({ status: 403, code: 'AccessDenied' })
    await expect(storage.getStream('a')).rejects.toThrow('OSS 读取失败')
  })
  it('迁移回退：只对主存储中存在的对象签发链接，旧本地对象改为流式读取', async () => {
    const legacy = new MockStorageAdapter()
    await legacy.put({ key: 'old', body: Buffer.from('old'), contentType: 'text/plain' })
    const fallback = new FallbackStorageAdapter(storage, legacy)
    client.getObjectMeta.mockRejectedValue({ code: 'NoSuchKey' })
    client.getStream.mockRejectedValue({ code: 'NoSuchKey' })
    expect(await fallback.stat('old')).toEqual({ size: 3 })
    expect(await fallback.createReadUrl('old')).toBeNull()
    const stream = await fallback.getStream('old', { start: 1, end: 2 })
    const chunks: Buffer[] = []
    for await (const chunk of stream ?? []) chunks.push(chunk as Buffer)
    expect(Buffer.concat(chunks).toString()).toBe('ld')
    expect(client.signatureUrlV4).not.toHaveBeenCalled()

    client.getObjectMeta.mockResolvedValue({
      res: { status: 200, headers: { 'content-length': '3' } },
    })
    client.signatureUrlV4.mockResolvedValue('https://test-bucket.oss-cn-hangzhou.aliyuncs.com/x')
    expect(await fallback.createReadUrl('new')).toBe(
      'https://test-bucket.oss-cn-hangzhou.aliyuncs.com/x',
    )
  })
})
