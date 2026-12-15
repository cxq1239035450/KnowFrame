/**
 * @file 视频脚本任务执行服务
 * @description 执行 video-studio 队列中的脚本步骤：由参考资料服务读取行业版位画像、爆款规律、知识库资料与企业画像后，交 Agent 写脚本（长片按章节展开），或按审核意见定向优化选定分镜；条件回写结果后提交脚本初审并启动三视图。
 */
import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import {
  ScorecardSchema,
  VIDEO_SEGMENT_MAX_SEC,
  VideoGenerationStatus,
  type VideoRevisionRequest,
} from '@knowframe/shared'
import { workspaceProfileId } from '@common/workspace/workspace-owner'
import type { Env } from '@configs/env.config'
import { BusinessException } from '@exceptions/business.exception'
import { AGENT_PORT, type AgentPort } from '@integrations/agent/agent.port'
import type { ImageAsset } from '@integrations/integration.types'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import { ProductViewService } from '../views/product-view.service'
import { expandChapters } from './chapter-script'
import { syncEditWithGenerationPatch } from './edit-sync'
import { sniffImage } from './media.util'
import { requireRevisionReview } from './production-review'
import { availableCreativeRefs } from './script-knowledge'
import { hasScriptChanges, normalizeScriptDraft, ScriptDraftError } from './script-normalize'
import { buildScriptPrompt, SCRIPT_JSON_SCHEMA } from './script-prompt'
import { applyTargetedRevision, buildTargetedRevision } from './targeted-revision'
import { STUDIO_STEP, type StudioJobResult, type StudioScriptJobData } from './video-studio.jobs'
import { VideoScriptReferencesService } from './video-script-references.service'
import { VideoScriptReviewService } from './video-script-review.service'
import { VideoStudioJobStateService } from './video-studio-job-state.service'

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
    private readonly scriptReview: VideoScriptReviewService,
    private readonly productViews: ProductViewService,
    private readonly state: VideoStudioJobStateService,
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
      const [{ persona, trend, knowledge }, enterpriseProfile] = await Promise.all([
        this.references.gather(generation, data.revisionNote),
        this.references.resolveEnterpriseProfile(generation),
      ])
      const context = {
        inputText: generation.inputText,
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
        trade: generation.tradeOptions ?? null,
        enterpriseProfile,
      }
      const scriptInput = {
        idempotencyKey: jobId,
        prompt: buildScriptPrompt(context),
        outputSchema: SCRIPT_JSON_SCHEMA,
        image,
        timeoutMs: this.scriptTimeoutMs,
      }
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
          { ...scriptInput, prompt: buildScriptPrompt(context, true) },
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
          scriptReviewScorecard: null,
          scriptReviewStatus: null,
          scriptReviewUpdatedAt: null,
          scriptReviewStartedAt: null,
          scriptReviewError: null,
          edit: null,
          scriptEngine: result.engine,
          citations: knowledge.map(hit => hit.citation),
          personaCitation: persona?.citation ?? null,
          trendCitation: trend?.citation ?? null,
          renderId: null,
          renderEngine: null,
          error: null,
          failedStage: null,
        },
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
        presetId: generation.tradeOptions?.presetId ?? null,
        enterpriseProfile: Boolean(enterpriseProfile),
        applied: Boolean(update.affected),
      })
      if (update.affected) {
        await this.scriptReview.submitQuietly(generation.id, data.attempt)
        await this.productViews.startInitialQuietly(generation.id)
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
    for (let start = 0; start < selected.length; start += 8) {
      const batch = { ...revision, shotNumbers: selected.slice(start, start + 8) }
      const current = { ...generation, ...patch }
      const result = await this.agent.draftVideoScript({
        ...buildTargetedRevision(current, batch),
        idempotencyKey: selected.length <= 8 ? jobId : jobId + '-rev-' + start,
        image,
        timeoutMs: this.scriptTimeoutMs,
      })
      Object.assign(patch, applyTargetedRevision(current, batch, result.draft, selected.length > 8))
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
        ...(syncedEdit && { edit: syncedEdit }),
        scriptReviewScorecard: { ...ScorecardSchema.parse(review), revisedTarget: revision.target },
        status: VideoGenerationStatus.SCRIPTED,
        error: null,
        failedStage: null,
      },
    )
    this.logger.log({
      msg: '定向优化完成',
      generationId: id,
      attempt,
      target: revision.target,
      shotNumbers: revision.shotNumbers,
      applied: Boolean(update.affected),
    })
    return { generationId: id, skipped: !update.affected }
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
