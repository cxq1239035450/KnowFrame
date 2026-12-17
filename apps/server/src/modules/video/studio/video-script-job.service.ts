/**
 * @file 视频脚本任务执行服务
 * @description 执行 video-studio 队列中的脚本步骤：连同任务保存的创意要点（对话创建时确认，重写脚本时同样带上），由参考资料服务读取行业版位画像、爆款规律、知识库资料、已审批的审核经验与企业画像，并读取选用角色卡的最新设定后，连同镜头生成设置（生成方式、引导方式、单段时长上限、是否已有首帧图与已有参考图名称）交 Agent 写脚本（长片按章节展开，日志记录提示词总字数与各动态段字数），或按审核意见定向优化选定分镜；条件回写结果并记录本次写脚本采用的设置（scriptSettings）与审核经验（reviewLessons，生成前审核按同一批核对），再按角色名称自动绑定角色参考图（首帧起拍的第 1 段不绑定）、启动三视图，并发布脚本落定事件（脚本写好后不再自动审核，审核放在生成前）。在统一调用记录中关联输入引用与草稿落库版本。
 */
import { Inject, Injectable, Logger, Optional } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { EventEmitter2 } from '@nestjs/event-emitter'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { z } from 'zod'
import {
  AgentFeedbackKind,
  AgentOperation,
  ScorecardSchema,
  VIDEO_SEGMENT_MAX_SEC,
  VideoClipGuideMode,
  VideoClipSplitMode,
  VideoDraftSource,
  VideoGenerationStatus,
  type VideoRevisionRequest,
  type VideoScriptSettings,
} from '@knowframe/shared'
import { AgentTraceService } from '@common/agent-trace/agent-trace.service'
import { workspaceProfileId } from '@common/workspace/workspace-owner'
import type { Env } from '@configs/env.config'
import { BusinessException } from '@exceptions/business.exception'
import { AGENT_PORT, type AgentPort } from '@integrations/agent/agent.port'
import type { ImageAsset } from '@integrations/integration.types'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import { VIDEO_GEN_PORT, type VideoGenPort } from '@integrations/video-gen/video-gen.port'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import { ReferenceImageService } from '../references/reference-image.service'
import { VideoCharacterService } from '../references/video-character.service'
import { VideoEvent, type VideoScriptSettledEvent } from '../video.events'
import { ProductViewService } from '../views/product-view.service'
import { expandChapters } from './chapter-script'
import { syncEditWithGenerationPatch } from './edit-sync'
import { sniffImage } from './media.util'
import { requireRevisionReview } from './production-review'
import { availableCreativeRefs } from './script-knowledge'
import { hasScriptChanges, normalizeScriptDraft, ScriptDraftError } from './script-normalize'
import {
  buildScriptPrompt,
  SCRIPT_JSON_SCHEMA,
  type ScriptClipPlan,
  scriptPromptStats,
} from './script-prompt'
import { applyTargetedRevision, buildTargetedRevision } from './targeted-revision'
import { draftRevisionBump } from './video-draft'
import { VideoDraftHistoryService } from './video-draft-history.service'
import { STUDIO_STEP, type StudioJobResult, type StudioScriptJobData } from './video-studio.jobs'
import { VideoScriptReferencesService } from './video-script-references.service'
import { VideoStudioJobStateService } from './video-studio-job-state.service'

// 由同一条 UPDATE 返回实际落库版本，避免重读时角色绑定或其他修改已经推进草稿。
const WrittenRevisionSchema = z.tuple([z.object({ draft_revision: z.int().nonnegative() })])

@Injectable()
export class VideoScriptJobService {
  private readonly logger = new Logger(VideoScriptJobService.name)
  private readonly scriptTimeoutMs: number

  constructor(
    @InjectRepository(VideoGenerationEntity)
    private readonly generationRepository: Repository<VideoGenerationEntity>,
    @Inject(AGENT_PORT) private readonly agent: AgentPort,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    config: ConfigService<Env, true>,
    private readonly references: VideoScriptReferencesService,
    private readonly events: EventEmitter2,
    private readonly productViews: ProductViewService,
    private readonly state: VideoStudioJobStateService,
    private readonly characters: VideoCharacterService,
    private readonly history: VideoDraftHistoryService,
    private readonly referenceImages: ReferenceImageService,
    @Inject(VIDEO_GEN_PORT) private readonly videoGen: VideoGenPort,
    @Optional() private readonly trace?: AgentTraceService,
  ) {
    this.scriptTimeoutMs = config.get('VIDEO_SCRIPT_TIMEOUT_MS', { infer: true })
  }

  async run(data: StudioScriptJobData, jobId: string): Promise<StudioJobResult> {
    const generation = await this.state.loadCurrent(
      STUDIO_STEP.SCRIPT,
      data.generationId,
      data.attempt,
    )
    if (!generation) return { generationId: data.generationId, skipped: true }

    try {
      // 历史任务可能未写画像字段，提示词与检索必须同用已核验的工作空间。
      generation.enterpriseProfileId = workspaceProfileId(generation.enterpriseProfileId)
      if (data.revision) return await this.runRevision(generation, data.revision, jobId)
      const image = await this.loadImage(generation)
      const [{ persona, trend, knowledge, reviewLessons }, enterpriseProfile, characters, clipPlan] =
        await Promise.all([
          this.references.gather(generation, data.revisionNote),
          this.references.resolveEnterpriseProfile(generation),
          this.characters.loadBriefs(generation),
          this.clipPlanOf(generation),
        ])
      const context = {
        inputText: generation.inputText,
        creativeBrief: generation.creativeBrief ?? null,
        hasImage: Boolean(image),
        durationSec: generation.durationSec,
        aspectRatio: generation.aspectRatio,
        placement: generation.placement,
        market: generation.market,
        outputLanguage: generation.outputLanguage,
        contentStyle: generation.contentStyle,
        visualStyle: generation.visualStyle,
        clipAudio: generation.clipAudio ?? false,
        captionsEnabled: generation.captionsEnabled ?? true,
        revisionNote: data.revisionNote,
        previousScript: generation.script
          ? [
              generation.script,
              ...(generation.durationSec > VIDEO_SEGMENT_MAX_SEC ? [] : generation.shots).map(
                (shot, i) =>
                  `[S${i + 1}] ${shot.startSec}–${shot.endSec}s 画面：${shot.visual}；字幕：${shot.caption}`,
              ),
              `画面提示词：${generation.videoPrompt ?? ''}`,
              `负面提示词：${generation.negativePrompt ?? ''}`,
            ].join('\n')
          : undefined,
        knowledge,
        persona,
        trend,
        reviewLessons,
        trade: generation.tradeOptions ?? null,
        enterpriseProfile,
        characters,
        clipPlan,
      }
      const scriptSettings: VideoScriptSettings = {
        clipAudio: context.clipAudio,
        captionsEnabled: context.captionsEnabled,
        clipSplitMode: clipPlan.splitMode,
        clipGuideMode: clipPlan.guideMode,
        clipModel: generation.clipModel ?? null,
        hasFirstFrame: clipPlan.hasFirstFrame,
      }
      const references = [...knowledge, persona, trend, ...reviewLessons].flatMap(hit =>
        hit ? [{ entryId: hit.citation.entryId, version: hit.citation.version }] : [],
      )
      const scriptInput = {
        idempotencyKey: jobId,
        trace: { subjectId: generation.id, revision: generation.draftRevision, references },
        prompt: buildScriptPrompt(context),
        outputSchema: SCRIPT_JSON_SCHEMA,
        image,
        timeoutMs: this.scriptTimeoutMs,
      }
      this.logger.log({
        msg: '写脚本提示词体积',
        generationId: generation.id,
        ...scriptPromptStats(context, scriptInput.prompt),
      })
      const result = await this.agent.draftVideoScript(scriptInput)
      const draft = normalizeScriptDraft(result.draft, generation.durationSec, {
        availableRefs: availableCreativeRefs({
          hasPersona: Boolean(persona),
          hasTrend: Boolean(trend),
          knowledgeCount: knowledge.length,
        }),
      })
      if (generation.durationSec > VIDEO_SEGMENT_MAX_SEC) {
        draft.shots = await expandChapters(
          this.agent,
          {
            ...scriptInput,
            trace: { ...scriptInput.trace, parentKey: jobId },
            prompt: buildScriptPrompt(context, true),
          },
          draft,
          generation.durationSec,
          async () =>
            Boolean(
              await this.state.loadCurrent(STUDIO_STEP.SCRIPT, data.generationId, data.attempt),
            ),
          generation.outputLanguage,
        )
      }
      // 旧成片仍在成片列表中，旧审核不能用于新脚本。
      const update = await this.generationRepository.update(
        { id: generation.id, status: VideoGenerationStatus.SCRIPTING, attempt: data.attempt },
        {
          status: VideoGenerationStatus.SCRIPTED,
          ...draft,
          ...draftRevisionBump(generation, draft),
          scriptReviewScorecard: null,
          scriptReviewStatus: null,
          scriptReviewUpdatedAt: null,
          scriptReviewStartedAt: null,
          scriptReviewError: null,
          edit: null,
          scriptEngine: result.engine,
          scriptSettings,
          citations: knowledge.map(hit => hit.citation),
          personaCitation: persona?.citation ?? null,
          trendCitation: trend?.citation ?? null,
          reviewLessons,
          renderId: null,
          renderEngine: null,
          error: null,
          failedStage: null,
        },
        { returning: ['draftRevision'] },
      )
      this.logger.log({
        msg: '脚本生成完成',
        generationId: generation.id,
        attempt: data.attempt,
        engine: result.engine,
        durationMs: result.durationMs,
        citations: knowledge.length,
        persona: persona?.entryId ?? null,
        trend: trend?.entryId ?? null,
        reviewLessons: reviewLessons.length,
        presetId: generation.tradeOptions?.presetId ?? null,
        enterpriseProfile: Boolean(enterpriseProfile),
        applied: Boolean(update.affected),
      })
      if (update.affected) {
        await this.recordOutput(jobId, update.raw, {
          shots: draft.shots.length,
          citations: references.length,
          citedRefs: draft.creativeBasis?.refs.length ?? 0,
        })
        await this.history.record(generation.id, VideoDraftSource.SCRIPT)
        await this.characters.bindQuietly(generation.id, data.attempt, characters)
        await this.productViews.startInitialQuietly(generation.id)
        const settled: VideoScriptSettledEvent = { generationId: generation.id, error: null }
        this.events.emit(VideoEvent.SCRIPT_SETTLED, settled)
      }
      return { generationId: generation.id, skipped: false }
    } catch (error) {
      await this.state.markFailed(
        STUDIO_STEP.SCRIPT,
        generation.id,
        data.attempt,
        error,
        !data.revision,
      )
      throw error
    }
  }

  private async runRevision(
    generation: VideoGenerationEntity,
    revision: VideoRevisionRequest,
    jobId: string,
  ): Promise<StudioJobResult> {
    const { id, attempt, scriptReviewAttempt } = generation
    if (revision.attempt + 1 !== attempt)
      throw BusinessException.invalidState('定向优化对应的草稿已过期')
    const review = requireRevisionReview(generation, revision)
    const image = await this.loadImage(generation)
    const patch: ReturnType<typeof applyTargetedRevision> = { shots: generation.shots }
    const selected = [...revision.shotNumbers].sort((a, b) => a - b)
    const batches: Array<{ key: string; selectedShots: number }> = []
    for (let start = 0; start < selected.length; start += 8) {
      const batch = { ...revision, shotNumbers: selected.slice(start, start + 8) }
      const current = { ...generation, ...patch }
      const key = selected.length <= 8 ? jobId : jobId + '-rev-' + start
      const result = await this.agent.draftVideoScript({
        ...buildTargetedRevision(current, batch),
        idempotencyKey: key,
        trace: { subjectId: id, revision: generation.draftRevision },
        image,
        timeoutMs: this.scriptTimeoutMs,
      })
      Object.assign(patch, applyTargetedRevision(current, batch, result.draft, selected.length > 8))
      batches.push({ key, selectedShots: batch.shotNumbers.length })
    }
    if (
      selected.length > 8 &&
      !hasScriptChanges(patch, generation) &&
      (patch.publishCopy === undefined || patch.publishCopy === generation.publishCopy)
    )
      throw new ScriptDraftError('未产生修改，已保留原稿，请调整意见')
    // 旧建议可接着处理，旧审核凭据不能放行新稿。独立剪辑轨保留手动改过的条目，仅同步未脱离原分镜的字幕。
    const syncedEdit = syncEditWithGenerationPatch(generation, { shots: patch.shots })
    const update = await this.generationRepository.update(
      { id, status: VideoGenerationStatus.SCRIPTING, attempt, scriptReviewAttempt },
      {
        ...patch,
        ...draftRevisionBump(generation, patch),
        ...(syncedEdit && { edit: syncedEdit }),
        scriptReviewScorecard: { ...ScorecardSchema.parse(review), revisedTarget: revision.target },
        status: VideoGenerationStatus.SCRIPTED,
        error: null,
        failedStage: null,
      },
      { returning: ['draftRevision'] },
    )
    this.logger.log({
      msg: '定向优化完成',
      generationId: id,
      attempt,
      target: revision.target,
      shotNumbers: revision.shotNumbers,
      applied: Boolean(update.affected),
    })
    if (update.affected) {
      // 多批改稿统一落库，不能在中间批次成功时提前归因。
      for (const { key, selectedShots } of batches) {
        await this.recordOutput(key, update.raw, {
          shots: patch.shots.length,
          selectedShots,
          batchCount: batches.length,
        })
      }
      await this.history.record(id, VideoDraftSource.REVISION)
    }
    return { generationId: id, skipped: !update.affected }
  }

  private async recordOutput(
    key: string,
    raw: unknown,
    metrics: Record<string, number>,
  ): Promise<void> {
    const written = WrittenRevisionSchema.safeParse(raw)
    if (!written.success) return
    const revision = written.data[0].draft_revision
    await this.trace?.feedback(
      { operation: AgentOperation.DRAFT_VIDEO_SCRIPT, key },
      { kind: AgentFeedbackKind.OUTPUT, eventKey: `draft-${revision}`, revision, metrics },
    )
  }

  /** 重新生成脚本也按任务当前的镜头生成设置与素材写 */
  private async clipPlanOf(generation: VideoGenerationEntity): Promise<ScriptClipPlan> {
    const set = await this.referenceImages.getSet(generation.id)
    return {
      splitMode: generation.clipSplitMode ?? VideoClipSplitMode.PER_SHOT,
      guideMode: generation.clipGuideMode ?? VideoClipGuideMode.REFERENCE,
      maxSegmentSec: Math.min(VIDEO_SEGMENT_MAX_SEC, this.videoGen.capabilities.maxSegmentSec),
      hasFirstFrame: Boolean(set.firstFrame),
      referenceNames: set.references.flatMap(item => (item.name?.trim() ? [item.name.trim()] : [])),
    }
  }

  private async loadImage(generation: VideoGenerationEntity): Promise<ImageAsset | undefined> {
    if (!generation.imageKey) return undefined
    const bytes = await this.storage.get(generation.imageKey)
    if (!bytes) throw new Error(`参考图片不存在：${generation.imageKey}`)
    const sniffed = sniffImage(bytes)
    if (!sniffed) throw new Error('参考图片格式无法识别')
    return { bytes, extension: sniffed.extension }
  }
}
