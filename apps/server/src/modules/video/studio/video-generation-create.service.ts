/**
 * @file 视频生成任务创建服务
 * @description 校验企业画像与行业引用，解析创作模板与外贸选项，识别并保存参考图片，写入生成任务后交给流水线推进到脚本步骤。只返回新任务 id，详情由调用方查询。
 */
import { randomUUID } from 'crypto'
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import {
  type CreateVideoGenerationRequest,
  ErrorCode,
  getVideoContentTemplate,
  resolveVideoContentTemplate,
  resolveVideoTradeOptions,
  VIDEO_MAX_IMAGE_BYTES,
  VideoClipGuideMode,
  VideoClipSplitMode,
  VideoGenerationStatus,
  type VideoTradeOptions,
} from '@knowframe/shared'
import { assertWorkspaceReference, workspaceProfileId } from '@common/workspace/workspace-owner'
import { BusinessException } from '@exceptions/business.exception'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import { EnterpriseProfileQueryService } from '@modules/enterprise/profiles/enterprise-profile-query.service'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import { sniffImage } from './media.util'
import { STUDIO_STEP } from './video-studio.jobs'
import { VideoStudioPipelineService } from './video-studio-pipeline.service'

/** multer 解析出的上传文件中创建任务用到的部分 */
export interface UploadedImage {
  buffer: Buffer
  size: number
}

const validationFailed = (message: string): BusinessException =>
  new BusinessException(ErrorCode.VALIDATION_FAILED, message, HttpStatus.BAD_REQUEST)

/** 选了外贸预设时按预设默认值补全外贸选项；自由创作返回 null */
function toTradeOptions(input: CreateVideoGenerationRequest): VideoTradeOptions | null {
  if (!input.presetId) return null
  return resolveVideoTradeOptions({
    presetId: input.presetId,
    contentDirection: input.contentDirection,
    primaryFormat: input.primaryFormat,
    pace: input.pace,
    tone: input.tone,
    cameraMotion: input.cameraMotion,
    targetBuyer: input.targetBuyer ?? null,
    coreMessage: input.coreMessage ?? null,
    ctaId: input.ctaId,
  })
}

@Injectable()
export class VideoGenerationCreateService {
  private readonly logger = new Logger(VideoGenerationCreateService.name)

  constructor(
    @InjectRepository(VideoGenerationEntity)
    private readonly generationRepository: Repository<VideoGenerationEntity>,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    private readonly enterpriseProfiles: EnterpriseProfileQueryService,
    private readonly pipeline: VideoStudioPipelineService,
  ) {}

  async create(input: CreateVideoGenerationRequest, image?: UploadedImage): Promise<string> {
    const inputText = input.inputText || null
    if (!inputText && !image) throw validationFailed('文案和参考图片至少提供一项')
    // 先校验画像再存图片，避免画像无效时留下无主的参考图片
    const enterpriseProfileId = workspaceProfileId(input.enterpriseProfileId)
    if (input.enterpriseProfileId)
      await this.enterpriseProfiles.resolveContentForPrompt(enterpriseProfileId)
    await assertWorkspaceReference(this.generationRepository.manager, 'topic', input.topicId)
    const contentTemplate = resolveVideoContentTemplate(input)
    const tradeOptions = toTradeOptions(input)
    // 不需要三视图的模板创建时即视为已跳过，沿用跳过分支：不自动生成设定图、渲染不拦截，用户仍可取消跳过补一张
    const skippedViews = getVideoContentTemplate(contentTemplate).requiresProductSheet
      ? null
      : { skipped: true as const }

    const id = randomUUID()
    let imageKey: string | null = null
    let imageContentType: string | null = null
    if (image) {
      if (image.size > VIDEO_MAX_IMAGE_BYTES || image.buffer.length > VIDEO_MAX_IMAGE_BYTES) {
        throw validationFailed(`参考图片不能超过 ${VIDEO_MAX_IMAGE_BYTES / 1024 / 1024} MB`)
      }
      const sniffed = sniffImage(image.buffer)
      if (!sniffed) throw validationFailed('参考图片只支持 PNG、JPEG、WebP')
      imageKey = `video-studio/generations/${id}/input.${sniffed.extension}`
      imageContentType = sniffed.contentType
      await this.storage.put({
        key: imageKey,
        body: image.buffer,
        contentType: sniffed.contentType,
      })
    }

    const generation = this.generationRepository.create({
      id,
      status: VideoGenerationStatus.PENDING,
      failedStage: null,
      error: null,
      inputText,
      imageKey,
      imageContentType,
      durationSec: input.durationSec,
      aspectRatio: input.aspectRatio,
      placement: input.placement,
      market: input.market,
      outputLanguage: input.outputLanguage,
      contentStyle: input.contentStyle ?? null,
      visualStyle: input.visualStyle ?? null,
      topicId: input.topicId ?? null,
      enterpriseProfileId,
      contentTemplate,
      tradeOptions,
      title: null,
      imageDescription: null,
      script: null,
      shots: [],
      videoPrompt: null,
      negativePrompt: null,
      publishCopy: null,
      hashtags: [],
      creativeBasis: null,
      scriptEngine: null,
      renderEngine: null,
      renderId: null,
      attempt: 0,
      autoRevisionCount: 0,
      productViewIds: skippedViews ?? {},
      productViewsConfirmedIds: skippedViews,
      productViewsConfirmedAt: skippedViews ? new Date() : null,
      productViewRound: 0,
      clipAudio: input.clipAudio,
      captionsEnabled: input.captionsEnabled,
      regenerateClipIds: [],
      clipResolution: null,
      clipModel: null,
      clipSplitMode: VideoClipSplitMode.SMART,
      clipGuideMode: VideoClipGuideMode.REFERENCE,
      citations: [],
      personaCitation: null,
      trendCitation: null,
      scriptReviewStatus: null,
      scriptReviewScorecard: null,
      scriptReviewError: null,
      scriptReviewAttempt: 0,
      scriptReviewUpdatedAt: null,
      scriptReviewStartedAt: null,
    })
    await this.generationRepository.insert(generation)
    this.logger.log({
      msg: '已创建视频生成任务',
      generationId: id,
      hasImage: Boolean(imageKey),
      topicId: generation.topicId,
      enterpriseProfileId,
      contentTemplate,
      presetId: tradeOptions?.presetId ?? null,
    })
    await this.pipeline.submit(generation, STUDIO_STEP.SCRIPT, {})
    return id
  }
}
