/**
 * @file 首页对话工具 schema 测试
 * @description 验证 24 个对话工具的分级、所属功能页与名称映射完整，入参 schema 都能转换为 JSON Schema 并对合法与非法样例给出正确结果，工具调用轨迹与消息的默认值，以及待确认单确认请求的校验。
 */
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  AppSection,
  ASSISTANT_TOOL_ARGS_SCHEMAS,
  ASSISTANT_TOOL_LABELS,
  ASSISTANT_TOOL_MAX_PAGE_SIZE,
  ASSISTANT_TOOL_SECTIONS,
  ASSISTANT_TOOL_TIERS,
  AssistantMessageSchema,
  AssistantToolCallSchema,
  AssistantToolCallStatus,
  AssistantToolName,
  AssistantToolTier,
  ConfirmAssistantToolCallRequestSchema,
  CreateVideoScriptToolArgsSchema,
  ListSocialVideosToolArgsSchema,
  StartNewsCollectionToolArgsSchema,
  UpdatePublishCopyToolArgsSchema,
  UpsertIntelTopicToolArgsSchema,
} from '../index'

const SAMPLE_UUID = '11111111-1111-4111-8111-111111111111'
const NAMES = Object.values(AssistantToolName)

describe('对话工具映射', () => {
  it('24 个工具都有分级、功能页、名称与入参 schema', () => {
    expect(NAMES).toHaveLength(24)
    for (const name of NAMES) {
      expect(ASSISTANT_TOOL_TIERS[name]).toBeDefined()
      expect(Object.values(AppSection)).toContain(ASSISTANT_TOOL_SECTIONS[name])
      expect(ASSISTANT_TOOL_LABELS[name].length).toBeGreaterThan(0)
      expect(ASSISTANT_TOOL_ARGS_SCHEMAS[name]).toBeDefined()
    }
  })

  it('知识库审批、成片渲染与社媒发布属于 L2', () => {
    const l2 = NAMES.filter(name => ASSISTANT_TOOL_TIERS[name] === AssistantToolTier.L2)
    expect(l2.sort()).toEqual(
      [
        AssistantToolName.DECIDE_KNOWLEDGE_CANDIDATE,
        AssistantToolName.PUBLISH_VIDEO_RENDER,
        AssistantToolName.RENDER_VIDEO_GENERATION,
      ].sort(),
    )
  })

  it('入参 schema 都能按输入侧转换为 object 类型的 JSON Schema', () => {
    for (const name of NAMES) {
      const json = z.toJSONSchema(ASSISTANT_TOOL_ARGS_SCHEMAS[name], { io: 'input' })
      expect(json.type).toBe('object')
    }
  })
})

describe('对话工具入参', () => {
  it('列表工具补齐分页默认值并限制每页条数', () => {
    expect(ListSocialVideosToolArgsSchema.parse({ placement: 'youtube-shorts' })).toEqual({
      placement: 'youtube-shorts',
      sort: 'recent',
      page: 1,
      pageSize: 10,
    })
    expect(
      ListSocialVideosToolArgsSchema.safeParse({ pageSize: ASSISTANT_TOOL_MAX_PAGE_SIZE + 1 })
        .success,
    ).toBe(false)
    expect(ListSocialVideosToolArgsSchema.safeParse({ placement: 'myspace' }).success).toBe(false)
  })

  it('发起资讯采集至少一个关键词；创建脚本需要文案且时长在范围内', () => {
    expect(StartNewsCollectionToolArgsSchema.safeParse({ keywords: [] }).success).toBe(false)
    expect(StartNewsCollectionToolArgsSchema.parse({ keywords: [' cat feeder '] })).toEqual({
      keywords: ['cat feeder'],
    })
    expect(CreateVideoScriptToolArgsSchema.safeParse({ inputText: ' ' }).success).toBe(false)
    expect(
      CreateVideoScriptToolArgsSchema.safeParse({ inputText: '防卡粮', durationSec: 120 }).success,
    ).toBe(false)
    expect(
      CreateVideoScriptToolArgsSchema.parse({ inputText: '防卡粮', durationSec: 20 }),
    ).toEqual({ inputText: '防卡粮', durationSec: 20 })
  })

  it('修改发布文案至少改一项；维护配置的 id 必须是 uuid', () => {
    expect(UpdatePublishCopyToolArgsSchema.safeParse({ id: SAMPLE_UUID }).success).toBe(false)
    expect(
      UpdatePublishCopyToolArgsSchema.safeParse({ id: SAMPLE_UUID, hashtags: ['#pet'] }).success,
    ).toBe(true)
    expect(UpsertIntelTopicToolArgsSchema.safeParse({ id: 'topic-1' }).success).toBe(false)
  })
})

describe('AssistantToolCallSchema & AssistantMessageSchema', () => {
  const call = {
    id: `${SAMPLE_UUID}-step-1-0`,
    toolName: AssistantToolName.RENDER_VIDEO_GENERATION,
    tier: AssistantToolTier.L2,
    title: '提交渲染成片',
    args: { id: SAMPLE_UUID },
    status: AssistantToolCallStatus.PENDING_CONFIRMATION,
    resultSummary: null,
    targetSection: AppSection.VIDEO_STUDIO,
    targetRefId: SAMPLE_UUID,
    executedAt: null,
  }

  it('风险提示默认为空，拒绝未知工具名与状态', () => {
    expect(AssistantToolCallSchema.parse(call).warning).toBeNull()
    expect(AssistantToolCallSchema.safeParse({ ...call, toolName: 'drop_table' }).success).toBe(
      false,
    )
    expect(AssistantToolCallSchema.safeParse({ ...call, status: 'running' }).success).toBe(false)
  })

  it('旧消息没有 toolCalls 时补为空数组', () => {
    const message = AssistantMessageSchema.parse({
      id: SAMPLE_UUID,
      conversationId: SAMPLE_UUID,
      role: 'assistant',
      content: '好的',
      status: 'completed',
      error: null,
      engine: 'mock',
      actions: [],
      running: false,
      interrupted: false,
      createdAt: '2026-12-07T08:00:00.000Z',
      updatedAt: '2026-12-07T08:00:00.000Z',
    })
    expect(message.toolCalls).toEqual([])
  })

  it('确认请求只接受 confirm 与 cancel', () => {
    expect(ConfirmAssistantToolCallRequestSchema.parse({ decision: 'confirm' })).toEqual({
      decision: 'confirm',
    })
    expect(ConfirmAssistantToolCallRequestSchema.safeParse({ decision: 'maybe' }).success).toBe(
      false,
    )
  })
})
