/**
 * @file 图片工具测试
 * @description 验证按文件签名识别图片类型、从文件头读取尺寸，以及纯色 PNG 编码的确定性与可识别性。
 */
import { inflateSync } from 'zlib'
import { encodeSolidPng, readImageSize, sniffImage } from '../image.util'

describe('image.util', () => {
  it('按文件签名识别 PNG、JPEG、WebP，其他返回 undefined', () => {
    expect(sniffImage(encodeSolidPng(2, 2, [0, 0, 0]))?.extension).toBe('png')
    expect(sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))?.contentType).toBe('image/jpeg')
    expect(
      sniffImage(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')]))
        ?.extension,
    ).toBe('webp')
    expect(sniffImage(Buffer.from('GIF89a'))).toBeUndefined()
  })

  it('纯色 PNG 输出确定，像素数据与尺寸一致', () => {
    const png = encodeSolidPng(4, 3, [10, 20, 30])
    expect(png.equals(encodeSolidPng(4, 3, [10, 20, 30]))).toBe(true)
    expect(png.equals(encodeSolidPng(4, 3, [10, 20, 31]))).toBe(false)
    expect(png.readUInt32BE(16)).toBe(4)
    expect(png.readUInt32BE(20)).toBe(3)
    const idatLength = png.readUInt32BE(33)
    const pixels = inflateSync(png.subarray(41, 41 + idatLength))
    expect(pixels.length).toBe(3 * (1 + 4 * 3))
    expect([...pixels.subarray(1, 4)]).toEqual([10, 20, 30])
  })

  it('从文件头读取 PNG、JPEG、WebP 的尺寸，无法识别时返回 undefined', () => {
    expect(readImageSize(encodeSolidPng(7, 5, [0, 0, 0]))).toEqual({ width: 7, height: 5 })
    const jpeg = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0x80,
      0x07, 0x80, 0x03, 0x01, 0x22, 0x00,
    ])
    expect(readImageSize(jpeg)).toEqual({ width: 1920, height: 640 })
    const vp8x = Buffer.alloc(30)
    vp8x.write('RIFF', 0, 'ascii')
    vp8x.write('WEBPVP8X', 8, 'ascii')
    vp8x.writeUIntLE(1023, 24, 3)
    vp8x.writeUIntLE(511, 27, 3)
    expect(readImageSize(vp8x)).toEqual({ width: 1024, height: 512 })
    expect(readImageSize(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBeUndefined()
    expect(readImageSize(Buffer.from('GIF89a'))).toBeUndefined()
  })
})
