/**
 * @file 首页对话工具 schema 测试
 * @description 验证 31 个对话工具的分级（含哪些工具需要确认、哪些只能点击卡片确认）、所属功能页与名称映射完整，首页与视频生成任务会话各自可用的工具集，视频草稿工具的入参（镜头编号、图片别名），会话作用范围对旧版接口的兼容，能否用文字回复确认待确认单的判定，入参 schema 都能转换为 JSON Schema 并对合法与非法样例给出正确结果，工具调用轨迹与消息的默认值，以及待确认单确认请求的校验。
 */
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  AppSection,
  ASSISTANT_CLICK_CONFIRM_ONLY_TOOLS,
  ASSISTANT_SCOPE_TOOLS,
  ASSISTANT_TOOL_ARGS_SCHEMAS,
  ASSISTANT_TOOL_LABELS,
  ASSISTANT_TOOL_MAX_PAGE_SIZE,
  ASSISTANT_TOOL_SECTIONS,
  ASSISTANT_TOOL_TIERS,
  ASSISTANT_VIDEO_DRAFT_TOOLS,
  AssistantConversationSchema,
  AssistantConversationScope,
  AssistantMessageSchema,
  AssistantToolCallSchema,
  AssistantToolCallStatus,
  AssistantToolName,
  AssistantToolTier,
  canConfirmTicketsByText,
  ConfirmAssistantToolCallRequestSchema,
  CreateVideoScriptToolArgsSchema,
  GetVideoDraftToolArgsSchema,
  ListSocialVideosToolArgsSchema,
  ListVideoImagesToolArgsSchema,
  StartNewsCollectionToolArgsSchema,
  UpdatePublishCopyToolArgsSchema,
  UpsertIntelTopicToolArgsSchema,
} from '../index'

const SAMPLE_UUID = '11111111-1111-4111-8111-111111111111'
const NAMES = Object.values(AssistantToolName)

describe('对话工具映射', () => {
  it('34 个工具都有分级、功能页、名称与入参 schema', () => {
    expect(NAMES).toHaveLength(34)
    for (const name of NAMES) {
      expect(ASSISTANT_TOOL_TIERS[name]).toBeDefined()
      expect(Object.values(AppSection)).toContain(ASSISTANT_TOOL_SECTIONS[name])
      expect(ASSISTANT_TOOL_LABELS[name].length).toBeGreaterThan(0)
      expect(ASSISTANT_TOOL_ARGS_SCHEMAS[name]).toBeDefined()
    }
  })

  it('维护采集配置、发起采集、修改发布文案、知识库审批、成片渲染与社媒发布属于 L2', () => {
    const l2 = NAMES.filter(name => ASSISTANT_TOOL_TIERS[name] === AssistantToolTier.L2)
    expect(l2.sort()).toEqual(
      [
        AssistantToolName.UPSERT_INTEL_TOPIC,
        AssistantToolName.START_NEWS_COLLECTION,
        AssistantToolName.START_SOCIAL_COLLECTION,
        AssistantToolName.DECIDE_KNOWLEDGE_CANDIDATE,
        AssistantToolName.UPDATE_PUBLISH_COPY,
        AssistantToolName.PUBLISH_VIDEO_RENDER,
        AssistantToolName.RENDER_VIDEO_GENERATION,
      ].sort(),
    )
  })

  it('只能点击卡片确认的工具都是 L2', () => {
    for (const name of ASSISTANT_CLICK_CONFIRM_ONLY_TOOLS) {
      expect(ASSISTANT_TOOL_TIERS[name]).toBe(AssistantToolTier.L2)
    }
  })
})

describe('canConfirmTicketsByText', () => {
  const ticket = (toolName: AssistantToolName) => ({ toolName })

  it('只有恰好一张且不是发布成片的待确认单才能用文字确认', () => {
    expect(canConfirmTicketsByText([ticket(AssistantToolName.RENDER_VIDEO_GENERATION)])).toBe(true)
    expect(canConfirmTicketsByText([ticket(AssistantToolName.START_NEWS_COLLECTION)])).toBe(true)
  })

  it('没有、多张或发布成片的待确认单不能用文字确认', () => {
    expect(canConfirmTicketsByText([])).toBe(false)
    expect(
      canConfirmTicketsByText([
        ticket(AssistantToolName.RENDER_VIDEO_GENERATION),
        ticket(AssistantToolName.UPDATE_PUBLISH_COPY),
      ]),
    ).toBe(false)
    expect(canConfirmTicketsByText([ticket(AssistantToolName.PUBLISH_VIDEO_RENDER)])).toBe(false)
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
      CreateVideoScriptToolArgsSchema.safeParse({ inputText: '防卡粮', durationSec: 1801 }).success,
    ).toBe(false)
    expect(CreateVideoScriptToolArgsSchema.parse({ inputText: '防卡粮', durationSec: 20 })).toEqual(
      { inputText: '防卡粮', durationSec: 20 },
    )
  })

  it('修改发布文案至少改一项；维护配置的 id 必须是 uuid', () => {
    expect(UpdatePublishCopyToolArgsSchema.safeParse({ id: SAMPLE_UUID }).success).toBe(false)
    expect(
      UpdatePublishCopyToolArgsSchema.safeParse({ id: SAMPLE_UUID, hashtags: ['#pet'] }).success,
    ).toBe(true)
    expect(UpsertIntelTopicToolArgsSchema.safeParse({ id: 'topic-1' }).success).toBe(false)
  })
})

describe('会话作用范围的工具集', () => {
  it('首页会话不提供视频草稿工具，视频会话只提供视频草稿只读工具、草稿修改提案与知识库检索', () => {
    const global = ASSISTANT_SCOPE_TOOLS[AssistantConversationScope.GLOBAL]
    const video = ASSISTANT_SCOPE_TOOLS[AssistantConversationScope.VIDEO_GENERATION]
    expect(global).toHaveLength(24)
    for (const name of ASSISTANT_VIDEO_DRAFT_TOOLS) expect(global).not.toContain(name)
    expect([...video].sort()).toEqual(
      [...ASSISTANT_VIDEO_DRAFT_TOOLS, AssistantToolName.SEARCH_KNOWLEDGE].sort(),
    )
    for (const name of video)
      expect(ASSISTANT_TOOL_TIERS[name]).toBe(
        name === AssistantToolName.PROPOSE_VIDEO_DRAFT_PATCH
          ? AssistantToolTier.PROPOSAL
          : AssistantToolTier.READ,
      )
  })
})

describe('视频草稿工具入参', () => {
  it('镜头编号从 1 开始，图片别名统一规整', () => {
    expect(GetVideoDraftToolArgsSchema.parse({})).toEqual({})
    expect(GetVideoDraftToolArgsSchema.parse({ shotNumbers: [3] })).toEqual({ shotNumbers: [3] })
    expect(GetVideoDraftToolArgsSchema.safeParse({ shotNumbers: [0] }).success).toBe(false)
    expect(ListVideoImagesToolArgsSchema.parse({ aliases: ['@r1', 'f'] })).toEqual({
      aliases: ['R1', 'F'],
    })
    expect(ListVideoImagesToolArgsSchema.safeParse({ aliases: [SAMPLE_UUID] }).success).toBe(false)
  })
})

describe('AssistantConversationSchema', () => {
  it('旧版接口没有作用范围时仍然可以解析', () => {
    const base = {
      id: SAMPLE_UUID,
      title: '会话',
      lastMessageAt: '2026-12-07T08:00:00.000Z',
      createdAt: '2026-12-07T08:00:00.000Z',
    }
    expect(AssistantConversationSchema.parse(base).scope).toBeUndefined()
    expect(
      AssistantConversationSchema.parse({
        ...base,
        scope: 'video_generation',
        scopeId: SAMPLE_UUID,
      }).scopeId,
    ).toBe(SAMPLE_UUID)
    expect(AssistantConversationSchema.safeParse({ ...base, scope: 'intel' }).success).toBe(false)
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
