/**
 * @file 首页对话工具注册表测试
 * @description 验证按作用范围提供工具（首页 24 个、创作助手 8 个、新建脚本 6 个）且都有说明与 type=object 的入参 JSON Schema；视频草稿工具只查询会话绑定的任务，范围外的工具不执行也不记录；修改提案登记为 proposed 并带上提案（模型结果不含图片 id），预演失败记录为 failed；未知工具名只回传错误不记录轨迹；业务异常转换为 failed 记录与可读错误；L2 预检的风险提示（渲染总是付费生成镜头并说明规格、原生声音开关与字幕烧录开关、渲染前 Bot 校验缺失或未通过、发布不可撤回）与待确认卡片内容（修改发布文案列出新旧文案，维护采集配置列出要写入的字段，发起爆款采集按行业配置补齐后列出关键词、版位与市场），预检参数不合法时不登记；工具结果裁剪后不超过上限。
 */
import {
  ASSISTANT_SCOPE_TOOLS,
  AssistantConversationScope,
  AssistantToolCallStatus,
  AssistantToolName,
  ErrorCode,
  ScorecardSubject,
  ScorecardVerdict,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { ASSISTANT_TOOL_RESULT_MAX_CHARS } from '../home.constants'
import { HomeToolRegistry } from '../tools/home-tool.registry'
import { compactForModel, serializeToolResult } from '../tools/tool-result'
import { describeTopicFields } from '../tools/intel.tools'
import { describePublishCopyEdits, renderWarning } from '../tools/video.tools'

const GENERATION_ID = '66666666-6666-4666-8666-666666666666'
const RENDER_ID = '77777777-7777-4777-8777-777777777777'
const TOPIC_ID = '88888888-8888-4888-8888-888888888888'
const VIDEO_SCOPE = {
  kind: AssistantConversationScope.VIDEO_GENERATION,
  generationId: GENERATION_ID,
} as const

function buildRegistry(overrides: Record<string, Record<string, jest.Mock>> = {}) {
  const deps = {
    topics: {},
    items: {},
    socialVideos: {},
    personas: {},
    collections: {},
    search: {},
    candidates: {},
    generations: {},
    publications: {},
    drafts: {},
    briefOptions: {},
    briefs: {},
    ...overrides,
  }
  return new HomeToolRegistry(
    deps.topics as never,
    deps.items as never,
    deps.socialVideos as never,
    deps.personas as never,
    deps.collections as never,
    deps.search as never,
    deps.candidates as never,
    deps.generations as never,
    deps.publications as never,
    deps.drafts as never,
    deps.briefOptions as never,
    deps.briefs as never,
  )
}

const generation = (scorecard: unknown) =>
  ({
    id: GENERATION_ID,
    title: '饮水机',
    script: '脚本',
    videoPrompt: 'prompt',
    running: false,
    captionsEnabled: true,
    scriptReview: { status: 'completed', scorecard },
  }) as never

describe('HomeToolRegistry', () => {
  it('按作用范围提供工具：首页 24 个，创作助手 8 个，新建脚本 6 个，都有说明与 type=object 的入参 JSON Schema', () => {
    const registry = buildRegistry()
    const global = registry.definitions()
    const video = registry.forScope(VIDEO_SCOPE).definitions()
    const brief = registry
      .forScope({ kind: AssistantConversationScope.VIDEO_BRIEF, conversationId: GENERATION_ID })
      .definitions()
    expect(global.map(item => item.name)).toEqual(ASSISTANT_SCOPE_TOOLS.global)
    expect(global).toHaveLength(24)
    expect(video.map(item => item.name)).toEqual(ASSISTANT_SCOPE_TOOLS.video_generation)
    expect(brief.map(item => item.name)).toEqual(ASSISTANT_SCOPE_TOOLS.video_brief)
    expect(new Set([...global, ...video, ...brief].map(item => item.name))).toEqual(
      new Set(Object.values(AssistantToolName)),
    )
    for (const definition of [...global, ...video, ...brief]) {
      expect(definition.description).toMatch(/^［(read|proposal|L1|L2)］/)
      expect(definition.parameters).toMatchObject({ type: 'object' })
    }
    expect(JSON.stringify(video)).not.toMatch(/generationId|"id"/)
  })

  it('视频草稿工具只查询会话绑定的任务，范围外的工具不执行也不记录', async () => {
    const getDraft = jest.fn(async () => ({ draftRevision: 2, totalShots: 3, shots: [{}] }))
    const create = jest.fn()
    const registry = buildRegistry({ drafts: { getDraft }, generations: { create } })
    const scoped = registry.forScope(VIDEO_SCOPE)

    const result = await scoped.invoke({
      id: 'm-step-1-0',
      name: AssistantToolName.GET_VIDEO_DRAFT,
      rawArgs: { shotNumbers: [3] },
    })
    expect(getDraft).toHaveBeenCalledWith(GENERATION_ID, 20, [3])
    expect(result.call).toMatchObject({
      status: AssistantToolCallStatus.EXECUTED,
      resultSummary: '草稿版本 2，共 3 镜，返回 1 镜',
      targetRefId: GENERATION_ID,
    })

    await expect(
      scoped.invoke({ id: 'm-step-1-1', name: AssistantToolName.CREATE_VIDEO_SCRIPT, rawArgs: {} }),
    ).resolves.toEqual({
      call: null,
      content: JSON.stringify({ error: '当前会话不能使用工具 create_video_script' }),
    })
    await expect(
      registry.invoke({ id: 'm-step-1-2', name: AssistantToolName.GET_VIDEO_DRAFT, rawArgs: {} }),
    ).resolves.toMatchObject({ call: null })
    expect(create).not.toHaveBeenCalled()
    expect(getDraft).toHaveBeenCalledTimes(1)

    const invalid = await scoped.invoke({
      id: 'm-step-1-3',
      name: AssistantToolName.GET_VIDEO_DRAFT,
      rawArgs: { shotNumbers: [0] },
    })
    expect(invalid.call?.status).toBe(AssistantToolCallStatus.FAILED)
  })

  it('修改提案登记为 proposed 并带上提案，模型结果不含图片 id；预演失败记录为 failed', async () => {
    const IMAGE_ID = '11111111-1111-4111-8111-111111111111'
    const proposal = {
      baseRevision: 5,
      rationale: '补配图',
      ops: [
        {
          op: 'shot.bindImage',
          id: 'o1',
          shot: 2,
          image: 'R1',
          resource: { kind: 'prop', name: '螺栓', imageId: IMAGE_ID },
        },
      ],
    }
    const proposeDraftPatch = jest
      .fn()
      .mockResolvedValueOnce(proposal)
      .mockRejectedValueOnce(
        new BusinessException(ErrorCode.VALIDATION_FAILED, '提案不能应用：没有第 9 镜', 400),
      )
    const scoped = buildRegistry({ drafts: { proposeDraftPatch } }).forScope(VIDEO_SCOPE)
    const rawArgs = { rationale: '补配图', ops: [{ op: 'shot.bindImage', shot: 2, image: 'r1' }] }

    const result = await scoped.invoke({
      id: 'm-step-1-0',
      name: AssistantToolName.PROPOSE_VIDEO_DRAFT_PATCH,
      rawArgs,
    })
    expect(proposeDraftPatch).toHaveBeenCalledWith(GENERATION_ID, {
      rationale: '补配图',
      ops: [{ op: 'shot.bindImage', shot: 2, image: 'R1' }],
    })
    expect(result.call).toMatchObject({
      status: AssistantToolCallStatus.PROPOSED,
      tier: 'proposal',
      resultSummary: '提案 1 项，基于草稿版本 5',
      proposal,
    })
    expect(result.content).toContain('o1')
    expect(result.content).not.toContain(IMAGE_ID)

    const failed = await scoped.invoke({
      id: 'm-step-1-1',
      name: AssistantToolName.PROPOSE_VIDEO_DRAFT_PATCH,
      rawArgs,
    })
    expect(failed.call).toMatchObject({ status: AssistantToolCallStatus.FAILED })
    expect(failed.call?.proposal).toBeUndefined()
    expect(failed.content).toContain('没有第 9 镜')
  })

  it('未知工具名不记录轨迹；业务异常记录为 failed 并把可读错误回传模型', async () => {
    const registry = buildRegistry({
      collections: {
        retryReview: jest.fn(async () => {
          throw BusinessException.invalidState('该批次没有可重新校验的内容')
        }),
      },
    })
    await expect(
      registry.invoke({ id: 'm-step-1-0', name: 'rm_rf', rawArgs: '{}' }),
    ).resolves.toEqual({
      call: null,
      content: JSON.stringify({ error: '没有名为 rm_rf 的工具' }),
    })

    const result = await registry.invoke({
      id: 'm-step-1-1',
      name: AssistantToolName.RETRY_INTEL_TASK,
      rawArgs: JSON.stringify({ collectionId: GENERATION_ID, target: 'review' }),
    })
    expect(result.call).toMatchObject({
      status: AssistantToolCallStatus.FAILED,
      tier: 'L1',
      resultSummary: '该批次没有可重新校验的内容',
      targetSection: 'intel',
    })
    expect(JSON.parse(result.content)).toEqual({ error: '该批次没有可重新校验的内容' })

    const broken = await registry.invoke({
      id: 'm-step-1-2',
      name: AssistantToolName.LIST_INTEL_TOPICS,
      rawArgs: '{not json',
    })
    expect(broken.call?.status).toBe(AssistantToolCallStatus.FAILED)
  })

  it('发布成片只登记待确认单，提示对外发布不可撤回与已发布的版位', async () => {
    const create = jest.fn()
    const registry = buildRegistry({
      publications: {
        create,
        list: jest.fn(async () => ({
          items: [{ placement: 'youtube-shorts', status: 'published' }],
          total: 1,
          page: 1,
          pageSize: 20,
        })),
      },
    })
    const result = await registry.invoke({
      id: 'm-step-1-0',
      name: AssistantToolName.PUBLISH_VIDEO_RENDER,
      rawArgs: { renderId: RENDER_ID, placements: ['youtube-shorts', 'tiktok-feed'] },
    })
    expect(create).not.toHaveBeenCalled()
    expect(result.call).toMatchObject({
      status: AssistantToolCallStatus.PENDING_CONFIRMATION,
      title: '发布成片到 youtube-shorts、tiktok-feed',
      targetRefId: RENDER_ID,
      warning: expect.stringContaining('发布后无法撤回'),
    })
    expect(result.call?.warning).toContain('youtube-shorts 已发布过')
    expect(JSON.parse(result.content)).toMatchObject({ status: 'pending-confirmation' })
  })

  it('修改发布文案只登记待确认单，卡片列出新文案与将被覆盖的当前文案', async () => {
    const updatePublishCopy = jest.fn()
    const registry = buildRegistry({
      generations: {
        updatePublishCopy,
        get: jest.fn(async () => ({
          ...(generation(null) as object),
          publishCopy: '旧文案',
          hashtags: ['#old'],
        })),
      },
    })
    const result = await registry.invoke({
      id: 'm-step-1-0',
      name: AssistantToolName.UPDATE_PUBLISH_COPY,
      rawArgs: { id: GENERATION_ID, publishCopy: '新的发布文案', hashtags: ['#pet'] },
    })
    expect(updatePublishCopy).not.toHaveBeenCalled()
    expect(result.call).toMatchObject({
      tier: 'L2',
      status: AssistantToolCallStatus.PENDING_CONFIRMATION,
      title: '修改「饮水机」的发布文案',
      targetRefId: GENERATION_ID,
    })
    expect(result.call?.warning).toBe(
      '新文案：新的发布文案；当前文案：旧文案；新 Hashtag：#pet；当前 Hashtag：#old',
    )
    expect(describePublishCopyEdits({ publishCopy: null, hashtags: [] }, { publishCopy: '' })).toBe(
      '将清空发布文案',
    )
  })

  it('维护行业采集配置只登记待确认单，卡片列出要写入的字段', async () => {
    const create = jest.fn()
    const update = jest.fn()
    const registry = buildRegistry({
      topics: { create, update, get: jest.fn(async () => ({ id: TOPIC_ID, name: '宠物用品' })) },
    })
    const created = await registry.invoke({
      id: 'm-step-1-0',
      name: AssistantToolName.UPSERT_INTEL_TOPIC,
      rawArgs: { name: '智能家居', keywords: ['扫地机'], placements: ['tiktok-feed'] },
    })
    expect(created.call).toMatchObject({
      tier: 'L2',
      status: AssistantToolCallStatus.PENDING_CONFIRMATION,
      title: '新建行业采集配置「智能家居」',
      warning: expect.stringContaining('关键词 扫地机；Hashtag 无；版位 tiktok-feed'),
    })
    const updated = await registry.invoke({
      id: 'm-step-1-1',
      name: AssistantToolName.UPSERT_INTEL_TOPIC,
      rawArgs: { id: TOPIC_ID, enabled: false },
    })
    expect(updated.call).toMatchObject({
      title: '修改行业采集配置「宠物用品」',
      warning: '将修改：停用',
      targetRefId: TOPIC_ID,
    })
    expect(create).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
    expect(describeTopicFields({ language: null })).toBe('语言 不限')
  })

  it('发起爆款采集只登记待确认单，按行业配置补齐关键词与版位；确认后才调用采集', async () => {
    const createSocial = jest.fn(async () => ({
      id: GENERATION_ID,
      keywords: ['饮水机'],
      hashtags: ['#pet'],
    }))
    const registry = buildRegistry({
      topics: {
        get: jest.fn(async () => ({
          id: TOPIC_ID,
          keywords: ['饮水机'],
          hashtags: ['#pet'],
          placements: ['youtube-shorts'],
          market: 'us',
          language: 'en',
        })),
      },
      collections: { createSocial },
    })
    const result = await registry.invoke({
      id: 'm-step-1-0',
      name: AssistantToolName.START_SOCIAL_COLLECTION,
      rawArgs: { topicId: TOPIC_ID },
    })
    expect(createSocial).not.toHaveBeenCalled()
    expect(result.call).toMatchObject({
      tier: 'L2',
      status: AssistantToolCallStatus.PENDING_CONFIRMATION,
      title: '发起爆款内容采集：饮水机、#pet',
      warning: expect.stringContaining('版位 youtube-shorts；市场 us；语言 en'),
      targetRefId: TOPIC_ID,
    })

    const confirmed = await registry.executeConfirmed(result.call!)
    expect(createSocial).toHaveBeenCalledWith(
      expect.objectContaining({
        topicId: TOPIC_ID,
        keywords: ['饮水机'],
        placements: ['youtube-shorts'],
      }),
    )
    expect(confirmed.status).toBe(AssistantToolCallStatus.CONFIRMED)
  })

  it('L2 预检参数不合法时不登记待确认单', async () => {
    const registry = buildRegistry({ topics: { get: jest.fn() } })
    const result = await registry.invoke({
      id: 'm-step-1-0',
      name: AssistantToolName.UPSERT_INTEL_TOPIC,
      rawArgs: { name: '只有名称' },
    })
    expect(result.call).toMatchObject({
      status: AssistantToolCallStatus.FAILED,
      resultSummary: expect.stringContaining('无法生成待确认单'),
    })
  })
  it.each([false, undefined])(
    '当前版本审核状态为 %s 时，旧脚本合格也不登记付费渲染确认单',
    async productionReviewCurrent => {
      const render = jest.fn()
      const registry = buildRegistry({
        generations: {
          get: jest.fn(async () => ({
            ...(generation({ verdict: ScorecardVerdict.PASS, score: 95 }) as object),
            productionReviewCurrent,
          })),
          render,
        },
      })
      const result = await registry.invoke({
        id: 'm-step-1-0',
        name: AssistantToolName.RENDER_VIDEO_GENERATION,
        rawArgs: { id: GENERATION_ID },
      })
      expect(result.call?.status).toBe(AssistantToolCallStatus.FAILED)
      expect(result.content).toContain('「生成视频」')
      expect(result.call?.resultSummary).toContain('重新审核')
      expect(render).not.toHaveBeenCalled()
    },
  )

  it('任务详情标明当前版本的审核状态并提供补充建议', async () => {
    const issues = [{ type: '运镜', description: '补充第二镜的推进方向' }]
    const imageId = 'f7d707d0-2822-4015-8120-d6d12368620a'
    const registry = buildRegistry({
      generations: {
        get: jest.fn(async () => ({
          ...(generation({ issues }) as object),
          productionReviewCurrent: true,
          shots: [
            {
              startSec: 0,
              endSec: 3,
              visual: '耳机',
              caption: '',
              resources: [{ kind: 'prop', name: '耳机', imageId, fileName: '现场照片.png' }],
            },
          ],
        })),
      },
    })
    const result = await registry.invoke({
      id: 'm-step-1-0',
      name: AssistantToolName.GET_VIDEO_GENERATION,
      rawArgs: { id: GENERATION_ID },
    })
    expect(JSON.parse(result.content)).toMatchObject({
      productionReviewCurrent: true,
      reviewIssues: issues,
      shots: [{ resources: [{ kind: 'prop', name: '耳机' }] }],
    })
    expect(result.content).not.toContain(imageId)
    expect(result.content).not.toContain('现场照片.png')
  })

  it('渲染前总是提示付费生成镜头与声音开关，以及生成前审核缺失或未通过', () => {
    expect(renderWarning(generation(null))).toContain('付费服务')
    expect(renderWarning(generation(null))).toContain('未开启原生声音，成片为静音')
    const audible = Object.assign(generation(null), {
      clipAudio: true,
      clipResolution: '1080P' as const,
    })
    expect(renderWarning(audible)).toContain('（1080P）')
    expect(renderWarning(audible)).toContain('已开启原生声音')
    expect(renderWarning(generation(null))).toContain('成片烧录字幕')
    const captionless = Object.assign(generation(null), { captionsEnabled: false })
    expect(renderWarning(captionless)).toContain('成片不烧录字幕')
    expect(renderWarning(generation(null))).toContain('还没有生成前审核结果')
    const scorecard = {
      subject: ScorecardSubject.VIDEO_SCRIPT,
      verdict: ScorecardVerdict.REVISE,
      score: 66,
      dimensions: [{ key: 'hook', label: '钩子', score: 6, comment: '' }],
      issues: [],
      summary: '',
    }
    expect(renderWarning(generation(scorecard))).toContain('生成前审核结论为')
  })
})

describe('tool-result', () => {
  it('截断长文本与长数组，序列化后不超过上限', () => {
    const compacted = compactForModel({
      text: '字'.repeat(500),
      list: Array.from({ length: 15 }, (_, i) => i),
    }) as {
      text: string
      list: unknown[]
    }
    expect(Array.from(compacted.text)).toHaveLength(301)
    expect(compacted.list).toHaveLength(11)
    const serialized = serializeToolResult(
      Array.from({ length: 10 }, () => ({ body: 'x'.repeat(300) })),
    )
    expect(serialized.length).toBeLessThanOrEqual(ASSISTANT_TOOL_RESULT_MAX_CHARS + 20)
    expect(serialized).toContain('结果过长已截断')
  })
})
