/**
 * @file 视频生成任务服务
 * @description 视频工作室生成任务的对外入口，供控制器、镜头恢复与首页对话调用：创建、查询、生产提交分别委托创建、查询与生产服务；重新生成脚本、定向优化、脚本初审与发布文案修改在此直接处理。推进步骤统一经流水线服务。
 */
import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import {
  type ComposeVideoRequest,
  type CreateVideoGenerationRequest,
  type PageResult,
  type ProductionReviewRequest,
  type RegenerateVideoScriptRequest,
  type RenderVideoRequest,
  type UpdateVideoPublishCopyRequest,
  type VideoClipPlan,
  type VideoGeneration,
  type VideoGenerationListQuery,
  VideoGenerationStatus,
  type VideoRevisionRequest,
  type VideoStudioMeta,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import type { StoredMedia } from './media.util'
import { requireRevisionReview } from './production-review'
import { normalizePublishCopyEdits } from './script-normalize'
import { type UploadedImage, VideoGenerationCreateService } from './video-generation-create.service'
import { VideoGenerationQueryService } from './video-generation-query.service'
import { VideoProductionService } from './video-production.service'
import { VideoScriptReviewService } from './video-script-review.service'
import { VideoStudioActivityService } from './video-studio-activity.service'
import { STUDIO_STEP } from './video-studio.jobs'
import { VideoStudioPipelineService } from './video-studio-pipeline.service'

export type { UploadedImage }

@Injectable()
export class VideoGenerationService {
  private readonly logger = new Logger(VideoGenerationService.name)

  constructor(
    @InjectRepository(VideoGenerationEntity)
    private readonly generationRepository: Repository<VideoGenerationEntity>,
    private readonly pipeline: VideoStudioPipelineService,
    private readonly query: VideoGenerationQueryService,
    private readonly creator: VideoGenerationCreateService,
    private readonly production: VideoProductionService,
    private readonly activity: VideoStudioActivityService,
    private readonly scriptReview: VideoScriptReviewService,
  ) {}

  meta(): VideoStudioMeta {
    return this.query.meta()
  }

  async create(
    input: CreateVideoGenerationRequest,
    image?: UploadedImage,
  ): Promise<VideoGeneration> {
    return this.query.get(await this.creator.create(input, image))
  }

  async regenerateScript(
    id: string,
    input: RegenerateVideoScriptRequest,
  ): Promise<VideoGeneration> {
    const generation = await this.pipeline.findOrFail(id)
    await this.activity.assertIdle(generation)
    if (input.attempt !== undefined && generation.attempt !== input.attempt)
      throw BusinessException.invalidState('脚本已更新，请刷新后再重新生成')
    await this.pipeline.submit(
      generation,
      STUDIO_STEP.SCRIPT,
      { autoRevisionCount: 0 },
      input.revisionNote ? { revisionNote: input.revisionNote } : {},
    )
    return this.query.get(id)
  }

  async revise(id: string, input: VideoRevisionRequest): Promise<VideoGeneration> {
    const generation = await this.pipeline.findOrFail(id)
    await this.activity.assertIdle(generation)
    if (generation.attempt !== input.attempt)
      throw BusinessException.invalidState('脚本已更新，请刷新后再优化')
    requireRevisionReview(generation, input)
    await this.pipeline.submit(generation, STUDIO_STEP.SCRIPT, {}, { revision: input })
    return this.query.get(id)
  }

  async reviewProduction(id: string, input: ProductionReviewRequest): Promise<VideoGeneration> {
    await this.production.reviewProduction(id, input)
    return this.query.get(id)
  }

  async previewClips(id: string, edits: RenderVideoRequest): Promise<VideoClipPlan> {
    return this.production.previewClips(id, edits)
  }

  async render(id: string, edits: RenderVideoRequest, clipsOnly = false): Promise<VideoGeneration> {
    await this.production.render(id, edits, clipsOnly)
    return this.query.get(id)
  }

  async compose(id: string, input: ComposeVideoRequest): Promise<VideoGeneration> {
    await this.production.compose(id, input)
    return this.query.get(id)
  }

  /** 重新校验当前脚本；正在写新脚本或已有校验在执行时返回 409 */
  async requestScriptReview(id: string): Promise<VideoGeneration> {
    const generation = await this.pipeline.findOrFail(id)
    if (!generation.script) throw BusinessException.invalidState('请先生成脚本')
    const runtime = await this.query.runtimeOf(generation)
    if (runtime.running) {
      throw BusinessException.invalidState('任务执行中，请稍后再审核')
    }
    if (runtime.scriptReviewRunning) {
      throw BusinessException.invalidState('脚本校验正在进行中，请稍后再试')
    }
    await this.scriptReview.submit(generation)
    return this.query.get(id)
  }

  /** 修改发布文案与 Hashtag；还没有脚本或正在写新脚本（新脚本会覆盖修改）时返回 409 */
  async updatePublishCopy(
    id: string,
    input: UpdateVideoPublishCopyRequest,
  ): Promise<VideoGeneration> {
    const generation = await this.pipeline.findOrFail(id)
    if (!generation.script) throw BusinessException.invalidState('请先生成脚本')
    if (generation.status === VideoGenerationStatus.SCRIPTING) {
      const { running } = await this.query.runtimeOf(generation)
      if (running) throw BusinessException.invalidState('正在生成新脚本，完成后再修改发布文案')
    }
    // 带 attempt 条件：期间若重新提交了脚本，新脚本会带来新的发布文案，这次修改作废
    const result = await this.generationRepository.update(
      { id, attempt: generation.attempt },
      normalizePublishCopyEdits(input),
    )
    if (!result.affected) {
      throw BusinessException.invalidState('该生成任务已被其他请求提交，请刷新后重试')
    }
    this.logger.log({ msg: '已修改发布文案', generationId: id })
    return this.query.get(id)
  }

  async get(id: string): Promise<VideoGeneration> {
    return this.query.get(id)
  }

  async list(query: VideoGenerationListQuery): Promise<PageResult<VideoGeneration>> {
    return this.query.list(query)
  }

  async getImage(id: string): Promise<StoredMedia> {
    return this.query.getImage(id)
  }
}
