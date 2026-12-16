/**
 * @file 视频生成任务查询服务
 * @description 提供工作室引擎信息、生成任务详情与分页列表（含生成前审核是否仍有效及失效原因）、参考图片定位及任务运行态（队列活动与脚本校验）。只读，不推进任务状态。
 */
import { Inject, Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import {
  type PageResult,
  type VideoGeneration,
  type VideoGenerationListQuery,
  VideoGenerationStatus,
  type VideoStudioMeta,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { AGENT_PORT, type AgentPort } from '@integrations/agent/agent.port'
import { PUBLISHER_PORT, type PublisherPort } from '@integrations/publisher/publisher.port'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import { toPageResult, toSkipTake } from '@utils/pagination.util'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import { VideoClipService } from '../clips/video-clip.service'
import { CLIP_COMPOSER, type ClipComposer } from '../compose/clip-composer'
import { ReferenceImageService } from '../references/reference-image.service'
import type { StoredMedia } from './media.util'
import { isProductionReviewed, productionReviewStaleReasons } from './production-review'
import type { RenderReferenceImages } from '../references/reference-image.service'
import { generationListWhere } from './video-generation-list'
import { VideoScriptReviewService } from './video-script-review.service'
import { VideoStudioActivityService } from './video-studio-activity.service'
import { type GenerationRuntime, toVideoGenerationView } from './video-studio.mapper'
import { VideoStudioPipelineService } from './video-studio-pipeline.service'

/** 正在重写脚本时旧审核即将作废，不再计算是否有效 */
function hasReviewVersion(generation: VideoGenerationEntity): boolean {
  return (
    generation.status !== VideoGenerationStatus.SCRIPTING &&
    Boolean(generation.scriptReviewScorecard?.productionHash)
  )
}

function withReviewState(
  view: VideoGeneration,
  generation: VideoGenerationEntity,
  refs: RenderReferenceImages | undefined,
): VideoGeneration {
  const current = Boolean(refs && isProductionReviewed(generation, refs))
  view.productionReviewCurrent = current
  view.productionReviewStaleReasons =
    refs && !current ? productionReviewStaleReasons(generation, refs) : []
  return view
}

@Injectable()
export class VideoGenerationQueryService {
  constructor(
    @InjectRepository(VideoGenerationEntity)
    private readonly generationRepository: Repository<VideoGenerationEntity>,
    private readonly pipeline: VideoStudioPipelineService,
    private readonly activity: VideoStudioActivityService,
    private readonly scriptReview: VideoScriptReviewService,
    private readonly referenceImages: ReferenceImageService,
    private readonly clips: VideoClipService,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    @Inject(AGENT_PORT) private readonly agent: AgentPort,
    @Inject(CLIP_COMPOSER) private readonly composer: ClipComposer,
    @Inject(PUBLISHER_PORT) private readonly publisher: PublisherPort,
  ) {}

  meta(): VideoStudioMeta {
    return {
      clipEngine: this.clips.engine,
      narrationAvailable: this.composer.narrationAvailable ?? false,
      scriptEngine: { id: this.agent.engine.id, label: this.agent.engine.label },
      renderEngine: { id: this.composer.engine.id, label: this.composer.engine.label },
      publisherEngine: { id: this.publisher.engine.id, label: this.publisher.engine.label },
    }
  }

  async get(id: string): Promise<VideoGeneration> {
    const generation = await this.pipeline.findOrFail(id)
    const view = toVideoGenerationView(generation, await this.runtimeOf(generation))
    const refs = hasReviewVersion(generation)
      ? await this.referenceImages.loadForRender(generation)
      : undefined
    return withReviewState(view, generation, refs)
  }

  async list(query: VideoGenerationListQuery): Promise<PageResult<VideoGeneration>> {
    const [generations, total] = await this.generationRepository.findAndCount({
      where: generationListWhere(query),
      order: { createdAt: 'DESC', id: 'DESC' },
      ...toSkipTake(query),
    })
    const reviewed = generations.filter(hasReviewVersion)
    const assets = await this.referenceImages.loadForRenderMany(reviewed.map(item => item.id))
    const views = await Promise.all(
      generations.map(async item => {
        const view = toVideoGenerationView(item, await this.runtimeOf(item))
        return withReviewState(view, item, assets.get(item.id))
      }),
    )
    return toPageResult(views, total, query)
  }

  async getImage(id: string): Promise<StoredMedia> {
    const generation = await this.pipeline.findOrFail(id)
    const { imageKey, imageContentType } = generation
    if (!imageKey || !imageContentType) throw BusinessException.notFound('参考图片', id)
    const stat = await this.storage.stat(imageKey)
    if (!stat) throw BusinessException.notFound('参考图片', id)
    return { key: imageKey, contentType: imageContentType, size: stat.size }
  }

  async runtimeOf(generation: VideoGenerationEntity): Promise<GenerationRuntime> {
    const [activity, scriptReviewRunning] = await Promise.all([
      this.activity.runtimeOf(generation),
      this.scriptReview.isRunning(generation),
    ])
    return { ...activity, scriptReviewRunning }
  }
}
