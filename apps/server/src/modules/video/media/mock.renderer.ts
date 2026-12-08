/**
 * @file 模拟视频渲染器
 * @description VIDEO_RENDERER=mock 时使用：不调用任何本地命令，按输入生成确定性的占位字节（不可播放），用于本地开发与离线测试。
 */
import { VIDEO_ASPECT_DIMENSIONS } from '@knowframe/shared'
import type { EngineInfo } from '@integrations/integration.types'
import type { RenderClipInput, RenderClipResult, VideoRenderer } from './video-renderer'

export class MockVideoRenderer implements VideoRenderer {
  readonly engine: EngineInfo = { id: 'mock', label: '本地模拟（占位数据，不可播放）' }

  async render(input: RenderClipInput): Promise<RenderClipResult> {
    const { width, height } = VIDEO_ASPECT_DIMENSIONS[input.aspectRatio]
    const captions = input.shots.map(shot => shot.caption).join('|')
    const payload = `MOCK-CLIP:${input.durationSec}s:${input.aspectRatio}:${input.title}:${captions}`
    return {
      video: Buffer.from(payload, 'utf8'),
      contentType: 'video/mp4',
      width,
      height,
      engine: this.engine.id,
      durationMs: 0,
    }
  }
}
