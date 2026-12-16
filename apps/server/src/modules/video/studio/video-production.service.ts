/**
 * @file 视频生产提交服务
 * @description 处理生成前预检、生成前审核、镜头预估、镜头 / 渲染提交与剪辑合成提交：核对任务空闲、轮次与草稿版本号、三视图确认、首帧与生成前审核，以及所选的素材库配乐仍可用，再交给流水线推进。素材拓展（需求分析或素材图生成）进行中不能送审，避免审核后素材再绑定到分镜；未审核、审核已过期或结论不是通过时，渲染与镜头生成必须由用户明确确认跳过审核（skipReview），镜头预估只读计划、不要求审核。预检按页面当前草稿列出分段限制、首帧冲突等问题，不保存、不检查空闲与轮次。只校验与提交，不返回任务详情。
 */
import { HttpStatus, Inject, Injectable } from '@nestjs/common'
import {
  type ComposeVideoRequest,
  ErrorCode,
  findVideoProductionGuardIssue,
  type ProductionCheckIssue,
  type ProductionCheckRequest,
  type ProductionCheckResult,
  ProductionCheckSeverity,
  type ProductionReviewRequest,
  type RenderVideoRequest,
  VIDEO_SEGMENT_MAX_SEC,
  VideoClipGuideMode,
  type VideoClipPlan,
  VideoClipSplitMode,
  type VideoFinish,
  VideoGenerationStatus,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { AssetLibraryService } from '@modules/asset/asset-library.service'
import { VideoClipService } from '../clips/video-clip.service'
import { assertClipPlanReady } from '../clips/clip-selection'
import {
  type ClipPlanAssets,
  collectGenerationClipIssues,
  planGenerationClips,
} from '../clips/clip-plan'
import { firstFrameLockedShots } from '../clips/shot-resources'
import { sameClipTimeline } from '../clips/smart-segments'
import { CLIP_COMPOSER, type ClipComposer } from '../compose/clip-composer'
import { MaterialNeedService } from '../materials/material-need.service'
import { ReferenceImageService } from '../references/reference-image.service'
import { isProductViewsConfirmed } from '../views/product-view.jobs'
import { ProductViewService } from '../views/product-view.service'
import { syncEditWithGenerationPatch } from './edit-sync'
import { draftConflict, resolveClipOptions } from './video-draft'
import { requireProductionReview } from './production-review'
import { normalizeScriptEdits, ScriptDraftError, type ScriptEditPatch } from './script-normalize'
import { RENDER_OPERATION, runningStepOf, STUDIO_STEP } from './video-studio.jobs'
import { VideoScriptReviewService } from './video-script-review.service'
import { VideoStudioActivityService } from './video-studio-activity.service'
import { VideoStudioPipelineService } from './video-studio-pipeline.service'

const validationFailed = (message: string): BusinessException =>
  new BusinessException(ErrorCode.VALIDATION_FAILED, message, HttpStatus.BAD_REQUEST)

@Injectable()
export class VideoProductionService {
  constructor(
    private readonly pipeline: VideoStudioPipelineService,
    private readonly activity: VideoStudioActivityService,
    private readonly productViews: ProductViewService,
    private readonly clips: VideoClipService,
    private readonly referenceImages: ReferenceImageService,
    @Inject(CLIP_COMPOSER) private readonly composer: ClipComposer,
    private readonly scriptReview: VideoScriptReviewService,
    private readonly assets: AssetLibraryService,
    private readonly materials: MaterialNeedService,
  ) {}

  /** 提交时就拒绝已归档或不是音频的配乐，避免合成时才悄悄改用自动生成的配乐 */
  private async assertMusicAvailable(finish: VideoFinish | undefined): Promise<void> {
    if (finish?.music && finish.musicAssetId) await this.assets.pickAudio(finish.musicAssetId)
  }

  private async prepareDraft(id: string, edits: RenderVideoRequest) {
    const generation = await this.pipeline.findOrFail(id)
    await this.activity.assertIdle(generation)
    if (edits.attempt !== undefined && generation.attempt !== edits.attempt)
      throw BusinessException.invalidState('草稿已更新，请刷新后重新确认')
    if (edits.draftRevision !== undefined && generation.draftRevision !== edits.draftRevision)
      throw draftConflict()
    if (await this.productViews.isRunning(generation))
      throw BusinessException.invalidState('三视图设定图正在生成中，请等待完成后再确认')
    if (!generation.script || !generation.videoPrompt) {
      throw BusinessException.invalidState('请先生成脚本和提示词')
    }
    if (!isProductViewsConfirmed(generation.productViewIds, generation.productViewsConfirmedIds)) {
      throw new BusinessException(
        ErrorCode.PRODUCT_VIEWS_NOT_CONFIRMED,
        '请先在生成视频页确认产品三视图设定图（或选择无需三视图）',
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
    const regenerateClipIds = edits.regenerateClipIds ?? []
    const clipOptions = resolveClipOptions(edits, generation)
    const sameTimeline =
      clipOptions.clipSplitMode === (generation.clipSplitMode ?? VideoClipSplitMode.PER_SHOT) &&
      (!patch.shots || sameClipTimeline(generation.shots, patch.shots, clipOptions.clipSplitMode))
    const references = await this.referenceImages.loadForRender(generation)
    if (clipOptions.clipGuideMode === VideoClipGuideMode.FIRST_FRAME && !references.firstFrame) {
      throw BusinessException.invalidState('首帧模式需要先上传首帧图')
    }
    return { generation, patch, clipOptions, regenerateClipIds, sameTimeline, references }
  }

  async reviewProduction(id: string, input: ProductionReviewRequest): Promise<void> {
    const { generation, patch, clipOptions, sameTimeline, references } = await this.prepareDraft(
      id,
      input,
    )
    if (await this.scriptReview.isRunning(generation))
      throw BusinessException.invalidState('Bot 正在审核，请稍后再试')
    if (await this.materials.isExpanding(generation))
      throw BusinessException.invalidState('素材拓展正在进行，请完成后再送审')
    // 连同配图说明计算实际提示词长度，分镜超限或引用无效时原稿仍可编辑。
    const sheet = await this.productViews.confirmedSheet(generation)
    planGenerationClips(
      { ...generation, ...patch, ...clipOptions },
      { ...(sheet && { sheet }), ...references },
      this.clips.limits,
    )
    const resetStatus =
      runningStepOf(generation.status) ||
      generation.status === VideoGenerationStatus.FAILED ||
      !sameTimeline
    const syncedEdit = sameTimeline
      ? syncEditWithGenerationPatch(generation, {
          shots: patch.shots,
          clipAudio: clipOptions.clipAudio,
          captionsEnabled:
            input.captionsEnabled !== undefined ? clipOptions.captionsEnabled : undefined,
        })
      : undefined
    await this.scriptReview.submit(generation, {
      ...patch,
      ...clipOptions,
      ...(!sameTimeline ? { edit: null } : syncedEdit ? { edit: syncedEdit } : {}),
      ...(resetStatus
        ? { status: VideoGenerationStatus.SCRIPTED, failedStage: null, error: null }
        : {}),
    })
  }

  private async checkedRender(id: string, edits: RenderVideoRequest, requireReview: boolean) {
    const prepared = await this.prepareDraft(id, edits)
    const { generation, patch, clipOptions, regenerateClipIds, references } = prepared
    const draft = { ...generation, ...patch, ...clipOptions, regenerateClipIds }
    const guardIssue = findVideoProductionGuardIssue({
      script: draft.script,
      publishCopy: draft.publishCopy,
      shots: draft.shots,
    })
    if (guardIssue) throw BusinessException.invalidState(guardIssue)
    await this.clips.validateRender(draft, regenerateClipIds)
    requireProductionReview(draft, references, {
      skipReview: !requireReview || edits.skipReview === true,
      requirePass: true,
    })
    const sheet = await this.productViews.confirmedSheet(generation)
    const plan = await this.clips.preview(draft, { ...(sheet && { sheet }), ...references })
    return { ...prepared, plan }
  }

  async previewClips(id: string, edits: RenderVideoRequest): Promise<VideoClipPlan> {
    // 预估只展示计划，不提交付费生成；是否审核、是否跳过审核在真正提交时再确认。
    return (await this.checkedRender(id, edits, false)).plan
  }

  async render(id: string, edits: RenderVideoRequest, clipsOnly = false): Promise<void> {
    const { generation, patch, clipOptions, regenerateClipIds, sameTimeline, plan } =
      await this.checkedRender(id, edits, true)
    if (edits.autoEdit?.narration && !this.composer.narrationAvailable)
      throw validationFailed('请先配置本地配音引擎')
    await this.assertMusicAvailable(edits.autoEdit)
    const approvedNewShotIndices =
      edits.approvedNewShotIndices ??
      ((edits.parallelism ?? 1) > 1 ||
      generation.durationSec > VIDEO_SEGMENT_MAX_SEC ||
      plan.items.length > 8
        ? []
        : undefined)
    assertClipPlanReady(
      plan,
      approvedNewShotIndices ??
        ((patch.shots ?? generation.shots).some(shot => shot.entryGuide) ? [] : undefined),
    )
    const syncedEdit = sameTimeline
      ? syncEditWithGenerationPatch(generation, {
          shots: patch.shots,
          clipAudio: clipOptions.clipAudio,
          captionsEnabled:
            edits.captionsEnabled !== undefined ? clipOptions.captionsEnabled : undefined,
        })
      : undefined
    await this.pipeline.submit(
      generation,
      STUDIO_STEP.RENDER,
      {
        ...patch,
        ...clipOptions,
        regenerateClipIds,
        // 新成片登记成功前仍可预览上次成片。同一时间轴上的重试保留已编辑的字幕轨，仅同步显式变更的开关与未脱离原分镜的字幕。
        ...(!sameTimeline ? { edit: null } : syncedEdit ? { edit: syncedEdit } : {}),
      },
      {
        ...(clipsOnly && { operation: RENDER_OPERATION.CLIPS }),
        ...(edits.parallelism && { parallelism: edits.parallelism }),
        ...(edits.autoEdit && { autoEdit: edits.autoEdit }),
        ...(approvedNewShotIndices !== undefined && { approvedNewShotIndices }),
        ...(edits.skipReview && { skipReview: true }),
      },
    )
  }

  /** 按页面当前草稿预检，不保存；没有脚本或草稿本身无效时只返回这一项问题 */
  async checkProduction(id: string, input: ProductionCheckRequest): Promise<ProductionCheckResult> {
    const generation = await this.pipeline.findOrFail(id)
    const error = (message: string, shotIndices?: number[]): ProductionCheckIssue => ({
      severity: ProductionCheckSeverity.ERROR,
      message,
      ...(shotIndices?.length && { shotIndices }),
    })
    if (!generation.script || !generation.videoPrompt)
      return { issues: [error('请先生成脚本和提示词')] }
    let patch: ScriptEditPatch
    try {
      patch = normalizeScriptEdits(input, generation.durationSec)
    } catch (caught) {
      if (caught instanceof ScriptDraftError) return { issues: [error(caught.message)] }
      throw caught
    }
    const clipOptions = resolveClipOptions(input, generation)
    const draft = { ...generation, ...patch, ...clipOptions }
    const references = await this.referenceImages.loadForRender(generation)
    const issues: ProductionCheckIssue[] = []
    let sheet: ClipPlanAssets['sheet']
    if (isProductViewsConfirmed(generation.productViewIds, generation.productViewsConfirmedIds)) {
      try {
        sheet = await this.productViews.confirmedSheet(generation)
      } catch (caught) {
        if (!(caught instanceof BusinessException)) throw caught
        issues.push(error(caught.message))
      }
    }
    issues.push(
      ...collectGenerationClipIssues(
        draft,
        { ...(sheet && { sheet }), ...references },
        this.clips.limits,
      ).map(issue => error(issue.message, issue.shotIndices)),
    )
    const locked = firstFrameLockedShots(
      draft.shots,
      clipOptions.clipSplitMode,
      clipOptions.clipGuideMode,
    )
    const bound = locked.filter(index => draft.shots[index]?.resources?.length)
    if (bound.length)
      issues.push({
        severity: ProductionCheckSeverity.WARNING,
        message: '首帧起拍模式下第 1 段不会使用这些参考图',
        shotIndices: bound,
      })
    if (sheet && locked.some(index => !draft.shots[index]?.omitProductSheet))
      issues.push({
        severity: ProductionCheckSeverity.WARNING,
        message: '首帧起拍模式下第 1 段不会使用产品三视图',
        shotIndices: locked,
      })
    return { issues }
  }

  async compose(id: string, input: ComposeVideoRequest): Promise<void> {
    const generation = await this.pipeline.findOrFail(id)
    await this.activity.assertIdle(generation)
    const { attempt, ...edit } = input
    if (generation.attempt !== attempt)
      throw BusinessException.invalidState('任务已更新，请刷新剪辑页')
    if (edit.finish?.narration && !this.composer.narrationAvailable)
      throw validationFailed('请先配置本地配音引擎')
    await this.assertMusicAvailable(edit.finish)
    await this.clips.editSources(generation, edit)
    await this.pipeline.submit(
      generation,
      STUDIO_STEP.COMPOSE,
      { edit },
      { operation: RENDER_OPERATION.COMPOSE },
    )
  }
}
