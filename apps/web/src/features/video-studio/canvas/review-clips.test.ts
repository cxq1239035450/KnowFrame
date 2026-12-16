/**
 * @file 画布审核与镜头列展示规则测试
 * @description 验证审核关卡在进行中、失败、通过、过期时的结论，镜头素材按当前分段归类与版本排序，以及待生成段落与秒数汇总。
 */
import { describe, expect, it } from 'vitest'
import type { BotReview, VideoClip, VideoGeneration, VideoShot } from '@knowframe/shared'
import {
  clipSlots,
  formatTimecode,
  reviewGateView,
  slotTitle,
  summarizeClipSlots,
} from './review-clips'

const completed = (verdict: 'pass' | 'revise' | 'fail', score: number): BotReview =>
  ({
    status: 'completed',
    running: false,
    error: null,
    updatedAt: '2026-01-01T00:00:00.000Z',
    scorecard: {
      subject: 'video-script',
      verdict,
      score,
      dimensions: [{ key: 'k', label: '剧本', score: 8, comment: '' }],
      issues: [],
      summary: '',
      reviewer: { id: 'bot', label: '审核 Bot' },
      reviewedAt: '2026-01-01T00:00:00.000Z',
    },
  }) as BotReview

const shot = (startSec: number, endSec: number): VideoShot => ({
  startSec,
  endSec,
  visual: '画面',
  caption: '',
})

const clip = (
  id: string,
  shotIndex: number,
  status: VideoClip['status'],
  createdAt: string,
): VideoClip => ({
  id,
  status,
  createdAt,
  generationId: 'g',
  shotIndex,
  durationSec: 10,
  workflowVersion: 'v1',
  error: null,
  mediaUrl: status === 'succeeded' ? '/media/' + id : null,
  audio: false,
})

describe('审核关卡', () => {
  it('没有启动审核的默认 pending 可以送审，排队中只认后端任务运行标记', () => {
    const pending: BotReview = {
      status: 'pending',
      scorecard: null,
      running: false,
      updatedAt: null,
      error: null,
    }
    expect(reviewGateView({ scriptReview: pending })).toMatchObject({
      title: '待提交',
      tone: 'default',
    })
    expect(reviewGateView({ scriptReview: { ...pending, running: true } })).toMatchObject({
      title: '排队中',
      tone: 'processing',
    })
    expect(reviewGateView({ scriptReview: { ...pending, status: 'running' } })).toMatchObject({
      title: '审核中断',
      tone: 'error',
    })
  })

  it('审核进行中、失败与未审核时没有分数', () => {
    const running = { ...completed('pass', 90), status: 'running', running: true } as BotReview
    expect(reviewGateView({ scriptReview: running }).tone).toBe('processing')
    const failed = { ...completed('pass', 90), status: 'failed', error: 'x' } as BotReview
    expect(reviewGateView({ scriptReview: failed })).toMatchObject({ score: null, tone: 'error' })
    const none = { ...completed('pass', 90), status: 'completed', scorecard: null } as BotReview
    expect(reviewGateView({ scriptReview: none }).title).toBe('尚未审核')
  })

  it('当前稿件按结论展示，稿件修改后标记过期但保留分数', () => {
    expect(
      reviewGateView({ scriptReview: completed('pass', 88), productionReviewCurrent: true }),
    ).toMatchObject({ score: 88, passed: true, stale: false, tone: 'success' })
    expect(
      reviewGateView({ scriptReview: completed('revise', 60), productionReviewCurrent: true }).tone,
    ).toBe('warning')
    expect(
      reviewGateView({ scriptReview: completed('pass', 88), productionReviewCurrent: false }),
    ).toMatchObject({ score: 88, stale: true, tone: 'default' })
  })
})

describe('镜头分段', () => {
  const g = {
    shots: [shot(0, 10), shot(10, 20), shot(20, 30)],
    clipSplitMode: 'per_shot',
  } as Pick<VideoGeneration, 'shots' | 'clipSplitMode'>

  it('只把已保存素材算作版本，按时间从旧到新；未保存的段落计入待生成', () => {
    const slots = clipSlots(g, [
      clip('b', 0, 'succeeded', '2026-01-02T00:00:00Z'),
      clip('a', 0, 'succeeded', '2026-01-01T00:00:00Z'),
      clip('c', 1, 'running', '2026-01-03T00:00:00Z'),
    ])
    expect(slots.map(s => s.versions.map(v => v.id))).toEqual([['a', 'b'], [], []])
    expect(slots[1]?.latest?.id).toBe('c')
    const summary = summarizeClipSlots(slots)
    expect(summary).toMatchObject({ total: 3, ready: 1, pendingSeconds: 20 })
    expect(summary.pending.map(s => s.order)).toEqual([2, 3])
  })

  it('成功但缺乏可用媒体时不计入可合成版本，仍保留最近提交记录', () => {
    const missing = { ...clip('a', 0, 'succeeded', '2026-01-01T00:00:00Z'), mediaUrl: null }
    const slots = clipSlots(g, [missing])
    expect(slots[0]?.latest).toBe(missing)
    expect(summarizeClipSlots(slots).ready).toBe(0)
  })

  it('标题使用分段序号与 mm:ss 时间', () => {
    const [first] = clipSlots(g, [])
    expect(first && slotTitle(first)).toBe('Clip P1（00:00–00:10）')
    expect(formatTimecode(75.4)).toBe('01:15')
    expect(formatTimecode(-1)).toBe('00:00')
  })
})
