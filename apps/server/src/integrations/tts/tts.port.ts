/**
 * @file 配音能力接口
 * @description 定义文本转语音接口及注入 token。
 */
export const TTS_PORT = Symbol('TTS_PORT')

export interface SynthesizeInput {
  text: string
  voice?: string
}

export interface SynthesizeResult {
  audio: Buffer
  format: 'mp3' | 'wav'
  durationSec: number
}

export interface TtsPort {
  synthesize(input: SynthesizeInput): Promise<SynthesizeResult>
}
