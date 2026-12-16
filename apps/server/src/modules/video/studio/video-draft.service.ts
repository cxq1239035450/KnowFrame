/**
 * @file 草稿保存服务
 * @description 手动保存生成任务草稿（脚本、分镜、提示词与镜头生成设置；页面应用创作助手提案时也走这里，历史版本来源记为 copilot）与恢复历史版本：只改草稿，不提交审核或生成，不投递任务。保存前核对任务空闲、轮次与草稿版本号，按与生成前审核相同的规则规整内容、同步剪辑快照；时间轴改变或任务失败时把任务退回 scripted 并推进轮次，使旧轮次的任务回写失效。
 */
import { HttpStatus, Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import {
  ErrorCode,
  type PageResult,
  type RestoreVideoDraftRequest,
  type SaveVideoDraftRequest,
  type VideoDraftRevision,
  type VideoDraftRevisionDetail,
  type VideoDraftRevisionListQuery,
  VideoDraftSource,
  type VideoGeneration,
  VideoGenerationStatus,
  VideoClipSplitMode,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { sameClipTimeline } from '../clips/smart-segments'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import { syncEditWithGenerationPatch } from './edit-sync'
import { normalizeScriptEdits, ScriptDraftError, type ScriptEditPatch } from './script-normalize'
import {
  type ClipOptions,
  draftConflict,
  draftRevisionBump,
  resolveClipOptions,
} from './video-draft'
import { VideoDraftHistoryService } from './video-draft-history.service'
import { VideoGenerationQueryService } from './video-generation-query.service'
import { VideoStudioActivityService } from './video-studio-activity.service'
import { VideoStudioPipelineService } from './video-studio-pipeline.service'
import { runningStepOf } from './video-studio.jobs'

@Injectable()
export class VideoDraftService {
  constructor(
    @InjectRepository(VideoGenerationEntity)
    private readonly generationRepository: Repository<VideoGenerationEntity>,
    private readonly pipeline: VideoStudioPipelineService,
    private readonly activity: VideoStudioActivityService,
    private readonly history: VideoDraftHistoryService,
    private readonly query: VideoGenerationQueryService,
  ) {}

  async save(id: string, input: SaveVideoDraftRequest): Promise<VideoGeneration> {
    const { source = VideoDraftSource.MANUAL, ...draft } = input
    await this.write(id, draft, source)
    return this.query.get(id)
  }

  async restore(
    id: string,
    revision: number,
    input: RestoreVideoDraftRequest,
  ): Promise<VideoGeneration> {
    await this.pipeline.findOrFail(id)
    const { snapshot } = await this.history.get(id, revision)
    if (!snapshot.title || !snapshot.script || !snapshot.videoPrompt || !snapshot.shots.length)
      throw BusinessException.invalidState('该版本没有完整的脚本和分镜，不能恢复')
    const { clipResolution, clipModel, ...clipFlags } = snapshot
    await this.write(
      id,
      {
        ...input,
        title: snapshot.title,
        script: snapshot.script,
        shots: snapshot.shots,
        videoPrompt: snapshot.videoPrompt,
        negativePrompt: snapshot.negativePrompt ?? '',
        clipAudio: clipFlags.clipAudio,
        captionsEnabled: clipFlags.captionsEnabled,
        clipSplitMode: clipFlags.clipSplitMode,
        clipGuideMode: clipFlags.clipGuideMode,
      },
      VideoDraftSource.RESTORE,
      // 快照中的 null 表示沿用服务端默认，请求字段无法表达“清空”，直接覆盖。
      { clipResolution, clipModel },
    )
    return this.query.get(id)
  }

  async listRevisions(
    id: string,
    query: VideoDraftRevisionListQuery,
  ): Promise<PageResult<VideoDraftRevision>> {
    await this.pipeline.findOrFail(id)
    return this.history.list(id, query)
  }

  async getRevision(id: string, revision: number): Promise<VideoDraftRevisionDetail> {
    await this.pipeline.findOrFail(id)
    return this.history.get(id, revision)
  }

  private async write(
    id: string,
    input: SaveVideoDraftRequest,
    source: VideoDraftSource,
    clipOverride: Partial<ClipOptions> = {},
  ): Promise<void> {
    const generation = await this.pipeline.findOrFail(id)
    await this.activity.assertIdle(generation)
    if (generation.attempt !== input.attempt)
      throw BusinessException.invalidState('草稿已更新，请刷新后重新确认')
    if (generation.draftRevision !== input.draftRevision) throw draftConflict()
    if (!generation.script || !generation.videoPrompt)
      throw BusinessException.invalidState('请先生成脚本和提示词')
    let patch: ScriptEditPatch
    try {
      patch = normalizeScriptEdits(input, generation.durationSec)
    } catch (error) {
      if (error instanceof ScriptDraftError)
        throw new BusinessException(
          ErrorCode.VALIDATION_FAILED,
          error.message,
          HttpStatus.BAD_REQUEST,
        )
      throw error
    }
    const clipOptions = { ...resolveClipOptions(input, generation), ...clipOverride }
    const draft = { ...patch, ...clipOptions }
    const bump = draftRevisionBump(generation, draft)
    if (!bump.draftRevision) return
    const sameTimeline =
      clipOptions.clipSplitMode === (generation.clipSplitMode ?? VideoClipSplitMode.PER_SHOT) &&
      (!patch.shots || sameClipTimeline(generation.shots, patch.shots, clipOptions.clipSplitMode))
    const resetStatus =
      Boolean(runningStepOf(generation.status)) ||
      generation.status === VideoGenerationStatus.FAILED ||
      !sameTimeline
    const syncedEdit = sameTimeline
      ? syncEditWithGenerationPatch(generation, {
          shots: patch.shots,
          clipAudio: clipOptions.clipAudio,
          captionsEnabled: clipOptions.captionsEnabled,
        })
      : undefined
    const result = await this.generationRepository.update(
      {
        id,
        attempt: generation.attempt,
        draftRevision: generation.draftRevision,
        status: generation.status,
      },
      {
        ...draft,
        ...bump,
        ...(!sameTimeline ? { edit: null } : syncedEdit ? { edit: syncedEdit } : {}),
        ...(resetStatus && {
          status: VideoGenerationStatus.SCRIPTED,
          failedStage: null,
          error: null,
          attempt: generation.attempt + 1,
        }),
      },
    )
    if (!result.affected) throw draftConflict()
    await this.history.record(id, source)
  }
}
