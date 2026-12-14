/**
 * @file 素材图版本服务
 * @description 已完成素材的“继续优化”与版本管理：提交优化（需求已完成、参考图仍在、没有版本在排队或生成中、未超过版本上限；先条件推进只增不减的版本序号再写入排队中的版本，提交后投递 video-material-images 队列）、采用某个已完成版本（任务执行中不可采用；条件更新需求的采用版本号后，把该版本的文件写到需求绑定的参考图上，参考图 id 不变，分镜绑定保持不变，内容哈希变化使已有审核与镜头请求失效；重复采用同一版本只补齐参考图）、删除未采用且不在生成中的版本（只删记录，文件保留供已提交镜头的请求快照恢复时读取）与读取版本图片。没有 v1 的历史完成项在首次优化时按参考图当前文件补建 v1。
 */
import { InjectQueue } from '@nestjs/bullmq'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { Queue } from 'bullmq'
import { IsNull, Repository } from 'typeorm'
import {
  type RefineVideoMaterialNeedRequest,
  VIDEO_MAX_MATERIAL_VERSIONS,
  VideoMaterialNeedStatus,
  type VideoMaterialNeedSet,
} from '@knowframe/shared'
import { workspaceJob } from '@common/workspace/workspace-job'
import { DEFAULT_JOB_OPTIONS } from '@configs/queue.config'
import { JobName, QueueName } from '@enums/queue.enum'
import { BusinessException } from '@exceptions/business.exception'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import { VideoMaterialNeedEntity } from '../entities/video-material-need.entity'
import { VideoMaterialVersionEntity } from '../entities/video-material-version.entity'
import { VideoReferenceImageEntity } from '../entities/video-reference-image.entity'
import type { StoredMedia } from '../studio/media.util'
import { VideoStudioActivityService } from '../studio/video-studio-activity.service'
import { toErrorMessage } from '../studio/video-studio.jobs'
import {
  type MaterialRefineJobData,
  materialRefineJobId,
  materialVersionId,
} from './material-need.jobs'
import { MaterialNeedService } from './material-need.service'

const CONFLICT_MESSAGE = '素材版本已被其他请求修改，请刷新后重试'
const IN_FLIGHT: readonly VideoMaterialNeedStatus[] = [
  VideoMaterialNeedStatus.QUEUED,
  VideoMaterialNeedStatus.GENERATING,
]

interface CompletedNeed {
  need: VideoMaterialNeedEntity
  image: VideoReferenceImageEntity
}

@Injectable()
export class MaterialVersionService {
  private readonly logger = new Logger(MaterialVersionService.name)

  constructor(
    @InjectRepository(VideoGenerationEntity)
    private readonly generationRepository: Repository<VideoGenerationEntity>,
    @InjectRepository(VideoMaterialNeedEntity)
    private readonly needRepository: Repository<VideoMaterialNeedEntity>,
    @InjectRepository(VideoMaterialVersionEntity)
    private readonly versionRepository: Repository<VideoMaterialVersionEntity>,
    @InjectRepository(VideoReferenceImageEntity)
    private readonly imageRepository: Repository<VideoReferenceImageEntity>,
    @InjectQueue(QueueName.VIDEO_MATERIAL_IMAGES)
    private readonly imageQueue: Queue<MaterialRefineJobData>,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    private readonly activity: VideoStudioActivityService,
    private readonly needs: MaterialNeedService,
  ) {}

  /** 在当前采用的版本上按修改说明生成新版本；完成后不自动采用 */
  async refine(
    id: string,
    needId: string,
    input: RefineVideoMaterialNeedRequest,
  ): Promise<VideoMaterialNeedSet> {
    await this.findGeneration(id)
    const { need } = await this.findCompleted(id, needId)
    const versions = await this.listVersions(needId)
    if (versions.some(row => IN_FLIGHT.includes(row.status)))
      throw BusinessException.invalidState('上一个版本还在生成，请等待完成后再继续优化')
    if (versions.length >= VIDEO_MAX_MATERIAL_VERSIONS)
      throw BusinessException.invalidState(
        `每项素材最多保留 ${VIDEO_MAX_MATERIAL_VERSIONS} 个版本，请先删除不需要的版本`,
      )
    const base = versions.find(row => row.version === need.adoptedVersion)
    if (base?.status !== VideoMaterialNeedStatus.COMPLETED || !base.storageKey)
      throw BusinessException.invalidState('当前采用的版本不可用，请刷新后重试')

    const version = need.versionSeq + 1
    const claimed = await this.needRepository.update(
      {
        id: needId,
        generationId: id,
        status: VideoMaterialNeedStatus.COMPLETED,
        versionSeq: need.versionSeq,
      },
      { versionSeq: version },
    )
    if (!claimed.affected) throw BusinessException.invalidState(CONFLICT_MESSAGE)
    const versionId = materialVersionId(needId, version)
    await this.versionRepository.insert({
      id: versionId,
      generationId: id,
      needId,
      version,
      baseVersion: base.version,
      instruction: input.instruction,
      status: VideoMaterialNeedStatus.QUEUED,
      storageKey: null,
      contentType: null,
      sha256: null,
      engine: null,
      error: null,
    })
    const jobId = materialRefineJobId(needId, version)
    try {
      // 本机生图耗时长，失败后由用户决定是否重新提交，不自动重试
      await this.imageQueue.add(
        JobName.MATERIAL_IMAGE_REFINE,
        workspaceJob({ generationId: id, needId, version }),
        { ...DEFAULT_JOB_OPTIONS, attempts: 1, jobId },
      )
    } catch (error) {
      await this.versionRepository.update(
        { id: versionId, status: VideoMaterialNeedStatus.QUEUED },
        {
          status: VideoMaterialNeedStatus.FAILED,
          error: toErrorMessage(error, '下发任务失败：'),
        },
      )
      throw error
    }
    this.logger.log({ msg: '已提交素材图继续优化', generationId: id, needId, version, jobId })
    return this.needs.getSet(id)
  }

  /** 采用一个已完成的版本：参考图 id 与分镜绑定不变，只替换参考图内容 */
  async adopt(id: string, needId: string, versionId: string): Promise<VideoMaterialNeedSet> {
    await this.activity.assertIdle(await this.findGeneration(id))
    const { need, image } = await this.findCompleted(id, needId)
    const row = await this.findVersion(id, needId, versionId)
    if (
      row.status !== VideoMaterialNeedStatus.COMPLETED ||
      !row.storageKey ||
      !row.contentType ||
      !row.sha256
    )
      throw BusinessException.invalidState('只能采用已生成完成的版本')

    if (need.adoptedVersion !== row.version) {
      const result = await this.needRepository.update(
        {
          id: needId,
          generationId: id,
          status: VideoMaterialNeedStatus.COMPLETED,
          adoptedVersion: need.adoptedVersion === null ? IsNull() : need.adoptedVersion,
        },
        { adoptedVersion: row.version },
      )
      if (!result.affected) throw BusinessException.invalidState(CONFLICT_MESSAGE)
    }
    // 采用记录先提交；参考图写入失败时再次采用同一版本会补齐
    if (image.storageKey !== row.storageKey || image.sha256 !== row.sha256) {
      await this.imageRepository.update(
        { id: image.id, generationId: id },
        {
          storageKey: row.storageKey,
          contentType: row.contentType,
          sha256: row.sha256,
          // 内容已不是存入素材库时的那张图
          assetId: null,
        },
      )
    }
    this.logger.log({
      msg: '已采用素材图版本',
      generationId: id,
      needId,
      imageId: image.id,
      version: row.version,
    })
    return this.needs.getSet(id)
  }

  /** 删除未采用、不在生成中的版本；文件保留，已提交镜头的请求快照可能仍引用它 */
  async removeVersion(
    id: string,
    needId: string,
    versionId: string,
  ): Promise<VideoMaterialNeedSet> {
    await this.findGeneration(id)
    const need = await this.findNeed(id, needId)
    const row = await this.findVersion(id, needId, versionId)
    if (row.version === need.adoptedVersion)
      throw BusinessException.invalidState('当前采用的版本不能删除，请先采用其他版本')
    if (IN_FLIGHT.includes(row.status))
      throw BusinessException.invalidState('该版本正在生成，请等待完成后再删除')
    const result = await this.versionRepository.delete({
      id: versionId,
      needId,
      status: row.status,
    })
    if (!result.affected) throw BusinessException.invalidState(CONFLICT_MESSAGE)
    this.logger.log({ msg: '已删除素材图版本', generationId: id, needId, version: row.version })
    return this.needs.getSet(id)
  }

  async getVersionImage(id: string, needId: string, versionId: string): Promise<StoredMedia> {
    const row = await this.findVersion(id, needId, versionId)
    const stat = row.storageKey ? await this.storage.stat(row.storageKey) : null
    if (!row.storageKey || !row.contentType || !stat)
      throw BusinessException.notFound('素材图版本', versionId)
    return { key: row.storageKey, contentType: row.contentType, size: stat.size }
  }

  private async findCompleted(id: string, needId: string): Promise<CompletedNeed> {
    const need = await this.findNeed(id, needId)
    if (need.status !== VideoMaterialNeedStatus.COMPLETED || !need.imageId)
      throw BusinessException.invalidState('只能对已生成完成的素材继续优化或切换版本')
    const image = await this.imageRepository.findOne({
      where: { id: need.imageId, generationId: id },
    })
    if (!image) throw BusinessException.invalidState('该素材的参考图已删除，不能继续优化或切换版本')
    await this.ensureFirstVersion(need, image)
    return { need, image }
  }

  /** 迁移前完成、或参考图写入后才有版本记录的项：按参考图当前文件补建 v1 并标记为已采用 */
  private async ensureFirstVersion(
    need: VideoMaterialNeedEntity,
    image: VideoReferenceImageEntity,
  ): Promise<void> {
    if (need.adoptedVersion !== null && need.adoptedVersion !== undefined) return
    if ((await this.versionRepository.count({ where: { needId: need.id } })) === 0) {
      await this.versionRepository.insert({
        id: materialVersionId(need.id, 1),
        generationId: need.generationId,
        needId: need.id,
        version: 1,
        baseVersion: null,
        instruction: null,
        status: VideoMaterialNeedStatus.COMPLETED,
        storageKey: image.storageKey,
        contentType: image.contentType,
        sha256: image.sha256,
        engine: need.engine,
        error: null,
      })
    }
    const versionSeq = Math.max(need.versionSeq, 1)
    const result = await this.needRepository.update(
      { id: need.id, adoptedVersion: IsNull(), versionSeq: need.versionSeq },
      { adoptedVersion: 1, versionSeq },
    )
    if (!result.affected) throw BusinessException.invalidState(CONFLICT_MESSAGE)
    Object.assign(need, { adoptedVersion: 1, versionSeq })
  }

  private listVersions(needId: string): Promise<VideoMaterialVersionEntity[]> {
    return this.versionRepository.find({ where: { needId }, order: { version: 'ASC' } })
  }

  private async findVersion(
    id: string,
    needId: string,
    versionId: string,
  ): Promise<VideoMaterialVersionEntity> {
    const row = await this.versionRepository.findOne({
      where: { id: versionId, needId, generationId: id },
    })
    if (!row) throw BusinessException.notFound('素材图版本', versionId)
    return row
  }

  private async findNeed(id: string, needId: string): Promise<VideoMaterialNeedEntity> {
    const need = await this.needRepository.findOne({ where: { id: needId, generationId: id } })
    if (!need) throw BusinessException.notFound('素材需求', needId)
    return need
  }

  private async findGeneration(id: string): Promise<VideoGenerationEntity> {
    const generation = await this.generationRepository.findOne({ where: { id } })
    if (!generation) throw BusinessException.notFound('生成任务', id)
    return generation
  }
}
