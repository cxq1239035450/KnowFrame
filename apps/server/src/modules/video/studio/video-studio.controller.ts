/**
 * @file 视频工作室运行信息控制器
 * @description 返回当前配置的镜头生成、脚本、镜头合成（renderEngine）与发布引擎，供前端展示；只做参数接收与结果返回。
 */
import { Controller, Get } from '@nestjs/common'
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import type { VideoStudioMeta } from '@knowframe/shared'
import { VideoStudioMetaDto } from '../dto/video-studio.dto'
import { VideoGenerationService } from './video-generation.service'

@ApiTags('视频工作室')
@Controller('video-studio')
export class VideoStudioController {
  constructor(private readonly generationService: VideoGenerationService) {}

  @ApiOperation({ summary: '视频工作室运行信息：当前使用的镜头生成、脚本、镜头合成与发布引擎' })
  @ApiOkResponse({ type: VideoStudioMetaDto })
  @Get('meta')
  meta(): VideoStudioMeta {
    return this.generationService.meta()
  }
}
