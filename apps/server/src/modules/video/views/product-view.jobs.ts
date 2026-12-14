/**
 * @file 产品三视图设定图任务与纯函数
 * @description 定义 video-product-views 队列的任务数据、确定性 jobId 与图片存储 key，以及设定图是否已确认（含明确跳过无主产品三视图）、产品说明拼接与从存储读取图片的工具；确认以“确认时选用的设定图 id 与当前选用一致，或明确确认跳过”为准，旧版按视角分开的三张图的确认不再有效。
 */
import type { WorkspaceJobData } from '@common/workspace/workspace-job'
import type { ImageAsset } from '@integrations/integration.types'
import type { StoragePort } from '@integrations/storage/storage.port'
import { sniffImage } from '@utils/image.util'
import type { ProductViewIds } from '../entities/video-generation.entity'

/** 三视图设定图在 video_product_views.view 列中的取值；front/side/back 只出现在旧版历史数据中 */
export const PRODUCT_SHEET_VIEW = 'sheet'

export type { ProductViewIds }

export interface ProductViewJobData extends WorkspaceJobData {
  generationId: string
  /** 提交时的三视图版本号；与生成任务当前版本号不一致的任务已过期 */
  round: number
}

export interface ProductViewJobResult {
  generationId: string
  skipped: boolean
  /** 本轮成功生成并选用的设定图 id */
  sheetId: string | null
}

export function productViewJobId(generationId: string, round: number): string {
  return `${generationId}-views-${round}`
}

export function productViewStorageKey(generationId: string, itemId: string, ext: string): string {
  return `video-studio/generations/${generationId}/views/${itemId}.${ext}`
}

/** 已选用设定图且与确认时一致，或已明确确认跳过三视图 */
export function isProductViewsConfirmed(
  current: ProductViewIds | null | undefined,
  confirmed: ProductViewIds | null | undefined,
): boolean {
  if (current?.skipped && confirmed?.skipped) return true
  if (current?.skipped || confirmed?.skipped) return false
  return Boolean(current?.sheet) && current?.sheet === confirmed?.sheet
}

/** 交给 Agent 的产品说明：用户文案与写脚本时 Agent 对参考图片的描述 */
export function productDescriptionOf(generation: {
  inputText: string | null
  imageDescription: string | null
  title: string | null
}): string {
  return [
    generation.title ? `视频标题：${generation.title}` : '',
    generation.inputText ? `用户文案：${generation.inputText}` : '',
    generation.imageDescription ? `参考图片描述：${generation.imageDescription}` : '',
  ]
    .filter(Boolean)
    .join('\n')
}

export async function readStoredImage(storage: StoragePort, key: string): Promise<ImageAsset> {
  const bytes = await storage.get(key)
  if (!bytes) throw new Error(`图片不存在：${key}`)
  const sniffed = sniffImage(bytes)
  if (!sniffed) throw new Error(`图片格式无法识别：${key}`)
  return { bytes, extension: sniffed.extension }
}
