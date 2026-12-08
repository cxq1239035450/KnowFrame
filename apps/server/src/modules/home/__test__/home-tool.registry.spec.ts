/**
 * @file 首页对话工具注册表测试
 * @description 验证 24 个工具都提供了说明与 type=object 的入参 JSON Schema；未知工具名只回传错误不记录轨迹；业务异常转换为 failed 记录与可读错误；L2 预检的风险提示（渲染前 Bot 校验缺失或未通过、发布不可撤回）；工具结果裁剪后不超过上限。
 */
import {
  AssistantToolCallStatus,
  AssistantToolName,
  ScorecardSubject,
  ScorecardVerdict,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { ASSISTANT_TOOL_RESULT_MAX_CHARS } from '../home.constants'
import { HomeToolRegistry } from '../tools/home-tool.registry'
import { compactForModel, serializeToolResult } from '../tools/tool-result'
import { renderWarning } from '../tools/video.tools'

const GENERATION_ID = '66666666-6666-4666-8666-666666666666'
const RENDER_ID = '77777777-7777-4777-8777-777777777777'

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
  )
}

const generation = (scorecard: unknown) =>
  ({
    id: GENERATION_ID,
    title: '饮水机',
    script: '脚本',
    videoPrompt: 'prompt',
    running: false,
    scriptReview: { status: 'completed', scorecard },
  }) as never

describe('HomeToolRegistry', () => {
  it('24 个工具都有说明与 type=object 的入参 JSON Schema', () => {
    const definitions = buildRegistry().definitions()
    expect(definitions.map(item => item.name)).toEqual(Object.values(AssistantToolName))
    for (const definition of definitions) {
      expect(definition.description).toMatch(/^［(read|L1|L2)］/)
      expect(definition.parameters).toMatchObject({ type: 'object' })
    }
  })

  it('未知工具名不记录轨迹；业务异常记录为 failed 并把可读错误回传模型', async () => {
    const registry = buildRegistry({
      collections: {
        retryReview: jest.fn(async () => {
          throw BusinessException.invalidState('该批次没有可重新校验的内容')
        }),
      },
    })
    await expect(registry.invoke({ id: 'm-step-1-0', name: 'rm_rf', rawArgs: '{}' })).resolves.toEqual({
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

  it('渲染前提示 Bot 脚本校验缺失或未通过', () => {
    expect(renderWarning(generation(null))).toContain('还没有 Bot 校验结果')
    const scorecard = {
      subject: ScorecardSubject.VIDEO_SCRIPT,
      verdict: ScorecardVerdict.REVISE,
      score: 66,
      dimensions: [{ key: 'hook', label: '钩子', score: 6, comment: '' }],
      issues: [],
      summary: '',
    }
    expect(renderWarning(generation(scorecard))).toContain('Bot 脚本校验结论为')
  })
})

describe('tool-result', () => {
  it('截断长文本与长数组，序列化后不超过上限', () => {
    const compacted = compactForModel({ text: '字'.repeat(500), list: Array.from({ length: 15 }, (_, i) => i) }) as {
      text: string
      list: unknown[]
    }
    expect(Array.from(compacted.text)).toHaveLength(301)
    expect(compacted.list).toHaveLength(11)
    const serialized = serializeToolResult(Array.from({ length: 10 }, () => ({ body: 'x'.repeat(300) })))
    expect(serialized.length).toBeLessThanOrEqual(ASSISTANT_TOOL_RESULT_MAX_CHARS + 20)
    expect(serialized).toContain('结果过长已截断')
  })
})
