/**
 * @file 生成前预检规则测试
 * @description 验证预检请求去掉付费生成指令、按严重程度分组、送审阻塞原因的优先级、镜头标签，以及接口未部署的识别。
 */
import type { ProductionCheckIssue } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import { ApiError } from '@/lib/request'
import {
  checkShotLabels,
  groupCheckIssues,
  isCheckUnavailable,
  MATERIALS_RUNNING_REASON,
  reviewBlockReason,
  toProductionCheckRequest,
} from './production-checks'

const error: ProductionCheckIssue = {
  severity: 'error',
  message: '首帧与分段冲突',
  shotIndices: [2, 0],
}
const warning: ProductionCheckIssue = { severity: 'warning', message: '分段偏长' }

describe('生成前预检', () => {
  it('预检请求保留草稿内容，去掉付费生成指令', () => {
    expect(
      toProductionCheckRequest({
        attempt: 2,
        script: '开场',
        clipModel: 'happywan',
        regenerateClipIds: [],
        approvedNewShotIndices: [0],
        parallelism: 2,
        autoEdit: {},
        skipReview: true,
      }),
    ).toEqual({ attempt: 2, script: '开场', clipModel: 'happywan' })
  })
  it('按错误与提醒分组', () => {
    expect(groupCheckIssues([warning, error])).toEqual({ errors: [error], warnings: [warning] })
  })
  it('素材拓展进行中优先阻塞送审，其次是预检错误，只有提醒时不阻塞', () => {
    expect(reviewBlockReason({ materialsRunning: true, issues: [] })).toBe(MATERIALS_RUNNING_REASON)
    expect(reviewBlockReason({ materialsRunning: false, issues: [error, warning] })).toContain(
      '1 个必须处理的问题',
    )
    expect(reviewBlockReason({ materialsRunning: false, issues: [warning] })).toBeUndefined()
  })
  it('镜头标签去重并从 1 开始编号', () => {
    expect(checkShotLabels({ shotIndices: [2, 0, 2] })).toEqual(['镜头 1', '镜头 3'])
    expect(checkShotLabels({})).toEqual([])
  })
  it('接口未部署（404）时静默隐藏', () => {
    expect(isCheckUnavailable(new ApiError('Not Found', 404, 'NOT_FOUND'))).toBe(true)
    expect(isCheckUnavailable(new ApiError('失败', 500, 'INTERNAL_ERROR'))).toBe(false)
  })
})
