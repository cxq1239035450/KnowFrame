/**
 * @file 入库候选展示配置与请求构造测试
 * @description 覆盖状态筛选选项（含临时状态为 0 时隐藏）与解析、列表查询（含归属企业）、审批请求构造、审批、通过（需要归属企业）与重新评估的可用性判断。
 */
import {
  KNOWLEDGE_CANDIDATE_MAX_NOTE,
  KnowledgeCandidateSource,
  KnowledgeCandidateStatus,
} from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  ASSESSMENT_STUCK_MS,
  buildCandidateQuery,
  buildDecisionRequest,
  buildStatusFilterOptions,
  CANDIDATE_SOURCE_META,
  CANDIDATE_STATUS_META,
  canApprove,
  canDecide,
  canRetryAssessment,
  isAssessmentStuck,
  parseSourceFilter,
  parseStatusFilter,
} from './candidate-status'

const NOW = Date.parse('2026-01-01T01:00:00.000Z')

describe('展示配置', () => {
  it('每个状态与来源都有标签', () => {
    Object.values(KnowledgeCandidateStatus).forEach(s =>
      expect(CANDIDATE_STATUS_META[s].label).toBeTruthy(),
    )
    Object.values(KnowledgeCandidateSource).forEach(s =>
      expect(CANDIDATE_SOURCE_META[s].label).toBeTruthy(),
    )
    expect(CANDIDATE_SOURCE_META['intel-social-summary'].label).toBe('爆款规律总结')
  })
})

describe('状态筛选', () => {
  it('待审批排在第一位，有统计时附带数量', () => {
    const options = buildStatusFilterOptions({
      assessing: 1,
      pending: 3,
      approved: 0,
      rejected: 2,
      failed: 0,
    })
    expect(options[0]).toEqual({ value: 'pending', label: '待审批 3' })
    expect(options.at(-1)).toEqual({ value: 'all', label: '全部' })
    expect(buildStatusFilterOptions(undefined)[0]?.label).toBe('待审批')
  })

  it('评估中、评估失败为 0 时隐藏，正在查看该状态时保留', () => {
    const stats = { assessing: 0, pending: 3, approved: 0, rejected: 2, failed: 0 }
    const values = buildStatusFilterOptions(stats).map(option => option.value)
    expect(values).toEqual(['pending', 'approved', 'rejected', 'all'])
    expect(buildStatusFilterOptions(stats, 'failed').map(option => option.value)).toContain(
      'failed',
    )
    expect(buildStatusFilterOptions(undefined).map(option => option.value)).toContain('assessing')
  })

  it('解析地址参数，非法值回落到默认值', () => {
    expect(parseStatusFilter('approved')).toBe('approved')
    expect(parseStatusFilter('all')).toBe('all')
    expect(parseStatusFilter('bogus')).toBe('pending')
    expect(parseStatusFilter(null)).toBe('pending')
    expect(parseSourceFilter('video-analysis')).toBe('video-analysis')
    expect(parseSourceFilter('x')).toBeUndefined()
  })

  it('“全部”不发送 status，未选来源不发送 source', () => {
    expect(buildCandidateQuery({ page: 1, pageSize: 20, status: 'all' })).toEqual({
      page: 1,
      pageSize: 20,
    })
    expect(
      buildCandidateQuery({ page: 2, pageSize: 20, status: 'pending', source: 'intel' }),
    ).toEqual({ page: 2, pageSize: 20, status: 'pending', source: 'intel' })
    expect(
      buildCandidateQuery({ page: 1, pageSize: 20, status: 'pending', profileId: 'p-1' }),
    ).toEqual({ page: 1, pageSize: 20, status: 'pending', profileId: 'p-1' })
  })
})

describe('buildDecisionRequest', () => {
  it('备注去掉空白，为空时不发送', () => {
    expect(buildDecisionRequest('approve', '  ')).toEqual({
      ok: true,
      value: { decision: 'approve', decidedBy: 'local-user' },
    })
    expect(buildDecisionRequest('reject', ' 来源不可靠 ')).toEqual({
      ok: true,
      value: { decision: 'reject', note: '来源不可靠', decidedBy: 'local-user' },
    })
  })

  it('备注超长时返回错误', () => {
    const result = buildDecisionRequest('reject', 'a'.repeat(KNOWLEDGE_CANDIDATE_MAX_NOTE + 1))
    expect(result.ok).toBe(false)
  })
})

describe('可用操作', () => {
  it('只有待审批的候选可以审批', () => {
    expect(canDecide({ status: 'pending' })).toBe(true)
    expect(canDecide({ status: 'assessing' })).toBe(false)
  })

  it('没有归属企业的待审批候选不能通过', () => {
    expect(canApprove({ status: 'pending', profileId: 'p-1' })).toBe(true)
    expect(canApprove({ status: 'pending', profileId: null })).toBe(false)
    expect(canApprove({ status: 'approved', profileId: 'p-1' })).toBe(false)
  })

  it('评估失败或评估卡住时可以重新评估', () => {
    const fresh = new Date(NOW - 1000).toISOString()
    const stale = new Date(NOW - ASSESSMENT_STUCK_MS - 1000).toISOString()
    expect(canRetryAssessment({ status: 'failed', updatedAt: fresh }, NOW)).toBe(true)
    expect(canRetryAssessment({ status: 'assessing', updatedAt: fresh }, NOW)).toBe(false)
    expect(isAssessmentStuck({ status: 'assessing', updatedAt: stale }, NOW)).toBe(true)
    expect(canRetryAssessment({ status: 'pending', updatedAt: stale }, NOW)).toBe(false)
  })
})
