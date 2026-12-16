/**
 * @file 生成镜头审核关卡测试
 * @description 验证审核有效且通过时不弹确认、尚未审核与审核过期时给出跳过审核的说明、未通过时整理结论分数与最严重的问题，并识别服务端的审核未通过错误。
 */
import type { BotReview, Scorecard, VideoGeneration } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import { ApiError } from '@/lib/request'
import { isReviewNotPassedError, reviewGatePrompt } from './review-gate'

const card = (patch: Partial<Scorecard>): Scorecard => ({
  subject: 'video-script',
  score: 58,
  reviewer: { id: 'bot', label: 'Bot' },
  reviewedAt: '2026-12-13T00:00:00.000Z',
  verdict: 'revise',
  summary: '节奏偏慢',
  dimensions: [],
  issues: [],
  ...patch,
})
const review = (scorecard: Scorecard | null, status: BotReview['status'] = 'completed') =>
  ({ status, scorecard, error: null, running: false, updatedAt: null }) as unknown as BotReview

/** 默认是“审核仍对应当前内容”的任务，过期场景单独指定 */
const gen = (
  scorecard: Scorecard | null,
  patch: Partial<VideoGeneration> = {},
  status: BotReview['status'] = 'completed',
) =>
  ({
    scriptReview: review(scorecard, status),
    productionReviewCurrent: true,
    productionReviewStaleReasons: [],
    ...patch,
  }) as VideoGeneration

describe('reviewGatePrompt', () => {
  it('审核有效且通过时直接生成', () => {
    expect(reviewGatePrompt(gen(card({ verdict: 'pass' })))).toBeUndefined()
  })
  it('未通过时按严重程度列出前三条问题并统计剩余条数', () => {
    const prompt = reviewGatePrompt(
      gen(
        card({
          issues: [
            { type: '剧本', ref: null, description: '结尾拖沓', severity: 'low' },
            { type: '素材', ref: 'S1', description: '缺少实拍', severity: 'high' },
            { type: '运镜', ref: 'S2', description: '镜头跳切', severity: 'medium' },
            { type: '剧本', ref: 'S3', description: '卖点重复', severity: 'low' },
          ],
        }),
      ),
    )
    expect(prompt).toEqual({
      kind: 'verdict',
      verdict: '需修改',
      score: 58,
      issues: ['素材 · S1：缺少实拍', '运镜 · S2：镜头跳切', '剧本：结尾拖沓'],
      more: 1,
    })
  })
  it('没有问题明细时用摘要，尚未审核时提示跳过审核', () => {
    expect(reviewGatePrompt(gen(card({ verdict: 'fail' })))?.issues).toEqual(['节奏偏慢'])
    expect(reviewGatePrompt(gen(null, {}, 'failed'))).toEqual({
      kind: 'missing',
      verdict: null,
      score: null,
      issues: [],
      more: 0,
    })
  })
  it('审核已过期时列出过期原因，即使结论是通过也要确认', () => {
    const prompt = reviewGatePrompt(
      gen(card({ verdict: 'pass' }), {
        productionReviewCurrent: false,
        productionReviewStaleReasons: ['首帧图已更换', '模型已更改'],
      }),
    )
    expect(prompt).toEqual({
      kind: 'stale',
      verdict: '合格',
      score: 58,
      issues: ['首帧图已更换', '模型已更改'],
      more: 0,
    })
  })
  it('页面上有未送审的修改时也算过期', () => {
    expect(reviewGatePrompt(gen(card({ verdict: 'pass' })), true)).toMatchObject({
      kind: 'stale',
      issues: ['页面上有未送审的修改'],
    })
  })
})

describe('isReviewNotPassedError', () => {
  it('只识别审核未通过的业务错误', () => {
    expect(
      isReviewNotPassedError(new ApiError('未通过', 409, 'PRODUCTION_REVIEW_NOT_PASSED')),
    ).toBe(true)
    expect(isReviewNotPassedError(new ApiError('冲突', 409, 'INVALID_STATE'))).toBe(false)
    expect(isReviewNotPassedError(new Error('x'))).toBe(false)
  })
})
