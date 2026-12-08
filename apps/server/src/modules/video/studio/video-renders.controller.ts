/**
 * @file 成片控制器
 * @description 成片列表（含评分次数）、上传成片（multipart，相同内容只登记一次）与播放成片媒体（支持单段 Range 请求：200 完整、206 部分、416 无法满足）；只做参数接收与结果返回。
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
  type UploadVideoRenderResult,
  VIDEO_MAX_UPLOAD_BYTES,
  type VideoRender,
} from '@knowframe/shared'
import { IdParamDto } from '@dtos/id-param.dto'
import {
  UploadVideoRenderRequestDto,
  UploadVideoRenderResultDto,
  VideoRenderPageDto,
  VideoStudioPageQueryDto,
} from '../dto/video-studio.dto'
import { sendRangedMedia } from './media-response'
import { type UploadedVideo, VideoRatingService } from './video-rating.service'

@ApiTags('视频工作室')
@Controller('video-renders')
export class VideoRendersController {
  constructor(private readonly ratingService: VideoRatingService) {}

  @ApiOperation({ summary: '成片列表，按登记时间倒序，附评分次数与最近评分时间' })
  @ApiOkResponse({ type: VideoRenderPageDto })
  @Get()
  list(@Query() query: VideoStudioPageQueryDto): Promise<PageResult<VideoRender>> {
    return this.ratingService.listRenders(query)
  }

  @ApiOperation({ summary: '上传成片（MP4/MOV/WebM）供评分；相同内容返回已有成片且 created=false' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary', description: '视频文件' },
        title: { type: 'string' },
        topic: { type: 'string' },
      },
    },
  })
  @ApiOkResponse({ type: UploadVideoRenderResultDto })
  @HttpCode(HttpStatus.OK)
  @Post()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: VIDEO_MAX_UPLOAD_BYTES } }))
  upload(
    @Body() body: UploadVideoRenderRequestDto,
    @UploadedFile() file: UploadedVideo | undefined,
  ): Promise<UploadVideoRenderResult> {
    return this.ratingService.uploadRender(file, body)
  }

  @ApiOperation({ summary: '播放成片媒体，支持 Range 请求' })
  @ApiProduces('video/mp4', 'video/quicktime', 'video/webm')
  @ApiOkResponse({ schema: { type: 'string', format: 'binary' } })
  @Get(':id/media')
  async media(
    @Param() params: IdParamDto,
    @Headers('range') rangeHeader: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    sendRangedMedia(res, await this.ratingService.getRenderMedia(params.id), rangeHeader)
  }
}
