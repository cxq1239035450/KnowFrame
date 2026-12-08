/**
 * @file 首页看板、Bot 审计与助手 schema 测试
 * @description 验证看板查询的时区校验与默认值、看板趋势点格式、Bot 评分表硬规则体检与入库双审一致性分级，以及助手消息与各类分级建议操作对合法与非法样例的校验结果。
 */
import { describe, expect, it } from 'vitest'
import {
  AppSection,
  ASSISTANT_ACTION_LABEL_MAX_CHARS,
  ASSISTANT_MESSAGE_MAX_CHARS,
  AssistantActionExecutionStatus,
  AssistantActionSchema,
  AssistantActionType,
  auditScorecard,
  CandidateAuditVerdict,
  classifyCandidateAudit,
  DashboardQuerySchema,
  DashboardTrendPointSchema,
  KnowledgeAssessmentRecommendation,
  KnowledgeCandidateDecision,
  PublishMarket,
  PublishPlacement,
  RecordAssistantActionExecutionRequestSchema,
  ScorecardAnomalyCode,
  type Scorecard,
  ScorecardIssueSeverity,
  ScorecardSubject,
  ScorecardVerdict,
  SendAssistantMessageRequestSchema,
  SocialPlacement,
} from '../index'

const SAMPLE_UUID = '11111111-1111-4111-8111-111111111111'

function makeScorecard(overrides: Partial<Scorecard> = {}): Scorecard {
  return {
    subject: ScorecardSubject.INTEL_COLLECTION,
    verdict: ScorecardVerdict.PASS,
    score: 85,
    dimensions: [
      { key: 'relevance', label: '相关性', score: 9, comment: '紧扣主题' },
      { key: 'freshness', label: '时效性', score: 8, comment: '近期内容' },
    ],
    issues: [],
    summary: '整体质量合格',
    reviewer: { id: 'mock-bot', label: 'Mock Bot' },
    reviewedAt: '2026-12-07T08:00:00.000Z',
    ...overrides,
  }
}

describe('DashboardQuerySchema', () => {
  it('不传时区时按 UTC，合法 IANA 时区原样保留', () => {
    expect(DashboardQuerySchema.parse({})).toEqual({ timeZone: 'UTC' })
    expect(DashboardQuerySchema.parse({ timeZone: ' Asia/Shanghai ' })).toEqual({
      timeZone: 'Asia/Shanghai',
    })
  })

  it('拒绝无效时区', () => {
    expect(DashboardQuerySchema.safeParse({ timeZone: 'Mars/Base' }).success).toBe(false)
    expect(DashboardQuerySchema.safeParse({ timeZone: '' }).success).toBe(false)
  })
})

describe('DashboardTrendPointSchema', () => {
  it('日期必须是 YYYY-MM-DD，数值为非负整数', () => {
    expect(DashboardTrendPointSchema.safeParse({ date: '2026-01-07', value: 3 }).success).toBe(true)
    expect(DashboardTrendPointSchema.safeParse({ date: '2026/01/07', value: 3 }).success).toBe(
      false,
    )
    expect(DashboardTrendPointSchema.safeParse({ date: '2026-01-07', value: -1 }).success).toBe(
      false,
    )
  })
})

describe('auditScorecard & classifyCandidateAudit', () => {
  it('正常一致的评分表无异常，自相矛盾与缺问题列表时检出异常', () => {
    expect(auditScorecard(makeScorecard())).toEqual([])

    const lowPass = auditScorecard(
      makeScorecard({
        verdict: ScorecardVerdict.PASS,
        score: 48,
        dimensions: [{ key: 'relevance', label: '相关性', score: 5, comment: '一般' }],
      }),
    )
    expect(lowPass.map(item => item.code)).toContain(ScorecardAnomalyCode.VERDICT_SCORE_MISMATCH)

    const drift = auditScorecard(
      makeScorecard({
        verdict: ScorecardVerdict.PASS,
        score: 92,
        dimensions: [
          { key: 'relevance', label: '相关性', score: 5, comment: '一般' },
          { key: 'freshness', label: '时效性', score: 6, comment: '一般' },
        ],
      }),
    )
    expect(drift.map(item => item.code)).toContain(ScorecardAnomalyCode.DIMENSION_SCORE_DRIFT)

    const missingIssues = auditScorecard(
      makeScorecard({
        verdict: ScorecardVerdict.REVISE,
        score: 65,
        dimensions: [{ key: 'relevance', label: '相关性', score: 6, comment: '需补充' }],
        issues: [],
      }),
    )
    expect(missingIssues.map(item => item.code)).toContain(ScorecardAnomalyCode.MISSING_ISSUES)

    const highSeverityPass = auditScorecard(
      makeScorecard({
        verdict: ScorecardVerdict.PASS,
        score: 82,
        issues: [
          {
            type: '来源失效',
            severity: ScorecardIssueSeverity.HIGH,
            description: '主链接无法访问',
            ref: '[1]',
          },
        ],
      }),
    )
    expect(highSeverityPass.map(item => item.code)).toContain(
      ScorecardAnomalyCode.VERDICT_SCORE_MISMATCH,
    )
  })

  it('交叉比对 Bot 评分表与入库评估 Agent，准确识别一致通过、一致驳回与双审分歧', () => {
    expect(
      classifyCandidateAudit({
        scorecard: makeScorecard({ verdict: ScorecardVerdict.PASS, score: 86 }),
        assessment: { recommendation: KnowledgeAssessmentRecommendation.ACCEPT, score: 88 },
      }).verdict,
    ).toBe(CandidateAuditVerdict.CONSENSUS_APPROVE)

    expect(
      classifyCandidateAudit({
        scorecard: makeScorecard({
          verdict: ScorecardVerdict.FAIL,
          score: 42,
          dimensions: [{ key: 'relevance', label: '相关性', score: 4, comment: '偏题' }],
          issues: [
            {
              type: '偏题',
              severity: ScorecardIssueSeverity.MEDIUM,
              description: '与行业无关',
              ref: '[1]',
            },
          ],
        }),
        assessment: { recommendation: KnowledgeAssessmentRecommendation.REJECT, score: 35 },
      }).verdict,
    ).toBe(CandidateAuditVerdict.CONSENSUS_REJECT)

    expect(
      classifyCandidateAudit({
        scorecard: makeScorecard({ verdict: ScorecardVerdict.PASS, score: 88 }),
        assessment: { recommendation: KnowledgeAssessmentRecommendation.REJECT, score: 45 },
      }).verdict,
    ).toBe(CandidateAuditVerdict.CONFLICT)

    expect(
      classifyCandidateAudit({
        scorecard: makeScorecard({
          verdict: ScorecardVerdict.PASS,
          score: 45,
          dimensions: [{ key: 'relevance', label: '相关性', score: 4, comment: '差' }],
        }),
        assessment: { recommendation: KnowledgeAssessmentRecommendation.ACCEPT, score: 90 },
      }).verdict,
    ).toBe(CandidateAuditVerdict.CONFLICT)
  })
})

describe('SendAssistantMessageRequestSchema', () => {
  it('去掉首尾空白，时区默认 UTC', () => {
    expect(SendAssistantMessageRequestSchema.parse({ content: '  今天有哪些待办？ ' })).toEqual({
      content: '今天有哪些待办？',
      timeZone: 'UTC',
    })
  })

  it('拒绝空消息、超长消息与无效时区', () => {
    expect(SendAssistantMessageRequestSchema.safeParse({ content: '   ' }).success).toBe(false)
    expect(
      SendAssistantMessageRequestSchema.safeParse({
        content: 'a'.repeat(ASSISTANT_MESSAGE_MAX_CHARS + 1),
      }).success,
    ).toBe(false)
    expect(
      SendAssistantMessageRequestSchema.safeParse({ content: '你好', timeZone: 'Nowhere' }).success,
    ).toBe(false)
  })
})

describe('AssistantActionSchema & RecordAssistantActionExecutionRequestSchema', () => {
  it('接受跳转、采集、候选审批与脚本草稿等分级操作并补齐默认执行状态', () => {
    expect(
      AssistantActionSchema.parse({
        type: AssistantActionType.NAVIGATE,
        section: AppSection.KNOWLEDGE_APPROVALS,
        label: ' 去审批 ',
      }),
    ).toEqual({ type: 'navigate', section: 'knowledge-approvals', label: '去审批' })

    const decide = AssistantActionSchema.parse({
      type: AssistantActionType.DECIDE_CANDIDATE,
      candidateId: SAMPLE_UUID,
      candidateTitle: '智能宠物饮水机趋势',
      decision: KnowledgeCandidateDecision.APPROVE,
      label: '通过该候选',
      reason: 'Bot 86 分且评估 Agent 88 分一致推荐入库',
    })
    expect(decide).toMatchObject({
      type: 'decide-candidate',
      candidateId: SAMPLE_UUID,
      decision: 'approve',
      execution: { status: 'pending', resultSummary: null, executedAt: null },
    })

    const social = AssistantActionSchema.parse({
      type: AssistantActionType.COLLECT_SOCIAL,
      hashtags: ['petcare'],
      placements: [SocialPlacement.YOUTUBE_SHORTS],
      market: PublishMarket.US,
      label: '采集 Shorts 爆款',
      reason: '补充近 7 天爆款钩子',
    })
    expect(social).toMatchObject({
      type: 'collect-social',
      hashtags: ['#petcare'],
      placements: ['youtube-shorts'],
    })

    const draft = AssistantActionSchema.parse({
      type: AssistantActionType.DRAFT_VIDEO_SCRIPT,
      inputText: '宠物自动喂食器防卡粮实测',
      placement: PublishPlacement.YOUTUBE_SHORTS,
      label: '生成 Shorts 脚本',
      reason: '结合最新入库画像编写脚本草稿',
    })
    expect(draft).toMatchObject({
      type: 'draft-video-script',
      placement: 'youtube-shorts',
      execution: { status: 'pending' },
    })
  })

  it('拒绝未知操作类型、缺少关键词与 Hashtag 的爆款采集、过长按钮文字与非法执行状态', () => {
    expect(
      AssistantActionSchema.safeParse({ type: 'delete', section: 'intel', label: '删除' }).success,
    ).toBe(false)
    expect(
      AssistantActionSchema.safeParse({
        type: AssistantActionType.COLLECT_SOCIAL,
        keywords: [],
        hashtags: [],
        label: '采集爆款',
        reason: '无词',
      }).success,
    ).toBe(false)
    expect(
      AssistantActionSchema.safeParse({
        type: 'navigate',
        section: 'intel',
        label: '长'.repeat(ASSISTANT_ACTION_LABEL_MAX_CHARS + 1),
      }).success,
    ).toBe(false)

    expect(
      RecordAssistantActionExecutionRequestSchema.parse({
        status: AssistantActionExecutionStatus.SUCCEEDED,
        resultSummary: ' 已发起采集批次 ',
      }),
    ).toEqual({ status: 'succeeded', resultSummary: '已发起采集批次' })
    expect(
      RecordAssistantActionExecutionRequestSchema.safeParse({
        status: AssistantActionExecutionStatus.PENDING,
        resultSummary: '等待中',
      }).success,
    ).toBe(false)
  })
})
