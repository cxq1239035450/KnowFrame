/**
 * @file 产品三视图设定图服务
 * @description 生成任务下产品三视图设定图（一张图内画出正面、侧面、背面）的查询、生成 / 重新生成（可附修改意见）、人工上传替换、切换历史版本、人工确认或标记无需三视图、把某个版本手动存入素材库（生成的版本标注为 AI 生成），以及供渲染读取已确认的设定图。每次改动都带三视图版本号做条件更新并把版本号加 1，防止并发覆盖；生成先登记待生成的设定图、提交版本号，再按确定性 jobId 投递 video-product-views 队列；脚本、镜头、合成或设定图生成执行中不允许上传、切换或再次生成。确认后选用的设定图变化会自动退回未确认；旧版按视角分开的三张图只保留在库中，不再查询或用于渲染。
 */
import { randomUUID } from 'crypto'
import { InjectQueue } from '@nestjs/bullmq'
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import type { Queue } from 'bullmq'
import { Repository } from 'typeorm'
import {
  ASSET_MAX_NAME,
  AssetAuthenticity,
  AssetSource,
  ErrorCode,
  type GenerateProductViewsRequest,
  type ConfirmProductViewsRequest,
  PRODUCT_VIEW_HISTORY_LIMIT,
  type ProductViewSet,
  ProductViewSource,
  ProductViewStatus,
  type SaveAssetResult,
  type SaveToAssetLibraryRequest,
  VIDEO_MAX_IMAGE_BYTES,
  VideoContentDirection,
  VideoTradePresetId,
} from '@knowframe/shared'
import { workspaceJob } from '@common/workspace/workspace-job'
import { DEFAULT_JOB_OPTIONS } from '@configs/queue.config'
import { JobName, QueueName } from '@enums/queue.enum'
import { BusinessException } from '@exceptions/business.exception'
import { AssetLibraryService } from '@modules/asset/asset-library.service'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import { sha256 } from '@utils/hash.util'
import { sniffImage } from '@utils/image.util'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import { VideoProductViewEntity } from '../entities/video-product-view.entity'
import { type ClipImageRef, imageRefOf } from '../clips/clip-plan'
import { VideoStudioActivityService } from '../studio/video-studio-activity.service'
import type { StoredMedia } from '../studio/media.util'
import { LIVE_JOB_STATES, toErrorMessage } from '../studio/video-studio.jobs'
import {
  isProductViewsConfirmed,
  PRODUCT_SHEET_VIEW,
  type ProductViewIds,
  type ProductViewJobData,
  productViewJobId,
  productViewStorageKey,
} from './product-view.jobs'
import { toProductViewSet } from './product-view.mapper'

/** multer 解析出的上传文件中本服务用到的部分 */
export interface UploadedViewImage {
  buffer: Buffer
  size: number
}

const validationFailed = (message: string): BusinessException =>
  new BusinessException(ErrorCode.VALIDATION_FAILED, message, HttpStatus.BAD_REQUEST)

const CONFLICT_MESSAGE = '三视图设定图已被其他请求修改，请刷新后重试'

/** 只保留设定图的选用，丢弃旧版按视角记录的键 */
function sheetIdsOf(generation: VideoGenerationEntity): ProductViewIds {
  const sheet = generation.productViewIds?.sheet
  return sheet ? { sheet } : {}
}

@Injectable()
export class ProductViewService {
  private readonly logger = new Logger(ProductViewService.name)

  constructor(
    @InjectRepository(VideoGenerationEntity)
    private readonly generationRepository: Repository<VideoGenerationEntity>,
    @InjectRepository(VideoProductViewEntity)
    private readonly viewRepository: Repository<VideoProductViewEntity>,
    @InjectQueue(QueueName.VIDEO_PRODUCT_VIEWS)
    private readonly queue: Queue<ProductViewJobData>,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    private readonly activity: VideoStudioActivityService,
    private readonly assets: AssetLibraryService,
  ) {}

  async getSet(id: string): Promise<ProductViewSet> {
    const generation = await this.findOrFail(id)
    const history = await this.viewRepository.find({
      where: { generationId: id, view: PRODUCT_SHEET_VIEW },
      order: { createdAt: 'DESC', id: 'DESC' },
      take: PRODUCT_VIEW_HISTORY_LIMIT,
    })
    const currentId = sheetIdsOf(generation).sheet
    const current =
      currentId && !history.some(item => item.id === currentId)
        ? await this.viewRepository.findOne({
            where: { generationId: id, id: currentId, view: PRODUCT_SHEET_VIEW },
          })
        : null
    const items = current ? [...history, current] : history
    return toProductViewSet(generation, items, await this.isRunning(generation))
  }

  /** 生成或重新生成设定图，执行中返回 409；有修改意见时 Agent 在当前选用的设定图基础上调整 */
  async generate(id: string, input: GenerateProductViewsRequest): Promise<ProductViewSet> {
    const generation = await this.findOrFail(id)
    await this.assertIdle(generation)
    await this.submit(generation, input.note || null)
    return this.getSet(id)
  }

  /**
   * 脚本完成后自动生成第一版设定图：已经生成、上传或跳过（版本号不为 0）时不再生成，
   * 企业实力方向且未上传产品原图时按需由用户选择跳过或手动生成，避免无产品任务空耗等待。
   */
  async startInitialQuietly(generationId: string): Promise<void> {
    try {
      const generation = await this.generationRepository.findOne({ where: { id: generationId } })
      if (!generation || generation.productViewRound !== 0 || generation.productViewIds?.skipped)
        return
      if (
        !generation.imageKey &&
        generation.tradeOptions?.contentDirection === VideoContentDirection.COMPANY &&
        generation.tradeOptions.presetId !== VideoTradePresetId.PRODUCT_WITH_PROOF
      ) {
        return
      }
      await this.submit(generation, null)
    } catch (error) {
      this.logger.warn({
        msg: '自动生成三视图设定图失败，可在页面手动生成',
        generationId,
        reason: toErrorMessage(error),
      })
    }
  }

  /** 人工上传图片替换设定图，立即选用 */
  async upload(id: string, image?: UploadedViewImage): Promise<ProductViewSet> {
    if (!image || image.size === 0) throw validationFailed('请上传图片')
    if (image.size > VIDEO_MAX_IMAGE_BYTES || image.buffer.length > VIDEO_MAX_IMAGE_BYTES) {
      throw validationFailed(`图片不能超过 ${VIDEO_MAX_IMAGE_BYTES / 1024 / 1024} MB`)
    }
    const sniffed = sniffImage(image.buffer)
    if (!sniffed) throw validationFailed('图片只支持 PNG、JPEG、WebP')
    const generation = await this.findOrFail(id)
    await this.assertIdle(generation)

    const itemId = randomUUID()
    const storageKey = productViewStorageKey(id, itemId, sniffed.extension)
    await this.storage.put({
      key: storageKey,
      body: image.buffer,
      contentType: sniffed.contentType,
    })
    await this.viewRepository.insert({
      id: itemId,
      generationId: id,
      view: PRODUCT_SHEET_VIEW,
      source: ProductViewSource.UPLOADED,
      round: null,
      status: ProductViewStatus.SUCCEEDED,
      storageKey,
      contentType: sniffed.contentType,
      sha256: sha256(image.buffer),
      note: null,
      engine: null,
      error: null,
    })
    await this.bump(generation, { sheet: itemId })
    this.logger.log({ msg: '已上传三视图设定图', generationId: id, itemId })
    return this.getSet(id)
  }

  /** 切换为一张已生成成功的历史版本 */
  async select(id: string, viewId: string): Promise<ProductViewSet> {
    const generation = await this.findOrFail(id)
    await this.assertIdle(generation)
    const item = await this.viewRepository.findOne({
      where: { id: viewId, generationId: id, view: PRODUCT_SHEET_VIEW },
    })
    if (!item) throw BusinessException.notFound('三视图设定图', viewId)
    if (item.status !== ProductViewStatus.SUCCEEDED || !item.storageKey) {
      throw BusinessException.invalidState('只能选用已生成成功的设定图')
    }
    if (
      sheetIdsOf(generation).sheet !== viewId ||
      Boolean(generation.productViewIds?.skipped)
    ) {
      await this.bump(generation, { sheet: viewId })
    }
    return this.getSet(id)
  }

  /** 确认当前选用的设定图，或确认本任务无需三视图；执行中不可确认 */
  async confirm(id: string, input: ConfirmProductViewsRequest = {}): Promise<ProductViewSet> {
    const generation = await this.findOrFail(id)
    await this.assertIdle(generation)
    const ids = sheetIdsOf(generation)
    if (input.skipped === true) {
      const skippedIds: ProductViewIds = { ...(ids.sheet && { sheet: ids.sheet }), skipped: true }
      const result = await this.generationRepository.update(
        { id, attempt: generation.attempt, productViewRound: generation.productViewRound },
        {
          productViewIds: skippedIds,
          productViewsConfirmedIds: skippedIds,
          productViewsConfirmedAt: new Date(),
          productViewRound: generation.productViewRound + 1,
        },
      )
      if (!result.affected) throw BusinessException.invalidState(CONFLICT_MESSAGE)
      this.logger.log({ msg: '已确认跳过三视图设定图', generationId: id })
      return this.getSet(id)
    }
    if (input.skipped === false && !ids.sheet && generation.productViewIds?.skipped) {
      const result = await this.generationRepository.update(
        { id, attempt: generation.attempt, productViewRound: generation.productViewRound },
        {
          productViewIds: {},
          productViewsConfirmedIds: null,
          productViewsConfirmedAt: null,
          productViewRound: generation.productViewRound + 1,
        },
      )
      if (!result.affected) throw BusinessException.invalidState(CONFLICT_MESSAGE)
      this.logger.log({ msg: '已取消跳过三视图设定图', generationId: id })
      return this.getSet(id)
    }
    if (!ids.sheet) throw BusinessException.invalidState('请先生成或上传三视图设定图')
    if (input.viewId !== undefined && input.viewId !== ids.sheet)
      throw BusinessException.invalidState('选用的设定图已更换，请刷新后重新核对')
    const unskip = Boolean(generation.productViewIds?.skipped)
    const result = await this.generationRepository.update(
      { id, attempt: generation.attempt, productViewRound: generation.productViewRound },
      {
        ...(unskip && {
          productViewIds: ids,
          productViewRound: generation.productViewRound + 1,
        }),
        productViewsConfirmedIds: ids,
        productViewsConfirmedAt: new Date(),
      },
    )
    if (!result.affected) throw BusinessException.invalidState(CONFLICT_MESSAGE)
    this.logger.log({ msg: '已确认三视图设定图', generationId: id, sheetId: ids.sheet })
    return this.getSet(id)
  }

  /**
   * 把一个已生成成功或上传的设定图版本存入素材库。Agent 生成的版本固定标注为 AI 生成，
   * 人工上传的版本按用户选择标注；相同内容已在库中时返回已有素材。
   */
  async saveToLibrary(
    id: string,
    viewId: string,
    input: SaveToAssetLibraryRequest,
  ): Promise<SaveAssetResult> {
    const generation = await this.findOrFail(id)
    const item = await this.viewRepository.findOne({
      where: { id: viewId, generationId: id, view: PRODUCT_SHEET_VIEW },
    })
    if (!item) throw BusinessException.notFound('三视图设定图', viewId)
    if (item.status !== ProductViewStatus.SUCCEEDED || !item.storageKey)
      throw BusinessException.invalidState('只能存入已生成成功的设定图')
    const bytes = await this.storage.get(item.storageKey)
    if (!bytes) throw BusinessException.notFound('三视图设定图', viewId)
    const generated = item.source === ProductViewSource.GENERATED
    const version = generated && item.round ? `第 ${item.round} 版` : '上传版'
    const suffix = `三视图${version}`
    const title = generation.title
      ?.trim()
      .slice(0, ASSET_MAX_NAME - suffix.length - 1)
      .trim()
    const result = await this.assets.collect({
      bytes,
      source: AssetSource.PRODUCT_VIEW,
      sourceGenerationId: id,
      sourceRef: viewId,
      defaultName: title ? `${title} ${suffix}` : suffix,
      name: input.name,
      description: input.description,
      tags: input.tags,
      authenticity: generated
        ? AssetAuthenticity.AI_GENERATED
        : (input.authenticity ?? AssetAuthenticity.UNKNOWN),
    })
    this.logger.log({
      msg: '已把三视图设定图存入素材库',
      generationId: id,
      viewId,
      assetId: result.asset.id,
      created: result.created,
    })
    return result
  }

  async getImage(id: string, itemId: string): Promise<StoredMedia> {
    const item = await this.viewRepository.findOne({ where: { id: itemId, generationId: id } })
    if (!item?.storageKey || !item.contentType) {
      throw BusinessException.notFound('三视图设定图', itemId)
    }
    const stat = await this.storage.stat(item.storageKey)
    if (!stat) throw BusinessException.notFound('三视图设定图', itemId)
    return { key: item.storageKey, contentType: item.contentType, size: stat.size }
  }

  /** 确认时选用的设定图：已明确跳过三视图时返回 undefined；未确认时抛出错误 */
  async confirmedSheet(generation: VideoGenerationEntity): Promise<ClipImageRef | undefined> {
    if (!isProductViewsConfirmed(generation.productViewIds, generation.productViewsConfirmedIds)) {
      throw BusinessException.invalidState('产品三视图设定图尚未确认')
    }
    if (generation.productViewsConfirmedIds?.skipped) return undefined
    const confirmedId = generation.productViewsConfirmedIds?.sheet
    if (!confirmedId) {
      throw BusinessException.invalidState('产品三视图设定图尚未确认')
    }
    const item = await this.viewRepository.findOne({
      where: { generationId: generation.id, id: confirmedId },
    })
    if (!item?.storageKey)
      throw BusinessException.invalidState('三视图设定图不存在，请重新选择或上传')
    const ref = imageRefOf(item.storageKey, item.sha256)
    if (!ref) throw BusinessException.invalidState('三视图设定图信息不完整，请重新选择或上传')
    return ref
  }

  async isRunning(generation: VideoGenerationEntity): Promise<boolean> {
    if (!generation.productViewRound) return false
    const state = await this.queue.getJobState(
      productViewJobId(generation.id, generation.productViewRound),
    )
    return LIVE_JOB_STATES.has(state)
  }

  private async findOrFail(id: string): Promise<VideoGenerationEntity> {
    const generation = await this.generationRepository.findOne({ where: { id } })
    if (!generation) throw BusinessException.notFound('生成任务', id)
    return generation
  }

  private async assertIdle(generation: VideoGenerationEntity): Promise<void> {
    await this.activity.assertIdle(generation)
    if (await this.isRunning(generation)) {
      throw BusinessException.invalidState('三视图设定图正在生成中，请稍后再试')
    }
  }

  /** 更新选用并把版本号加 1；版本号已变化说明有并发修改 */
  private async bump(generation: VideoGenerationEntity, ids: ProductViewIds): Promise<number> {
    const round = generation.productViewRound + 1
    const result = await this.generationRepository.update(
      {
        id: generation.id,
        attempt: generation.attempt,
        productViewRound: generation.productViewRound,
      },
      { productViewIds: ids, productViewRound: round },
    )
    if (!result.affected) throw BusinessException.invalidState(CONFLICT_MESSAGE)
    return round
  }

  private async submit(generation: VideoGenerationEntity, note: string | null): Promise<void> {
    const generationId = generation.id
    const round = await this.bump(generation, sheetIdsOf(generation))
    await this.viewRepository.insert({
      id: randomUUID(),
      generationId,
      view: PRODUCT_SHEET_VIEW,
      source: ProductViewSource.GENERATED,
      round,
      status: ProductViewStatus.PENDING,
      storageKey: null,
      contentType: null,
      sha256: null,
      note,
      engine: null,
      error: null,
    })
    const jobId = productViewJobId(generationId, round)
    try {
      // 本机生图耗时长，失败后由用户决定是否重新生成，不自动重试
      await this.queue.add(JobName.PRODUCT_VIEWS_GENERATE, workspaceJob({ generationId, round }), {
        ...DEFAULT_JOB_OPTIONS,
        attempts: 1,
        jobId,
      })
    } catch (error) {
      await this.viewRepository.update(
        { generationId, round, status: ProductViewStatus.PENDING },
        { status: ProductViewStatus.FAILED, error: toErrorMessage(error, '下发任务失败：') },
      )
      throw error
    }
    this.logger.log({ msg: '已提交三视图设定图生成', generationId, round, jobId })
  }
}
