/**
 * @file 产品三视图设定图生成执行服务
 * @description 执行 video-product-views 队列任务：只处理版本号仍与任务一致的生成任务，过期任务把本轮未完成的设定图标记失败后跳过；读取用户的产品照片与当前选用的设定图（有修改意见时在其基础上调整），调用 Agent 生成一张设定图，校验后写入存储并登记，成功后自动替换为当前选用（带版本号条件）。失败时把本轮未完成的设定图标记失败，再把错误抛给队列。
 */
import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { InjectRepository } from '@nestjs/typeorm'
import { In, Repository } from 'typeorm'
import { ProductViewStatus } from '@knowframe/shared'
import type { Env } from '@configs/env.config'
import { AGENT_PORT, type AgentPort } from '@integrations/agent/agent.port'
import type { ImageAsset } from '@integrations/integration.types'
import { STORAGE_PORT, type StoragePort } from '@integrations/storage/storage.port'
import { sha256 } from '@utils/hash.util'
import { sniffImage } from '@utils/image.util'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import { VideoProductViewEntity } from '../entities/video-product-view.entity'
import { toErrorMessage } from '../studio/video-studio.jobs'
import {
  PRODUCT_SHEET_VIEW,
  type ProductViewJobData,
  type ProductViewJobResult,
  productDescriptionOf,
  productViewStorageKey,
  readStoredImage,
} from './product-view.jobs'

const UNFINISHED = In([ProductViewStatus.PENDING, ProductViewStatus.RUNNING])

@Injectable()
export class ProductViewJobService {
  private readonly logger = new Logger(ProductViewJobService.name)
  private readonly timeoutMs: number

  constructor(
    @InjectRepository(VideoGenerationEntity)
    private readonly generationRepository: Repository<VideoGenerationEntity>,
    @InjectRepository(VideoProductViewEntity)
    private readonly viewRepository: Repository<VideoProductViewEntity>,
    @Inject(AGENT_PORT) private readonly agent: AgentPort,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    config: ConfigService<Env, true>,
  ) {
    this.timeoutMs = config.get('PRODUCT_VIEW_TIMEOUT_MS', { infer: true })
  }

  async run(data: ProductViewJobData, jobId: string): Promise<ProductViewJobResult> {
    const { generationId, round } = data
    const skipped: ProductViewJobResult = { generationId, skipped: true, sheetId: null }
    const generation = await this.generationRepository.findOne({ where: { id: generationId } })
    if (!generation || generation.productViewRound !== round) {
      this.logger.warn({ msg: '跳过过期的三视图设定图任务', generationId, round })
      await this.failUnfinished(generationId, round, '已被新的三视图操作取代')
      return skipped
    }
    const item = await this.viewRepository.findOne({
      where: { generationId, round, view: PRODUCT_SHEET_VIEW, status: UNFINISHED },
    })
    if (!item) return skipped
    await this.viewRepository.update(
      { generationId, round, status: ProductViewStatus.PENDING },
      { status: ProductViewStatus.RUNNING },
    )

    try {
      const result = await this.agent.generateProductViews({
        idempotencyKey: jobId,
        productDescription: productDescriptionOf(generation),
        productImage: generation.imageKey
          ? await readStoredImage(this.storage, generation.imageKey)
          : undefined,
        previousSheet: await this.loadPreviousSheet(generation),
        note: item.note ?? undefined,
        timeoutMs: this.timeoutMs,
      })
      const stored = await this.storeImage(item, result.image, result.engine)
      if (stored) {
        await this.generationRepository.update(
          { id: generationId, productViewRound: round },
          { productViewIds: { sheet: item.id } },
        )
      }
      this.logger.log({
        msg: '三视图设定图生成完成',
        generationId,
        round,
        engine: result.engine,
        durationMs: result.durationMs,
        stored,
      })
      return { generationId, skipped: false, sheetId: stored ? item.id : null }
    } catch (error) {
      this.logger.error({
        msg: '三视图设定图生成失败',
        generationId,
        round,
        reason: toErrorMessage(error),
      })
      await this.failUnfinished(generationId, round, toErrorMessage(error))
      throw error
    }
  }

  /** 当前选用的设定图交给 Agent，修改意见是针对它提出的 */
  private async loadPreviousSheet(
    generation: VideoGenerationEntity,
  ): Promise<ImageAsset | undefined> {
    const itemId = generation.productViewIds?.sheet
    if (!itemId) return undefined
    const item = await this.viewRepository.findOne({
      where: { id: itemId, generationId: generation.id },
    })
    return item?.storageKey ? readStoredImage(this.storage, item.storageKey) : undefined
  }

  private async storeImage(
    item: VideoProductViewEntity,
    image: ImageAsset,
    engine: string,
  ): Promise<boolean> {
    const sniffed = sniffImage(image.bytes)
    if (!sniffed) {
      await this.viewRepository.update(
        { id: item.id, status: UNFINISHED },
        { status: ProductViewStatus.FAILED, error: 'Agent 返回的文件不是 PNG、JPEG 或 WebP 图片' },
      )
      return false
    }
    const storageKey = productViewStorageKey(item.generationId, item.id, sniffed.extension)
    await this.storage.put({ key: storageKey, body: image.bytes, contentType: sniffed.contentType })
    const update = await this.viewRepository.update(
      { id: item.id, status: UNFINISHED },
      {
        status: ProductViewStatus.SUCCEEDED,
        storageKey,
        contentType: sniffed.contentType,
        sha256: sha256(image.bytes),
        engine,
        error: null,
      },
    )
    return Boolean(update.affected)
  }

  private async failUnfinished(generationId: string, round: number, error: string): Promise<void> {
    try {
      await this.viewRepository.update(
        { generationId, round, status: UNFINISHED },
        { status: ProductViewStatus.FAILED, error },
      )
    } catch (bookkeeping) {
      this.logger.error({
        msg: '记录三视图设定图失败状态时出错',
        generationId,
        reason: toErrorMessage(bookkeeping),
      })
    }
  }
}
