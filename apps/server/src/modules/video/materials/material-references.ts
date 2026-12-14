/**
 * @file 素材图生成参考图读取
 * @description 素材图首次生成与继续优化共用：读取已确认的三视图设定图与用户产品照片交给 Agent，保持画面中产品外观一致。读取失败时跳过该图并记录日志，不阻塞生图。
 */
import type { Logger } from '@nestjs/common'
import type { Repository } from 'typeorm'
import type { GenerateMaterialImageInput } from '@integrations/agent/agent.port'
import type { ImageAsset } from '@integrations/integration.types'
import type { StoragePort } from '@integrations/storage/storage.port'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import type { VideoProductViewEntity } from '../entities/video-product-view.entity'
import { toErrorMessage } from '../studio/video-studio.jobs'
import { isProductViewsConfirmed, readStoredImage } from '../views/product-view.jobs'

export async function tryReadMaterialImage(
  storage: StoragePort,
  key: string,
  logger: Logger,
): Promise<ImageAsset | undefined> {
  try {
    return await readStoredImage(storage, key)
  } catch (error) {
    logger.warn({ msg: '读取素材生成参考图失败，跳过', key, reason: toErrorMessage(error) })
    return undefined
  }
}

export async function loadMaterialReferences(
  generation: VideoGenerationEntity,
  views: Repository<VideoProductViewEntity>,
  storage: StoragePort,
  logger: Logger,
): Promise<GenerateMaterialImageInput['references']> {
  const references: GenerateMaterialImageInput['references'] = []
  const sheetId = generation.productViewsConfirmedIds?.sheet
  if (
    sheetId &&
    isProductViewsConfirmed(generation.productViewIds, generation.productViewsConfirmedIds)
  ) {
    const sheet = await views.findOne({ where: { id: sheetId, generationId: generation.id } })
    const image = sheet?.storageKey
      ? await tryReadMaterialImage(storage, sheet.storageKey, logger)
      : undefined
    if (image) references.push({ label: '产品三视图设定图', kind: 'sheet', image })
  }
  const product = generation.imageKey
    ? await tryReadMaterialImage(storage, generation.imageKey, logger)
    : undefined
  if (product) references.push({ label: '用户上传的产品照片', kind: 'product', image: product })
  return references
}
