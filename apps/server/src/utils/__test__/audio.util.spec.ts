/**
 * @file 音频工具测试
 * @description 验证按文件签名识别 MP3（ID3 与裸帧）、M4A、WAV、Ogg，拒绝 ADTS AAC、QuickTime 与图片，以及从存储 key 取回音频扩展名。
 */
import { audioExtensionOf, sniffAudio } from '../audio.util'
import { encodeSolidPng } from '../image.util'

const pad = (head: number[] | string): Buffer => {
  const bytes = typeof head === 'string' ? Buffer.from(head, 'latin1') : Buffer.from(head)
  return Buffer.concat([bytes, Buffer.alloc(16)])
}

describe('sniffAudio', () => {
  it('识别 MP3、M4A、WAV 与 Ogg', () => {
    expect(sniffAudio(pad('ID3\u0004'))).toEqual({ extension: 'mp3', contentType: 'audio/mpeg' })
    expect(sniffAudio(pad([0xff, 0xfb, 0x90, 0x64]))?.extension).toBe('mp3')
    expect(sniffAudio(pad('\u0000\u0000\u0000\u0020ftypM4A '))).toEqual({
      extension: 'm4a',
      contentType: 'audio/mp4',
    })
    expect(sniffAudio(pad('RIFF\u0024\u0000\u0000\u0000WAVE'))).toEqual({
      extension: 'wav',
      contentType: 'audio/wav',
    })
    expect(sniffAudio(pad('OggS'))?.contentType).toBe('audio/ogg')
  })

  it('拒绝 ADTS AAC、QuickTime、WebP、图片与过短内容', () => {
    expect(sniffAudio(pad([0xff, 0xf1, 0x50, 0x80]))).toBeUndefined()
    expect(sniffAudio(pad('\u0000\u0000\u0000\u0014ftypqt  '))).toBeUndefined()
    expect(sniffAudio(pad('RIFF\u0024\u0000\u0000\u0000WEBP'))).toBeUndefined()
    expect(sniffAudio(encodeSolidPng(2, 2, [0, 0, 0]))).toBeUndefined()
    expect(sniffAudio(Buffer.from('ID'))).toBeUndefined()
  })
})

describe('audioExtensionOf', () => {
  it('只返回支持的音频扩展名', () => {
    expect(audioExtensionOf('assets/ws/abc.MP3')).toBe('mp3')
    expect(audioExtensionOf('assets/ws/abc.m4a')).toBe('m4a')
    expect(audioExtensionOf('assets/ws/abc.png')).toBeUndefined()
    expect(audioExtensionOf('assets/ws/abc')).toBeUndefined()
  })
})
