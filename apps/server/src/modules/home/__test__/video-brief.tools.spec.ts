/**
 * @file 新建脚本对话工具测试
 * @description 验证新建脚本会话的 3 个工具：查看创建选项时合并视频模块的可选项与情报模块的行业采集配置；整理脚本要点写入会话（来源记为对话、记录为 executed 而不是待审阅的提案、返回改动字段与创建前缺少的内容）、改为自由创作时清除外贸字段、本次修改新引入不合法值时整次拒绝不写入、行业不存在时拒绝；提出创意方向替换旧方向并清空已选方向、编号重复时拒绝；会话已转为任务会话后不能再写入；首页会话不能使用这些工具。
 */
import {
  AssistantConversationScope,
  AssistantToolCallStatus,
  AssistantToolName,
  EMPTY_VIDEO_BRIEF_STATE,
  VideoBriefFieldSource,
  type VideoBriefState,
  VideoContentTemplate,
  VideoTradePresetId,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { AssistantVideoBriefService } from '../assistant/video-brief.service'
import type { AssistantConversationEntity } from '../entities/assistant-conversation.entity'
import { HomeToolRegistry } from '../tools/home-tool.registry'
import { InMemoryRepository } from './home.fakes'

const CONVERSATION_ID = '11111111-1111-4111-8111-111111111111'
const TOPIC_ID = '88888888-8888-4888-8888-888888888888'
const SCOPE = {
  kind: AssistantConversationScope.VIDEO_BRIEF,
  conversationId: CONVERSATION_ID,
} as const

const direction = (id: string, title: string) => ({
  id,
  title,
  hook: '开头展示问题',
  structure: ['问题', '解决'],
  sellingPoints: ['省水'],
  shotCount: 3,
})

function setup(brief: VideoBriefState = EMPTY_VIDEO_BRIEF_STATE) {
  const conversations = new InMemoryRepository<AssistantConversationEntity>()
  conversations.seed({
    id: CONVERSATION_ID,
    title: '新建脚本',
    scopeKind: AssistantConversationScope.VIDEO_BRIEF,
    scopeId: null,
    brief,
    lastMessageAt: new Date(),
  })
  const topics = {
    list: jest.fn(async () => ({
      items: [{ id: TOPIC_ID, name: '宠物用品', keywords: ['x'] }],
      total: 1,
      page: 1,
      pageSize: 50,
    })),
    get: jest.fn(async (id: string) => {
      if (id !== TOPIC_ID) throw BusinessException.notFound('行业采集配置', id)
      return { id, name: '宠物用品' }
    }),
  }
  const briefOptions = {
    options: jest.fn(async () => ({
      tradePresets: [{ id: VideoTradePresetId.PRODUCT_OVERVIEW }],
      characters: [{ id: 'c1', name: '小林' }],
    })),
    checkCharacters: jest.fn(async () => []),
  }
  const registry = new HomeToolRegistry(
    topics as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    briefOptions as never,
    new AssistantVideoBriefService(conversations as never),
  )
  const scoped = registry.forScope(SCOPE)
  const stored = (): VideoBriefState => conversations.rows.get(CONVERSATION_ID)!.brief!
  const call = (name: string, rawArgs: unknown) =>
    scoped.invoke({ id: 'm-step-1-0', name, rawArgs })
  return { conversations, registry, scoped, stored, call, topics, briefOptions }
}

describe('新建脚本对话工具', () => {
  it('查看创建选项：合并视频模块的可选项与行业采集配置的 id 和名称', async () => {
    const { call, topics } = setup()
    const result = await call(AssistantToolName.GET_VIDEO_BRIEF_OPTIONS, {})
    expect(topics.list).toHaveBeenCalledWith({ page: 1, pageSize: 50 })
    expect(result.call).toMatchObject({ status: AssistantToolCallStatus.EXECUTED })
    expect(JSON.parse(result.content)).toMatchObject({
      characters: [{ id: 'c1', name: '小林' }],
      topics: [{ id: TOPIC_ID, name: '宠物用品' }],
    })
    expect(result.content).not.toContain('keywords')
  })

  it('整理要点：写入会话并记录来源，直接生效记为 executed，返回改动字段与缺少的内容', async () => {
    const { call, stored } = setup()
    const result = await call(AssistantToolName.PROPOSE_VIDEO_BRIEF, {
      set: { durationSec: 15, placement: 'tiktok-feed', topicId: TOPIC_ID },
      rationale: '用户说投 TikTok',
    })
    expect(result.call).toMatchObject({
      status: AssistantToolCallStatus.EXECUTED,
      resultSummary: '已更新要点：时长、投放位置、行业',
    })
    expect(result.call?.proposal).toBeUndefined()
    expect(stored()).toMatchObject({
      fields: { durationSec: 15, placement: 'tiktok-feed', topicId: TOPIC_ID },
      sources: {
        durationSec: VideoBriefFieldSource.CHAT,
        placement: VideoBriefFieldSource.CHAT,
      },
    })
    expect(JSON.parse(result.content)).toMatchObject({
      changed: ['时长', '投放位置', '行业'],
      missing: ['文案或产品原图至少提供一项'],
    })

    const same = await call(AssistantToolName.PROPOSE_VIDEO_BRIEF, {
      set: { durationSec: 15 },
      rationale: '重复',
    })
    expect(same.call?.resultSummary).toBe('要点没有变化')
  })

  it('改为自由创作时清除外贸字段', async () => {
    const { call, stored } = setup({
      ...EMPTY_VIDEO_BRIEF_STATE,
      fields: {
        inputText: '饮水机',
        contentTemplate: VideoContentTemplate.TRADE_PRODUCT,
        presetId: VideoTradePresetId.PRODUCT_OVERVIEW,
        targetBuyer: '宠物店采购',
      },
      sources: { presetId: VideoBriefFieldSource.USER, targetBuyer: VideoBriefFieldSource.CHAT },
    })
    const result = await call(AssistantToolName.PROPOSE_VIDEO_BRIEF, {
      set: { contentTemplate: VideoContentTemplate.FREE },
      rationale: '用户不做外贸',
    })
    expect(result.call?.status).toBe(AssistantToolCallStatus.EXECUTED)
    expect(stored().fields).toEqual({ inputText: '饮水机', contentTemplate: 'free' })
    expect(stored().sources).toEqual({ contentTemplate: VideoBriefFieldSource.CHAT })
  })

  it('本次修改新引入不合法的值时整次拒绝，不写入；行业不存在时拒绝', async () => {
    const { call, stored } = setup()
    const invalid = await call(AssistantToolName.PROPOSE_VIDEO_BRIEF, {
      set: { inputText: '饮水机', targetBuyer: '宠物店' },
      rationale: '用户说卖给宠物店',
    })
    expect(invalid.call).toMatchObject({
      status: AssistantToolCallStatus.FAILED,
      resultSummary: expect.stringContaining('外贸选项需要先选择外贸预设'),
    })
    expect(stored()).toEqual(EMPTY_VIDEO_BRIEF_STATE)

    const missingTopic = await call(AssistantToolName.PROPOSE_VIDEO_BRIEF, {
      set: { topicId: '99999999-9999-4999-8999-999999999999' },
      rationale: '猜的',
    })
    expect(missingTopic.call?.status).toBe(AssistantToolCallStatus.FAILED)
    expect(stored()).toEqual(EMPTY_VIDEO_BRIEF_STATE)
  })

  it('提出创意方向：替换旧方向并清空已选方向；编号重复时拒绝', async () => {
    const { call, stored } = setup({
      ...EMPTY_VIDEO_BRIEF_STATE,
      directions: [direction('D1', '旧方向'), direction('D2', '旧方向二')],
      selectedDirectionId: 'D1',
    })
    const result = await call(AssistantToolName.PROPOSE_CREATIVE_DIRECTIONS, {
      directions: [direction('D1', '痛点开场'), direction('D2', '产品特写')],
      rationale: '爆款规律 [T1]',
    })
    expect(result.call).toMatchObject({
      status: AssistantToolCallStatus.EXECUTED,
      resultSummary: '提出 2 个创意方向：D1 痛点开场、D2 产品特写',
    })
    expect(stored().directions.map(item => item.title)).toEqual(['痛点开场', '产品特写'])
    expect(stored().selectedDirectionId).toBeNull()

    const duplicated = await call(AssistantToolName.PROPOSE_CREATIVE_DIRECTIONS, {
      directions: [direction('D1', '甲'), direction('D1', '乙')],
      rationale: '重复',
    })
    expect(duplicated.call?.status).toBe(AssistantToolCallStatus.FAILED)
    expect(stored().directions.map(item => item.title)).toEqual(['痛点开场', '产品特写'])
  })

  it('会话已转为任务会话后不能再写入；首页会话不能使用这些工具', async () => {
    const { call, conversations, registry } = setup()
    await conversations.update(
      { id: CONVERSATION_ID },
      { scopeKind: AssistantConversationScope.VIDEO_GENERATION },
    )
    const result = await call(AssistantToolName.PROPOSE_VIDEO_BRIEF, {
      set: { durationSec: 15 },
      rationale: '用户要求',
    })
    expect(result.call).toMatchObject({
      status: AssistantToolCallStatus.FAILED,
      resultSummary: '只有新建脚本会话可以修改脚本要点',
    })
    await expect(
      registry.invoke({ id: 'x', name: AssistantToolName.PROPOSE_VIDEO_BRIEF, rawArgs: {} }),
    ).resolves.toMatchObject({ call: null })
  })
})
