/**
 * @file 媒体响应与交付测试
 * @description 验证媒体接口的流式 Range 响应（完整 200、部分 206、后缀范围、416、HEAD 只写头）、只按请求范围读取而不加载完整对象、对象在定位后消失时返回 404、客户端中断时销毁读取流，以及存储可签名时 302 跳转、签名返回 null 时回到流式读取。
 */
import { Readable, Writable } from 'stream'
import type { Response } from 'express'
import { ErrorCode } from '@knowframe/shared'
import { MockStorageAdapter } from '@integrations/storage/adapters/mock.adapter'
import type { StoragePort } from '@integrations/storage/storage.port'
import { MediaDeliveryService } from '../studio/media-delivery.service'
import { sendRangedMedia } from '../studio/media-response'
import type { StoredMedia } from '../studio/media.util'

class FakeResponse extends Writable {
  statusCode = 0
  readonly headers = new Map<string, string>()
  readonly chunks: Buffer[] = []
  readonly req: { method: string }
  location: string | undefined

  constructor(method = 'GET') {
    super()
    this.req = { method }
  }

  override _write(chunk: Buffer, _encoding: BufferEncoding, done: () => void): void {
    this.chunks.push(Buffer.from(chunk))
    done()
  }

  status(code: number): this {
    this.statusCode = code
    return this
  }

  setHeader(name: string, value: string): this {
    this.headers.set(name.toLowerCase(), value)
    return this
  }

  redirect(status: number, url: string): void {
    this.statusCode = status
    this.location = url
    this.end()
  }

  get text(): string {
    return Buffer.concat(this.chunks).toString()
  }

  asResponse(): Response {
    return this as unknown as Response
  }
}

const BODY = Buffer.from('0123456789')
const MEDIA: StoredMedia = { key: 'video/a.mp4', contentType: 'video/mp4', size: BODY.length }

describe('媒体交付', () => {
  let storage: MockStorageAdapter
  let delivery: MediaDeliveryService

  beforeEach(async () => {
    storage = new MockStorageAdapter()
    await storage.put({ key: MEDIA.key, body: BODY, contentType: MEDIA.contentType })
    delivery = new MediaDeliveryService(storage)
  })

  it('没有 Range 时 200 返回完整内容，不调用整体读取', async () => {
    const get = jest.spyOn(storage, 'get')
    const res = new FakeResponse()
    await delivery.send(res.asResponse(), MEDIA, undefined)
    expect(res.statusCode).toBe(200)
    expect(res.text).toBe('0123456789')
    expect(Object.fromEntries(res.headers)).toMatchObject({
      'accept-ranges': 'bytes',
      'content-length': '10',
      'content-type': 'video/mp4',
      'cache-control': 'no-store',
    })
    expect(get).not.toHaveBeenCalled()
  })

  it('部分范围 206，只读取请求的字节', async () => {
    const getStream = jest.spyOn(storage, 'getStream')
    const res = new FakeResponse()
    await delivery.send(res.asResponse(), MEDIA, 'bytes=2-5')
    expect(res.statusCode).toBe(206)
    expect(res.text).toBe('2345')
    expect(res.headers.get('content-range')).toBe('bytes 2-5/10')
    expect(res.headers.get('content-length')).toBe('4')
    expect(getStream).toHaveBeenCalledWith(MEDIA.key, { start: 2, end: 5 })
  })

  it('后缀范围返回最后 N 个字节', async () => {
    const res = new FakeResponse()
    await delivery.send(res.asResponse(), MEDIA, 'bytes=-3')
    expect(res.statusCode).toBe(206)
    expect(res.text).toBe('789')
    expect(res.headers.get('content-range')).toBe('bytes 7-9/10')
  })

  it('范围无法满足时 416 且不打开读取流', async () => {
    const getStream = jest.spyOn(storage, 'getStream')
    const res = new FakeResponse()
    await delivery.send(res.asResponse(), MEDIA, 'bytes=10-')
    expect(res.statusCode).toBe(416)
    expect(res.headers.get('content-range')).toBe('bytes */10')
    expect(res.text).toBe('')
    expect(getStream).not.toHaveBeenCalled()
  })

  it('HEAD 只写响应头，不读取内容', async () => {
    const getStream = jest.spyOn(storage, 'getStream')
    const res = new FakeResponse('HEAD')
    await delivery.send(res.asResponse(), MEDIA, 'bytes=0-1')
    expect(res.statusCode).toBe(206)
    expect(res.headers.get('content-length')).toBe('2')
    expect(res.text).toBe('')
    expect(getStream).not.toHaveBeenCalled()
  })

  it('定位后对象被删除时返回 404 且不写响应头', async () => {
    const res = new FakeResponse()
    await expect(
      sendRangedMedia(res.asResponse(), MEDIA, undefined, async () => null),
    ).rejects.toMatchObject({ errorCode: ErrorCode.NOT_FOUND })
    expect(res.statusCode).toBe(0)
    expect(res.headers.size).toBe(0)
  })

  it('客户端中断时销毁读取流且不抛出', async () => {
    const res = new FakeResponse()
    let pushed = 0
    const source = new Readable({
      read() {
        pushed++
        if (pushed === 1) {
          this.push(Buffer.from('first'))
          setImmediate(() => res.destroy())
        } else setTimeout(() => this.push(Buffer.from('more')), 5)
      },
    })
    await expect(
      sendRangedMedia(res.asResponse(), MEDIA, undefined, async () => source),
    ).resolves.toBeUndefined()
    expect(source.destroyed).toBe(true)
  })

  it('存储可签名时 302 跳转到短期链接，不读取对象', async () => {
    const signed: StoragePort = Object.assign(storage, {
      createReadUrl: jest.fn(async () => 'https://bucket.oss-cn-hangzhou.aliyuncs.com/a?sig=1'),
    })
    const getStream = jest.spyOn(signed, 'getStream')
    const res = new FakeResponse()
    await new MediaDeliveryService(signed).send(res.asResponse(), MEDIA, 'bytes=0-1')
    expect(res.statusCode).toBe(302)
    expect(res.location).toBe('https://bucket.oss-cn-hangzhou.aliyuncs.com/a?sig=1')
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(signed.createReadUrl).toHaveBeenCalledWith(MEDIA.key)
    expect(getStream).not.toHaveBeenCalled()
  })

  it('签名返回 null（旧本地对象）时回到流式读取', async () => {
    const signed: StoragePort = Object.assign(storage, { createReadUrl: jest.fn(async () => null) })
    const res = new FakeResponse()
    await new MediaDeliveryService(signed).send(res.asResponse(), MEDIA, 'bytes=0-1')
    expect(res.statusCode).toBe(206)
    expect(res.text).toBe('01')
  })
})
