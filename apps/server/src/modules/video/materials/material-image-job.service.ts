/**
 * @file 素材图生成执行服务
 * @description 执行 video-material-images 队列任务：只处理生成次数仍与需求一致、仍在排队或生成中的任务；目标镜头去掉已不存在或已标注需实拍的（全部不可用时直接失败，不生图），附上已确认的三视图设定图与用户产品照片保持外观一致，调用 Agent 生成一张图，按需求与生成次数确定的 id 作为 AI 生成的参考图加入任务，再在任务空闲且脚本轮次未变时绑定到目标镜头（带 attempt 条件更新；首帧起拍时第 1 段的镜头不绑定，整段生成时即全部不绑定，参考图仍保留供手动引用；未能绑定的镜头写入说明）；完成时记录指向参考图文件的 v1 版本并标记为已采用，供之后继续优化。失败时把需求标记失败，可重试的错误再抛给队列。
 */
import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { InjectRepository } from '@nestjs/typeorm'
import { In, Repository } from 'typeorm'
import { VideoDraftSource, VideoMaterialNeedStatus, VideoResourceKind } from '@knowframe/shared'
import type { Env } from '@configs/env.config'
import { AGENT_PORT, type AgentPort } from '@integrations/agent/agent.port'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import { firstFrameLockedShots } from '../clips/shot-resources'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import { VideoMaterialNeedEntity } from '../entities/video-material-need.entity'
import { VideoMaterialVersionEntity } from '../entities/video-material-version.entity'
import { VideoProductViewEntity } from '../entities/video-product-view.entity'
import {
  ReferenceImageService,
  type StoredReferenceFile,
} from '../references/reference-image.service'
import { draftRevisionBump } from '../studio/video-draft'
import { VideoDraftHistoryService } from '../studio/video-draft-history.service'
import { runningStepOf, toErrorMessage } from '../studio/video-studio.jobs'
import {
  bindMaterialToShots,
  eligibleShotIndexes,
  type MaterialImageJobData,
  MaterialJobError,
  materialImageId,
  materialResourceName,
  materialVersionId,
} from './material-need.jobs'
import { loadMaterialReferences } from './material-references'

export interface MaterialImageJobResult {
  needId: string
  skipped: boolean
  imageId: string | null
}

const IN_FLIGHT = In([VideoMaterialNeedStatus.QUEUED, VideoMaterialNeedStatus.GENERATING])

@Injectable()
export class MaterialImageJobService {
  private readonly logger = new Logger(MaterialImageJobService.name)
  private readonly timeoutMs: number

  constructor(
    @InjectRepository(VideoGenerationEntity)
    private readonly generationRepository: Repository<VideoGenerationEntity>,
    @InjectRepository(VideoMaterialNeedEntity)
    private readonly needRepository: Repository<VideoMaterialNeedEntity>,
    @InjectRepository(VideoProductViewEntity)
    private readonly viewRepository: Repository<VideoProductViewEntity>,
    @InjectRepository(VideoMaterialVersionEntity)
    private readonly versionRepository: Repository<VideoMaterialVersionEntity>,
    @Inject(AGENT_PORT) private readonly agent: AgentPort,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    private readonly referenceImages: ReferenceImageService,
    config: ConfigService<Env, true>,
    private readonly history: VideoDraftHistoryService,
  ) {
    this.timeoutMs = config.get('MATERIAL_IMAGE_TIMEOUT_MS', { infer: true })
  }

  async run(data: MaterialImageJobData, jobId: string): Promise<MaterialImageJobResult> {
    const { generationId, needId, attempt } = data
    const skipped: MaterialImageJobResult = { needId, skipped: true, imageId: null }
    const need = await this.needRepository.findOne({
      where: { id: needId, generationId, attempt, status: IN_FLIGHT },
    })
    const generation = need
      ? await this.generationRepository.findOne({ where: { id: generationId } })
      : null
    if (!need || !generation) {
      this.logger.warn({ msg: '跳过过期的素材图生成任务', generationId, needId, attempt })
      return skipped
    }
    await this.needRepository.update(
      { id: needId, attempt, status: VideoMaterialNeedStatus.QUEUED },
      { status: VideoMaterialNeedStatus.GENERATING },
    )

    try {
      if (!eligibleShotIndexes(generation.shots, need.shotIndexes).length)
        throw new MaterialJobError('目标镜头已不存在或已标注为需实拍素材，不能使用 AI 图')
      const result = await this.agent.generateMaterialImage({
        idempotencyKey: jobId,
        prompt: need.prompt,
        aspectRatio: generation.aspectRatio,
        references: await loadMaterialReferences(
          generation,
          this.viewRepository,
          this.storage,
          this.logger,
        ),
        timeoutMs: this.timeoutMs,
      })
      const imageId = materialImageId(needId, attempt)
      const added = await this.referenceImages.addGenerated(generationId, {
        id: imageId,
        name: await this.pickName(generation, need),
        bytes: result.image.bytes,
      })
      const note = await this.bind(generationId, need.shotIndexes, imageId, added.name)
      await this.recordFirstVersion(need, added, result.engine)
      await this.needRepository.update(
        { id: needId, attempt, status: IN_FLIGHT },
        {
          status: VideoMaterialNeedStatus.COMPLETED,
          imageId,
          engine: result.engine,
          error: null,
          note,
          adoptedVersion: 1,
          versionSeq: 1,
        },
      )
      this.logger.log({
        msg: '素材图生成完成',
        generationId,
        needId,
        imageId,
        engine: result.engine,
        durationMs: result.durationMs,
      })
      return { needId, skipped: false, imageId }
    } catch (error) {
      this.logger.error({
        msg: '素材图生成失败',
        generationId,
        needId,
        attempt,
        reason: toErrorMessage(error),
      })
      await this.markFailed(needId, attempt, toErrorMessage(error))
      if (error instanceof MaterialJobError) return skipped
      throw error
    }
  }

  /**
   * v1 指向参考图首次写入的文件。之前一次生成在记录 v1 后失败、重新生成得到新参考图时，
   * 用本次的文件覆盖 v1，保证 v1 与参考图一致。
   */
  private async recordFirstVersion(
    need: VideoMaterialNeedEntity,
    file: StoredReferenceFile,
    engine: string,
  ): Promise<void> {
    const id = materialVersionId(need.id, 1)
    const fields = {
      status: VideoMaterialNeedStatus.COMPLETED,
      storageKey: file.storageKey,
      contentType: file.contentType,
      sha256: file.sha256,
      engine,
      error: null,
    }
    const existing = await this.versionRepository.findOne({ where: { id, needId: need.id } })
    if (existing) {
      await this.versionRepository.update({ id, needId: need.id }, fields)
      return
    }
    await this.versionRepository.insert({
      id,
      generationId: need.generationId,
      needId: need.id,
      version: 1,
      baseVersion: null,
      instruction: null,
      ...fields,
    })
  }

  /** 资源名称不能与已有参考图、分镜资源重名，也不能出现在非目标镜头正文中 */
  private async pickName(
    generation: VideoGenerationEntity,
    need: VideoMaterialNeedEntity,
  ): Promise<string> {
    const set = await this.referenceImages.getSet(generation.id)
    const targets = new Set(need.shotIndexes)
    const taken = new Set([
      ...set.references.flatMap(item => (item.name ? [item.name] : [])),
      ...generation.shots.flatMap(shot => (shot.resources ?? []).map(item => item.name)),
    ])
    const otherVisuals = generation.shots
      .filter((_, index) => !targets.has(index))
      .map(shot => shot.visual)
    return materialResourceName(need.name, taken, otherVisuals)
  }

  /** 绑定到目标镜头，返回未能绑定时的说明 */
  private async bind(
    generationId: string,
    indexes: number[],
    imageId: string,
    name: string,
  ): Promise<string | null> {
    const generation = await this.generationRepository.findOne({ where: { id: generationId } })
    if (!generation) return '生成任务已不存在'
    if (runningStepOf(generation.status))
      return '生成期间任务正在执行，未自动绑定到分镜，请在分镜中手动引用该参考图'
    // 首帧起拍的第 1 段只用首帧图，绑定的参考图不会发送；仍保留生成的参考图供手动引用。
    const locked = new Set(
      firstFrameLockedShots(generation.shots, generation.clipSplitMode, generation.clipGuideMode),
    )
    const lockedNotes = indexes
      .filter(index => locked.has(index))
      .map(index => `镜头 ${index + 1}属于首帧起拍的第 1 段，不使用参考图`)
    const binding = bindMaterialToShots(
      generation.shots,
      indexes.filter(index => !locked.has(index)),
      { kind: VideoResourceKind.SCENE, name, imageId },
    )
    const skipped = [...lockedNotes, ...binding.skipped]
    const changed = binding.shots.some((shot, index) => shot !== generation.shots[index])
    if (changed) {
      const result = await this.generationRepository.update(
        { id: generationId, attempt: generation.attempt, status: generation.status },
        { shots: binding.shots, ...draftRevisionBump(generation, { shots: binding.shots }) },
      )
      if (!result.affected)
        return '生成期间脚本已更新，未自动绑定到分镜，请在分镜中手动引用该参考图'
      await this.history.record(generationId, VideoDraftSource.MATERIAL)
    }
    return skipped.length ? `未绑定：${skipped.join('；')}` : null
  }

  private async markFailed(needId: string, attempt: number, error: string): Promise<void> {
    try {
      await this.needRepository.update(
        { id: needId, attempt, status: IN_FLIGHT },
        { status: VideoMaterialNeedStatus.FAILED, error },
      )
    } catch (bookkeeping) {
      this.logger.error({
        msg: '记录素材图生成失败状态时出错',
        needId,
        reason: toErrorMessage(bookkeeping),
      })
    }
  }
}
