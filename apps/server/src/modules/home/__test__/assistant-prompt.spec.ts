/**
 * @file 首页助手提示词、回答规范化与看板合并测试
 * @description 验证上下文提示词包含工具分级规则、Bot 评分健康度、可执行上下文快照、知识库编号与上一轮待确认单；agent 每一步的提示词带上工具清单与已执行的工具结果，工具用完后要求直接回答；结构化输出 JSON Schema 满足严格规则；回答规范化（截断、只保留合法跳转建议并去重限量、解析工具调用请求）；看板合并（待办按紧急程度排序、动态按时间倒序截取）。
 */
import {
  AppSection,
  ASSISTANT_ACTION_LABEL_MAX_CHARS,
  ASSISTANT_MAX_ACTIONS,
  ASSISTANT_REPLY_MAX_CHARS,
  AssistantMessageRole,
  AssistantToolCallStatus,
  AssistantToolName,
  AssistantToolTier,
  CandidateAuditVerdict,
  type DashboardOverview,
  DashboardTodoLevel,
  EMPTY_CANDIDATE_AUDIT,
  EMPTY_SCORECARD_AUDIT,
  IntelCollectionKind,
  KnowledgeAssessmentRecommendation,
  KnowledgeCandidateSource,
  KnowledgeEntryKind,
  PublishMarket,
  ScorecardVerdict,
  SocialPlacement,
} from '@knowframe/shared'
import { normalizeAssistantReply, parseAgentStep } from '../assistant/assistant-normalize'
import {
  agentStepJsonSchema,
  buildAgentStepPrompt,
  buildAssistantContext,
} from '../assistant/assistant-prompt'
import type { AssistantActionSnapshot } from '../dashboard/dashboard.service'
import { mergeOverviews } from '../dashboard/merge-overviews'

const emptyOverview: DashboardOverview = {
  metrics: [],
  todos: [],
  activities: [],
  trends: [],
  scorecardAudit: EMPTY_SCORECARD_AUDIT,
  candidateAudit: EMPTY_CANDIDATE_AUDIT,
}

const TOPIC_ID = '11111111-1111-4111-8111-111111111111'
const COLLECTION_ID = '22222222-2222-4222-8222-222222222222'
const CONSENSUS_CANDIDATE_ID = '33333333-3333-4333-8333-333333333333'
const CONFLICT_CANDIDATE_ID = '44444444-4444-4444-8444-444444444444'

const SNAPSHOT: AssistantActionSnapshot = {
  topics: [
    {
      id: TOPIC_ID,
      name: '宠物智能用品',
      keywords: ['自动喂食器'],
      hashtags: ['#pettech'],
      placements: [SocialPlacement.YOUTUBE_SHORTS],
      market: PublishMarket.US,
      language: 'en',
    },
  ],
  retryableCollections: [
    {
      id: COLLECTION_ID,
      kind: IntelCollectionKind.NEWS,
      terms: ['自动喂食器'],
      reason: 'Bot 校验失败：超时',
    },
  ],
  pendingCandidates: [
    {
      id: CONSENSUS_CANDIDATE_ID,
      title: '一致高分资料',
      source: KnowledgeCandidateSource.INTEL,
      kind: KnowledgeEntryKind.SOURCE,
      auditVerdict: CandidateAuditVerdict.CONSENSUS_APPROVE,
      auditReasons: ['Bot 与评估一致高分'],
      botScore: 88,
      botVerdict: ScorecardVerdict.PASS,
      agentScore: 90,
      agentRecommendation: KnowledgeAssessmentRecommendation.ACCEPT,
    },
    {
      id: CONFLICT_CANDIDATE_ID,
      title: '双审分歧资料',
      source: KnowledgeCandidateSource.INTEL,
      kind: KnowledgeEntryKind.SOURCE,
      auditVerdict: CandidateAuditVerdict.CONFLICT,
      auditReasons: ['Bot 88 分但评估建议驳回'],
      botScore: 88,
      botVerdict: ScorecardVerdict.PASS,
      agentScore: 35,
      agentRecommendation: KnowledgeAssessmentRecommendation.REJECT,
    },
  ],
}

describe('buildAssistantContext / buildAgentStepPrompt', () => {
  const context = buildAssistantContext({
    history: [{ role: AssistantMessageRole.ASSISTANT, content: '你好' }],
    dashboard: {
      ...emptyOverview,
      scorecardAudit: { total: 5, pass: 3, revise: 1, fail: 1, anomaly: 1 },
      candidateAudit: {
        pendingTotal: 2,
        consensusApprove: 1,
        consensusReject: 0,
        conflict: 1,
        normalReview: 0,
      },
      activities: [
        {
          id: 'a',
          section: AppSection.INTEL,
          title: '热点资讯采集',
          description: '阀门 · 已完成',
          occurredAt: '2026-01-01T16:30:00.000Z',
        },
      ],
      trends: [
        {
          key: 't',
          section: AppSection.INTEL,
          label: '新增情报资料',
          points: [
            { date: '2026-01-01', value: 1 },
            { date: '2026-01-02', value: 3 },
          ],
        },
      ],
      timeZone: 'Asia/Shanghai',
      generatedAt: '2026-01-02T00:00:00.000Z',
    },
    snapshot: SNAPSHOT,
    knowledge: [],
    pendingTickets: [
      {
        id: 'm-step-1-0',
        toolName: AssistantToolName.DECIDE_KNOWLEDGE_CANDIDATE,
        tier: AssistantToolTier.L2,
        title: '通过入库候选「一致高分资料」',
        args: { id: CONSENSUS_CANDIDATE_ID, decision: 'approve' },
        status: AssistantToolCallStatus.PENDING_CONFIRMATION,
        resultSummary: null,
        warning: '双审分歧',
        targetSection: AppSection.KNOWLEDGE_APPROVALS,
        targetRefId: CONSENSUS_CANDIDATE_ID,
        executedAt: null,
      },
    ],
    now: new Date('2026-01-01T16:30:00.000Z'),
    timeZone: 'Asia/Shanghai',
  })

  it('上下文包含工具分级规则、Bot 双审健康度、快照明细、看板数据（用户时区）、知识库与待确认单', () => {
    expect(context).toContain('工作准则与工具分级规则')
    expect(context).toContain('最多 4 步工具调用')
    expect(context).toContain(
      'L2（有外部副作用或高影响的操作：维护行业采集配置、发起热点资讯 / 爆款内容采集、修改发布文案、审批入库候选、渲染成片、发布成片）',
    )
    expect(context).toContain('只有本轮恰好一张待确认单且不是发布成片时')
    expect(context).toContain(
      '只有 productionReviewCurrent 为 true 时才调用 render_video_generation',
    )
    expect(context).toContain('硬规则逻辑异常 1')
    expect(context).toContain(`topicId=${TOPIC_ID}｜名称：宠物智能用品`)
    expect(context).toContain(`candidateId=${CONFLICT_CANDIDATE_ID}｜标题：双审分歧资料`)
    expect(context).toContain('今天是 2026-01-02')
    expect(context).toContain('- knowledge-approvals：入库审批')
    expect(context).toContain('01/02 00:30 热点资讯采集：阀门 · 已完成［情报中心］')
    expect(context).toContain('新增情报资料［情报中心］：01-01 1，01-02 3')
    expect(context).toContain('待处理事项\n- 无')
    expect(context).toContain('没有检索到相关条目。')
    expect(context).toContain('仍待用户确认的操作单')
    expect(context).toContain('通过入库候选「一致高分资料」（工具 decide_knowledge_candidate')
    expect(context).toContain('风险提示：双审分歧')
    expect(context).toContain('助手：你好')
  })

  it('agent 每一步带上工具清单与已执行的工具结果；工具用完后要求直接回答', () => {
    const steps = [
      {
        step: 1,
        entries: [{ name: 'list_intel_topics', arguments: '{}', content: '{"total":0}' }],
      },
    ]
    const withTools = buildAgentStepPrompt({
      context,
      question: '有哪些采集配置？',
      tools: [{ name: 'list_intel_topics', description: '［read］查询', parameters: {} }],
      steps,
    })
    expect(withTools).toContain('## 可调用的工具')
    expect(withTools).toContain('- list_intel_topics［read］查询')
    expect(withTools).toContain(
      '【第 1 步】\n- 【工具结果】list_intel_topics 参数：{}\n  结果：{"total":0}',
    )
    expect(withTools).toContain('## 用户的问题\n有哪些采集配置？\n\n')
    expect(withTools.endsWith('只返回符合 JSON Schema 的结果，不要创建或修改任何文件。')).toBe(true)

    const final = buildAgentStepPrompt({ context, question: 'q', tools: null, steps })
    expect(final).not.toContain('## 可调用的工具')
    expect(final).toContain('工具调用已用完：toolCalls 必须为空数组')
  })

  it('JSON Schema 每个对象都禁止额外属性并列全 required；不允许工具时 toolCalls 最多 0 项', () => {
    const schema = agentStepJsonSchema(true)
    const props = schema.properties as Record<string, { items: Record<string, unknown> }>
    for (const node of [schema, props.toolCalls!.items, props.actions!.items]) {
      expect(node.additionalProperties).toBe(false)
      expect(node.required).toEqual(Object.keys(node.properties as object))
    }
    expect(
      (props.toolCalls!.items.properties as { name: { enum: string[] } }).name.enum,
    ).toHaveLength(24)
    expect(props.toolCalls).not.toHaveProperty('maxItems')
    expect(
      (agentStepJsonSchema(false).properties as Record<string, unknown>).toolCalls,
    ).toMatchObject({ maxItems: 0 })
  })
})

describe('normalizeAssistantReply / parseAgentStep', () => {
  it('截断回答，只保留合法跳转建议，按功能页去重并限制数量', () => {
    const result = normalizeAssistantReply({
      reply: ` ${'答'.repeat(ASSISTANT_REPLY_MAX_CHARS + 5)} `,
      actions: [
        { type: 'navigate', section: 'intel', label: '长'.repeat(40) },
        { type: 'navigate', section: 'intel', label: '重复' },
        { type: 'delete', section: 'intel', label: '删除' },
        { type: 'collect-news', keywords: ['x'], label: '旧版可执行建议', reason: '不再生成' },
        { type: 'navigate', section: 'settings', label: '设置' },
        { type: 'navigate', section: 'knowledge', label: '看知识库' },
        { type: 'navigate', section: 'video-studio', label: '生成' },
        { type: 'navigate', section: 'video-analysis', label: '分析' },
        { type: 'navigate', section: 'knowledge-approvals', label: '审批' },
      ],
    })
    expect(Array.from(result.reply)).toHaveLength(ASSISTANT_REPLY_MAX_CHARS)
    expect(result.actions).toHaveLength(ASSISTANT_MAX_ACTIONS)
    expect(result.actions.every(action => action.type === 'navigate')).toBe(true)
    expect(result.actions[0]).toEqual({
      type: 'navigate',
      section: 'intel',
      label: '长'.repeat(ASSISTANT_ACTION_LABEL_MAX_CHARS),
    })
  })

  it('缺少 actions 时视为没有建议；回答为空或格式不对时报错', () => {
    expect(normalizeAssistantReply({ reply: '好的' })).toEqual({ reply: '好的', actions: [] })
    expect(() => normalizeAssistantReply({ reply: ' ' })).toThrow('空回答')
    expect(() => normalizeAssistantReply({ answer: '好的' })).toThrow('不符合要求')
  })

  it('解析每一步的工具调用请求，缺省时为空数组', () => {
    expect(
      parseAgentStep({
        reply: '',
        toolCalls: [{ name: 'list_intel_topics', arguments: '{}' }],
        actions: [],
      }),
    ).toEqual({
      reply: '',
      actions: [],
      toolCalls: [{ name: 'list_intel_topics', arguments: '{}' }],
    })
    expect(parseAgentStep({ reply: '好的' }).toolCalls).toEqual([])
    expect(() => parseAgentStep({ toolCalls: [] })).toThrow('不符合要求')
  })
})

describe('mergeOverviews', () => {
  it('待办按紧急程度排序，动态按时间倒序截取', () => {
    const todo = (key: string, level: DashboardTodoLevel) => ({
      key,
      section: AppSection.INTEL,
      label: key,
      count: 1,
      level,
    })
    const activity = (id: string, occurredAt: string) => ({
      id,
      section: AppSection.INTEL,
      title: id,
      description: '',
      occurredAt,
    })
    const merged = mergeOverviews(
      [
        {
          ...emptyOverview,
          todos: [todo('info', DashboardTodoLevel.INFO)],
          activities: [activity('old', '2026-01-01T00:00:00.000Z')],
        },
        {
          ...emptyOverview,
          todos: [
            todo('error', DashboardTodoLevel.ERROR),
            todo('warn', DashboardTodoLevel.WARNING),
          ],
          activities: [
            activity('new', '2026-01-03T00:00:00.000Z'),
            activity('mid', '2026-01-02T00:00:00.000Z'),
          ],
        },
      ],
      2,
    )
    expect(merged.todos.map(item => item.key)).toEqual(['error', 'warn', 'info'])
    expect(merged.activities.map(item => item.id)).toEqual(['new', 'mid'])
  })
})
