/**
 * @file 视频生成任务控制器
 * @description 生成任务的创建（multipart：文案、可选参考图片与行业）、列表、详情、重新生成脚本、提交渲染、重新校验脚本、修改发布文案与 Hashtag、读取参考图片；脚本与渲染异步执行，接口立即返回任务，客户端轮询状态。只做参数接收与结果返回。
 */
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  StreamableFile,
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
import {
  OutputLanguage,
  type PageResult,
  PublishMarket,
  PublishPlacement,
  VIDEO_MAX_IMAGE_BYTES,
  VideoAspectRatio,
  type VideoGeneration,
} from '@knowframe/shared'
import { IdParamDto } from '@dtos/id-param.dto'
import {
  CreateVideoGenerationRequestDto,
  RegenerateVideoScriptRequestDto,
  RenderVideoRequestDto,
  UpdateVideoPublishCopyRequestDto,
  VideoGenerationDto,
  VideoGenerationPageDto,
  VideoStudioPageQueryDto,
} from '../dto/video-studio.dto'
import { type UploadedImage, VideoGenerationService } from './video-generation.service'

@ApiTags('视频工作室')
@Controller('video-generations')
export class VideoGenerationsController {
  constructor(private readonly generationService: VideoGenerationService) {}

  @ApiOperation({ summary: '生成任务列表，按创建时间倒序' })
  @ApiOkResponse({ type: VideoGenerationPageDto })
  @Get()
  list(@Query() query: VideoStudioPageQueryDto): Promise<PageResult<VideoGeneration>> {
    return this.generationService.list(query)
  }

  @ApiOperation({
    summary: '新建生成任务：提交素材后异步编写脚本，轮询任务直到 status=scripted 或 failed',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        image: {
          type: 'string',
          format: 'binary',
          description: '参考图片（PNG/JPEG/WebP），作为首帧',
        },
        inputText: { type: 'string', description: '文案，与参考图片至少提供一项' },
        durationSec: { type: 'integer', description: '视频时长（秒）' },
        aspectRatio: { type: 'string', enum: Object.values(VideoAspectRatio) },
        placement: { type: 'string', enum: Object.values(PublishPlacement) },
        market: { type: 'string', enum: Object.values(PublishMarket) },
        outputLanguage: { type: 'string', enum: Object.values(OutputLanguage) },
        topicId: {
          type: 'string',
          format: 'uuid',
          description: '行业采集配置 id；提供时优先参考该行业已审批的画像与爆款规律',
        },
      },
    },
  })
  @ApiAcceptedResponse({ type: VideoGenerationDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post()
  @UseInterceptors(FileInterceptor('image', { limits: { fileSize: VIDEO_MAX_IMAGE_BYTES } }))
  create(
    @Body() body: CreateVideoGenerationRequestDto,
    @UploadedFile() image: UploadedImage | undefined,
  ): Promise<VideoGeneration> {
    return this.generationService.create(body, image)
  }

  @ApiOperation({ summary: '生成任务详情（含是否执行中、是否中断）' })
  @ApiOkResponse({ type: VideoGenerationDto })
  @Get(':id')
  get(@Param() params: IdParamDto): Promise<VideoGeneration> {
    return this.generationService.get(params.id)
  }

  @ApiOperation({ summary: '重新生成脚本，可附修改意见；任务执行中时返回 409' })
  @ApiAcceptedResponse({ type: VideoGenerationDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post(':id/script')
  regenerateScript(
    @Param() params: IdParamDto,
    @Body() body: RegenerateVideoScriptRequestDto,
  ): Promise<VideoGeneration> {
    return this.generationService.regenerateScript(params.id, body)
  }

  @ApiOperation({
    summary: '提交渲染，可同时修改脚本；轮询任务直到 status=rendered 或 failed，执行中时返回 409',
  })
  @ApiAcceptedResponse({ type: VideoGenerationDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post(':id/render')
  render(
    @Param() params: IdParamDto,
    @Body() body: RenderVideoRequestDto,
  ): Promise<VideoGeneration> {
    return this.generationService.render(params.id, body)
  }

  @ApiOperation({
    summary: '重新提交 bot 校验当前脚本；没有脚本、正在写新脚本或校验执行中时返回 409',
  })
  @ApiAcceptedResponse({ type: VideoGenerationDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post(':id/script-reviews')
  reviewScript(@Param() params: IdParamDto): Promise<VideoGeneration> {
    return this.generationService.requestScriptReview(params.id)
  }

  @ApiOperation({
    summary: '修改发布文案与推荐 Hashtag；不影响脚本与成片，没有脚本或正在写新脚本时返回 409',
  })
  @ApiOkResponse({ type: VideoGenerationDto })
  @Patch(':id/publish-copy')
  updatePublishCopy(
    @Param() params: IdParamDto,
    @Body() body: UpdateVideoPublishCopyRequestDto,
  ): Promise<VideoGeneration> {
    return this.generationService.updatePublishCopy(params.id, body)
  }

  @ApiOperation({ summary: '读取生成任务的参考图片' })
  @ApiProduces('image/png', 'image/jpeg', 'image/webp')
  @ApiOkResponse({ schema: { type: 'string', format: 'binary' } })
  @Header('Cache-Control', 'no-store')
  @Get(':id/image')
  async image(@Param() params: IdParamDto): Promise<StreamableFile> {
    const image = await this.generationService.getImage(params.id)
    return new StreamableFile(image.body, { type: image.contentType, length: image.body.length })
  }
}
