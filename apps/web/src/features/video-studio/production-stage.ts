/**
 * @file 镜头制作步骤判断
 * @description 镜头制作按“确认素材 → 核对分镜 → 素材拓展（可跳过）→ 生成前审核 → 生成结果”推进。进入任务时将用户定位到可继续操作的环节：生成或合成正在运行时看进度；已有旧成片但审核不再对应当前内容时停在审核环节，不因旧成片跳过审核；生成判断同时核对设定图、脚本和素材。
 */
import {
  VideoGenerationStage,
  VideoGenerationStatus,
  type VideoGeneration,
} from '@knowframe/shared'
export const PRODUCTION_STAGES = ['assets', 'story', 'materials', 'review', 'results'] as const
export type ProductionStage = (typeof PRODUCTION_STAGES)[number]

const RESULT_STATUSES: readonly string[] = [
  VideoGenerationStatus.RENDERING,
  VideoGenerationStatus.CLIPS_READY,
  VideoGenerationStatus.COMPOSING,
  VideoGenerationStatus.RENDERED,
]

export function initialProductionStage(
  g: Pick<
    VideoGeneration,
    | 'status'
    | 'failedStage'
    | 'productViewsConfirmed'
    | 'productionReviewCurrent'
    | 'revisedTarget'
    | 'running'
  >,
  reviewRunning: boolean,
): ProductionStage {
  if (g.productViewsConfirmed && reviewRunning) return 'review'
  const rendering =
    g.running &&
    (g.status === VideoGenerationStatus.RENDERING || g.status === VideoGenerationStatus.COMPOSING)
  if (rendering) return 'results'
  const hasResults =
    RESULT_STATUSES.includes(g.status) ||
    g.failedStage === VideoGenerationStage.VIDEO ||
    g.failedStage === VideoGenerationStage.COMPOSE
  if (hasResults)
    return g.productViewsConfirmed && !g.productionReviewCurrent ? 'review' : 'results'
  if (!g.productViewsConfirmed) return 'assets'
  return g.productionReviewCurrent || g.revisedTarget ? 'review' : 'story'
}

export interface Prerequisites {
  assetsPending: boolean
  assetsError: boolean
  sheetRunning: boolean
  sheetAvailable: boolean
  sheetSkipped?: boolean
  confirmed: boolean
  invalid?: string
}

export function productionBlock(
  check: Prerequisites,
): { reason: string; stage: ProductionStage } | undefined {
  if (check.assetsError) return { stage: 'assets', reason: '素材读取失败，请重新加载。' }
  if (check.sheetRunning) return { stage: 'assets', reason: '设定图生成中，可以先编辑分镜。' }
  if (check.assetsPending) return { stage: 'assets', reason: '正在同步素材，请稍候。' }
  if (!check.sheetAvailable && !check.sheetSkipped)
    return { stage: 'assets', reason: '请先生成或上传产品三视图，或选择本片无需三视图。' }
  if (!check.confirmed)
    return { stage: 'assets', reason: '请核对设定图的正面、侧面和背面，确认产品外观与实物一致。' }
  if (check.invalid) return { stage: 'story', reason: check.invalid }
}
