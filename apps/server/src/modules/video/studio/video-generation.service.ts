/**
 * @file 视频生成任务服务
 * @description 管理本企业的脚本、定向优化、发布文案与生成任务。新任务在保存参考图片前核对企业和行业配置。只有与审核版本一致的内容可以提交镜头生成，已有素材可独立剪辑。
 */
import { randomUUID } from 'crypto'
import { InjectQueue } from '@nestjs/bullmq'
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { Queue } from 'bullmq'
import { Repository } from 'typeorm'
import {
  type ComposeVideoRequest,
  type VideoEdit,
  type CreateVideoGenerationRequest,
  ErrorCode,
  type PageResult,
  type PaginationQuery,
  type ProductionReviewRequest,
  type RegenerateVideoScriptRequest,
  type RenderVideoRequest,
  type UpdateVideoPublishCopyRequest,
  VIDEO_MAX_IMAGE_BYTES,
  VideoClipGuideMode,
  type VideoClipModel,
  type VideoClipResolution,
  VideoClipSplitMode,
  type VideoGeneration,
  VideoGenerationStatus,
  type VideoRevisionRequest,
  type VideoStudioMeta,
  resolveVideoTradeOptions,
  type VideoTradeOptions,
} from '@knowframe/shared'
import { workspaceJob } from '@common/workspace/workspace-job'
import { assertWorkspaceReference, workspaceProfileId } from '@common/workspace/workspace-owner'
import { DEFAULT_JOB_OPTIONS } from '@configs/queue.config'
import { JobName, QueueName } from '@enums/queue.enum'
import { BusinessException } from '@exceptions/business.exception'
import { AGENT_PORT, type AgentPort } from '@integrations/agent/agent.port'
import { PUBLISHER_PORT, type PublisherPort } from '@integrations/publisher/publisher.port'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import { EnterpriseProfileQueryService } from '@modules/enterprise/profiles/enterprise-profile-query.service'
import { toPageResult, toSkipTake } from '@utils/pagination.util'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import { VideoClipService } from '../clips/video-clip.service'
import { CLIP_COMPOSER, type ClipComposer } from '../compose/clip-composer'
import { ReferenceImageService } from '../references/reference-image.service'
import { isProductViewsConfirmed } from '../views/product-view.jobs'
import { sniffImage, type StoredMedia } from './media.util'
import {
  isProductionReviewed,
  requireProductionReview,
  requireRevisionReview,
} from './production-review'
import {
  normalizePublishCopyEdits,
  normalizeScriptEdits,
  ScriptDraftError,
  type ScriptEditPatch,
} from './script-normalize'
import {
  LIVE_JOB_STATES,
  RENDER_OPERATION,
  type RenderOperation,
  runningStepOf,
  STEP_FAILED_STAGE,
  STEP_RUNNING_STATUS,
  STUDIO_STEP,
  type StudioJobData,
  studioJobId,
  type StudioStep,
  toErrorMessage,
} from './video-studio.jobs'
import { VideoScriptReviewService } from './video-script-review.service'
import { type GenerationRuntime, toVideoGenerationView } from './video-studio.mapper'

/** multer 解析出的上传文件中本服务用到的部分 */
export interface UploadedImage {
  buffer: Buffer
  size: number
}

const STEP_JOB_NAME: Record<StudioStep, JobName> = {
  [STUDIO_STEP.SCRIPT]: JobName.STUDIO_SCRIPT,
  [STUDIO_STEP.RENDER]: JobName.STUDIO_RENDER,
  [STUDIO_STEP.COMPOSE]: JobName.STUDIO_RENDER,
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
export class VideoGenerationService {
  private readonly logger = new Logger(VideoGenerationService.name)

  constructor(
    @InjectRepository(VideoGenerationEntity)
    private readonly generationRepository: Repository<VideoGenerationEntity>,
    @InjectQueue(QueueName.VIDEO_STUDIO)
    private readonly studioQueue: Queue<StudioJobData>,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    @Inject(AGENT_PORT) private readonly agent: AgentPort,
    @Inject(CLIP_COMPOSER) private readonly composer: ClipComposer,
    private readonly scriptReview: VideoScriptReviewService,
    @Inject(PUBLISHER_PORT) private readonly publisher: PublisherPort,
    @InjectQueue(QueueName.VIDEO_CLIPS) private readonly clipQueue: Queue<StudioJobData>,
    private readonly clips: VideoClipService,
    private readonly referenceImages: ReferenceImageService,
    private readonly enterpriseProfiles: EnterpriseProfileQueryService,
  ) {}

  meta(): VideoStudioMeta {
    return {
      clipEngine: this.clips.engine,
      scriptEngine: { id: this.agent.engine.id, label: this.agent.engine.label },
      renderEngine: { id: this.composer.engine.id, label: this.composer.engine.label },
      publisherEngine: { id: this.publisher.engine.id, label: this.publisher.engine.label },
    }
  }

  async create(
    input: CreateVideoGenerationRequest,
    image?: UploadedImage,
  ): Promise<VideoGeneration> {
    const inputText = input.inputText || null
    if (!inputText && !image) throw validationFailed('文案和参考图片至少提供一项')
    // 先校验画像再存图片，避免画像无效时留下无主的参考图片
    const enterpriseProfileId = workspaceProfileId(input.enterpriseProfileId)
    if (input.enterpriseProfileId)
      await this.enterpriseProfiles.resolveContentForPrompt(enterpriseProfileId)
    await assertWorkspaceReference(this.generationRepository.manager, 'topic', input.topicId)
    const tradeOptions = toTradeOptions(input)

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
      productViewIds: {},
      productViewsConfirmedIds: null,
      productViewsConfirmedAt: null,
      productViewRound: 0,
      clipAudio: input.clipAudio,
      captionsEnabled: input.captionsEnabled,
      regenerateClipIds: [],
      clipResolution: null,
      clipModel: null,
      clipSplitMode: VideoClipSplitMode.PER_SHOT,
      clipGuideMode: VideoClipGuideMode.REFERENCE,
      citations: [],
      personaCitation: null,
      trendCitation: null,
      scriptReviewStatus: null,
      scriptReviewScorecard: null,
      scriptReviewError: null,
      scriptReviewAttempt: 0,
      scriptReviewUpdatedAt: null,
    })
    await this.generationRepository.insert(generation)
    this.logger.log({
      msg: '已创建视频生成任务',
      generationId: id,
      hasImage: Boolean(imageKey),
      topicId: generation.topicId,
      enterpriseProfileId,
      presetId: tradeOptions?.presetId ?? null,
    })
    await this.submit(generation, STUDIO_STEP.SCRIPT, {})
    return this.get(id)
  }

  async regenerateScript(
    id: string,
    input: RegenerateVideoScriptRequest,
  ): Promise<VideoGeneration> {
    const generation = await this.findOrFail(id)
    await this.assertIdle(generation)
    await this.submit(
      generation,
      STUDIO_STEP.SCRIPT,
      { autoRevisionCount: 0 },
      input.revisionNote ? { revisionNote: input.revisionNote } : {},
    )
    return this.get(id)
  }

  async revise(id: string, input: VideoRevisionRequest): Promise<VideoGeneration> {
    const generation = await this.findOrFail(id)
    await this.assertIdle(generation)
    if (generation.attempt !== input.attempt)
      throw BusinessException.invalidState('脚本已更新，请刷新后再优化')
    requireRevisionReview(generation, input)
    await this.submit(generation, STUDIO_STEP.SCRIPT, {}, { revision: input })
    return this.get(id)
  }

  private async prepareDraft(id: string, edits: RenderVideoRequest, clipsOnly: boolean) {
    const generation = await this.findOrFail(id)
    await this.assertIdle(generation)
    if (!generation.script || !generation.videoPrompt) {
      throw BusinessException.invalidState('请先生成脚本和提示词')
    }
    if (!isProductViewsConfirmed(generation.productViewIds, generation.productViewsConfirmedIds)) {
      throw new BusinessException(
        ErrorCode.PRODUCT_VIEWS_NOT_CONFIRMED,
        '请先在生成视频页确认产品三视图设定图',
        HttpStatus.CONFLICT,
      )
    }
    let patch: ScriptEditPatch
    try {
      patch = normalizeScriptEdits(edits, generation.durationSec)
    } catch (error) {
      if (error instanceof ScriptDraftError) throw validationFailed(error.message)
      throw error
    }
    const sameTimeline =
      !patch.shots ||
      (patch.shots.length === generation.shots.length &&
        patch.shots.every((shot, index) => shot.endSec === generation.shots[index]?.endSec))
    const regenerateClipIds = edits.regenerateClipIds ?? []
    const clipOptions = {
      clipAudio: edits.clipAudio ?? generation.clipAudio ?? false,
      captionsEnabled:
        (clipsOnly ? undefined : edits.captionsEnabled) ?? generation.captionsEnabled ?? true,
      clipResolution: edits.clipResolution ?? generation.clipResolution ?? null,
      clipModel: edits.clipModel ?? generation.clipModel ?? null,
      clipSplitMode: edits.clipSplitMode ?? generation.clipSplitMode ?? VideoClipSplitMode.PER_SHOT,
      clipGuideMode:
        edits.clipGuideMode ?? generation.clipGuideMode ?? VideoClipGuideMode.REFERENCE,
    }
    if (
      clipOptions.clipGuideMode === VideoClipGuideMode.FIRST_FRAME &&
      !(await this.referenceImages.hasFirstFrame(id))
    ) {
      throw BusinessException.invalidState('首帧模式需要先上传首帧图')
    }
    return { generation, patch, clipOptions, regenerateClipIds, sameTimeline }
  }

  async reviewProduction(id: string, input: ProductionReviewRequest): Promise<VideoGeneration> {
    const { generation, patch, clipOptions, sameTimeline } = await this.prepareDraft(
      id,
      input,
      false,
    )
    if (generation.attempt !== input.attempt)
      throw BusinessException.invalidState('草稿已更新，请刷新后重新审核')
    if (await this.scriptReview.isRunning(generation))
      throw BusinessException.invalidState('Bot 正在审核，请稍后再试')
    const timelineChanged =
      !sameTimeline ||
      clipOptions.clipSplitMode !== (generation.clipSplitMode ?? VideoClipSplitMode.PER_SHOT)
    const resetStatus =
      runningStepOf(generation.status) ||
      generation.status === VideoGenerationStatus.FAILED ||
      timelineChanged
    await this.scriptReview.submit(id, {
      current: generation,
      patch: {
        ...patch,
        ...clipOptions,
        ...(timelineChanged && { edit: null }),
        ...(resetStatus
          ? { status: VideoGenerationStatus.SCRIPTED, failedStage: null, error: null }
          : {}),
      },
    })
    return this.get(id)
  }

  async render(id: string, edits: RenderVideoRequest, clipsOnly = false): Promise<VideoGeneration> {
    const { generation, patch, clipOptions, regenerateClipIds, sameTimeline } =
      await this.prepareDraft(id, edits, clipsOnly)
    const draft = { ...generation, ...patch, ...clipOptions }
    await this.clips.validateRender(draft, regenerateClipIds)
    requireProductionReview(draft, await this.referenceImages.loadForRender(generation))
    await this.submit(
      generation,
      STUDIO_STEP.RENDER,
      {
        ...patch,
        ...clipOptions,
        regenerateClipIds,
        // 同一分镜重做镜头时保留字幕和上次成片，成功后仅替换对应的素材选择。
        ...(clipsOnly && sameTimeline && clipOptions.clipSplitMode === generation.clipSplitMode
          ? {}
          : { edit: null, renderId: null, renderEngine: null }),
      },
      clipsOnly ? { operation: RENDER_OPERATION.CLIPS } : {},
    )
    return this.get(id)
  }

  async compose(id: string, input: ComposeVideoRequest): Promise<VideoGeneration> {
    const generation = await this.findOrFail(id)
    await this.assertIdle(generation)
    const { attempt, ...edit } = input
    if (generation.attempt !== attempt)
      throw BusinessException.invalidState('任务已更新，请刷新剪辑页')
    await this.clips.editSources(generation, edit)
    await this.submit(
      generation,
      STUDIO_STEP.COMPOSE,
      { edit },
      { operation: RENDER_OPERATION.COMPOSE },
    )
    return this.get(id)
  }

  /** 重新校验当前脚本；正在写新脚本或已有校验在执行时返回 409 */
  async requestScriptReview(id: string): Promise<VideoGeneration> {
    const generation = await this.findOrFail(id)
    if (!generation.script) throw BusinessException.invalidState('请先生成脚本')
    const runtime = await this.runtimeOf(generation)
    if (runtime.running) {
      throw BusinessException.invalidState('任务执行中，请稍后再审核')
    }
    if (runtime.scriptReviewRunning) {
      throw BusinessException.invalidState('脚本校验正在进行中，请稍后再试')
    }
    await this.scriptReview.submit(id)
    return this.get(id)
  }

  /** 修改发布文案与 Hashtag；还没有脚本或正在写新脚本（新脚本会覆盖修改）时返回 409 */
  async updatePublishCopy(
    id: string,
    input: UpdateVideoPublishCopyRequest,
  ): Promise<VideoGeneration> {
    const generation = await this.findOrFail(id)
    if (!generation.script) throw BusinessException.invalidState('请先生成脚本')
    if (generation.status === VideoGenerationStatus.SCRIPTING) {
      const { running } = await this.runtimeOf(generation)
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
    return this.get(id)
  }

  async get(id: string): Promise<VideoGeneration> {
    const generation = await this.findOrFail(id)
    const view = toVideoGenerationView(generation, await this.runtimeOf(generation))
    view.productionReviewCurrent =
      generation.status !== VideoGenerationStatus.SCRIPTING &&
      Boolean(generation.scriptReviewScorecard?.productionHash) &&
      isProductionReviewed(generation, await this.referenceImages.loadForRender(generation))
    return view
  }

  async list(query: PaginationQuery): Promise<PageResult<VideoGeneration>> {
    const [generations, total] = await this.generationRepository.findAndCount({
      order: { createdAt: 'DESC', id: 'DESC' },
      ...toSkipTake(query),
    })
    const views = await Promise.all(
      generations.map(async item => toVideoGenerationView(item, await this.runtimeOf(item))),
    )
    return toPageResult(views, total, query)
  }

  async getImage(id: string): Promise<StoredMedia> {
    const generation = await this.findOrFail(id)
    const { imageKey, imageContentType } = generation
    if (!imageKey || !imageContentType) throw BusinessException.notFound('参考图片', id)
    const stat = await this.storage.stat(imageKey)
    if (!stat) throw BusinessException.notFound('参考图片', id)
    return { key: imageKey, contentType: imageContentType, size: stat.size }
  }

  private async findOrFail(id: string): Promise<VideoGenerationEntity> {
    const generation = await this.generationRepository.findOne({ where: { id } })
    if (!generation) throw BusinessException.notFound('生成任务', id)
    return generation
  }

  /** 状态显示执行中时，以当前 attempt 对应的队列任务是否还在排队或执行来判断 */
  private async runtimeOf(generation: VideoGenerationEntity): Promise<GenerationRuntime> {
    const scriptReviewRunning = await this.scriptReview.isRunning(generation)
    const step = runningStepOf(generation.status)
    if (!step) return { running: false, interrupted: false, scriptReviewRunning }
    const state = await this.queueOf(step).getJobState(
      studioJobId(generation.id, step, generation.attempt),
    )
    const running = LIVE_JOB_STATES.has(state)
    return { running, interrupted: !running, scriptReviewRunning }
  }

  /** 镜头生成与剪辑共用 video-clips 队列和轮次保护，脚本另走 video-studio */
  private queueOf(step: StudioStep): Queue<StudioJobData> {
    return step === STUDIO_STEP.SCRIPT ? this.studioQueue : this.clipQueue
  }

  private async assertIdle(generation: VideoGenerationEntity): Promise<void> {
    const { running } = await this.runtimeOf(generation)
    if (running) throw BusinessException.invalidState('该生成任务正在进行中，请稍后再试')
  }

  private async submit(
    current: VideoGenerationEntity,
    step: StudioStep,
    patch: ScriptEditPatch & {
      edit?: VideoEdit | null
      renderId?: null
      renderEngine?: null
      autoRevisionCount?: number
      clipAudio?: boolean
      captionsEnabled?: boolean
      regenerateClipIds?: string[]
      clipResolution?: VideoClipResolution | null
      clipModel?: VideoClipModel | null
      clipSplitMode?: VideoClipSplitMode
      clipGuideMode?: VideoClipGuideMode
    },
    options:
      | { revisionNote: string }
      | { revision: VideoRevisionRequest }
      | { operation?: RenderOperation } = {},
  ): Promise<void> {
    const generationId = current.id
    const attempt = current.attempt + 1
    const status = STEP_RUNNING_STATUS[step]
    const result = await this.generationRepository.update(
      {
        id: generationId,
        attempt: current.attempt,
        scriptReviewAttempt: current.scriptReviewAttempt,
      },
      { ...patch, status, attempt, error: null, failedStage: null },
    )
    if (!result.affected) {
      throw BusinessException.invalidState('该生成任务已被其他请求提交，请刷新后重试')
    }

    const jobId = studioJobId(generationId, step, attempt)
    const data: StudioJobData = { generationId, attempt, ...options }
    try {
      // 脚本与渲染耗时长、成本高，失败后由用户决定是否重新提交，不自动重试
      await this.queueOf(step).add(STEP_JOB_NAME[step], workspaceJob(data), {
        ...DEFAULT_JOB_OPTIONS,
        attempts: 1,
        jobId,
      })
    } catch (error) {
      await this.generationRepository.update(
        { id: generationId, attempt, status },
        {
          status: VideoGenerationStatus.FAILED,
          failedStage: STEP_FAILED_STAGE[step],
          error: toErrorMessage(error, '下发任务失败：'),
        },
      )
      throw error
    }
    this.logger.log({ msg: '已提交视频工作室任务', generationId, step, attempt, jobId })
  }
}
