/**
 * @file 媒体探测能力模块
 * @description 根据 MEDIA_PROBE_PROVIDER 选择适配器（ffprobe 调用本机 ffprobe，mock 只解析 WAV 文件头）并以 MEDIA_PROBE_PORT 导出。默认 ffprobe：视频合成本来就要求本机 FFmpeg，探测失败时调用方按时长未知处理。
 */
import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import type { Env } from '@configs/env.config'
import { FfprobeMediaProbeAdapter } from './adapters/ffprobe.adapter'
import { MockMediaProbeAdapter } from './adapters/mock.adapter'
import { MEDIA_PROBE_PORT, type MediaProbePort } from './media-probe.port'

@Module({
  providers: [
    {
      provide: MEDIA_PROBE_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>): MediaProbePort => {
        switch (config.get('MEDIA_PROBE_PROVIDER', { infer: true })) {
          case 'mock':
            return new MockMediaProbeAdapter()
          case 'ffprobe':
            return new FfprobeMediaProbeAdapter({
              ffprobePath: config.get('FFPROBE_PATH', { infer: true }),
            })
        }
      },
    },
  ],
  exports: [MEDIA_PROBE_PORT],
})
export class MediaProbeModule {}
