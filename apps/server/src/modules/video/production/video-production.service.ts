/**
 * @file 视频制作服务
 * @description 执行一轮完整制作：脚本 → 分镜 → 镜头 → 配音 → 字幕 → 合成 → 质检，返回成片交付物。产物按 taskId 与轮次组织存储 key，重试时覆盖写入，保证幂等。
 */
import { Inject, Injectable, Logger } from '@nestjs/common'
import type { VideoDeliverable } from '@knowframe/shared'
import { LLM_PORT, type LlmPort } from '@integrations/llm/llm.port'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import { TTS_PORT, type TtsPort } from '@integrations/tts/tts.port'
import { VIDEO_GEN_PORT, type VideoGenPort } from '@integrations/video-gen/video-gen.port'
import { buildComposeManifest } from '../post/compose'
import { evaluateQc } from '../post/qc'
import { buildSrt } from '../post/subtitles'
import { SCRIPT_SYSTEM_PROMPT, buildScriptPrompt } from '../script/script-prompt'
import { buildStoryboard } from '../script/storyboard'
import type { VideoProduceJobData } from '../video.types'

const AUDIO_CONTENT_TYPES = { mp3: 'audio/mpeg', wav: 'audio/wav' } as const

export const storagePrefixOf = (taskId: string, round: number): string => `videos/${taskId}/round-${round}`

@Injectable()
export class VideoProductionService {
  private readonly logger = new Logger(VideoProductionService.name)

  constructor(
    @Inject(LLM_PORT) private readonly llm: LlmPort,
    @Inject(VIDEO_GEN_PORT) private readonly videoGen: VideoGenPort,
    @Inject(TTS_PORT) private readonly tts: TtsPort,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
  ) {}

  async produce(job: VideoProduceJobData): Promise<VideoDeliverable> {
    const prefix = storagePrefixOf(job.taskId, job.round)

    const script = await this.llm.generateText({ system: SCRIPT_SYSTEM_PROMPT, prompt: buildScriptPrompt(job) })
    const storyboard = buildStoryboard(script)

    const shotKeys = await Promise.all(
      storyboard.map(async scene => {
        const shot = await this.videoGen.generateShot({ description: scene.description, durationSec: scene.durationSec })
        const { key } = await this.storage.put({
          key: `${prefix}/shots/${scene.index}.${shot.format}`,
          body: shot.video,
          contentType: 'video/mp4',
        })
        return key
      }),
    )

    const voiceover = await this.tts.synthesize({ text: storyboard.map(scene => scene.narration).join('，') })
    const { key: voiceoverKey } = await this.storage.put({
      key: `${prefix}/voiceover.${voiceover.format}`,
      body: voiceover.audio,
      contentType: AUDIO_CONTENT_TYPES[voiceover.format],
    })

    const subtitles = buildSrt(storyboard)
    const { key: subtitlesKey } = await this.storage.put({
      key: `${prefix}/subtitles.srt`,
      body: Buffer.from(subtitles, 'utf8'),
      contentType: 'application/x-subrip',
    })

    const { key: videoKey } = await this.storage.put({
      key: `${prefix}/final.manifest.json`,
      body: Buffer.from(buildComposeManifest({ storyboard, shotKeys, voiceoverKey, subtitlesKey }), 'utf8'),
      contentType: 'application/json',
    })

    const qc = evaluateQc({ storyboard, subtitles, voiceoverDurationSec: voiceover.durationSec })
    this.logger.log({ msg: '制作完成', taskId: job.taskId, round: job.round, scenes: storyboard.length, score: qc.score })

    return {
      script,
      storyboard,
      shotKeys,
      voiceoverKey,
      subtitles,
      videoKey,
      qc,
      citations: job.materials.map(material => material.citation),
    }
  }
}
