/**
 * @file Agent 记录共享契约测试
 * @description 验证查询范围、执行证据、评分和脱敏字段，禁止通过筛选指定企业。
 */
import { describe, expect, it } from 'vitest'
import {
  AgentCallQuerySchema,
  AgentCallAttemptSchema,
  AgentFeedbackSchema,
} from '../schemas/agent-call.schema'

describe('Agent 记录契约', () => {
  it('分页支持字符串数值，不允许注入企业或未知能力', () => {
    expect(AgentCallQuerySchema.parse({ page: '2', operation: 'draftVideoScript' })).toEqual({
      page: 2,
      pageSize: 20,
      operation: 'draftVideoScript',
    })
    for (const query of [
      { workspaceId: 'override' },
      { subjectId: 'invalid' },
      { status: 'unknown' },
      { operation: 'invoke' },
      { pageSize: 101 },
    ]) {
      expect(AgentCallQuerySchema.safeParse(query).success).toBe(false)
    }
  })
  it('尝试保留引用版本，去掉输入原文，拒绝原始提示词充当摘要', () => {
    const input = {
      attempt: 1,
      provider: 'mock',
      engine: 'mock',
      status: 'running',
      startedAt: '2026-12-17T00:00:00.000Z',
      finishedAt: null,
      inputHash: 'a'.repeat(64),
      promptHash: null,
      outputHash: null,
      policyVersion: 'agent-port-v1',
      reused: null,
      runHash: null,
      errorKind: null,
      retryable: null,
      durationMs: null,
      prompt: 'secret',
      references: [{ entryId: '550e8400-e29b-41d4-a716-446655440000', version: 3 }],
    }
    expect(AgentCallAttemptSchema.parse(input)).not.toHaveProperty('prompt')
    expect(AgentCallAttemptSchema.safeParse({ ...input, promptHash: 'secret' }).success).toBe(false)
    expect(AgentCallAttemptSchema.safeParse({ ...input, attempt: 0 }).success).toBe(false)
  })
  it('反馈支持零分和多维数字指标，禁止自由文本指标和明文事件键泄露', () => {
    const event = {
      kind: 'rating',
      score: 0,
      metrics: { audio: 3 },
      createdAt: '2026-12-17T00:00:00.000Z',
    }
    expect(AgentFeedbackSchema.parse({ ...event, eventKey: 'secret' })).toEqual(event)
    expect(AgentFeedbackSchema.safeParse({ ...event, metrics: { audio: 'bad' } }).success).toBe(
      false,
    )
  })
})
