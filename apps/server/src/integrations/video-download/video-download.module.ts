/**
 * @file 视频下载能力模块
 * @description 根据 VIDEO_DOWNLOAD_PROVIDER 选择适配器（mock 内置样例视频，或 ytdlp 调用本机 yt-dlp）并以 VIDEO_DOWNLOAD_PORT 导出；mock 下载与真实 Agent 一起使用时启动告警，因为真实 Agent 会分析与链接无关的样例视频。
 */
import { Logger, Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Env } from '@configs/env.config'
import { MockVideoDownloadAdapter } from './adapters/mock.adapter'
import { YtDlpVideoDownloadAdapter } from './adapters/ytdlp.adapter'
import { VIDEO_DOWNLOAD_PORT, type VideoDownloadPort } from './video-download.port'

@Module({
  providers: [
    {
      provide: VIDEO_DOWNLOAD_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): VideoDownloadPort => {
        const provider = config.get('VIDEO_DOWNLOAD_PROVIDER', { infer: true })
        switch (provider) {
          case 'mock':
            if (config.get('AGENT_PROVIDER', { infer: true }) !== 'mock') {
              new Logger(VideoDownloadModule.name).warn({
                msg: '视频下载使用 mock：按链接分析与爆款内容拆解都会分析内置样例视频，与链接内容无关；需要真实下载请配置 VIDEO_DOWNLOAD_PROVIDER=ytdlp',
              })
            }
            return new MockVideoDownloadAdapter()
          case 'ytdlp':
            return new YtDlpVideoDownloadAdapter({
              binaryPath: config.get('YTDLP_PATH', { infer: true }),
              ffmpegPath: config.get('FFMPEG_PATH', { infer: true }),
              cookiesFile: config.get('YTDLP_COOKIES_FILE', { infer: true }),
            })
        }
      },
    },
  ],
  exports: [VIDEO_DOWNLOAD_PORT],
})
export class VideoDownloadModule {}
