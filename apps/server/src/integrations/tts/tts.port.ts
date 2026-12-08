/**
 * @file 配音能力接口
 * @description 定义文本转语音接口及注入 token。当前没有业务模块调用（成片由 Remotion 渲染、配音尚未接入），保留供后续自动配音使用。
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
