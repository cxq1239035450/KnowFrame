/**
 * @file 首页纯函数测试
 * @description 验证功能页路由映射、Agent 回答进行中与可重新回答的判断，以及趋势小图坐标计算。
 */
import {
  AppSection,
  type AssistantMessage,
  AssistantMessageRole,
  AssistantMessageStatus,
} from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  buildSparkPoints,
  findRetryableReply,
  formatShortDate,
  hasPendingReply,
  isReplyPending,
  sectionPath,
  toSparkPath,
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

describe('sectionPath', () => {
  it('功能页映射到同名路由', () => {
    expect(sectionPath(AppSection.KNOWLEDGE_APPROVALS)).toBe('/knowledge-approvals')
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

describe('buildSparkPoints', () => {
  const box = { width: 100, height: 50, padding: 5 }

  it('按最大值缩放并均匀分布', () => {
    const points = buildSparkPoints(
      [
        { date: '2026-12-05', value: 0 },
        { date: '2026-12-06', value: 2 },
        { date: '2026-12-07', value: 4 },
      ],
      box,
    )
    expect(points.map(point => [point.x, point.y])).toEqual([
      [5, 45],
      [50, 25],
      [95, 5],
    ])
    expect(toSparkPath(points)).toBe('M5.0,45.0 L50.0,25.0 L95.0,5.0')
  })

  it('全为 0 时贴着底线，单点居中', () => {
    expect(buildSparkPoints([{ date: '2026-12-07', value: 0 }], box)).toEqual([
      { date: '2026-12-07', value: 0, x: 50, y: 45 },
    ])
  })
})

describe('formatShortDate', () => {
  it('去掉年份', () => {
    expect(formatShortDate('2026-12-07')).toBe('12-07')
  })
})
