/**
 * @file 生成前预检与送审阻塞
 * @description 组合素材拓展进度与服务端生成前预检（按草稿内容防抖约 600ms 后请求）：给出预检问题和送审阻塞原因（素材图生成中、或预检有错误）。预检失败或接口未部署时静默不显示，送审与生成仍以服务端校验为准。
 */
import type {
  ProductionCheckIssue,
  ProductionCheckRequest,
  VideoGeneration,
} from '@knowframe/shared'
import { useMaterialNeeds } from '../api/material-needs.api'
import { useProductionCheck } from '../api/video-studio.api'
import { materialJobsRunning } from '../material-needs'
import { reviewBlockReason } from '../production-checks'
import { useDebouncedValue } from './useDebouncedValue'

const CHECK_DEBOUNCE_MS = 600

export interface ProductionGate {
  issues: ProductionCheckIssue[]
  materialsRunning: boolean
  /** 送审按钮不可用的原因 */
  reviewBlock?: string
}

/** request 为空时不预检（如草稿不合法或任务执行中） */
export function useProductionGate(
  g: VideoGeneration,
  request: ProductionCheckRequest | undefined,
): ProductionGate {
  const needs = useMaterialNeeds(g.id)
  const debounced = useDebouncedValue(request, CHECK_DEBOUNCE_MS)
  const check = useProductionCheck(g.id, g.running ? undefined : debounced, g.updatedAt)
  const issues = check.isError ? [] : (check.data?.issues ?? [])
  const materialsRunning = materialJobsRunning(needs.data)
  return { issues, materialsRunning, reviewBlock: reviewBlockReason({ materialsRunning, issues }) }
}
