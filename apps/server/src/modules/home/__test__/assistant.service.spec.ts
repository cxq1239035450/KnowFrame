/**
 * @file 首页助手会话与回答测试
 * @description 验证会话的新建（标题取第一条消息、写入问题与 running 回答并投递确定性 jobId）、上一条回答执行中时拒绝发送、中断的回答在发送新消息时标记失败、重新回答的条件（只限最后一条、未完成、未在执行）与 attempt 递增、投递失败标记 failed；回答任务的执行（带上看板、知识库与对话历史调用 Agent → 回写 completed）、知识库检索失败时继续回答、过期任务跳过、Agent 失败时标记 failed；多步工具循环（agent 与 llm 两种驱动：只读查询与 L1 直接执行、L2 只登记待确认单、参数校验失败记录 failed、最多 4 步）；待确认单经接口确认（并发确认只执行一次）、取消后不能再确认、用户回复“确认执行”时直接执行上一条回答中唯一的待确认单（多张或发布成片时不执行、提示点击卡片，回复“取消”仍全部取消）、发起采集只登记待确认单；视频生成任务的创作助手会话（同一任务唯一、并发打开返回先写入的会话、不进首页列表、提示词只含本任务摘要且不含图片 id、工具集只有视频草稿只读工具、草稿修改提案与知识库检索，首页会话也不能用视频草稿工具；同一回答只保留最后一份提案，新提案让旧提案失效，提案处理结果回传下一轮）；对话中创建的脚本落定后在原会话追加渲染待确认单（每次创建只跟进一次，失败时追加失败说明）。
 */
import { Logger } from '@nestjs/common'
import {
  AppSection,
  AssistantActionExecutionStatus,
  AssistantConversationScope,
  AssistantToolCallStatus,
  AssistantToolName,
  AssistantToolDecision,
  AssistantActionType,
  AssistantProposalDecision,
  AssistantMessageRole,
  AssistantMessageStatus,
  type Dashboard,
  EMPTY_CANDIDATE_AUDIT,
  EMPTY_SCORECARD_AUDIT,
  PublishMarket,
} from '@knowframe/shared'
import { QueryFailedError } from 'typeorm'
import { JobName } from '@enums/queue.enum'
import { MockAgentAdapter } from '@integrations/agent/adapters/mock.adapter'
import { MockLlmAdapter } from '@integrations/llm/adapters/mock.adapter'
import { AssistantReplyService, TOOL_CONFIRM_ENGINE } from '../assistant/assistant-reply.service'
import {
  AssistantScriptFollowUpService,
  followUpMessageId,
  SCRIPT_FOLLOW_UP_ENGINE,
} from '../assistant/assistant-script-follow-up.service'
import { AssistantProposalService } from '../assistant/assistant-proposal.service'
import { AssistantToolConfirmService } from '../assistant/assistant-tool-confirm.service'
import { AssistantProcessor } from '../assistant/assistant.processor'
import { AssistantService, toConversationTitle } from '../assistant/assistant.service'
import { AssistantVideoBriefService } from '../assistant/video-brief.service'
import type { AssistantConversationEntity } from '../entities/assistant-conversation.entity'
import type { AssistantMessageEntity } from '../entities/assistant-message.entity'
import { HomeToolRegistry } from '../tools/home-tool.registry'
import { FakeQueue, fakeConfig, InMemoryRepository } from './home.fakes'

const DASHBOARD: Dashboard = {
  metrics: [
    {
      key: 'knowledge.pendingCandidates',
      section: AppSection.KNOWLEDGE_APPROVALS,
      label: '待审批候选',
      value: 7,
      hint: null,
    },
  ],
  todos: [],
  activities: [],
  trends: [],
  scorecardAudit: EMPTY_SCORECARD_AUDIT,
  candidateAudit: EMPTY_CANDIDATE_AUDIT,
  timeZone: 'Asia/Shanghai',
  generatedAt: '2026-01-01T00:00:00.000Z',
}

const CANDIDATE_ID = '55555555-5555-4555-8555-555555555555'
const GENERATION_ID = '66666666-6666-4666-8666-666666666666'

const pendingCandidate = {
  id: CANDIDATE_ID,
  title: '宠物饮水机测评',
  status: 'pending',
  source: 'intel',
  kind: 'source',
  assessment: null,
  scorecard: null,
}

/** 情报、知识库与视频模块导出服务的替身，只实现工具用到的方法 */
function fakeBusinessServices() {
  const page = (items: unknown[]) => ({ items, total: items.length, page: 1, pageSize: 10 })
  return {
    topics: {
      list: jest.fn(async () => page([])),
      get: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    items: { list: jest.fn(async () => page([])) },
    socialVideos: {
      list: jest.fn(async () =>
        page([{ id: 'v1', placement: 'youtube-shorts', title: '爆款一', metrics: { views: 100 } }]),
      ),
      get: jest.fn(),
    },
    personas: { list: jest.fn(async () => page([])), regenerate: jest.fn() },
    collections: { get: jest.fn(), create: jest.fn(), createSocial: jest.fn() },
    search: { search: jest.fn(async () => []) },
    candidates: {
      list: jest.fn(async () => page([])),
      get: jest.fn(async () => pendingCandidate),
      decide: jest.fn(async () => ({ ...pendingCandidate, status: 'approved' })),
      retryAssessment: jest.fn(),
    },
    generations: {
      list: jest.fn(async () => page([])),
      get: jest.fn(),
      create: jest.fn(async (request: { durationSec: number; placement: string }) => ({
        id: GENERATION_ID,
        status: 'pending',
        placement: request.placement,
        durationSec: request.durationSec,
        scriptReview: { status: 'pending', scorecard: null },
      })),
      render: jest.fn(),
    },
    publications: { list: jest.fn(async () => page([])), stats: jest.fn(), create: jest.fn() },
    drafts: {
      titleOf: jest.fn(async () => '宠物饮水机 15 秒短视频'),
      context: jest.fn(async () => DRAFT_CONTEXT),
      getDraft: jest.fn(async () => ({ draftRevision: 3, totalShots: 1, shots: [] })),
      proposeDraftPatch: jest.fn(),
    },
  }
}

const IMAGE_ID = 'f7d707d0-2822-4015-8120-d6d12368620a'

const DRAFT_CONTEXT = {
  brief: ['- 标题：宠物饮水机', '- 时长 15 秒，输出语言 en'],
  draftRevision: 3,
  running: false,
  trade: true,
  outputLanguage: 'en',
  shots: ['- S1 0–3s｜画面：饮水机特写｜字幕：Fresh water｜配图：R1 产品正面'],
  images: ['- R1 “产品正面”（参考图，上传）'],
  review: ['- 结论：需修改，66 分；对应当前草稿', '- 问题［major］S1 素材：画面太暗'],
}

const replyJob = (messageId: string, attempt: number) =>
  ({
    name: JobName.ASSISTANT_REPLY,
    id: `${messageId}-reply-${attempt}`,
    data: { workspaceId: '00000000-0000-4000-8000-000000000001', messageId, attempt },
  }) as never

describe('首页助手', () => {
  let conversations: InMemoryRepository<AssistantConversationEntity>
  let messages: InMemoryRepository<AssistantMessageEntity>
  let queue: FakeQueue
  let service: AssistantService
  let agent: MockAgentAdapter
  let dashboard: { get: jest.Mock }
  let search: { search: jest.Mock }
  let processor: AssistantProcessor
  let business: ReturnType<typeof fakeBusinessServices>
  let registry: HomeToolRegistry
  let toolConfirm: AssistantToolConfirmService
  let llm: MockLlmAdapter
  let buildProcessor: (driver: 'agent' | 'llm') => AssistantProcessor
  let proposals: AssistantProposalService

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    jest.spyOn(Logger.prototype, 'warn').mockImplementation()
    jest.spyOn(Logger.prototype, 'error').mockImplementation()
    conversations = new InMemoryRepository<AssistantConversationEntity>()
    messages = new InMemoryRepository<AssistantMessageEntity>()
    queue = new FakeQueue()
    business = fakeBusinessServices()
    registry = new HomeToolRegistry(
      business.topics as never,
      business.items as never,
      business.socialVideos as never,
      business.personas as never,
      business.collections as never,
      business.search as never,
      business.candidates as never,
      business.generations as never,
      business.publications as never,
      business.drafts as never,
      {} as never,
      new AssistantVideoBriefService(conversations as never),
    )
    toolConfirm = new AssistantToolConfirmService(messages as never, registry)
    proposals = new AssistantProposalService(messages as never)
    service = new AssistantService(
      conversations as never,
      messages as never,
      queue as never,
      toolConfirm,
      business.drafts as never,
      proposals,
      new AssistantVideoBriefService(conversations as never),
    )
    agent = new MockAgentAdapter()
    llm = new MockLlmAdapter()
    dashboard = { get: jest.fn(async () => DASHBOARD) }
    search = {
      search: jest.fn(async () => [
        {
          entryId: '00000000-0000-4000-8000-000000000001',
          version: 2,
          title: '爆款规律',
          excerpt: '开头 3 秒展示结果',
          score: 0.9,
          citation: {
            entryId: '00000000-0000-4000-8000-000000000001',
            version: 2,
            title: '爆款规律',
            sourceUrl: null,
          },
        },
      ]),
    }
    buildProcessor = driver =>
      new AssistantProcessor(
        new AssistantReplyService(
          messages as never,
          conversations as never,
          agent,
          llm,
          dashboard as never,
          search as never,
          registry,
          toolConfirm,
          business.drafts as never,
          proposals,
          fakeConfig({ ASSISTANT_REPLY_TIMEOUT_MS: 7000, ASSISTANT_DRIVER: driver }),
        ),
      )
    processor = buildProcessor('agent')
  })

  afterEach(() => jest.restoreAllMocks())

  const send = { content: '今天有哪些待处理事项？', timeZone: 'Asia/Shanghai' }

  it('会话标题取第一条消息的第一行并截断', () => {
    expect(toConversationTitle('\n  最近 7 天   采集情况\n第二行')).toBe('最近 7 天 采集情况')
    expect(toConversationTitle('长'.repeat(50))).toBe(`${'长'.repeat(40)}…`)
  })

  it('新建会话：写入问题与 running 回答，按确定性 jobId 投递', async () => {
    const detail = await service.create(send)

    expect(detail.title).toBe('今天有哪些待处理事项？')
    expect(detail.messages.map(m => [m.role, m.status, m.running])).toEqual([
      [AssistantMessageRole.USER, AssistantMessageStatus.COMPLETED, false],
      [AssistantMessageRole.ASSISTANT, AssistantMessageStatus.RUNNING, true],
    ])
    const reply = detail.messages[1]!
    expect(queue.jobs).toEqual([
      expect.objectContaining({
        name: JobName.ASSISTANT_REPLY,
        data: { messageId: reply.id, attempt: 1 },
        opts: expect.objectContaining({ jobId: `${reply.id}-reply-1`, attempts: 1 }),
      }),
    ])
    expect((await service.list({ page: 1, pageSize: 20 })).total).toBe(1)
  })

  it('上一条回答仍在执行时拒绝发送；中断的回答在发送新消息时标记失败', async () => {
    const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 0, 1))
    try {
      const detail = await service.create(send)
      await expect(service.send(detail.id, send)).rejects.toMatchObject({ status: 409 })

      queue.states.clear()
      const interrupted = await service.get(detail.id)
      expect(interrupted.messages[1]).toMatchObject({ running: false, interrupted: true })

      const next = await service.send(detail.id, { ...send, content: '再问一次' })
      expect(next.messages.map(m => m.status)).toEqual([
        AssistantMessageStatus.COMPLETED,
        AssistantMessageStatus.FAILED,
        AssistantMessageStatus.COMPLETED,
        AssistantMessageStatus.RUNNING,
      ])
      expect(next.messages[1]?.error).toContain('中断')
      expect(Date.parse(next.messages[2]!.createdAt)).toBeGreaterThan(
        Date.parse(next.messages[1]!.createdAt),
      )
    } finally {
      clock.mockRestore()
    }
  })

  it('重新回答：只限最后一条未完成且不在执行的回答，attempt 递增', async () => {
    const detail = await service.create(send)
    const reply = detail.messages[1]!
    await expect(service.retry(reply.id)).rejects.toMatchObject({ status: 409 })
    await expect(service.retry(detail.messages[0]!.id)).rejects.toMatchObject({ status: 404 })

    await messages.update({ id: reply.id }, { status: AssistantMessageStatus.FAILED, error: 'x' })
    const retried = await service.retry(reply.id)
    expect(retried.messages[1]).toMatchObject({
      status: AssistantMessageStatus.RUNNING,
      error: null,
    })
    expect(messages.rows.get(reply.id)?.attempt).toBe(2)
    expect(queue.jobs.map(job => job.opts.jobId)).toEqual([
      `${reply.id}-reply-1`,
      `${reply.id}-reply-2`,
    ])

    await messages.update({ id: reply.id }, { status: AssistantMessageStatus.COMPLETED })
    await expect(service.retry(reply.id)).rejects.toMatchObject({ status: 409 })
  })

  it('投递失败时把回答标记为 failed', async () => {
    queue.add.mockRejectedValueOnce(new Error('redis down'))
    await expect(service.create(send)).rejects.toThrow('redis down')
    const [reply] = [...messages.rows.values()].filter(
      m => m.role === AssistantMessageRole.ASSISTANT,
    )
    expect(reply).toMatchObject({
      status: AssistantMessageStatus.FAILED,
      error: '下发任务失败：redis down',
    })
  })

  it('回答任务：带上看板、知识库与对话历史调用 Agent，回写 completed', async () => {
    const answer = jest.spyOn(agent, 'answerAssistant')
    const first = await service.create({ ...send, content: '第一个问题' })
    await processor.process(replyJob(first.messages[1]!.id, 1))
    const detail = await service.send(first.id, send)
    const reply = detail.messages[3]!

    await expect(processor.process(replyJob(reply.id, 1))).resolves.toEqual({
      messageId: reply.id,
      skipped: false,
    })

    expect(dashboard.get).toHaveBeenCalledWith('Asia/Shanghai')
    expect(search.search).toHaveBeenLastCalledWith({ query: send.content, topK: 5 })
    const input = answer.mock.calls[1]![0]
    expect(input).toMatchObject({ idempotencyKey: `${reply.id}-reply-1-step-1`, timeoutMs: 7000 })
    expect(input.prompt).toContain('## 用户的问题\n今天有哪些待处理事项？')
    expect(input.prompt).toContain('用户：第一个问题')
    expect(input.prompt).toContain('[K1] 爆款规律')
    expect(input.prompt).toContain('待审批候选：7［入库审批］')
    const saved = messages.rows.get(reply.id)
    expect(saved).toMatchObject({ status: AssistantMessageStatus.COMPLETED, engine: 'mock' })
    expect(saved?.content).toContain('模拟 Agent')
    expect(saved?.actions).toEqual([
      { type: 'navigate', section: AppSection.INTEL, label: '查看相关页面' },
    ])
    expect(saved?.toolCalls).toEqual([])
  })

  it('知识库检索失败时不带知识库资料继续回答', async () => {
    search.search.mockRejectedValueOnce(new Error('embedding down'))
    const answer = jest.spyOn(agent, 'answerAssistant')
    const detail = await service.create(send)
    await processor.process(replyJob(detail.messages[1]!.id, 1))
    expect(answer.mock.calls[0]![0].prompt).toContain('知识库检索暂时不可用')
    expect(messages.rows.get(detail.messages[1]!.id)?.status).toBe(AssistantMessageStatus.COMPLETED)
  })

  it('attempt 不一致、已完成或已删除的回答任务直接跳过', async () => {
    const answer = jest.spyOn(agent, 'answerAssistant')
    const detail = await service.create(send)
    const replyId = detail.messages[1]!.id
    await expect(processor.process(replyJob(replyId, 2))).resolves.toEqual({
      messageId: replyId,
      skipped: true,
    })
    await service.remove(detail.id)
    messages.rows.delete(replyId)
    await expect(processor.process(replyJob(replyId, 1))).resolves.toMatchObject({ skipped: true })
    expect(answer).not.toHaveBeenCalled()
  })

  it('Agent 返回空回答时标记 failed 并抛给队列', async () => {
    jest.spyOn(agent, 'answerAssistant').mockResolvedValueOnce({
      output: { reply: '  ', actions: [] },
      engine: 'mock',
      durationMs: 1,
    })
    const detail = await service.create(send)
    const replyId = detail.messages[1]!.id
    await expect(processor.process(replyJob(replyId, 1))).rejects.toThrow('空回答')
    expect(messages.rows.get(replyId)).toMatchObject({
      status: AssistantMessageStatus.FAILED,
      error: 'Agent 返回了空回答',
    })
  })

  it('记录建议操作执行结果：成功状态幂等，拒绝跳转操作或把已成功覆盖为失败', async () => {
    const detail = await service.create(send)
    const replyId = detail.messages[1]!.id
    await messages.update(
      { id: replyId },
      {
        status: AssistantMessageStatus.COMPLETED,
        content: '建议发起采集',
        actions: [
          {
            type: AssistantActionType.COLLECT_NEWS,
            topicId: null,
            keywords: ['宠物饮水机'],
            market: PublishMarket.GLOBAL,
            language: null,
            label: '采集资讯',
            reason: '补充行业热点',
            execution: {
              status: AssistantActionExecutionStatus.PENDING,
              resultSummary: null,
              executedAt: null,
            },
          },
          { type: AssistantActionType.NAVIGATE, section: AppSection.INTEL, label: '去情报页' },
        ],
      },
    )

    await expect(
      service.recordActionExecution(replyId, 1, {
        status: AssistantActionExecutionStatus.SUCCEEDED,
        resultSummary: '已跳转',
      }),
    ).rejects.toMatchObject({ status: 409 })

    const failedOnce = await service.recordActionExecution(replyId, 0, {
      status: AssistantActionExecutionStatus.FAILED,
      resultSummary: '网络超时',
    })
    expect(failedOnce.messages[1]?.actions[0]).toMatchObject({
      execution: { status: 'failed', resultSummary: '网络超时' },
    })

    const succeeded = await service.recordActionExecution(replyId, 0, {
      status: AssistantActionExecutionStatus.SUCCEEDED,
      resultSummary: '已创建批次',
    })
    expect(succeeded.messages[1]?.actions[0]).toMatchObject({
      execution: { status: 'succeeded', resultSummary: '已创建批次' },
    })

    // 重复回报成功保持幂等，试图覆盖为失败则返回 409
    await expect(
      service.recordActionExecution(replyId, 0, {
        status: AssistantActionExecutionStatus.SUCCEEDED,
        resultSummary: '已创建批次',
      }),
    ).resolves.toBeDefined()
    await expect(
      service.recordActionExecution(replyId, 0, {
        status: AssistantActionExecutionStatus.FAILED,
        resultSummary: '回退失败',
      }),
    ).rejects.toMatchObject({ status: 409 })
  })

  /** 新建会话并执行回答任务，返回回答 id */
  async function ask(
    content: string,
    runner = processor,
  ): Promise<{ id: string; replyId: string }> {
    const detail = await service.create({ ...send, content })
    const replyId = detail.messages[1]!.id
    await runner.process(replyJob(replyId, 1))
    return { id: detail.id, replyId }
  }

  it('agent 驱动多步工具循环：先并行只读查询，再直接执行明确要求的 L1 任务，最后回答', async () => {
    const answer = jest.spyOn(agent, 'answerAssistant')
    const { replyId } = await ask('看看 shorts 爆款，然后帮我创建一个 15 秒的视频脚本')

    expect(answer.mock.calls.map(call => call[0].idempotencyKey)).toEqual([
      `${replyId}-reply-1-step-1`,
      `${replyId}-reply-1-step-2`,
      `${replyId}-reply-1-step-3`,
    ])
    expect(answer.mock.calls[1]![0].prompt).toContain('【工具结果】list_social_videos')
    expect(business.socialVideos.list).toHaveBeenCalledWith(
      expect.objectContaining({ placement: 'youtube-shorts', page: 1, pageSize: 3 }),
    )
    expect(business.generations.create).toHaveBeenCalledWith(
      expect.objectContaining({ durationSec: 15, placement: 'youtube-shorts' }),
    )
    const saved = messages.rows.get(replyId)!
    expect(saved.status).toBe(AssistantMessageStatus.COMPLETED)
    expect(saved.toolCalls.map(call => [call.id, call.toolName, call.tier, call.status])).toEqual([
      [`${replyId}-step-1-0`, 'list_social_videos', 'read', AssistantToolCallStatus.EXECUTED],
      [`${replyId}-step-2-0`, 'create_video_script', 'L1', AssistantToolCallStatus.EXECUTED],
    ])
    expect(saved.toolCalls[1]).toMatchObject({
      targetSection: AppSection.VIDEO_STUDIO,
      targetRefId: GENERATION_ID,
      resultSummary:
        '已创建视频脚本任务（youtube-shorts，15 秒），脚本写好后会在对话中提醒你完成生成前审核',
    })
    expect(saved.content).toContain('list_social_videos → create_video_script')
  })

  describe('创作助手会话', () => {
    const scriptedAgent = (toolCalls: Array<{ name: string; arguments: string }>) =>
      jest.spyOn(agent, 'answerAssistant').mockImplementation(async input => {
        const schema = input.outputSchema.properties as { toolCalls: { maxItems?: number } }
        const last =
          schema.toolCalls.maxItems === 0 || input.prompt.includes('## 本轮已执行的工具调用')
        return {
          output: { reply: last ? '已查看' : '', toolCalls: last ? [] : toolCalls, actions: [] },
          engine: 'mock',
          durationMs: 1,
        }
      })

    it('同一任务只有一个会话，标题取任务标题，不出现在首页会话列表', async () => {
      await service.create(send)
      const opened = await service.getOrCreateForVideoGeneration(GENERATION_ID)
      expect(opened).toMatchObject({
        title: '宠物饮水机 15 秒短视频',
        scope: AssistantConversationScope.VIDEO_GENERATION,
        scopeId: GENERATION_ID,
        messages: [],
      })
      await expect(service.getOrCreateForVideoGeneration(GENERATION_ID)).resolves.toMatchObject({
        id: opened.id,
      })
      expect(business.drafts.titleOf).toHaveBeenCalledTimes(1)
      const list = await service.list({ page: 1, pageSize: 20 })
      expect(list.total).toBe(1)
      expect(list.items[0]).toMatchObject({
        scope: AssistantConversationScope.GLOBAL,
        scopeId: null,
      })
    })

    it('并发打开时唯一约束冲突，返回先写入的会话', async () => {
      const winnerId = '99999999-9999-4999-8999-999999999999'
      jest.spyOn(conversations, 'insert').mockImplementationOnce(async () => {
        conversations.seed({
          id: winnerId,
          title: '先写入',
          scopeKind: AssistantConversationScope.VIDEO_GENERATION,
          scopeId: GENERATION_ID,
          lastMessageAt: new Date(),
        })
        throw new QueryFailedError('INSERT', [], Object.assign(new Error('dup'), { code: '23505' }))
      })
      await expect(service.getOrCreateForVideoGeneration(GENERATION_ID)).resolves.toMatchObject({
        id: winnerId,
      })
      expect(conversations.rows.size).toBe(1)
    })

    it('任务不存在时不建会话', async () => {
      business.drafts.titleOf.mockRejectedValueOnce(new Error('视频生成任务不存在'))
      await expect(service.getOrCreateForVideoGeneration(GENERATION_ID)).rejects.toThrow('不存在')
      expect(conversations.rows.size).toBe(0)
    })

    it('回答只带本任务的草稿、图片与审核摘要，工具只有视频草稿只读工具、修改提案与知识库检索', async () => {
      const answer = scriptedAgent([
        { name: AssistantToolName.GET_VIDEO_DRAFT, arguments: '{"shotNumbers":[1]}' },
        { name: AssistantToolName.CREATE_VIDEO_SCRIPT, arguments: '{"durationSec":15}' },
      ])
      const opened = await service.getOrCreateForVideoGeneration(GENERATION_ID)
      const detail = await service.send(opened.id, { ...send, content: '第1镜用了哪张图？' })
      const replyId = detail.messages[1]!.id
      await processor.process(replyJob(replyId, 1))

      expect(dashboard.get).not.toHaveBeenCalled()
      expect(business.drafts.context).toHaveBeenCalledWith(GENERATION_ID)
      const first = answer.mock.calls[0]![0]
      expect(first.prompt).toContain('创作助手')
      expect(first.prompt).toContain('R1 “产品正面”')
      expect(first.prompt).toContain('外贸事实红线')
      expect(first.prompt).toContain('输出语言（en）')
      expect(first.prompt).not.toContain(IMAGE_ID)
      expect(first.prompt).not.toContain('首页看板')
      const names = (
        first.outputSchema.properties as {
          toolCalls: { items: { properties: { name: { enum: string[] } } } }
        }
      ).toolCalls.items.properties.name.enum
      expect(names).toEqual([
        AssistantToolName.GET_VIDEO_DRAFT,
        AssistantToolName.LIST_VIDEO_IMAGES,
        AssistantToolName.GET_PRODUCTION_REVIEW,
        AssistantToolName.LIST_MATERIAL_NEEDS,
        AssistantToolName.GET_PRODUCT_VIEWS,
        AssistantToolName.PREVIEW_CLIP_PLAN,
        AssistantToolName.PROPOSE_VIDEO_DRAFT_PATCH,
        AssistantToolName.SEARCH_KNOWLEDGE,
      ])

      expect(business.drafts.getDraft).toHaveBeenCalledWith(GENERATION_ID, 20, [1])
      expect(business.generations.create).not.toHaveBeenCalled()
      expect(answer.mock.calls[1]![0].prompt).toContain('当前会话不能使用工具 create_video_script')
      const saved = messages.rows.get(replyId)!
      expect(saved).toMatchObject({ status: AssistantMessageStatus.COMPLETED, actions: [] })
      expect(saved.toolCalls.map(call => [call.toolName, call.status])).toEqual([
        [AssistantToolName.GET_VIDEO_DRAFT, AssistantToolCallStatus.EXECUTED],
      ])
    })

    it('修改提案：同一回答只保留最后一份，新回答的提案让旧提案失效，处理结果回传下一轮', async () => {
      const proposal = {
        baseRevision: 3,
        rationale: '字幕更口语',
        ops: [
          {
            op: 'shot.update',
            id: 'o1',
            shot: 1,
            caption: 'Pure water',
            before: { caption: 'Fresh water' },
          },
        ],
      }
      business.drafts.proposeDraftPatch = jest.fn(async () => proposal)
      const args = JSON.stringify({
        rationale: '字幕更口语',
        ops: [{ op: 'shot.update', shot: 1, caption: 'Pure water' }],
      })
      const answer = scriptedAgent([
        { name: AssistantToolName.PROPOSE_VIDEO_DRAFT_PATCH, arguments: args },
        { name: AssistantToolName.PROPOSE_VIDEO_DRAFT_PATCH, arguments: args },
      ])
      const opened = await service.getOrCreateForVideoGeneration(GENERATION_ID)
      const first = await service.send(opened.id, { ...send, content: '把第1镜字幕改口语一点' })
      const firstId = first.messages[1]!.id
      await processor.process(replyJob(firstId, 1))
      expect(business.drafts.proposeDraftPatch).toHaveBeenCalledWith(GENERATION_ID, {
        rationale: '字幕更口语',
        ops: [{ op: 'shot.update', shot: 1, caption: 'Pure water' }],
      })
      expect(messages.rows.get(firstId)!.toolCalls.map(call => call.status)).toEqual([
        AssistantToolCallStatus.SUPERSEDED,
        AssistantToolCallStatus.PROPOSED,
      ])
      const openCall = messages.rows.get(firstId)!.toolCalls[1]!
      expect(openCall.proposal).toEqual(proposal)

      await service.recordProposal(firstId, openCall.id, {
        decision: AssistantProposalDecision.DISMISSED,
        appliedOpIds: [],
        draftRevision: 3,
      })
      const second = await service.send(opened.id, { ...send, content: '再改一次' })
      const secondId = second.messages[3]!.id
      await processor.process(replyJob(secondId, 1))
      const prompts = answer.mock.calls.map(call => call[0].prompt)
      expect(prompts.some(prompt => prompt.includes('用户放弃了，没有应用任何修改'))).toBe(true)
      expect(messages.rows.get(firstId)!.toolCalls[1]!.status).toBe(
        AssistantToolCallStatus.DISMISSED,
      )

      const third = await service.send(opened.id, { ...send, content: '还是不对' })
      await processor.process(replyJob(third.messages[5]!.id, 1))
      expect(messages.rows.get(secondId)!.toolCalls[1]!.status).toBe(
        AssistantToolCallStatus.SUPERSEDED,
      )
    })

    it('首页会话不能使用视频草稿工具', async () => {
      const answer = scriptedAgent([{ name: AssistantToolName.GET_VIDEO_DRAFT, arguments: '{}' }])
      const { replyId } = await ask('第 3 镜用了哪张图？')
      expect(business.drafts.getDraft).not.toHaveBeenCalled()
      expect(answer.mock.calls[1]![0].prompt).toContain('当前会话不能使用工具 get_video_draft')
      expect(messages.rows.get(replyId)?.toolCalls).toEqual([])
    })
  })

  it('llm 驱动：原生工具调用循环，工具结果回传后给出回答', async () => {
    const chat = jest.spyOn(llm, 'chatWithTools')
    const { replyId } = await ask('最近 shorts 爆款播放最高的是哪些？', buildProcessor('llm'))

    expect(chat).toHaveBeenCalledTimes(2)
    const second = chat.mock.calls[1]![0]
    expect(second.messages[0]).toMatchObject({ role: 'system' })
    expect(second.messages.at(-1)).toMatchObject({ role: 'tool', toolCallId: 'mock-call-1-0' })
    expect(business.socialVideos.list).toHaveBeenCalledWith(
      expect.objectContaining({ sort: 'views', placement: 'youtube-shorts' }),
    )
    const saved = messages.rows.get(replyId)!
    expect(saved).toMatchObject({ status: AssistantMessageStatus.COMPLETED, engine: 'mock' })
    expect(saved.toolCalls).toHaveLength(1)
    expect(saved.content).toContain('本地模拟大模型')
  })

  it('最多执行 4 步工具调用，之后要求直接回答；参数不合法的调用记录为 failed', async () => {
    const answer = jest.spyOn(agent, 'answerAssistant').mockImplementation(async input => {
      const toolCalls = input.outputSchema.properties as { toolCalls: { maxItems?: number } }
      return toolCalls.toolCalls.maxItems === 0
        ? { output: { reply: '查完了', toolCalls: [], actions: [] }, engine: 'mock', durationMs: 1 }
        : {
            output: {
              reply: '',
              toolCalls: [
                { name: 'list_intel_topics', arguments: '{"pageSize":5}' },
                { name: 'get_social_video', arguments: '{"id":"not-a-uuid"}' },
              ],
              actions: [],
            },
            engine: 'mock',
            durationMs: 1,
          }
    })
    const { replyId } = await ask('随便查查')

    expect(answer).toHaveBeenCalledTimes(5)
    const saved = messages.rows.get(replyId)!
    expect(saved.content).toBe('查完了')
    expect(saved.toolCalls).toHaveLength(8)
    expect(business.topics.list).toHaveBeenCalledTimes(4)
    expect(business.socialVideos.get).not.toHaveBeenCalled()
    expect(saved.toolCalls[1]).toMatchObject({
      toolName: 'get_social_video',
      status: AssistantToolCallStatus.FAILED,
      resultSummary: expect.stringContaining('参数不合法'),
    })
  })

  it('L2 只登记待确认单（带风险提示），经接口确认后执行一次；并发重复确认不会重复执行', async () => {
    const { replyId } = await ask(`帮我通过入库候选 ${CANDIDATE_ID}`)
    const saved = messages.rows.get(replyId)!
    const [ticket] = saved.toolCalls
    expect(ticket).toMatchObject({
      id: `${replyId}-step-1-0`,
      toolName: 'decide_knowledge_candidate',
      tier: 'L2',
      status: AssistantToolCallStatus.PENDING_CONFIRMATION,
      title: '通过入库候选「宠物饮水机测评」',
      args: { id: CANDIDATE_ID, decision: 'approve' },
      warning: expect.stringContaining('双审未形成一致结论'),
      targetSection: AppSection.KNOWLEDGE_APPROVALS,
    })
    expect(business.candidates.decide).not.toHaveBeenCalled()

    const confirm = { decision: AssistantToolDecision.CONFIRM }
    const [first, second] = await Promise.all([
      service.confirmToolCall(replyId, ticket!.id, confirm),
      service.confirmToolCall(replyId, ticket!.id, confirm),
    ])
    expect(business.candidates.decide).toHaveBeenCalledTimes(1)
    expect(business.candidates.decide).toHaveBeenCalledWith(CANDIDATE_ID, {
      decision: 'approve',
      decidedBy: 'home-assistant',
    })
    expect(first.messages[1]?.toolCalls[0]).toMatchObject({
      status: AssistantToolCallStatus.CONFIRMED,
      resultSummary: '已通过入库候选「宠物饮水机测评」',
    })
    expect(second.messages[1]?.toolCalls[0]?.status).toBe(AssistantToolCallStatus.CONFIRMED)

    await service.confirmToolCall(replyId, ticket!.id, confirm)
    expect(business.candidates.decide).toHaveBeenCalledTimes(1)
    await expect(
      service.confirmToolCall(replyId, ticket!.id, { decision: AssistantToolDecision.CANCEL }),
    ).rejects.toMatchObject({ status: 409 })
    await expect(
      service.confirmToolCall(replyId, `${replyId}-step-9-9`, confirm),
    ).rejects.toMatchObject({ status: 404 })
  })

  it('取消后不能再确认；执行失败的待确认单可以再次确认', async () => {
    const { replyId } = await ask(`帮我通过入库候选 ${CANDIDATE_ID}`)
    const ticketId = messages.rows.get(replyId)!.toolCalls[0]!.id
    business.candidates.decide.mockRejectedValueOnce(new Error('数据库繁忙'))

    const failed = await service.confirmToolCall(replyId, ticketId, {
      decision: AssistantToolDecision.CONFIRM,
    })
    expect(failed.messages[1]?.toolCalls[0]).toMatchObject({
      status: AssistantToolCallStatus.FAILED,
      resultSummary: '执行失败：数据库繁忙',
    })
    const cancelled = await service.confirmToolCall(replyId, ticketId, {
      decision: AssistantToolDecision.CANCEL,
    })
    expect(cancelled.messages[1]?.toolCalls[0]?.status).toBe(AssistantToolCallStatus.CANCELLED)
    await expect(
      service.confirmToolCall(replyId, ticketId, { decision: AssistantToolDecision.CONFIRM }),
    ).rejects.toMatchObject({ status: 409 })
    expect(business.candidates.decide).toHaveBeenCalledTimes(1)
  })

  it('目标不是待审批状态时不登记待确认单，记录为 failed', async () => {
    business.candidates.get.mockResolvedValueOnce({ ...pendingCandidate, status: 'approved' })
    const { replyId } = await ask(`帮我通过入库候选 ${CANDIDATE_ID}`)
    expect(messages.rows.get(replyId)!.toolCalls[0]).toMatchObject({
      status: AssistantToolCallStatus.FAILED,
      resultSummary: expect.stringContaining('无法生成待确认单'),
    })
  })

  it('用户回复“确认执行”时直接执行上一条回答的待确认单，不再调用模型', async () => {
    const { id, replyId } = await ask(`帮我通过入库候选 ${CANDIDATE_ID}`)
    const answer = jest.spyOn(agent, 'answerAssistant')
    const detail = await service.send(id, { ...send, content: '确认执行！' })
    const confirmReplyId = detail.messages[3]!.id
    await processor.process(replyJob(confirmReplyId, 1))

    expect(answer).not.toHaveBeenCalled()
    expect(business.candidates.decide).toHaveBeenCalledTimes(1)
    expect(messages.rows.get(replyId)!.toolCalls[0]?.status).toBe(AssistantToolCallStatus.CONFIRMED)
    expect(messages.rows.get(confirmReplyId)).toMatchObject({
      status: AssistantMessageStatus.COMPLETED,
      engine: TOOL_CONFIRM_ENGINE,
      toolCalls: [],
    })
    expect(messages.rows.get(confirmReplyId)?.content).toContain(
      '- 通过入库候选「宠物饮水机测评」：已通过入库候选「宠物饮水机测评」',
    )
  })

  it('用户回复“取消”时取消上一条回答的全部待确认单', async () => {
    const { id, replyId } = await ask(`帮我通过入库候选 ${CANDIDATE_ID}`)
    const detail = await service.send(id, { ...send, content: '取消' })
    await processor.process(replyJob(detail.messages[3]!.id, 1))
    expect(messages.rows.get(replyId)!.toolCalls[0]?.status).toBe(AssistantToolCallStatus.CANCELLED)
    expect(messages.rows.get(detail.messages[3]!.id)?.content).toContain('已取消 1 项待确认操作')
    expect(business.candidates.decide).not.toHaveBeenCalled()
  })

  describe('文字回复只能确认恰好一张且不是发布成片的待确认单', () => {
    const RENDER_ID = '77777777-7777-4777-8777-777777777777'

    /** 第一步让 Agent 调用给定工具，之后直接回答 */
    const callTools = (toolCalls: Array<{ name: string; arguments: string }>) =>
      jest.spyOn(agent, 'answerAssistant').mockImplementation(async input => {
        const steps = input.prompt.includes('## 本轮已执行的工具调用')
        return {
          output: {
            reply: steps ? '已生成待确认单' : '',
            toolCalls: steps ? [] : toolCalls,
            actions: [],
          },
          engine: 'mock',
          durationMs: 1,
        }
      })

    const replyTo = async (conversationId: string, content: string) => {
      const detail = await service.send(conversationId, { ...send, content })
      const replyId = detail.messages.at(-1)!.id
      await processor.process(replyJob(replyId, 1))
      return messages.rows.get(replyId)!
    }

    it('有多张待确认单时回复“确认执行”不执行任何单，提示逐张点击卡片；回复“取消”仍全部取消', async () => {
      const decide = JSON.stringify({ id: CANDIDATE_ID, decision: 'approve' })
      callTools([
        { name: 'decide_knowledge_candidate', arguments: decide },
        { name: 'start_news_collection', arguments: JSON.stringify({ keywords: ['宠物饮水机'] }) },
      ])
      const { id, replyId } = await ask('通过这个候选并发起一次采集')
      const tickets = messages.rows.get(replyId)!.toolCalls
      expect(tickets.map(item => item.status)).toEqual([
        AssistantToolCallStatus.PENDING_CONFIRMATION,
        AssistantToolCallStatus.PENDING_CONFIRMATION,
      ])

      const answer = jest.spyOn(agent, 'answerAssistant')
      answer.mockClear()
      const blocked = await replyTo(id, '确认执行')
      expect(answer).not.toHaveBeenCalled()
      expect(business.candidates.decide).not.toHaveBeenCalled()
      expect(business.collections.create).not.toHaveBeenCalled()
      expect(messages.rows.get(replyId)!.toolCalls.map(item => item.status)).toEqual([
        AssistantToolCallStatus.PENDING_CONFIRMATION,
        AssistantToolCallStatus.PENDING_CONFIRMATION,
      ])
      expect(blocked).toMatchObject({
        status: AssistantMessageStatus.COMPLETED,
        engine: TOOL_CONFIRM_ENGINE,
      })
      expect(blocked.content).toContain('有 2 张待确认单')
      expect(blocked.content).toContain('点击“确认执行”')
      expect(blocked.content).toContain('- 发起热点资讯采集：宠物饮水机')
    })

    it('多张待确认单时回复“取消”全部取消', async () => {
      const decide = JSON.stringify({ id: CANDIDATE_ID, decision: 'approve' })
      callTools([
        { name: 'decide_knowledge_candidate', arguments: decide },
        { name: 'start_news_collection', arguments: JSON.stringify({ keywords: ['宠物饮水机'] }) },
      ])
      const { id, replyId } = await ask('通过这个候选并发起一次采集')
      const cancelled = await replyTo(id, '取消')
      expect(messages.rows.get(replyId)!.toolCalls.map(item => item.status)).toEqual([
        AssistantToolCallStatus.CANCELLED,
        AssistantToolCallStatus.CANCELLED,
      ])
      expect(cancelled.content).toContain('已取消 2 项待确认操作')
    })

    it('唯一的待确认单是发布成片时回复“确认执行”不发布，提示点击卡片', async () => {
      callTools([
        {
          name: 'publish_video_render',
          arguments: JSON.stringify({ renderId: RENDER_ID, placements: ['tiktok-feed'] }),
        },
      ])
      const { id, replyId } = await ask('把这个成片发布到 TikTok')
      expect(messages.rows.get(replyId)!.toolCalls[0]?.status).toBe(
        AssistantToolCallStatus.PENDING_CONFIRMATION,
      )

      const blocked = await replyTo(id, 'yes')
      expect(business.publications.create).not.toHaveBeenCalled()
      expect(messages.rows.get(replyId)!.toolCalls[0]?.status).toBe(
        AssistantToolCallStatus.PENDING_CONFIRMATION,
      )
      expect(blocked.content).toContain('不能通过文字回复确认')
      expect(blocked.content).toContain('「发布成片到 tiktok-feed」')
    })

    it('发起采集只登记待确认单，卡片列出关键词与市场，确认后才调用采集', async () => {
      callTools([
        { name: 'start_news_collection', arguments: JSON.stringify({ keywords: ['宠物饮水机'] }) },
      ])
      business.collections.create.mockResolvedValue({
        id: GENERATION_ID,
        keywords: ['宠物饮水机'],
      })
      const { id, replyId } = await ask('发起一次宠物饮水机的资讯采集')
      expect(business.collections.create).not.toHaveBeenCalled()
      expect(messages.rows.get(replyId)!.toolCalls[0]).toMatchObject({
        tier: 'L2',
        status: AssistantToolCallStatus.PENDING_CONFIRMATION,
        title: '发起热点资讯采集：宠物饮水机',
        warning: expect.stringContaining('市场 global'),
      })

      await replyTo(id, '确认执行')
      expect(business.collections.create).toHaveBeenCalledTimes(1)
      expect(messages.rows.get(replyId)!.toolCalls[0]?.status).toBe(
        AssistantToolCallStatus.CONFIRMED,
      )
    })
  })
  describe('脚本落定后在原对话跟进', () => {
    const scriptedGeneration = (overrides: Record<string, unknown> = {}) => ({
      id: GENERATION_ID,
      status: 'scripted',
      title: '3-Way Control Valve Cutaway',
      script: '脚本',
      videoPrompt: 'prompt',
      running: false,
      scriptReview: { status: 'completed', scorecard: null },
      ...overrides,
    })

    const followUps = () =>
      new AssistantScriptFollowUpService(
        messages as never,
        conversations as never,
        business.generations as never,
        registry,
      )

    const messagesOf = (conversationId: string) =>
      [...messages.rows.values()]
        .filter(item => item.conversationId === conversationId)
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())

    it('当前素材尚未审核时只引导补充和修改，重复通知不追加确认单', async () => {
      const { id } = await ask('帮我创建一个 15 秒的视频脚本')
      business.generations.get.mockResolvedValue(
        scriptedGeneration({ productionReviewCurrent: false }),
      )
      const tracker = followUps()
      await tracker.onScriptSettled({ generationId: GENERATION_ID, error: null })
      await tracker.onScriptSettled({ generationId: GENERATION_ID, error: null })
      const thread = messagesOf(id)
      expect(thread).toHaveLength(3)
      expect(thread[2]!.content).toContain('「生成视频」')
      expect(thread[2]!.content).toContain('素材、剧本和运镜')
      expect(thread[2]!.content).toContain('补充素材或重新生成脚本')
      expect(thread[2]!.toolCalls).toEqual([])
      expect(business.generations.render).not.toHaveBeenCalled()
    })

    it('当前版本已审核才追加渲染待确认单，重复事件只跟进一次，回复“确认执行”即渲染', async () => {
      const { id, replyId } = await ask('帮我创建一个 15 秒的视频脚本')
      const sourceCallId = messages.rows.get(replyId)!.toolCalls[0]!.id
      business.generations.get.mockResolvedValue(
        scriptedGeneration({
          productionReviewCurrent: true,
          scriptReview: {
            status: 'completed',
            scorecard: {
              verdict: 'pass',
              score: 90,
              dimensions: [{ key: 'camera', label: '运镜', score: 9, comment: '' }],
              issues: [],
            },
          },
        }),
      )
      business.generations.render.mockResolvedValue(scriptedGeneration({ status: 'rendering' }))
      const tracker = followUps()

      await tracker.onScriptSettled({ generationId: GENERATION_ID, error: null })
      await tracker.onScriptSettled({ generationId: GENERATION_ID, error: null })

      const followUpId = followUpMessageId(sourceCallId)
      expect(followUpId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      )
      const thread = messagesOf(id)
      expect(thread).toHaveLength(3)
      const followUp = thread[2]!
      expect(followUp).toMatchObject({
        id: followUpId,
        role: AssistantMessageRole.ASSISTANT,
        status: AssistantMessageStatus.COMPLETED,
        engine: SCRIPT_FOLLOW_UP_ENGINE,
        actions: [{ type: AssistantActionType.NAVIGATE, section: AppSection.VIDEO_STUDIO }],
      })
      expect(followUp.content).toContain('「3-Way Control Valve Cutaway」的视频脚本已经写好')
      expect(followUp.toolCalls).toEqual([
        expect.objectContaining({
          id: `${followUpId}-render`,
          toolName: 'render_video_generation',
          status: AssistantToolCallStatus.PENDING_CONFIRMATION,
          args: { id: GENERATION_ID },
          warning: expect.stringContaining('付费服务'),
        }),
      ])
      expect(business.generations.render).not.toHaveBeenCalled()

      const detail = await service.send(id, { ...send, content: '确认执行' })
      await processor.process(replyJob(detail.messages.at(-1)!.id, 1))
      expect(business.generations.render).toHaveBeenCalledTimes(1)
      expect(business.generations.render).toHaveBeenCalledWith(GENERATION_ID, {
        skipReview: true,
      })
      expect(messages.rows.get(followUpId)!.toolCalls[0]!.status).toBe(
        AssistantToolCallStatus.CONFIRMED,
      )
    })

    it('脚本生成失败时追加失败说明，不带待确认单', async () => {
      const { id } = await ask('帮我创建一个 15 秒的视频脚本')
      business.generations.get.mockResolvedValue(scriptedGeneration({ status: 'failed' }))

      await followUps().onScriptSettled({ generationId: GENERATION_ID, error: 'agent timeout' })

      const followUp = messagesOf(id).at(-1)!
      expect(followUp.engine).toBe(SCRIPT_FOLLOW_UP_ENGINE)
      expect(followUp.content).toContain('的视频脚本生成失败：agent timeout')
      expect(followUp.toolCalls).toEqual([])
    })

    it('不是在对话中创建的任务不跟进；任务仍在执行时暂不跟进，之后的事件再跟进', async () => {
      const service = followUps()
      await expect(
        service.followUp({ generationId: '77777777-7777-4777-8777-777777777777', error: null }),
      ).resolves.toBeNull()

      const { id } = await ask('帮我创建一个 15 秒的视频脚本')
      business.generations.get.mockResolvedValue(scriptedGeneration({ running: true }))
      await expect(
        service.followUp({ generationId: GENERATION_ID, error: null }),
      ).resolves.toBeNull()
      expect(messagesOf(id)).toHaveLength(2)

      business.generations.get.mockResolvedValue(scriptedGeneration())
      await expect(
        service.followUp({ generationId: GENERATION_ID, error: null }),
      ).resolves.not.toBeNull()
      expect(messagesOf(id)).toHaveLength(3)
    })

    it('读取生成任务失败只记日志，不向外抛出', async () => {
      await ask('帮我创建一个 15 秒的视频脚本')
      business.generations.get.mockRejectedValue(new Error('db down'))
      await expect(
        followUps().onScriptSettled({ generationId: GENERATION_ID, error: null }),
      ).resolves.toBeUndefined()
    })
  })
})
