/**
 * @file 生成前预检规则
 * @description 服务端生成前预检结果的纯函数：把页面当前草稿转换为预检请求（去掉付费生成指令）、按错误与提醒分组、汇总送审阻塞原因（素材拓展进行中优先，其次是预检错误），以及识别预检接口尚未部署的情况以便静默隐藏。服务端仍是最终判断，这里只用于提前提示。
 */
import {
  type ProductionCheckIssue,
  type ProductionCheckRequest,
  ProductionCheckSeverity,
  type RenderVideoRequest,
} from '@knowframe/shared'
import { ApiError } from '@/lib/request'

export interface GroupedCheckIssues {
  errors: ProductionCheckIssue[]
  warnings: ProductionCheckIssue[]
}

export const MATERIALS_RUNNING_REASON = '素材拓展正在进行，请完成后再送审'

export function toProductionCheckRequest(body: RenderVideoRequest): ProductionCheckRequest {
  const {
    parallelism: _parallelism,
    autoEdit: _autoEdit,
    regenerateClipIds: _regenerate,
    approvedNewShotIndices: _approved,
    skipReview: _skip,
    ...draft
  } = body
  return draft
}

export function groupCheckIssues(issues: readonly ProductionCheckIssue[]): GroupedCheckIssues {
  return {
    errors: issues.filter(issue => issue.severity === ProductionCheckSeverity.ERROR),
    warnings: issues.filter(issue => issue.severity !== ProductionCheckSeverity.ERROR),
  }
}

export function reviewBlockReason(input: {
  materialsRunning: boolean
  issues: readonly ProductionCheckIssue[]
}): string | undefined {
  if (input.materialsRunning) return MATERIALS_RUNNING_REASON
  const errors = groupCheckIssues(input.issues).errors.length
  return errors ? `生成前预检发现 ${errors} 个必须处理的问题，请先修改分镜或设置` : undefined
}

export function checkShotLabels(issue: Pick<ProductionCheckIssue, 'shotIndices'>): string[] {
  return [...new Set(issue.shotIndices ?? [])].sort((a, b) => a - b).map(i => `镜头 ${i + 1}`)
}

/** 服务端未重启时预检接口不存在，页面不显示预检区域 */
export function isCheckUnavailable(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404
}
