/**
 * @file 首页图表与建议操作展示纯函数测试
 * @description 验证多模块按日趋势的联合横轴合并与缺省补零、Bot 评分表与入库双审柱状图序列转换，以及 L1/L2 建议操作风险分级与参数摘要生成。
 */
import {
  AppSection,
  AssistantActionExecutionStatus,
  AssistantActionTier,
  AssistantActionType,
  KnowledgeCandidateDecision,
  PublishMarket,
  PublishPlacement,
  SocialPlacement,
  VideoAspectRatio,
} from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  buildCandidateAuditChartBars,
  buildCombinedTrendData,
  buildScorecardChartBars,
  describeExecutableAction,
} from './home-charts'

describe('buildCombinedTrendData', () => {
  it('按日期升序合并多条趋势并对缺失日期补 0', () => {
    const data = buildCombinedTrendData([
      {
        key: 'intel.items',
        section: AppSection.INTEL,
        label: '新增情报资料',
        points: [
          { date: '2026-12-07', value: 4 },
          { date: '2026-12-06', value: 2 },
        ],
      },
      {
        key: 'video.generations',
        section: AppSection.VIDEO_STUDIO,
        label: '新建视频生成',
        points: [{ date: '2026-12-07', value: 1 }],
      },
    ])
    expect(data.series).toEqual([
      { key: 'intel.items', label: '新增情报资料' },
      { key: 'video.generations', label: '新建视频生成' },
    ])
    expect(data.rows).toEqual([
      { date: '2026-12-06', shortDate: '12-06', 'intel.items': 2, 'video.generations': 0 },
      { date: '2026-12-07', shortDate: '12-07', 'intel.items': 4, 'video.generations': 1 },
    ])
  })
})

describe('buildScorecardChartBars & buildCandidateAuditChartBars', () => {
  it('输出固定顺序的分布柱状图数据', () => {
    expect(
      buildScorecardChartBars({ total: 10, pass: 6, revise: 2, fail: 2, anomaly: 1 }).map(i => [
        i.key,
        i.value,
      ]),
    ).toEqual([
      ['pass', 6],
      ['revise', 2],
      ['fail', 2],
      ['anomaly', 1],
    ])

    expect(
      buildCandidateAuditChartBars({
        pendingTotal: 5,
        consensusApprove: 2,
        normalReview: 1,
        conflict: 1,
        consensusReject: 1,
      }).map(i => [i.key, i.value]),
    ).toEqual([
      ['consensusApprove', 2],
      ['normalReview', 1],
      ['conflict', 1],
      ['consensusReject', 1],
    ])
  })
})

describe('describeExecutableAction', () => {
  const pendingExecution = {
    status: AssistantActionExecutionStatus.PENDING,
    resultSummary: null,
    executedAt: null,
  }

  it('区分 L1 低风险任务与 L2 知识库变更（需二次确认）并输出摘要', () => {
    const l1 = describeExecutableAction({
      type: AssistantActionType.COLLECT_SOCIAL,
      topicId: null,
      keywords: ['喂食器'],
      hashtags: ['#pettech'],
      placements: [SocialPlacement.YOUTUBE_SHORTS],
      market: PublishMarket.US,
      language: 'en',
      label: '采集 Shorts 爆款',
      reason: '补充行业热点',
      execution: pendingExecution,
    })
    expect(l1.tier).toBe(AssistantActionTier.L1)
    expect(l1.needsPopconfirm).toBe(false)
    expect(l1.parameterSummary).toContain('喂食器、#pettech')

    const l2 = describeExecutableAction({
      type: AssistantActionType.DECIDE_CANDIDATE,
      candidateId: '11111111-1111-4111-8111-111111111111',
      candidateTitle: '智能饮水机卖点',
      decision: KnowledgeCandidateDecision.APPROVE,
      label: '通过该候选',
      reason: '双审高分一致',
      execution: pendingExecution,
    })
    expect(l2.tier).toBe(AssistantActionTier.L2)
    expect(l2.needsPopconfirm).toBe(true)
    expect(l2.parameterSummary).toBe('审批通过并入库 · 「智能饮水机卖点」')

    const script = describeExecutableAction({
      type: AssistantActionType.DRAFT_VIDEO_SCRIPT,
      topicId: null,
      inputText: '宠物自动喂食器防卡粮实测',
      placement: PublishPlacement.YOUTUBE_SHORTS,
      market: PublishMarket.US,
      outputLanguage: 'en',
      durationSec: 20,
      aspectRatio: VideoAspectRatio.PORTRAIT,
      label: '写 Shorts 脚本',
      reason: '结合爆款规律',
      execution: pendingExecution,
    })
    expect(script.tier).toBe(AssistantActionTier.L1)
    expect(script.parameterSummary).toContain('YouTube Shorts 短视频（20s 9:16）')
  })
})
