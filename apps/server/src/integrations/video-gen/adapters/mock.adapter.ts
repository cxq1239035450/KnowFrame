/**
 * @file 视频生成 mock 适配器
 * @description 返回占位视频数据，用于本地跑通制作流程。
 */
import type { GenerateShotInput, GenerateShotResult, VideoGenPort } from '../video-gen.port'

export class MockVideoGenAdapter implements VideoGenPort {
  async generateShot(input: GenerateShotInput): Promise<GenerateShotResult> {
    return {
      video: Buffer.from(`MOCK-VIDEO:${input.durationSec}s:${input.description}`, 'utf8'),
      format: 'mp4',
    }
  }
}
