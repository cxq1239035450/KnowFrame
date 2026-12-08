/**
 * @file 视频工作室媒体工具测试
 * @description 验证图片与视频的文件签名识别，以及 Range 请求头解析（完整、部分、后缀、越界与多段）。
 */
import { parseByteRange, sniffImage, sniffVideo } from '../studio/media.util'
import { MP4_BYTES, PNG_BYTES } from './video-studio.fakes'

describe('sniffImage', () => {
  it('按文件签名识别 PNG、JPEG、WebP', () => {
    expect(sniffImage(PNG_BYTES)).toEqual({ extension: 'png', contentType: 'image/png' })
    expect(sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toEqual({
      extension: 'jpg',
      contentType: 'image/jpeg',
    })
    const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')])
    expect(sniffImage(webp)).toEqual({ extension: 'webp', contentType: 'image/webp' })
  })

  it('无法识别的内容返回 undefined', () => {
    expect(sniffImage(Buffer.from('GIF89a......'))).toBeUndefined()
    expect(sniffImage(Buffer.alloc(0))).toBeUndefined()
  })
})

describe('sniffVideo', () => {
  it('按 ftyp 识别 MP4 与 QuickTime，按 EBML 头识别 WebM', () => {
    expect(sniffVideo(MP4_BYTES)).toEqual({ extension: 'mp4', contentType: 'video/mp4' })
    const mov = Buffer.concat([Buffer.alloc(4), Buffer.from('ftypqt  '), Buffer.alloc(8)])
    expect(sniffVideo(mov)).toEqual({ extension: 'mov', contentType: 'video/quicktime' })
    const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01])
    expect(sniffVideo(webm)).toEqual({ extension: 'webm', contentType: 'video/webm' })
  })

  it('无法识别的内容返回 undefined', () => {
    expect(sniffVideo(Buffer.from('MOCK-CLIP:10s'))).toBeUndefined()
    expect(sniffVideo(PNG_BYTES)).toBeUndefined()
  })
})

describe('parseByteRange', () => {
  it('没有或无法识别的 Range 返回 null（按完整内容响应）', () => {
    expect(parseByteRange(undefined, 100)).toBeNull()
    expect(parseByteRange('items=0-1', 100)).toBeNull()
    expect(parseByteRange('bytes=0-1,5-6', 100)).toBeNull()
  })

  it('解析起止、开放结尾与后缀范围，结尾超出时截到文件末尾', () => {
    expect(parseByteRange('bytes=0-9', 100)).toEqual({ start: 0, end: 9 })
    expect(parseByteRange('bytes=90-', 100)).toEqual({ start: 90, end: 99 })
    expect(parseByteRange('bytes=-10', 100)).toEqual({ start: 90, end: 99 })
    expect(parseByteRange('bytes=-500', 100)).toEqual({ start: 0, end: 99 })
    expect(parseByteRange('bytes=50-500', 100)).toEqual({ start: 50, end: 99 })
  })

  it('无法满足的范围返回 invalid', () => {
    expect(parseByteRange('bytes=-', 100)).toBe('invalid')
    expect(parseByteRange('bytes=-0', 100)).toBe('invalid')
    expect(parseByteRange('bytes=100-', 100)).toBe('invalid')
    expect(parseByteRange('bytes=9-3', 100)).toBe('invalid')
    expect(parseByteRange('bytes=0-', 0)).toBe('invalid')
  })
})
