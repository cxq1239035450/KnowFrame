/**
 * @file 镜头合成模块
 * @description 两种视频生成通道共用 FFmpeg 合成器，注册时不执行外部命令。
 */
import { Logger, Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Env } from '@configs/env.config'
import { TtsModule } from '@integrations/tts/tts.module'
import { TTS_PORT, type TtsPort } from '@integrations/tts/tts.port'
import { CLIP_COMPOSER, type ClipComposer } from './clip-composer'
import { FfmpegClipComposer } from './ffmpeg-clip-composer'

export function createClipComposer(config: ConfigService<Env, true>, tts?: TtsPort): ClipComposer {
  return new FfmpegClipComposer({
    tts,
    ffmpegPath: config.get('FFMPEG_PATH', { infer: true }),
    ffprobePath: config.get('FFPROBE_PATH', { infer: true }),
    batchSize: config.get('VIDEO_COMPOSE_BATCH_SIZE', { infer: true }),
    fontFile: config.get('VIDEO_FONT_FILE', { infer: true }),
  })
}

@Module({
  imports: [TtsModule],
  providers: [
    {
      provide: CLIP_COMPOSER,
      inject: [ConfigService, TTS_PORT],
      useFactory: (config: ConfigService<Env, true>, tts: TtsPort): ClipComposer => {
        const composer = createClipComposer(config, tts)
        new Logger(ClipComposeModule.name).log({
          msg: '已选择镜头合成器',
          engine: composer.engine.id,
          label: composer.engine.label,
        })
        return composer
      },
    },
  ],
  exports: [CLIP_COMPOSER],
})
export class ClipComposeModule {}
