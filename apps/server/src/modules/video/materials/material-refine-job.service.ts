/**
 * @file 素材图继续优化执行服务
 * @description 执行 video-material-images 队列中的继续优化任务：只处理仍在排队或生成中的版本，需求必须仍已完成；以提交时采用的基础版本图片为底，附上原提示词、修改说明与已确认的三视图设定图、用户产品照片，调用 Agent 生成新图，存为该版本自己的文件（不新增参考图、不改分镜绑定），完成后不自动采用，由用户选择。失败时把版本标记失败，可重试的错误再抛给队列。
 */
import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { InjectRepository } from '@nestjs/typeorm'
import { In, Repository } from 'typeorm'
import { VideoMaterialNeedStatus } from '@knowframe/shared'
import type { Env } from '@configs/env.config'
import { AGENT_PORT, type AgentPort } from '@integrations/agent/agent.port'
import type { ImageAsset } from '@integrations/integration.types'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import { sha256 } from '@utils/hash.util'
import { sniffImage } from '@utils/image.util'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import { VideoMaterialNeedEntity } from '../entities/video-material-need.entity'
import { VideoMaterialVersionEntity } from '../entities/video-material-version.entity'
import { VideoProductViewEntity } from '../entities/video-product-view.entity'
import { toErrorMessage } from '../studio/video-studio.jobs'
import {
  MaterialJobError,
  type MaterialRefineJobData,
  materialVersionStorageKey,
} from './material-need.jobs'
import { loadMaterialReferences, tryReadMaterialImage } from './material-references'

export interface MaterialRefineJobResult {
  needId: string
  version: number
  skipped: boolean
}

const IN_FLIGHT = In([VideoMaterialNeedStatus.QUEUED, VideoMaterialNeedStatus.GENERATING])

@Injectable()
export class MaterialRefineJobService {
  private readonly logger = new Logger(MaterialRefineJobService.name)
  private readonly timeoutMs: number

  constructor(
    @InjectRepository(VideoGenerationEntity)
    private readonly generationRepository: Repository<VideoGenerationEntity>,
    @InjectRepository(VideoMaterialNeedEntity)
    private readonly needRepository: Repository<VideoMaterialNeedEntity>,
    @InjectRepository(VideoMaterialVersionEntity)
    private readonly versionRepository: Repository<VideoMaterialVersionEntity>,
    @InjectRepository(VideoProductViewEntity)
    private readonly viewRepository: Repository<VideoProductViewEntity>,
    @Inject(AGENT_PORT) private readonly agent: AgentPort,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    config: ConfigService<Env, true>,
  ) {
    this.timeoutMs = config.get('MATERIAL_IMAGE_TIMEOUT_MS', { infer: true })
  }

  async run(data: MaterialRefineJobData, jobId: string): Promise<MaterialRefineJobResult> {
    const { generationId, needId, version } = data
    const skipped: MaterialRefineJobResult = { needId, version, skipped: true }
    const row = await this.versionRepository.findOne({
      where: { needId, generationId, version, status: IN_FLIGHT },
    })
    const need = row
      ? await this.needRepository.findOne({ where: { id: needId, generationId } })
      : null
    const generation = need
      ? await this.generationRepository.findOne({ where: { id: generationId } })
      : null
    if (!row || !need || !generation) {
      this.logger.warn({ msg: '跳过过期的素材图优化任务', generationId, needId, version })
      return skipped
    }
    await this.versionRepository.update(
      { id: row.id, status: VideoMaterialNeedStatus.QUEUED },
      { status: VideoMaterialNeedStatus.GENERATING },
    )

    try {
      if (need.status !== VideoMaterialNeedStatus.COMPLETED)
        throw new MaterialJobError('素材已不是完成状态，不能继续优化')
      const baseImage = await this.loadBase(need, row)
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
        refine: { baseImage, instruction: row.instruction ?? '' },
        timeoutMs: this.timeoutMs,
      })
      const sniffed = sniffImage(result.image.bytes)
      if (!sniffed) throw new MaterialJobError('Agent 返回的文件不是 PNG、JPEG 或 WebP 图片')
      const storageKey = materialVersionStorageKey(generationId, needId, version, sniffed.extension)
      await this.storage.put({
        key: storageKey,
        body: result.image.bytes,
        contentType: sniffed.contentType,
      })
      await this.versionRepository.update(
        { id: row.id, status: IN_FLIGHT },
        {
          status: VideoMaterialNeedStatus.COMPLETED,
          storageKey,
          contentType: sniffed.contentType,
          sha256: sha256(result.image.bytes),
          engine: result.engine,
          error: null,
        },
      )
      this.logger.log({
        msg: '素材图新版本生成完成',
        generationId,
        needId,
        version,
        engine: result.engine,
        durationMs: result.durationMs,
      })
      return { needId, version, skipped: false }
    } catch (error) {
      this.logger.error({
        msg: '素材图新版本生成失败',
        generationId,
        needId,
        version,
        reason: toErrorMessage(error),
      })
      await this.markFailed(row.id, toErrorMessage(error))
      if (error instanceof MaterialJobError) return skipped
      throw error
    }
  }

  /** 基础版本是提交时采用的版本，之后用户改采用其他版本也不影响这次优化 */
  private async loadBase(
    need: VideoMaterialNeedEntity,
    row: VideoMaterialVersionEntity,
  ): Promise<ImageAsset> {
    const base = row.baseVersion
      ? await this.versionRepository.findOne({
          where: { needId: need.id, version: row.baseVersion },
        })
      : null
    const image = base?.storageKey
      ? await tryReadMaterialImage(this.storage, base.storageKey, this.logger)
      : undefined
    if (!image) throw new MaterialJobError('作为基础的版本图片已不存在，请重新选择版本后再优化')
    return image
  }

  private async markFailed(id: string, error: string): Promise<void> {
    try {
      await this.versionRepository.update(
        { id, status: IN_FLIGHT },
        { status: VideoMaterialNeedStatus.FAILED, error },
      )
    } catch (bookkeeping) {
      this.logger.error({
        msg: '记录素材图新版本失败状态时出错',
        versionId: id,
        reason: toErrorMessage(bookkeeping),
      })
    }
  }
}
