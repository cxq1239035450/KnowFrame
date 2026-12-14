/**
 * @file 模拟镜头合成器
 * @description 仅在离线测试中返回确定性占位字节，不参与运行时注册。
 */
import { buffer } from 'stream/consumers'
import { createHash } from 'crypto'
import type { EngineInfo } from '@integrations/integration.types'
import type { ClipComposeInput, ClipComposeResult, ClipComposer } from '../compose/clip-composer'
import { composeDimensions } from '../compose/compose-plan'

export class MockClipComposer implements ClipComposer {
  readonly engine: EngineInfo = { id: 'mock', label: '本地模拟镜头合成（占位数据，不可播放）' }

  async compose(input: ClipComposeInput): Promise<ClipComposeResult> {
    const { width, height } = composeDimensions(input.aspectRatio)
    const hash = createHash('sha256')
    for (const clip of input.clips) {
      hash
        .update(`${clip.shotIndex}:${clip.hasAudio}:`)
        .update(typeof clip.video === 'function' ? await buffer(await clip.video()) : clip.video)
    }
    hash.update(
      JSON.stringify([
        input.shots,
        input.burnCaptions ? input.captions : null,
        input.durationSec,
        input.aspectRatio,
        input.audio,
        input.burnCaptions,
        ...(input.finish || input.captionPosition
          ? [input.finish ?? null, input.captionPosition ?? null]
          : []),
      ]),
    )
    return {
      video: Buffer.from(`MOCK-COMPOSE:${hash.digest('hex')}`, 'utf8'),
      contentType: 'video/mp4',
      width,
      height,
      engine: this.engine.id,
      durationMs: 0,
    }
  }
}
