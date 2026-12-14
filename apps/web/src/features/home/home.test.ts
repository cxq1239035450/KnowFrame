/**
 * @file 首页纯函数测试
 * @description 验证看板趋势匹配、最近会话筛选、功能页路由映射、看板数字与待办落到具体子视图、Agent 回答进行中与可重新回答的判断，待处理事项交给 Agent 时的指令与日期格式。
 */
import {
  AppSection,
  type AssistantMessage,
  AssistantMessageRole,
  AssistantMessageStatus,
  DashboardTodoLevel,
} from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  filterConversations,
  groupDashboardMetrics,
  findRetryableReply,
  formatShortDate,
  hasPendingReply,
  isReplyPending,
  sectionPath,
  todoPrompt,
  dashboardLink,
} from './home'

function message(overrides: Partial<AssistantMessage>): AssistantMessage {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    conversationId: '00000000-0000-4000-8000-000000000000',
    role: AssistantMessageRole.ASSISTANT,
    content: '',
    status: AssistantMessageStatus.COMPLETED,
    error: null,
    engine: null,
    actions: [],
    toolCalls: [],
    running: false,
    interrupted: false,
    createdAt: '2026-12-07T00:00:00.000Z',
    updatedAt: '2026-12-07T00:00:00.000Z',
    ...overrides,
  }
}

const user = message({ role: AssistantMessageRole.USER })

describe('groupDashboardMetrics', () => {
  const metrics = ['intel.items', 'intel.socialVideos', 'intel.collections'].map(key => ({
    key,
    section: AppSection.INTEL,
    label: key,
    value: 42,
    hint: null,
  }))
  it('按相同统计口径匹配，不重复显示，缺失或空趋势仍可访问', () => {
    const trends = metrics.map(({ key, label, section }) => ({
      key,
      label,
      section,
      points: key === 'intel.items' ? [{ date: '2026-02-01', value: 7 }] : [],
    }))
    const { highlights, remaining } = groupDashboardMetrics(metrics, trends)
    expect(highlights).toEqual([{ metric: metrics[0], trend: trends[0] }])
    expect(remaining).toEqual(metrics.slice(1))
    expect(groupDashboardMetrics(metrics, [])).toEqual({ highlights: [], remaining: metrics })
  })
})

describe('filterConversations', () => {
  const recent = ['TikTok 新品', '视频脚本', '复核 tiktok 采集'].map((title, index) => ({
    title,
    id: String(index),
    createdAt: user.createdAt,
    lastMessageAt: user.createdAt,
  }))
  it('忽略两端空格与英文大小写，保留最近排序', () => {
    expect(filterConversations(recent, '  TikTok ').map(item => item.id)).toEqual(['0', '2'])
    expect(filterConversations(recent, '脚本')).toEqual([recent[1]])
  })
  it('空白查询恢复全部，无匹配返回空列表', () => {
    expect(filterConversations(recent, ' ')).toEqual(recent)
    expect(filterConversations(recent, '不存在')).toEqual([])
  })
})

describe('sectionPath', () => {
  it('功能页映射到同名路由', () => {
    expect(sectionPath(AppSection.KNOWLEDGE_APPROVALS)).toBe('/knowledge-approvals')
  })
})

describe('dashboardLink', () => {
  it('已知标识落到具体子视图与筛选', () => {
    expect(dashboardLink({ key: 'intel.failedCollections', section: AppSection.INTEL })).toBe(
      '/intel?tab=collections',
    )
    expect(dashboardLink({ key: 'intel.failedPersonas', section: AppSection.INTEL })).toBe(
      '/intel?tab=personas',
    )
    expect(
      dashboardLink({
        key: 'knowledge.pendingCandidates',
        section: AppSection.KNOWLEDGE_APPROVALS,
      }),
    ).toBe('/knowledge-approvals?status=pending')
    expect(
      dashboardLink({ key: 'knowledge.failedCandidates', section: AppSection.KNOWLEDGE_APPROVALS }),
    ).toBe('/knowledge-approvals?status=failed')
    expect(
      dashboardLink({ key: 'video.failedPublications', section: AppSection.VIDEO_STUDIO }),
    ).toBe('/video-publishing?tab=publish')
  })

  it('未知标识回到功能页', () => {
    expect(dashboardLink({ key: 'intel.newMetric', section: AppSection.INTEL })).toBe('/intel')
  })
})

describe('isReplyPending / hasPendingReply', () => {
  it('回答中且未中断才继续轮询', () => {
    expect(isReplyPending(message({ status: AssistantMessageStatus.RUNNING, running: true }))).toBe(
      true,
    )
    expect(
      isReplyPending(message({ status: AssistantMessageStatus.RUNNING, interrupted: true })),
    ).toBe(false)
    expect(isReplyPending(message({ status: AssistantMessageStatus.FAILED }))).toBe(false)
    expect(hasPendingReply(undefined)).toBe(false)
    expect(hasPendingReply([user, message({ status: AssistantMessageStatus.RUNNING })])).toBe(true)
  })
})

describe('findRetryableReply', () => {
  it('最后一条失败或中断的回答可以重新回答', () => {
    const failed = message({ status: AssistantMessageStatus.FAILED })
    const stuck = message({ status: AssistantMessageStatus.RUNNING, interrupted: true })
    expect(findRetryableReply([user, failed])).toBe(failed)
    expect(findRetryableReply([user, stuck])).toBe(stuck)
  })

  it('已完成、进行中或不是最后一条时不能重新回答', () => {
    expect(findRetryableReply([user, message({})])).toBeUndefined()
    expect(
      findRetryableReply([user, message({ status: AssistantMessageStatus.RUNNING })]),
    ).toBeUndefined()
    expect(
      findRetryableReply([message({ status: AssistantMessageStatus.FAILED }), user]),
    ).toBeUndefined()
    expect(findRetryableReply([])).toBeUndefined()
  })
})

describe('todoPrompt', () => {
  it('带上事项与所在功能页，并要求高影响操作生成待确认单', () => {
    const prompt = todoPrompt({
      key: 'pending-candidates',
      level: DashboardTodoLevel.WARNING,
      label: '3 条入库候选待审批',
      count: 3,
      section: AppSection.KNOWLEDGE_APPROVALS,
    })
    expect(prompt).toContain('3 条入库候选待审批')
    expect(prompt).toContain('入库审批')
    expect(prompt).toContain('待确认单')
  })
})
describe('formatShortDate', () => {
  it('去掉年份', () => {
    expect(formatShortDate('2026-12-07')).toBe('12-07')
  })
})
