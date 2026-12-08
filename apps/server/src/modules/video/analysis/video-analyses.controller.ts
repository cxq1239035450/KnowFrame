/**
 * @file 视频分析控制器
 * @description 视频分析任务的上传创建（multipart：视频文件与标题、来源链接、关注点）、列表、详情、播放视频（支持单段 Range）、重新分析与重新校验；分析与校验异步执行，接口立即返回任务，客户端轮询状态。只做参数接收与结果返回。
 */
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-express'
import {
  ApiAcceptedResponse,
  ApiBody,
  ApiConsumes,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger'
import type { Response } from 'express'
import {
  type PageResult,
  VIDEO_MAX_UPLOAD_BYTES,
  VideoAnalysisStatus,
  type VideoAnalysis,
} from '@knowframe/shared'
import { IdParamDto } from '@dtos/id-param.dto'
import {
  CreateVideoAnalysisRequestDto,
  VideoAnalysisDto,
  VideoAnalysisListQueryDto,
  VideoAnalysisPageDto,
} from '../dto/video-analysis.dto'
import { sendRangedMedia } from '../studio/media-response'
import { type UploadedAnalysisVideo, VideoAnalysisService } from './video-analysis.service'

@ApiTags('视频分析')
@Controller('video-analyses')
export class VideoAnalysesController {
  constructor(private readonly analysisService: VideoAnalysisService) {}

  @ApiOperation({ summary: '视频分析列表，按创建时间倒序，可按状态过滤' })
  @ApiOkResponse({ type: VideoAnalysisPageDto })
  @Get()
  list(@Query() query: VideoAnalysisListQueryDto): Promise<PageResult<VideoAnalysis>> {
    return this.analysisService.list(query)
  }

  @ApiOperation({
    summary:
      '上传参考/竞品视频并异步分析；轮询任务直到 status=analyzed 或 failed，分析完成后自动提交 bot 校验与入库审批',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary', description: '视频文件（MP4/MOV/WebM）' },
        title: { type: 'string', description: '标题，留空时使用文件名' },
        sourceUrl: { type: 'string', format: 'uri', description: '视频的原始链接' },
        note: { type: 'string', description: '分析关注点，如“重点看开头和字幕”' },
      },
    },
  })
  @ApiAcceptedResponse({ type: VideoAnalysisDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: VIDEO_MAX_UPLOAD_BYTES } }))
  create(
    @Body() body: CreateVideoAnalysisRequestDto,
    @UploadedFile() file: UploadedAnalysisVideo | undefined,
  ): Promise<VideoAnalysis> {
    return this.analysisService.create(body, file)
  }

  @ApiOperation({ summary: '视频分析详情（含分析结果、bot 评分表、是否执行中与是否中断）' })
  @ApiOkResponse({ type: VideoAnalysisDto })
  @Get(':id')
  get(@Param() params: IdParamDto): Promise<VideoAnalysis> {
    return this.analysisService.get(params.id)
  }

  @ApiOperation({ summary: '播放被分析的视频，支持 Range 请求' })
  @ApiProduces('video/mp4', 'video/quicktime', 'video/webm')
  @ApiOkResponse({ schema: { type: 'string', format: 'binary' } })
  @Get(':id/media')
  async media(
    @Param() params: IdParamDto,
    @Headers('range') rangeHeader: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    sendRangedMedia(res, await this.analysisService.getMedia(params.id), rangeHeader)
  }

  @ApiOperation({
    summary: `重新分析（${VideoAnalysisStatus.FAILED}、${VideoAnalysisStatus.ANALYZED} 或中断时可用）；分析执行中时返回 409`,
  })
  @ApiAcceptedResponse({ type: VideoAnalysisDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post(':id/runs')
  rerun(@Param() params: IdParamDto): Promise<VideoAnalysis> {
    return this.analysisService.rerun(params.id)
  }

  @ApiOperation({ summary: '重新提交 bot 校验；尚未完成分析或校验执行中时返回 409' })
  @ApiAcceptedResponse({ type: VideoAnalysisDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post(':id/reviews')
  rereview(@Param() params: IdParamDto): Promise<VideoAnalysis> {
    return this.analysisService.rereview(params.id)
  }
}
