/**
 * @file 生成任务状态展示测试
 * @description 覆盖状态标签、操作可见性、进度与失败提示文案，以及生成前审核的轮询判断。
 */
import { type VideoGeneration, VideoGenerationStatus } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  GENERATION_STATUS_META,
  getFailureText,
  getGenerationActions,
  getGenerationBadge,
  getProgressText,
  isScriptReviewActive,
  resolveEngineLabel,
  shouldPollGeneration,
} from './generation-status'

const BASE: VideoGeneration = {
  id: '00000000-0000-4000-8000-000000000001',
  status: 'scripted',
  failedStage: null,
  error: null,
  inputText: '秋季新品',
  imageUrl: null,
  durationSec: 10,
  aspectRatio: '9:16',
  placement: 'tiktok-feed',
  market: 'global',
  outputLanguage: 'en',
  contentStyle: null,
  visualStyle: null,
  topicId: null,
  enterpriseProfileId: null,
  contentTemplate: 'trade_product',
  trade: null,
  title: '标题',
  imageDescription: null,
  script: '脚本',
  shots: [],
  videoPrompt: '提示词',
  negativePrompt: null,
  scriptEngine: 'agy',
  renderEngine: null,
  publishCopy: null,
  hashtags: [],
  creativeBasis: null,
  citations: [],
  reviewLessons: [],
  personaCitation: null,
  trendCitation: null,
  scriptReview: {
    status: 'pending',
    scorecard: null,
    error: null,
    running: false,
    updatedAt: null,
  },
  scriptReviewSuggestions: null,
  renderId: null,
  videoUrl: null,
  productViewsConfirmed: false,
  clipAudio: false,
  captionsEnabled: true,
  clipSplitMode: 'per_shot',
  clipGuideMode: 'reference',
  attempt: 1,
  running: false,
  interrupted: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const META = {
  scriptEngine: { id: 'agy', label: 'Antigravity CLI' },
  renderEngine: { id: 'mock', label: '本地模拟' },
  publisherEngine: { id: 'mock', label: '模拟发布' },
}

const make = (patch: Partial<VideoGeneration>): VideoGeneration => ({ ...BASE, ...patch })

describe('getGenerationBadge', () => {
  it('每个状态都有标签', () => {
    Object.values(VideoGenerationStatus).forEach(status =>
      expect(GENERATION_STATUS_META[status].label).toBeTruthy(),
    )
  })

  it('中断优先显示为已中断', () => {
    expect(getGenerationBadge(make({ status: 'scripting', interrupted: true })).label).toBe(
      '已中断',
    )
    expect(getGenerationBadge(make({ status: 'rendering', running: true })).label).toBe(
      '生成视频中',
    )
  })
})

describe('getGenerationActions', () => {
  it('有脚本时可编辑，已有成片时按钮改为重新生成镜头素材', () => {
    const actions = getGenerationActions(make({ renderId: BASE.id }))
    expect(actions).toMatchObject({
      visible: true,
      editable: true,
      renderLabel: '重新生成镜头素材',
    })
  })

  it('脚本失败时只能重试生成脚本', () => {
    const actions = getGenerationActions(
      make({ status: 'failed', failedStage: 'script', script: null, videoPrompt: null }),
    )
    expect(actions).toMatchObject({ visible: true, editable: false, rescriptLabel: '重试生成脚本' })
  })

  it('首次生成脚本中不展示操作区，执行中禁用', () => {
    const actions = getGenerationActions(
      make({ status: 'scripting', running: true, script: null, videoPrompt: null }),
    )
    expect(actions).toMatchObject({ visible: false, disabled: true })
  })
})

describe('getProgressText / getFailureText', () => {
  it('执行中提示使用的引擎与等待时间', () => {
    expect(getProgressText(make({ status: 'scripting', running: true }), META, 12)).toBe(
      '正在调用 Antigravity CLI 生成脚本与提示词，已等待 12 秒…',
    )
    expect(getProgressText(make({ status: 'rendering', running: true }), META, 3)).toBe(
      '正在生成镜头，已等待 3 秒…',
    )
  })

  it('已有素材与合成中的状态独立于生成镜头', () => {
    expect(getGenerationBadge(make({ status: 'clips_ready' })).label).toBe('待剪辑')
    expect(getProgressText(make({ status: 'composing', running: true }), META, 2)).toContain(
      '合成视频',
    )
    expect(
      getFailureText(make({ status: 'failed', failedStage: 'compose', error: '素材丢失' })),
    ).toContain('视频合成失败')
  })

  it('中断时提示可以重新提交', () => {
    expect(getProgressText(make({ status: 'rendering', interrupted: true }), META, 0)).toContain(
      '视频生成',
    )
    expect(getProgressText(BASE, META, 0)).toBeNull()
  })

  it('失败时按阶段提示，已知偶发问题附带说明', () => {
    expect(getFailureText(make({ status: 'failed', failedStage: 'video', error: 'boom' }))).toBe(
      '视频生成失败：boom',
    )
    expect(
      getFailureText(
        make({ status: 'failed', failedStage: 'script', error: 'empty conversation id' }),
      ),
    ).toContain('已知偶发问题')
    expect(getFailureText(BASE)).toBeNull()
  })

  it('生成任务记录的引擎与当前配置不同时显示原始 id', () => {
    expect(resolveEngineLabel('remotion', META.renderEngine)).toBe('remotion')
    expect(resolveEngineLabel(null, META.renderEngine)).toBe('本地模拟')
  })
})

describe('isScriptReviewActive / shouldPollGeneration', () => {
  const completed = { ...BASE.scriptReview, status: 'completed' as const }

  it('有脚本且校验未结束时继续轮询', () => {
    expect(isScriptReviewActive(BASE)).toBe(true)
    expect(shouldPollGeneration(make({ scriptReview: completed }))).toBe(false)
    expect(shouldPollGeneration(make({ scriptReview: { ...completed, running: true } }))).toBe(true)
  })

  it('还没有脚本时不因校验状态轮询', () => {
    expect(isScriptReviewActive(make({ script: null, videoPrompt: null }))).toBe(false)
    expect(
      shouldPollGeneration(make({ status: 'rendering', running: true, scriptReview: completed })),
    ).toBe(true)
  })
})
