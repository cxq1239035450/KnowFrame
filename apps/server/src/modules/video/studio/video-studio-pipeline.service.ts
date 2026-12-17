/**
 * @file 视频工作室流水线推进服务
 * @description 把生成任务推进到下一个流水线步骤的唯一入口：带 attempt、草稿版本与审核版本条件更新状态（附带的草稿修改会推进草稿版本并记录历史），提交后再投递 video-studio 队列，投递失败时把任务标记为失败。不做业务校验，调用方负责先核对任务是否允许提交。
 */
import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import {
  VideoDraftSource,
  type VideoClipGuideMode,
  type VideoClipModel,
  type VideoClipResolution,
  type VideoClipSplitMode,
  type VideoEdit,
  VideoGenerationStatus,
  type VideoReviewSuggestionStates,
  type VideoRevisionRequest,
} from '@knowframe/shared'
import { workspaceJob } from '@common/workspace/workspace-job'
import { DEFAULT_JOB_OPTIONS } from '@configs/queue.config'
import { JobName } from '@enums/queue.enum'
import { BusinessException } from '@exceptions/business.exception'
import { isReviewInFlight } from '../review/video-review.jobs'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import type { ScriptEditPatch } from './script-normalize'
import { draftRevisionBump } from './video-draft'
import { VideoDraftHistoryService } from './video-draft-history.service'
import { VideoStudioActivityService } from './video-studio-activity.service'
import {
  type StudioRenderJobData,
  STEP_FAILED_STAGE,
  STEP_RUNNING_STATUS,
  STUDIO_STEP,
  type StudioJobData,
  studioJobId,
  type StudioStep,
  toErrorMessage,
} from './video-studio.jobs'

export const STEP_JOB_NAME: Record<StudioStep, JobName> = {
  [STUDIO_STEP.SCRIPT]: JobName.STUDIO_SCRIPT,
  [STUDIO_STEP.RENDER]: JobName.STUDIO_RENDER,
  [STUDIO_STEP.COMPOSE]: JobName.STUDIO_RENDER,
}

/** 推进步骤时随状态一起写入生成任务的字段 */
export type StudioSubmitPatch = ScriptEditPatch & {
  edit?: VideoEdit | null
  clipAudio?: boolean
  captionsEnabled?: boolean
  regenerateClipIds?: string[]
  clipResolution?: VideoClipResolution | null
  clipModel?: VideoClipModel | null
  clipSplitMode?: VideoClipSplitMode
  clipGuideMode?: VideoClipGuideMode
  /** 定向优化时一并标为已处理的建议，与状态推进写在同一次条件更新中 */
  scriptReviewSuggestions?: VideoReviewSuggestionStates
}

/** 随队列任务下发给 worker 的步骤参数 */
export type StudioSubmitOptions =
  | { revisionNote: string }
  | { revision: VideoRevisionRequest }
  | Pick<
      StudioRenderJobData,
      'operation' | 'approvedNewShotIndices' | 'parallelism' | 'autoEdit' | 'skipReview'
    >

@Injectable()
export class VideoStudioPipelineService {
  private readonly logger = new Logger(VideoStudioPipelineService.name)

  constructor(
    @InjectRepository(VideoGenerationEntity)
    private readonly generationRepository: Repository<VideoGenerationEntity>,
    private readonly activity: VideoStudioActivityService,
    private readonly history: VideoDraftHistoryService,
  ) {}

  async findOrFail(id: string): Promise<VideoGenerationEntity> {
    const generation = await this.generationRepository.findOne({ where: { id } })
    if (!generation) throw BusinessException.notFound('生成任务', id)
    return generation
  }

  async submit(
    current: VideoGenerationEntity,
    step: StudioStep,
    patch: StudioSubmitPatch,
    options: StudioSubmitOptions = {},
  ): Promise<void> {
    const generationId = current.id
    const attempt = current.attempt + 1
    const status = STEP_RUNNING_STATUS[step]
    const bump = draftRevisionBump(current, patch)
    const result = await this.generationRepository.update(
      {
        id: generationId,
        attempt: current.attempt,
        draftRevision: current.draftRevision,
        scriptReviewAttempt: current.scriptReviewAttempt,
        ...(step === STUDIO_STEP.RENDER && { productViewRound: current.productViewRound }),
      },
      {
        ...patch,
        ...bump,
        status,
        attempt,
        error: null,
        failedStage: null,
        // 旧版审核可能仍在外部执行，禁止晚到的成功或失败回写覆盖正在重写的脚本。
        ...(step === STUDIO_STEP.SCRIPT &&
          isReviewInFlight(current.scriptReviewStatus) && {
            scriptReviewStatus: null,
            scriptReviewUpdatedAt: null,
            scriptReviewStartedAt: null,
            scriptReviewError: null,
            scriptReviewScorecard: null,
          }),
      },
    )
    if (!result.affected) {
      throw BusinessException.invalidState('该生成任务已被其他请求提交，请刷新后重试')
    }
    if (bump.draftRevision) {
      await this.history.record(
        generationId,
        step === STUDIO_STEP.SCRIPT ? VideoDraftSource.SCRIPT : VideoDraftSource.RENDER,
      )
    }

    const jobId = studioJobId(generationId, step, attempt)
    const data: StudioJobData = { generationId, attempt, ...options }
    try {
      // 脚本与渲染耗时长、成本高，失败后由用户决定是否重新提交，不自动重试
      await this.activity.queueOf(step).add(STEP_JOB_NAME[step], workspaceJob(data), {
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
