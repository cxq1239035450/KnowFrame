/**
 * @file 音频工具
 * @description 纯函数：按文件签名识别背景音乐的真实格式（MP3、M4A/AAC、WAV、Ogg），不信任文件名或 MIME；从存储 key 取回扩展名。不读取时长，时长由媒体探测接入层给出。
 */
export type AudioExtension = 'mp3' | 'm4a' | 'wav' | 'ogg'

export interface SniffedAudio {
  extension: AudioExtension
  contentType: 'audio/mpeg' | 'audio/mp4' | 'audio/wav' | 'audio/ogg'
}

const AUDIO_EXTENSIONS: readonly string[] = ['mp3', 'm4a', 'wav', 'ogg']

/** MPEG 音频帧头：11 位同步字，layer 位不为 00（00 是 ADTS AAC，不在支持范围内） */
function isMpegFrame(bytes: Buffer): boolean {
  const first = bytes[0]
  const second = bytes[1]
  if (first !== 0xff || second === undefined) return false
  return (second & 0xe0) === 0xe0 && (second & 0x06) !== 0
}

export function sniffAudio(bytes: Buffer): SniffedAudio | undefined {
  if (bytes.length < 4) return undefined
  if (bytes.toString('ascii', 0, 3) === 'ID3' || isMpegFrame(bytes)) {
    return { extension: 'mp3', contentType: 'audio/mpeg' }
  }
  if (bytes.toString('ascii', 0, 4) === 'OggS')
    return { extension: 'ogg', contentType: 'audio/ogg' }
  if (bytes.length < 12) return undefined
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WAVE') {
    return { extension: 'wav', contentType: 'audio/wav' }
  }
  // QuickTime（主品牌 "qt  "）是视频容器，不作为音乐收下
  if (bytes.toString('ascii', 4, 8) === 'ftyp' && bytes.toString('ascii', 8, 12) !== 'qt  ') {
    return { extension: 'm4a', contentType: 'audio/mp4' }
  }
  return undefined
}

/** 素材文件按 `<哈希>.<扩展名>` 存放；扩展名不是支持的音频格式时返回 undefined */
export function audioExtensionOf(storageKey: string): AudioExtension | undefined {
  const extension = storageKey.split('.').at(-1)?.toLowerCase()
  return extension && AUDIO_EXTENSIONS.includes(extension)
    ? (extension as AudioExtension)
    : undefined
}
