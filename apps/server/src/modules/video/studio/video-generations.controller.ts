/**
 * @file 视频生成任务控制器
 * @description 查询工作室任务，接收创建（产品原图与可选首帧图）、脚本、定向优化、生成前预检、审核、镜头与剪辑请求。预检与预估只返回结果、不保存，正式提交后通过详情轮询。
 */
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common'
import { FileFieldsInterceptor } from '@nestjs/platform-express'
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
  OutputLanguage,
  type PageResult,
  PublishMarket,
  type ProductionCheckResult,
  PublishPlacement,
  VIDEO_DEFAULT_CLIP_AUDIO,
  VIDEO_MAX_IMAGE_BYTES,
  VIDEO_MAX_CORE_MESSAGE,
  VIDEO_MAX_STYLE,
  VIDEO_MAX_TARGET_BUYER,
  VideoAspectRatio,
  VideoCameraMotion,
  VideoClipGuideMode,
  VideoClipModel,
  type VideoClipPlan,
  VideoClipSplitMode,
  VideoContentDirection,
  type VideoGeneration,
  VideoInquiryCtaId,
  VideoPace,
  VideoPrimaryFormat,
  VideoTone,
  VideoTradePresetId,
} from '@knowframe/shared'
import { IdParamDto } from '@dtos/id-param.dto'
import {
  ComposeVideoRequestDto,
  CreateVideoGenerationRequestDto,
  ProductionCheckRequestDto,
  ProductionCheckResultDto,
  RegenerateVideoScriptRequestDto,
  ProductionReviewRequestDto,
  RenderVideoRequestDto,
  UpdateVideoPublishCopyRequestDto,
  VideoGenerationDto,
  VideoClipPlanDto,
  VideoGenerationPageDto,
  VideoRevisionRequestDto,
  VideoGenerationListQueryDto,
} from '../dto/video-studio.dto'
import { MediaDeliveryService } from './media-delivery.service'
import { type UploadedImage, VideoGenerationService } from './video-generation.service'

/** multer 按字段解析出的创建任务上传文件 */
interface CreateGenerationFiles {
  image?: UploadedImage[]
  firstFrame?: UploadedImage[]
}

@ApiTags('视频工作室')
@Controller('video-generations')
export class VideoGenerationsController {
  constructor(
    private readonly generationService: VideoGenerationService,
    private readonly mediaDelivery: MediaDeliveryService,
  ) {}

  @ApiOperation({ summary: '按状态、可进入的下一步和标题或文案查询生成任务，按创建时间倒序' })
  @ApiOkResponse({ type: VideoGenerationPageDto })
  @Get()
  list(@Query() query: VideoGenerationListQueryDto): Promise<PageResult<VideoGeneration>> {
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
          description:
            '产品原图（PNG/JPEG/WebP）：用于写脚本、生成三视图与素材拓展，不作为视频首帧',
        },
        firstFrame: {
          type: 'string',
          format: 'binary',
          description:
            '首帧图（PNG/JPEG/WebP），写脚本前存为任务首帧；clipGuideMode=first_frame 时必填，第 1 段从这张图开始生成',
        },
        inputText: { type: 'string', description: '文案，与产品原图至少提供一项' },
        durationSec: { type: 'integer', description: '视频时长（秒）' },
        aspectRatio: { type: 'string', enum: Object.values(VideoAspectRatio) },
        placement: { type: 'string', enum: Object.values(PublishPlacement) },
        market: { type: 'string', enum: Object.values(PublishMarket) },
        outputLanguage: { type: 'string', enum: Object.values(OutputLanguage) },
        contentStyle: {
          type: 'string',
          maxLength: VIDEO_MAX_STYLE,
          description: '内容风格：VIDEO_CONTENT_STYLE_PRESETS 中的预设名称或手动填写；不填不指定',
        },
        visualStyle: {
          type: 'string',
          maxLength: VIDEO_MAX_STYLE,
          description: '画面风格：VIDEO_VISUAL_STYLE_PRESETS 中的预设名称或手动填写；不填不指定',
        },
        topicId: {
          type: 'string',
          format: 'uuid',
          description: '本企业的行业采集配置 ID。提供时优先参考该行业已审批的画像与爆款规律',
        },
        clipAudio: {
          type: 'boolean',
          default: VIDEO_DEFAULT_CLIP_AUDIO,
          description: '镜头是否生成原生环境声与动作声（无旁白与配乐）；生成视频时还可切换',
        },
        captionsEnabled: {
          type: 'boolean',
          default: true,
          description:
            '成片是否烧录分镜字幕（multipart 传 true/false 字符串）；关闭时脚本仍写字幕文字供审核参考，生成视频时还可切换',
        },
        enterpriseProfileId: {
          type: 'string',
          format: 'uuid',
          description:
            '省略时使用当前企业。显式传入时必须为本企业已完成的画像 ID。自由创作与外贸预设均只检索本企业资料',
        },
        presetId: {
          type: 'string',
          enum: Object.values(VideoTradePresetId),
          description:
            '外贸预设；传入后按预设结构、询盘动作与企业画像写脚本，下列外贸选项未填时取预设默认值',
        },
        contentDirection: {
          type: 'string',
          enum: Object.values(VideoContentDirection),
          description: '内容方向（仅外贸预设）',
        },
        primaryFormat: {
          type: 'string',
          enum: Object.values(VideoPrimaryFormat),
          description: '呈现形式（仅外贸预设）',
        },
        pace: { type: 'string', enum: Object.values(VideoPace), description: '节奏（仅外贸预设）' },
        tone: {
          type: 'string',
          enum: Object.values(VideoTone),
          description: '表达语气（仅外贸预设）',
        },
        cameraMotion: {
          type: 'string',
          enum: Object.values(VideoCameraMotion),
          description: '运镜强度（仅外贸预设）',
        },
        targetBuyer: {
          type: 'string',
          maxLength: VIDEO_MAX_TARGET_BUYER,
          description: '目标采购商（仅外贸预设）；不填时从企业画像的目标客户中推断',
        },
        coreMessage: {
          type: 'string',
          maxLength: VIDEO_MAX_CORE_MESSAGE,
          description: '本条视频的一个核心信息（仅外贸预设）；不填时由 Agent 从素材与画像中提炼',
        },
        ctaId: {
          type: 'string',
          enum: Object.values(VideoInquiryCtaId),
          description: '结尾询盘动作（仅外贸预设）；不填取预设默认',
        },
        clipSplitMode: {
          type: 'string',
          enum: Object.values(VideoClipSplitMode),
          default: VideoClipSplitMode.SMART,
          description: '镜头生成方式；写脚本时按它安排分段，之后修改会提示重写脚本',
        },
        clipGuideMode: {
          type: 'string',
          enum: Object.values(VideoClipGuideMode),
          default: VideoClipGuideMode.REFERENCE,
          description:
            '第 1 段的引导方式：reference 参考图，first_frame 首帧起拍（需同时上传 firstFrame，第 1 段不使用三视图与参考图）',
        },
        clipModel: {
          type: 'string',
          enum: Object.values(VideoClipModel),
          description: '镜头生成模型；不填沿用服务端默认',
        },
        characterIds: {
          type: 'string',
          description:
            '选用的角色卡 id（最多 3 个，逗号分隔，须为本企业未归档的角色）。写脚本时注入角色设定，并把角色主图绑定为参考图与分镜资源',
        },
      },
    },
  })
  @ApiAcceptedResponse({ type: VideoGenerationDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post()
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'image', maxCount: 1 },
        { name: 'firstFrame', maxCount: 1 },
      ],
      { limits: { fileSize: VIDEO_MAX_IMAGE_BYTES } },
    ),
  )
  create(
    @Body() body: CreateVideoGenerationRequestDto,
    @UploadedFiles() files: CreateGenerationFiles | undefined,
  ): Promise<VideoGeneration> {
    return this.generationService.create(body, files?.image?.[0], files?.firstFrame?.[0])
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

  @ApiOperation({ summary: '按审核建议单独优化剧本或运镜，保留时间轴和历史成片，不生成视频' })
  @ApiAcceptedResponse({ type: VideoGenerationDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post(':id/revisions')
  revise(
    @Param() params: IdParamDto,
    @Body() body: VideoRevisionRequestDto,
  ): Promise<VideoGeneration> {
    return this.generationService.revise(params.id, body)
  }

  @ApiOperation({
    summary:
      '生成前预检：按页面当前草稿（含未保存修改）列出分段时长、参考图张数、提示词长度、资源引用与首帧冲突等问题，不保存、不送审',
  })
  @ApiOkResponse({ type: ProductionCheckResultDto })
  @HttpCode(HttpStatus.OK)
  @Post(':id/production-checks')
  checkProduction(
    @Param() params: IdParamDto,
    @Body() body: ProductionCheckRequestDto,
  ): Promise<ProductionCheckResult> {
    return this.generationService.checkProduction(params.id, body)
  }

  @ApiOperation({
    summary: '按当前草稿预估新生成、复用、重做或恢复的镜头，不要求审核，不保存和投递',
  })
  @ApiOkResponse({ type: VideoClipPlanDto })
  @HttpCode(HttpStatus.OK)
  @Post(':id/clip-preview')
  previewClips(
    @Param() params: IdParamDto,
    @Body() body: RenderVideoRequestDto,
  ): Promise<VideoClipPlan> {
    return this.generationService.previewClips(params.id, body)
  }

  @ApiOperation({
    summary:
      '调度镜头，可指定独立片段并发和生成后自动合成。未审核、审核已过期或结论不是通过且未传 skipReview=true 时返回 409 PRODUCTION_REVIEW_NOT_PASSED',
  })
  @ApiAcceptedResponse({ type: VideoGenerationDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post(':id/clip-runs')
  generateClips(
    @Param() params: IdParamDto,
    @Body() body: RenderVideoRequestDto,
  ): Promise<VideoGeneration> {
    return this.generationService.render(params.id, body, true)
  }

  @ApiOperation({
    summary: '保存当前分镜与生成设置，提交素材、剧本和运镜审核，不生成镜头；素材拓展进行中返回 409',
  })
  @ApiAcceptedResponse({ type: VideoGenerationDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post(':id/production-reviews')
  reviewProduction(
    @Param() params: IdParamDto,
    @Body() body: ProductionReviewRequestDto,
  ): Promise<VideoGeneration> {
    return this.generationService.reviewProduction(params.id, body)
  }

  @ApiOperation({ summary: '使用已有镜头合成成片，不提交镜头生成' })
  @ApiAcceptedResponse({ type: VideoGenerationDto })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post(':id/compositions')
  compose(
    @Param() params: IdParamDto,
    @Body() body: ComposeVideoRequestDto,
  ): Promise<VideoGeneration> {
    return this.generationService.compose(params.id, body)
  }

  @ApiOperation({
    summary:
      '提交渲染，未审核、审核已过期或结论不是通过且未传 skipReview=true 时返回 409 PRODUCTION_REVIEW_NOT_PASSED',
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

  @ApiOperation({
    summary: '读取生成任务的产品原图：对象存储可签名时 302 跳转到短期只读链接，否则流式返回',
  })
  @ApiProduces('image/png', 'image/jpeg', 'image/webp')
  @ApiOkResponse({ schema: { type: 'string', format: 'binary' } })
  @Get(':id/image')
  async image(
    @Param() params: IdParamDto,
    @Headers('range') rangeHeader: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    await this.mediaDelivery.send(
      res,
      await this.generationService.getImage(params.id),
      rangeHeader,
    )
  }
}
