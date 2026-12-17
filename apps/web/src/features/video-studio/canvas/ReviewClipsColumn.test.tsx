/**
 * @file 画布双审与版本列渲染测试
 * @description 模拟素材和镜头接口，校验初始送审、排队、素材异常、分组建议与分段选用，确保同一时刻不会显示冲突操作。
 */
import type { VideoClip, VideoGeneration } from '@knowframe/shared'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { ScriptSuggestion } from '../script-review'
import { CanvasEditContext } from './canvas-edit'
import { ReviewClipsColumn } from './ReviewClipsColumn'

const context = vi.hoisted(() => ({ clips: [] as VideoClip[] }))
vi.mock('../api/video-studio.api', () => ({
  useVideoClips: () => ({ data: context.clips }),
}))
vi.mock('../api/material-needs.api', () => ({
  useMaterialNeeds: () => ({ data: { items: [{ status: 'failed', shotIndexes: [0] }] } }),
}))
vi.mock('../hooks/useProductionGate', () => ({
  useProductionGate: () => ({ materialsRunning: false, issues: [] }),
}))

const draft = {
  id: 'test-generation',
  draftRevision: 1,
  running: false,
  durationSec: 7,
  shots: [
    { startSec: 0, endSec: 3, visual: '车间', caption: '' },
    { startSec: 3, endSec: 7, visual: '沿阀杆上摇', caption: '' },
  ],
  clipSplitMode: 'smart',
  scriptReview: {
    status: 'pending',
    running: false,
    scorecard: null,
    error: null,
    updatedAt: null,
  },
} as unknown as VideoGeneration

function render(g = draft, pending: ScriptSuggestion[] = [], selectedClipIds?: string[]): string {
  const edit = {
    editScript: vi.fn(),
    editSegment: vi.fn(),
    askCopilot: vi.fn(),
    submitReview: vi.fn(),
    openClipPlan: vi.fn(),
    reviewTracking: {
      suggestions: pending,
      statuses: {},
      outstanding: { pending, ignored: [] },
      mark: vi.fn(),
    },
  }
  return renderToStaticMarkup(
    <CanvasEditContext.Provider value={edit}>
      <ReviewClipsColumn generation={g} selectedClipIds={selectedClipIds} onSelectClip={vi.fn()} />
    </CanvasEditContext.Provider>,
  )
}

describe('ReviewClipsColumn', () => {
  it('默认 pending 保留送审入口和真实素材失败提示，无假计时', () => {
    const html = render()
    expect(html).toContain('待提交')
    expect(html).toContain('提交分镜审核')
    expect(html).not.toContain('已用时')
    expect(html).toContain('1 项拓展失败')
    expect(html).toContain('补充素材')
    expect(html).toContain('2 镜 · 7 秒')
  })
  it('有队列任务时隐藏重复送审入口并禁用生成计划', () => {
    const html = render({ ...draft, scriptReview: { ...draft.scriptReview, running: true } })
    expect(html).toContain('排队中')
    expect(html).not.toContain('提交分镜审核')
    expect(html).toMatch(/<button[^>]*disabled[^>]*><span>查看生成计划/)
  })
  it('只对当前有效的审核显示分组处理入口', () => {
    const pending: ScriptSuggestion[] = [
      { key: 'issue-0', group: 'camera', label: '调整上摇', detail: '减慢上摇', shotNumbers: [2] },
    ]
    const reviewed = {
      ...draft,
      productionReviewCurrent: true,
      scriptReview: {
        ...draft.scriptReview,
        status: 'completed',
        scorecard: { score: 62, verdict: 'revise' },
      },
    } as VideoGeneration
    const html = render(reviewed, pending)
    expect(html).toContain('调整上摇')
    expect(html).toContain('处理审核建议')
    expect(render({ ...reviewed, productionReviewCurrent: false }, pending)).not.toContain(
      '处理审核建议',
    )
  })
  it('选用旧版时，缩略图与卡片标签保持相同的版本号', () => {
    context.clips = ['one', 'two'].map((id, i) => ({
      id,
      status: 'succeeded',
      createdAt: '2026-12-0' + (i + 1),
      durationSec: 7,
      generationId: draft.id,
      shotIndex: 0,
      shotEndIndex: 1,
      workflowVersion: 'w1',
      audio: false,
      error: null,
      mediaUrl: '/' + id + '.mp4',
    }))
    try {
      const html = render(draft, [], ['one'])
      expect(html).toContain('采用 v1')
      expect(html).toContain('aria-pressed="true" aria-label="P1 采用版本 v1"')
      expect(html).toContain('aria-pressed="false" aria-label="P1 采用版本 v2"')
    } finally {
      context.clips = []
    }
  })
})
