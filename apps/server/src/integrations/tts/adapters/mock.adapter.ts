/**
 * @file 配音 mock 适配器
 * @description 返回占位音频数据，按每秒 5 个字估算时长。
 */
import type { SynthesizeInput, SynthesizeResult, TtsPort } from '../tts.port'

export const MOCK_CHARS_PER_SECOND = 5

export class MockTtsAdapter implements TtsPort {
  async synthesize(input: SynthesizeInput): Promise<SynthesizeResult> {
    const chars = Array.from(input.text).length
    return {
      audio: Buffer.from(`MOCK-AUDIO:${input.text}`, 'utf8'),
      format: 'mp3',
      durationSec: Math.max(1, chars / MOCK_CHARS_PER_SECOND),
    }
  }
}
