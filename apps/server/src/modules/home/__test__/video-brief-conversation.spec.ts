/**
 * @file 新建脚本会话测试
 * @description 验证新建脚本会话：新建时没有消息、标题为“新建脚本”并带入表单要点，不出现在首页会话列表；保存要点只限新建脚本会话且回答执行中时返回 409；发送消息时附带的要点先保存再投递回答，第一条消息改写标题，其他会话附带要点返回 400；转为任务会话的规则（只能从新建脚本会话转换一次、任务须存在、任务已有创作助手会话或回答执行中时 409，转换后打开该任务的创作助手会话返回同一会话、不再返回要点）；回答时提示词带上要点卡片与回答约束，mock Agent 按问题整理要点、提出创意方向并写回会话；提示词列出字段来源、缺少的内容与选中的方向。
 */
import { Logger } from '@nestjs/common'
import {
  AssistantConversationScope,
  AssistantMessageStatus,
  AssistantToolCallStatus,
  AssistantToolName,
  EMPTY_VIDEO_BRIEF_STATE,
  VideoBriefFieldSource,
  type VideoBriefState,
} from '@knowframe/shared'
import { JobName } from '@enums/queue.enum'
import { MockAgentAdapter } from '@integrations/agent/adapters/mock.adapter'
import { MockLlmAdapter } from '@integrations/llm/adapters/mock.adapter'
import { AssistantProposalService } from '../assistant/assistant-proposal.service'
import { AssistantReplyService } from '../assistant/assistant-reply.service'
import { AssistantToolConfirmService } from '../assistant/assistant-tool-confirm.service'
import { AssistantProcessor } from '../assistant/assistant.processor'
import { AssistantService, VIDEO_BRIEF_DEFAULT_TITLE } from '../assistant/assistant.service'
import { buildVideoBriefContext } from '../assistant/video-brief-prompt'
import { AssistantVideoBriefService } from '../assistant/video-brief.service'
import type { AssistantConversationEntity } from '../entities/assistant-conversation.entity'
import type { AssistantMessageEntity } from '../entities/assistant-message.entity'
import { HomeToolRegistry } from '../tools/home-tool.registry'
import { FakeQueue, fakeConfig, InMemoryRepository } from './home.fakes'

const GENERATION_ID = '66666666-6666-4666-8666-666666666666'
const OTHER_GENERATION_ID = '77777777-7777-4777-8777-777777777777'
const MISSING_GENERATION_ID = '88888888-8888-4888-8888-888888888888'

const FORM_BRIEF: VideoBriefState = {
  ...EMPTY_VIDEO_BRIEF_STATE,
  fields: { durationSec: 20 },
  sources: { durationSec: VideoBriefFieldSource.USER },
}

const replyJob = (messageId: string) =>
  ({
    name: JobName.ASSISTANT_REPLY,
    id: `${messageId}-reply-1`,
    data: { workspaceId: '00000000-0000-4000-8000-000000000001', messageId, attempt: 1 },
  }) as never

describe('新建脚本会话', () => {
  let conversations: InMemoryRepository<AssistantConversationEntity>
  let messages: InMemoryRepository<AssistantMessageEntity>
  let queue: FakeQueue
  let service: AssistantService
  let processor: AssistantProcessor
  let agent: MockAgentAdapter
  let drafts: { titleOf: jest.Mock; context: jest.Mock }

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    jest.spyOn(Logger.prototype, 'warn').mockImplementation()
    jest.spyOn(Logger.prototype, 'error').mockImplementation()
    conversations = new InMemoryRepository<AssistantConversationEntity>()
    messages = new InMemoryRepository<AssistantMessageEntity>()
    queue = new FakeQueue()
    drafts = {
      titleOf: jest.fn(async (id: string) => {
        if (id !== GENERATION_ID && id !== OTHER_GENERATION_ID)
          throw Object.assign(new Error('视频生成任务不存在'), { status: 404 })
        return '宠物饮水机'
      }),
      context: jest.fn(),
    }
    const briefs = new AssistantVideoBriefService(conversations as never)
    const topics = { list: jest.fn(async () => ({ items: [] })), get: jest.fn() }
    const socialVideos = {
      list: jest.fn(async () => ({ items: [], total: 0, page: 1, pageSize: 3 })),
    }
    const registry = new HomeToolRegistry(
      topics as never,
      {} as never,
      socialVideos as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      drafts as never,
      { options: jest.fn(), checkCharacters: jest.fn() } as never,
      briefs,
    )
    const toolConfirm = new AssistantToolConfirmService(messages as never, registry)
    const proposals = new AssistantProposalService(messages as never)
    service = new AssistantService(
      conversations as never,
      messages as never,
      queue as never,
      toolConfirm,
      drafts as never,
      proposals,
      briefs,
    )
    agent = new MockAgentAdapter()
    processor = new AssistantProcessor(
      new AssistantReplyService(
        messages as never,
        conversations as never,
        agent,
        new MockLlmAdapter(),
        { get: jest.fn() } as never,
        { search: jest.fn(async () => []) } as never,
        registry,
        toolConfirm,
        drafts as never,
        proposals,
        fakeConfig({ ASSISTANT_REPLY_TIMEOUT_MS: 7000, ASSISTANT_DRIVER: 'agent' }),
      ),
    )
  })

  afterEach(() => jest.restoreAllMocks())

  const send = { content: '我想给宠物饮水机做个 15 秒的 TikTok 视频', timeZone: 'Asia/Shanghai' }

  it('新建时没有消息、带入表单要点，不出现在首页会话列表', async () => {
    const created = await service.createForVideoBrief({ brief: FORM_BRIEF })
    expect(created).toMatchObject({
      title: VIDEO_BRIEF_DEFAULT_TITLE,
      scope: AssistantConversationScope.VIDEO_BRIEF,
      scopeId: null,
      brief: FORM_BRIEF,
      messages: [],
    })
    await expect(service.createForVideoBrief({})).resolves.toMatchObject({
      brief: EMPTY_VIDEO_BRIEF_STATE,
    })
    await service.create({ content: '首页问题', timeZone: 'UTC' })
    const list = await service.list({ page: 1, pageSize: 20 })
    expect(list.items.map(item => [item.scope, item.brief])).toEqual([
      [AssistantConversationScope.GLOBAL, null],
    ])
  })

  it('保存要点只限新建脚本会话，回答执行中时返回 409', async () => {
    const created = await service.createForVideoBrief({})
    await expect(service.updateBrief(created.id, FORM_BRIEF)).resolves.toMatchObject({
      brief: FORM_BRIEF,
    })
    const global = await service.create({ content: '首页问题', timeZone: 'UTC' })
    await expect(service.updateBrief(global.id, FORM_BRIEF)).rejects.toMatchObject({
      status: 409,
    })

    await service.send(created.id, send)
    await expect(service.updateBrief(created.id, EMPTY_VIDEO_BRIEF_STATE)).rejects.toMatchObject({
      status: 409,
    })
    queue.states.clear()
    await expect(service.updateBrief(created.id, EMPTY_VIDEO_BRIEF_STATE)).resolves.toMatchObject({
      brief: EMPTY_VIDEO_BRIEF_STATE,
    })
  })

  it('发送消息时先保存附带的要点再投递回答，第一条消息改写标题；其他会话附带要点返回 400', async () => {
    const created = await service.createForVideoBrief({})
    const detail = await service.send(created.id, { ...send, brief: FORM_BRIEF })
    expect(detail).toMatchObject({ title: send.content, brief: FORM_BRIEF })
    expect(queue.jobs).toHaveLength(1)

    const global = await service.create({ content: '首页问题', timeZone: 'UTC' })
    queue.states.clear()
    await expect(service.send(global.id, { ...send, brief: FORM_BRIEF })).rejects.toMatchObject({
      status: 400,
    })
    await expect(
      service.create({ content: '首页问题', timeZone: 'UTC', brief: FORM_BRIEF }),
    ).rejects.toMatchObject({ status: 400 })
  })

  it('回答时提示词带上要点卡片，mock Agent 整理要点并写回会话；提到方向时提出创意方向', async () => {
    const answer = jest.spyOn(agent, 'answerAssistant')
    const created = await service.createForVideoBrief({ brief: FORM_BRIEF })
    const first = await service.send(created.id, send)
    await processor.process(replyJob(first.messages[1]!.id))

    const prompt = answer.mock.calls[0]![0].prompt
    expect(prompt).toContain('新建脚本助手')
    expect(prompt).toContain('- 时长（durationSec）：20［用户手填］')
    expect(prompt).toContain('确认创建')
    expect(prompt).not.toContain('首页看板')
    const names = (
      answer.mock.calls[0]![0].outputSchema.properties as {
        toolCalls: { items: { properties: { name: { enum: string[] } } } }
      }
    ).toolCalls.items.properties.name.enum
    expect(names).toContain(AssistantToolName.PROPOSE_VIDEO_BRIEF)
    expect(names).not.toContain(AssistantToolName.CREATE_VIDEO_SCRIPT)

    const reply = messages.rows.get(first.messages[1]!.id)!
    expect(reply.status).toBe(AssistantMessageStatus.COMPLETED)
    expect(reply.actions).toEqual([])
    expect(reply.toolCalls.map(call => [call.toolName, call.status])).toEqual([
      [AssistantToolName.LIST_SOCIAL_VIDEOS, AssistantToolCallStatus.EXECUTED],
      [AssistantToolName.PROPOSE_VIDEO_BRIEF, AssistantToolCallStatus.EXECUTED],
    ])
    const afterFirst = (await service.get(created.id)).brief!
    expect(afterFirst.fields).toMatchObject({
      inputText: send.content,
      durationSec: 15,
      placement: 'tiktok-feed',
    })
    expect(afterFirst.sources.durationSec).toBe(VideoBriefFieldSource.CHAT)

    const second = await service.send(created.id, { ...send, content: '给我几个创意方向' })
    await processor.process(replyJob(second.messages[3]!.id))
    const afterSecond = (await service.get(created.id)).brief!
    expect(afterSecond.directions.map(item => item.id)).toEqual(['D1', 'D2'])
    expect(afterSecond.fields.inputText).toBe(send.content)
  })

  it('转为任务会话：只能从新建脚本会话转换一次，任务须存在，任务已有创作助手会话时 409', async () => {
    const created = await service.createForVideoBrief({ brief: FORM_BRIEF })
    const request = {
      scope: AssistantConversationScope.VIDEO_GENERATION,
      scopeId: GENERATION_ID,
    } as const

    await expect(
      service.convertScope(created.id, { ...request, scopeId: MISSING_GENERATION_ID }),
    ).rejects.toMatchObject({ status: 404 })

    const existing = await service.getOrCreateForVideoGeneration(OTHER_GENERATION_ID)
    await expect(
      service.convertScope(created.id, { ...request, scopeId: OTHER_GENERATION_ID }),
    ).rejects.toMatchObject({ status: 409 })
    await expect(service.convertScope(existing.id, request)).rejects.toMatchObject({ status: 409 })

    await expect(service.convertScope(created.id, request)).resolves.toMatchObject({
      id: created.id,
      scope: AssistantConversationScope.VIDEO_GENERATION,
      scopeId: GENERATION_ID,
      brief: null,
    })
    await expect(service.getOrCreateForVideoGeneration(GENERATION_ID)).resolves.toMatchObject({
      id: created.id,
    })
    await expect(service.convertScope(created.id, request)).rejects.toMatchObject({ status: 409 })
    await expect(service.updateBrief(created.id, FORM_BRIEF)).rejects.toMatchObject({
      status: 409,
    })
    expect(conversations.rows.get(created.id)!.brief).toEqual(FORM_BRIEF)
  })

  it('转为任务会话：回答执行中时返回 409，回答结束后可以转换', async () => {
    const created = await service.createForVideoBrief({ brief: FORM_BRIEF })
    const request = {
      scope: AssistantConversationScope.VIDEO_GENERATION,
      scopeId: GENERATION_ID,
    } as const
    await service.send(created.id, send)
    await expect(service.convertScope(created.id, request)).rejects.toMatchObject({ status: 409 })
    expect(conversations.rows.get(created.id)!.scopeKind).toBe(
      AssistantConversationScope.VIDEO_BRIEF,
    )
    queue.states.clear()
    await expect(service.convertScope(created.id, request)).resolves.toMatchObject({
      scope: AssistantConversationScope.VIDEO_GENERATION,
    })
  })
})

describe('buildVideoBriefContext', () => {
  it('列出字段与来源、缺少的内容、创意方向与选中的方向，以及事实红线与不能创建任务的约束', () => {
    const prompt = buildVideoBriefContext({
      brief: {
        fields: { inputText: '宠物饮水机\n静音', clipAudio: true, characterIds: [] },
        sources: { inputText: VideoBriefFieldSource.CHAT, clipAudio: VideoBriefFieldSource.USER },
        directions: [
          {
            id: 'D1',
            title: '痛点开场',
            hook: '猫不爱喝水',
            structure: ['痛点', '解决'],
            sellingPoints: ['静音'],
            shotCount: 3,
          },
        ],
        selectedDirectionId: 'D1',
        hasImage: false,
        hasFirstFrame: false,
      },
      history: [],
      knowledge: [],
      now: new Date('2026-01-01T00:00:00.000Z'),
      timeZone: 'Asia/Shanghai',
    })
    expect(prompt).toContain('- 文案与卖点（inputText）：宠物饮水机 / 静音［对话中整理］')
    expect(prompt).toContain('- 原生声音（clipAudio）：是［用户手填］')
    expect(prompt).not.toContain('characterIds')
    expect(prompt).toContain('产品原图：未上传')
    expect(prompt).toContain('- D1（用户已选中）')
    expect(prompt).toContain('开头：猫不爱喝水')
    expect(prompt).toContain('外贸事实红线')
    expect(prompt).toContain('每轮最多追问 1～2 个问题')
    expect(prompt).toContain('严禁声称已经创建任务')
    expect(prompt).toContain('没有缺少的内容')

    const empty = buildVideoBriefContext({
      brief: EMPTY_VIDEO_BRIEF_STATE,
      history: [],
      knowledge: null,
      now: new Date(),
      timeZone: 'UTC',
    })
    expect(empty).toContain('还没有填写任何要点')
    expect(empty).toContain('- 文案或产品原图至少提供一项')
    expect(empty).toContain('还没有提出创意方向')
  })
})
