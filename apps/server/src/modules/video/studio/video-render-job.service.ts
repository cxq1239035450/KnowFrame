/**
 * @file 视频渲染任务执行服务
 * @description 执行 video-studio 队列中的镜头与合成步骤：生成前复核审核版本与内容护栏后生成镜头，按生成分组保存素材选择与独立字幕，自动合成先保存剪辑快照再切换到合成阶段，中断恢复时只读已保存的剪辑；成片在同一生成任务内按内容哈希去重登记。
 */
import { Inject, Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { stat } from 'fs/promises'
import {
  findVideoProductionGuardIssue,
  videoClipSegments,
  VideoCaptionPosition,
  type VideoEdit,
  VideoGenerationStatus,
  VideoRenderSource,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import { isUniqueViolation } from '@utils/db-error.util'
import { sha256, sha256File } from '@utils/hash.util'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import { VideoRenderEntity } from '../entities/video-render.entity'
import { VideoClipJobService } from '../clips/video-clip-job.service'
import {
  CLIP_COMPOSER,
  type ClipComposeInput,
  type ClipComposeResult,
  type ClipComposer,
  type ComposeClip,
  type FileComposition,
} from '../compose/clip-composer'
import { ReferenceImageService } from '../references/reference-image.service'
import { ProductViewService } from '../views/product-view.service'
import { requireProductionReview } from './production-review'
import { UNTITLED_VIDEO } from './script-normalize'
import {
  RENDER_OPERATION,
  STEP_RUNNING_STATUS,
  STUDIO_STEP,
  type StudioJobResult,
  type StudioRenderJobData,
} from './video-studio.jobs'
import { VideoStudioJobStateService } from './video-studio-job-state.service'

const TOPIC_MAX_LENGTH = 40
const IMAGE_TOPIC = '图片生成'

function generatedEdit(
  generation: VideoGenerationEntity,
  clips: ComposeClip[],
  previous?: VideoEdit | null,
  retained?: { clipIds: string[]; upgradedFromSilent: boolean },
): VideoEdit {
  const segments = videoClipSegments(generation.shots, generation.clipSplitMode)
  if (!segments.length || clips.length !== segments.length)
    throw BusinessException.invalidState('生成结果未覆盖全部分镜')
  const clipIds =
    retained?.clipIds ??
    segments.map(({ shotIndex, shotEndIndex }, index) => {
      const clip = clips[index]
      if (!clip || clip.shotIndex !== shotIndex || clip.shotEndIndex !== shotEndIndex)
        throw BusinessException.invalidState('生成素材与当前分镜范围不符')
      if (!clip.clipId) throw BusinessException.invalidState('生成结果缺少镜头编号')
      return clip.clipId
    })
  const keepAudio =
    retained?.upgradedFromSilent && generation.clipAudio
      ? true
      : (previous?.keepAudio ?? generation.clipAudio ?? false)
  return {
    clipIds,
    ...(previous?.finish && { finish: previous.finish }),
    ...(previous?.captionPosition && { captionPosition: previous.captionPosition }),
    keepAudio,
    captionsEnabled: previous?.captionsEnabled ?? generation.captionsEnabled ?? true,
    captions:
      previous?.captions ??
      generation.shots.map(({ startSec, endSec, caption }) => ({
        startSec,
        endSec,
        caption,
      })),
  }
}

@Injectable()
export class VideoRenderJobService {
  private readonly logger = new Logger(VideoRenderJobService.name)

  constructor(
    @InjectRepository(VideoGenerationEntity)
    private readonly generationRepository: Repository<VideoGenerationEntity>,
    @InjectRepository(VideoRenderEntity)
    private readonly renderRepository: Repository<VideoRenderEntity>,
    @Inject(CLIP_COMPOSER) private readonly composer: ClipComposer,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    private readonly clipJobs: VideoClipJobService,
    private readonly productViews: ProductViewService,
    private readonly referenceImages: ReferenceImageService,
    private readonly state: VideoStudioJobStateService,
  ) {}

  async run(data: StudioRenderJobData, jobId: string): Promise<StudioJobResult> {
    let step =
      data.operation === RENDER_OPERATION.COMPOSE ? STUDIO_STEP.COMPOSE : STUDIO_STEP.RENDER
    let generation = await this.state.loadCurrent(step, data.generationId, data.attempt)
    if (!generation && data.autoEdit && step === STUDIO_STEP.RENDER) {
      // 同一队列任务在合成期间中断，恢复时只能读取已保存的剪辑。
      step = STUDIO_STEP.COMPOSE
      generation = await this.state.loadCurrent(step, data.generationId, data.attempt)
    }
    if (!generation) return { generationId: data.generationId, skipped: true }

    try {
      if (!generation.script || !generation.videoPrompt)
        throw new Error('生成任务缺少脚本或视频提示词')
      const title = generation.title ?? UNTITLED_VIDEO
      let edit = step === STUDIO_STEP.COMPOSE ? generation.edit : null
      let clips =
        step === STUDIO_STEP.COMPOSE
          ? await this.clipJobs.loadForEdit(generation)
          : await this.generateClips(generation, data.approvedNewShotIndices, data.parallelism)
      const retained =
        step === STUDIO_STEP.RENDER &&
        generation.edit &&
        typeof this.clipJobs.retainSelectedClipIds === 'function'
          ? await this.clipJobs.retainSelectedClipIds(generation, clips, generation.edit.clipIds)
          : undefined
      if (step === STUDIO_STEP.RENDER && data.autoEdit) {
        edit = {
          captionPosition: VideoCaptionPosition.BOTTOM,
          ...generatedEdit(generation, clips, generation.edit, retained),
          finish: data.autoEdit,
        }
        // 先落剪辑快照。后期失败时可直接重试合成，不再进入镜头生成。
        const saved = await this.generationRepository.update(
          { id: generation.id, status: STEP_RUNNING_STATUS[step], attempt: data.attempt },
          { edit, status: VideoGenerationStatus.COMPOSING },
        )
        if (!saved.affected) return { generationId: generation.id, skipped: true }
        step = STUDIO_STEP.COMPOSE
        if (edit.clipIds.some((id, i) => id !== clips[i]?.clipId)) {
          clips = await this.clipJobs.loadForEdit({ ...generation, edit })
        }
      } else if (step === STUDIO_STEP.RENDER && data.operation === RENDER_OPERATION.CLIPS) {
        const update = await this.generationRepository.update(
          { id: generation.id, status: STEP_RUNNING_STATUS[step], attempt: data.attempt },
          {
            status: VideoGenerationStatus.CLIPS_READY,
            edit: generatedEdit(generation, clips, generation.edit, retained),
          },
        )
        return { generationId: generation.id, skipped: !update.affected }
      }
      // 旧版一键合成使用当前分镜字幕和音频设置，不能把上次剪辑的镜头选择附到新成片上。
      const appliedEdit = edit ?? generatedEdit(generation, clips)
      const composeInput: ClipComposeInput = {
        ...(edit && {
          captions: edit.captions,
          captionPosition: edit.captionPosition,
          finish: edit.finish,
          ...(edit.finish?.narration && { language: generation.outputLanguage }),
        }),
        clips,
        jobKey: jobId,
        title,
        durationSec: generation.durationSec,
        aspectRatio: generation.aspectRatio,
        shots: generation.shots,
        audio: appliedEdit.keepAudio,
        burnCaptions: appliedEdit.captionsEnabled,
      }
      const register = async (clip: FileComposition | ClipComposeResult) => ({
        render: await this.registerRender(generation, data.attempt, title, clip),
        engine: clip.engine,
        durationMs: clip.durationMs,
      })
      const clip = this.composer.composeFile
        ? await this.composer.composeFile(composeInput, register)
        : await register(await this.composer.compose(composeInput))
      const { render } = clip
      const update = await this.generationRepository.update(
        { id: generation.id, status: STEP_RUNNING_STATUS[step], attempt: data.attempt },
        {
          status: VideoGenerationStatus.RENDERED,
          edit: appliedEdit,
          renderId: render.id,
          renderEngine: clip.engine,
          error: null,
          failedStage: null,
        },
      )
      this.logger.log({
        msg: '视频渲染完成',
        generationId: generation.id,
        attempt: data.attempt,
        renderId: render.id,
        engine: clip.engine,
        audio: appliedEdit.keepAudio,
        burnCaptions: appliedEdit.captionsEnabled,
        clips: clips.length,
        durationMs: clip.durationMs,
        applied: Boolean(update.affected),
      })
      return { generationId: generation.id, skipped: false, renderId: render.id }
    } catch (error) {
      await this.state.markFailed(step, generation.id, data.attempt, error)
      throw error
    }
  }

  private async generateClips(
    generation: VideoGenerationEntity,
    approvedNewShotIndices?: number[],
    parallelism?: number,
  ): Promise<ComposeClip[]> {
    const guardIssue = findVideoProductionGuardIssue({
      script: generation.script,
      publishCopy: generation.publishCopy,
      shots: generation.shots,
    })
    if (guardIssue) throw BusinessException.invalidState(guardIssue)
    const sheet = await this.productViews.confirmedSheet(generation)
    const assets = await this.referenceImages.loadForRender(generation)
    requireProductionReview(generation, assets)
    return this.clipJobs.generate(
      generation,
      { ...(sheet && { sheet }), ...assets },
      approvedNewShotIndices,
      ...(parallelism === undefined ? [] : [parallelism]),
    )
  }

  /** 同一生成任务内相同内容的成片只登记一次：已存在时复用，并发插入撞上唯一约束时读取已存在的行；不同任务互不复用 */
  private async registerRender(
    generation: VideoGenerationEntity,
    attempt: number,
    title: string,
    clip: FileComposition | ClipComposeResult,
  ): Promise<VideoRenderEntity> {
    const digest = 'filePath' in clip ? await sha256File(clip.filePath) : sha256(clip.video)
    const sameContent = {
      source: VideoRenderSource.GENERATED,
      generationId: generation.id,
      sha256: digest,
    }
    const existing = await this.renderRepository.findOne({ where: sameContent })
    if (existing) return existing

    const storageKey = `video-studio/renders/${generation.id}/attempt-${attempt}.mp4`
    if ('filePath' in clip)
      await this.storage.putFile({
        key: storageKey,
        filePath: clip.filePath,
        contentType: clip.contentType,
      })
    else
      await this.storage.put({ key: storageKey, body: clip.video, contentType: clip.contentType })
    const render = this.renderRepository.create({
      source: VideoRenderSource.GENERATED,
      generationId: generation.id,
      title,
      topic: generation.inputText
        ? generation.inputText.replace(/\s+/g, ' ').trim().slice(0, TOPIC_MAX_LENGTH)
        : IMAGE_TOPIC,
      storageKey,
      contentType: clip.contentType,
      bytes: 'filePath' in clip ? (await stat(clip.filePath)).size : clip.video.length,
      sha256: digest,
      width: clip.width,
      height: clip.height,
      renderEngine: clip.engine,
    })
    try {
      return await this.renderRepository.save(render)
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      const raced = await this.renderRepository.findOne({ where: sameContent })
      if (!raced) throw error
      return raced
    }
  }
}
