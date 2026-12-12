/**
 * @file 模拟镜头合成器
 * @description VIDEO_GEN_PROVIDER=mock 时使用（mock 生成的镜头本身就是不可播放的占位字节）：不调用任何本地命令，按素材、字幕、时长、声音开关与字幕烧录开关生成确定性的占位字节，用于本地开发与离线测试。
 */
import { createHash } from 'crypto'
import type { EngineInfo } from '@integrations/integration.types'
import type { ClipComposeInput, ClipComposeResult, ClipComposer } from './clip-composer'
import { composeDimensions } from './compose-plan'

export class MockClipComposer implements ClipComposer {
  readonly engine: EngineInfo = { id: 'mock', label: '本地模拟镜头合成（占位数据，不可播放）' }

  async compose(input: ClipComposeInput): Promise<ClipComposeResult> {
    const { width, height } = composeDimensions(input.aspectRatio)
    const hash = createHash('sha256')
    for (const clip of input.clips) {
      hash.update(`${clip.shotIndex}:${clip.hasAudio}:`).update(clip.video)
    }
    hash.update(
      JSON.stringify([
        input.shots,
        input.burnCaptions ? input.captions : null,
        input.durationSec,
        input.aspectRatio,
        input.audio,
        input.burnCaptions,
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
