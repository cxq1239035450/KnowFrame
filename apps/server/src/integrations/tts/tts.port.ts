/**
 * @file 配音能力接口
 * @description 定义文本转语音接口及注入 token。可选的定时配音用于视频合成，输出按输入顺序排列的单声道 22050 Hz 有符号 16 位小端 PCM。
 */
export const TTS_PORT = Symbol('TTS_PORT')

export interface SynthesizeInput {
  text: string
  voice?: string
  language?: string
}

export interface SynthesizeResult {
  audio: Buffer
  format: 'mp3' | 'wav'
  durationSec: number
}

export interface TimedSpeech {
  text: string
  durationSec: number
}

export interface TtsPort {
  synthesizeCues?(cues: readonly TimedSpeech[], language?: string): Promise<Buffer[]>
  synthesize(input: SynthesizeInput): Promise<SynthesizeResult>
}
