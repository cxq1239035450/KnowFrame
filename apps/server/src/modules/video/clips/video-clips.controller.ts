/**
 * @file 镜头素材控制器
 * @description 返回指定生成任务的素材进度与媒体（签名跳转或 Range 流式返回）；写操作统一走已有渲染接口的显式生成选项。
 */
import { Controller, Get, Headers, Param, ParseUUIDPipe, Res } from '@nestjs/common'
import { ApiOkResponse, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger'
import { createZodDto } from 'nestjs-zod'
import type { Response } from 'express'
import { VideoClipSchema, type VideoClip } from '@knowframe/shared'
import { MediaDeliveryService } from '../studio/media-delivery.service'
import { VideoClipService } from './video-clip.service'

class VideoClipDto extends createZodDto(VideoClipSchema) {}

@ApiTags('视频工作室')
@Controller('video-generations/:id/clips')
export class VideoClipsController {
  constructor(
    private readonly clips: VideoClipService,
    private readonly mediaDelivery: MediaDeliveryService,
  ) {}

  @Get()
  @ApiOperation({ summary: '镜头生成进度与历史素材（保留各分段最新状态、可用版本与当前剪辑所选版本）' })
  @ApiOkResponse({ type: VideoClipDto, isArray: true })
  list(@Param('id', ParseUUIDPipe) id: string): Promise<VideoClip[]> {
    return this.clips.list(id)
  }

  @Get(':clipId/media')
  @ApiOperation({
    summary:
      '读取已保存的镜头素材：对象存储可签名时 302 跳转到短期只读链接，否则流式返回并支持 Range',
  })
  @ApiProduces('video/mp4')
  @ApiOkResponse({ schema: { type: 'string', format: 'binary' } })
  async media(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('clipId', ParseUUIDPipe) clipId: string,
    @Headers('range') range: string | undefined,
    @Res() response: Response,
  ): Promise<void> {
    await this.mediaDelivery.send(response, await this.clips.media(id, clipId), range)
  }
}
