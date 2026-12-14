/**
 * @file 产品三视图设定图映射
 * @description 把设定图实体与生成任务上的选用、确认信息显式映射为共享包中的对外结构并拼出图片地址；排队或执行中的设定图若所属任务已不在队列中，显示为已中断的失败。
 */
import { workspaceMediaUrl } from '@common/workspace/workspace-media'
import {
  PRODUCT_VIEW_HISTORY_LIMIT,
  type ProductViewItem,
  type ProductViewSet,
  ProductViewStatus,
} from '@knowframe/shared'
import { API_PREFIX } from '@configs/app.constants'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import type { VideoProductViewEntity } from '../entities/video-product-view.entity'
import { isProductViewsConfirmed } from './product-view.jobs'

export const INTERRUPTED_MESSAGE = '生成已中断，请重新生成'

export function productViewImageUrl(generationId: string, itemId: string): string {
  return workspaceMediaUrl(
    `/${API_PREFIX}/video-generations/${generationId}/product-views/items/${itemId}/image`,
  )
}

const UNFINISHED = new Set<ProductViewStatus>([
  ProductViewStatus.PENDING,
  ProductViewStatus.RUNNING,
])

/** live：该设定图所属的生成任务仍在队列中排队或执行 */
export function toProductViewItem(entity: VideoProductViewEntity, live: boolean): ProductViewItem {
  const interrupted = UNFINISHED.has(entity.status) && !live
  return {
    id: entity.id,
    generationId: entity.generationId,
    status: interrupted ? ProductViewStatus.FAILED : entity.status,
    source: entity.source,
    note: entity.note,
    engine: entity.engine,
    error: interrupted ? INTERRUPTED_MESSAGE : entity.error,
    imageUrl: entity.storageKey ? productViewImageUrl(entity.generationId, entity.id) : null,
    createdAt: entity.createdAt.toISOString(),
    updatedAt: entity.updatedAt.toISOString(),
  }
}

/** items：生成任务的设定图（含当前选用的），顺序不限；running：当前版本的生成任务仍在队列中 */
export function toProductViewSet(
  generation: VideoGenerationEntity,
  items: VideoProductViewEntity[],
  running: boolean,
): ProductViewSet {
  const views = items
    .map(item => toProductViewItem(item, running && item.round === generation.productViewRound))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))
  const currentId = generation.productViewIds?.sheet
  const current = (currentId && views.find(item => item.id === currentId)) || null
  return {
    generationId: generation.id,
    current,
    history: views.slice(0, PRODUCT_VIEW_HISTORY_LIMIT),
    confirmed: isProductViewsConfirmed(
      generation.productViewIds,
      generation.productViewsConfirmedIds,
    ),
    confirmedAt: generation.productViewsConfirmedAt?.toISOString() ?? null,
    running,
    ...(generation.productViewIds?.skipped ? { skipped: true } : {}),
  }
}
