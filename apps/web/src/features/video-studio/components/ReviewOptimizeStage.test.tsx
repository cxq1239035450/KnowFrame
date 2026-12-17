/**
 * @file 审核与优化环节渲染测试
 * @description 验证第三步同时展示审核结论与分数、按素材/剧本/运镜分组的建议及处理状态、素材建议的“转为素材需求”与“上传/从素材库选择”（全部需实拍时只能上传），素材拓展面板已移到上一步、不在本环节；审核过期时列出原因与重新审核入口；审核超过 5 分钟显示已用时与可能卡住的提示且不提供重复提交；底部展示审核经验整理进度，问题不足时“立即整理”不可用。渲染不发请求。
 */
import type { Scorecard, VideoGeneration, VideoMaterialNeedSet } from '@knowframe/shared'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import {
  outstandingSuggestions,
  suggestionKey,
  type SuggestionTracking,
} from '../review-suggestion-status'
import { scriptSuggestions } from '../script-review'
import { ReviewOptimizeStage } from './ReviewOptimizeStage'

const GENERATION = '00000000-0000-4000-8000-000000000002'
const mutate = vi.fn()
const needs: VideoMaterialNeedSet = {
  generationId: GENERATION,
  items: [],
  proposing: false,
  proposalError: null,
}

vi.mock('../api/material-needs.api', () => ({
  useMaterialNeeds: () => ({ data: needs, isLoading: false, error: null }),
  useProposeMaterialNeeds: () => ({ mutate, isPending: false }),
  useSaveMaterialNeeds: () => ({ mutate, isPending: false }),
  useGenerateMaterialNeeds: () => ({ mutateAsync: mutate, isPending: false }),
  useDeleteMaterialNeed: () => ({ mutate, isPending: false }),
  useRefineMaterialNeed: () => ({ mutate, isPending: false }),
  useAdoptMaterialVersion: () => ({ mutate, isPending: false }),
  useDeleteMaterialVersion: () => ({ mutate, isPending: false }),
}))
vi.mock('../api/reference-images.api', () => ({
  useReferenceImages: () => ({
    data: { generationId: GENERATION, firstFrame: null, references: [] },
  }),
}))
vi.mock('../api/video-review-lessons.api', () => ({
  useReviewLessonOverview: () => ({
    data: { rubricVersion: 2, newIssueCount: 3, threshold: 20, minIssues: 5, latestRun: null },
    isError: false,
  }),
  useStartReviewLessonRun: () => ({ mutate, isPending: false }),
}))
vi.mock('react-router', async importOriginal => ({
  ...(await importOriginal<typeof import('react-router')>()),
  useNavigate: () => vi.fn(),
}))
vi.mock('../api/asset-library.api', () => ({
  useSaveReferenceToLibrary: () => ({ isPending: false }),
}))

const scorecard: Scorecard = {
  subject: 'video-script',
  score: 61,
  reviewer: { id: 'bot', label: 'Bot' },
  reviewedAt: '2026-12-13T00:00:00.000Z',
  verdict: 'revise',
  summary: '请补充素材',
  dimensions: [],
  issues: [
    { type: '素材', ref: 'S1', description: '补充夜景参考图', severity: 'high' },
    { type: '素材', ref: 'S2', description: '补充车间画面', severity: 'medium' },
    { type: '剧本', ref: null, description: '精简结尾', severity: 'low' },
  ],
}

function generation(patch: Partial<VideoGeneration['scriptReview']> = {}): VideoGeneration {
  return {
    id: GENERATION,
    attempt: 1,
    running: false,
    productionReviewCurrent: true,
    shots: [
      { startSec: 0, endSec: 3, visual: '城市夜景', caption: '' },
      { startSec: 3, endSec: 6, visual: '【需实拍素材】车间', caption: '' },
    ],
    scriptReview: {
      status: 'completed',
      running: false,
      scorecard,
      error: null,
      updatedAt: '2026-12-13T00:00:00.000Z',
      ...patch,
    },
  } as unknown as VideoGeneration
}

function render(g: VideoGeneration, done: string[] = [], stale: string[] = []): string {
  const suggestions = scriptSuggestions(scorecard, g.shots)
  const statuses = Object.fromEntries(
    suggestions.filter(s => done.includes(s.detail)).map(s => [suggestionKey(s), 'done' as const]),
  )
  const tracking: SuggestionTracking = {
    suggestions,
    statuses,
    outstanding: outstandingSuggestions(suggestions, statuses),
    mark: vi.fn(),
  }
  return renderToStaticMarkup(
    <ReviewOptimizeStage
      generation={g}
      current
      reviewing={false}
      locked={false}
      contentModified={false}
      tracking={tracking}
      staleReasons={stale}
      onReview={vi.fn()}
      onConvertedNeeds={vi.fn()}
    />,
  )
}

describe('审核与优化环节', () => {
  it('审核过期时列出原因并提供重新审核', () => {
    const html = render(generation(), [], ['首帧图已更换', '模型已更改'])
    expect(html).toContain('审核结论已过期')
    expect(html).toContain('首帧图已更换')
    expect(html).toContain('模型已更改')
    expect(html).toContain('重新审核')
    expect(render(generation())).not.toContain('审核结论已过期')
  })

  it('展示结论与分数、分组建议的处理状态和素材操作，素材拓展不在本环节', () => {
    const html = render(generation(), ['补充夜景参考图'])
    expect(html).toContain('61 分')
    expect(html).toContain('素材（1 条待处理）')
    expect(html).toContain('剧本（1 条待处理）')
    expect(html).toContain('运镜（无）')
    expect(html).toContain('已处理')
    expect(html).toContain('待处理')
    expect(html).toContain('需实拍')
    expect(html).toContain('转为素材需求')
    expect(html).toContain('上传/从素材库选择')
    expect(html).not.toContain('素材拓展（可选）')
    expect(html).toContain('上次整理后新增 3 个中、高严重度问题，满 20')
    expect(html).toMatch(/<button[^>]*disabled[^>]*>(<[^>]+>)*立即整理/)
    expect(mutate).not.toHaveBeenCalled()
  })

  it('审核超过 5 分钟显示已用时与可能卡住，不提供重复提交', () => {
    const since = new Date(Date.now() - 6 * 60_000).toISOString()
    const html = render(generation({ status: 'running', running: true, updatedAt: since }))
    expect(html).toContain('已用时 6:0')
    expect(html).toContain('审核时间较长，可能卡住')
    expect(html).not.toContain('转为素材需求')
  })

  it('审核刚开始时只显示已用时', () => {
    const since = new Date(Date.now() - 30_000).toISOString()
    const html = render(generation({ status: 'running', running: true, updatedAt: since }))
    expect(html).toContain('已用时 0:3')
    expect(html).not.toContain('可能卡住')
  })

  it('优先按审核提交时间计时，排队期间也计入', () => {
    const g = generation({ status: 'running', running: true, updatedAt: new Date().toISOString() })
    const html = render({
      ...g,
      scriptReviewStartedAt: new Date(Date.now() - 7 * 60_000).toISOString(),
    })
    expect(html).toContain('已用时 7:0')
    expect(html).toContain('审核时间较长，可能卡住')
  })

  it('长时间停留在 pending 排队状态时明确提示后台队列消费者可能未运行', () => {
    const since = new Date(Date.now() - 6 * 60_000).toISOString()
    const html = render(generation({ status: 'pending', running: true, updatedAt: since }))
    expect(html).toContain('审核任务正在排队等待后台执行')
    expect(html).toContain('审核长时间排队未开始，后台队列可能未运行')
  })
})
