/**
 * @file 审核经验整理展示测试
 * @description 验证进行中判断、手动整理不可用的原因（进行中优先于问题不足）与最近一次整理的结果说明。
 */
import {
  type VideoReviewLessonOverview,
  type VideoReviewLessonRun,
  VideoReviewLessonGroup,
  VideoReviewLessonRunStatus,
  VideoReviewLessonTrigger,
} from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  isReviewLessonRunActive,
  reviewLessonRunBlock,
  reviewLessonRunResult,
} from './review-lessons'

const run = (overrides: Partial<VideoReviewLessonRun> = {}): VideoReviewLessonRun => ({
  id: '11111111-1111-4111-8111-111111111111',
  trigger: VideoReviewLessonTrigger.MANUAL,
  status: VideoReviewLessonRunStatus.COMPLETED,
  cutoffAt: '2026-12-01T00:00:00.000Z',
  issueCount: 12,
  lessons: [],
  candidateIds: [],
  error: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  completedAt: '2026-12-01T00:01:00.000Z',
  ...overrides,
})

const overview = (overrides: Partial<VideoReviewLessonOverview> = {}): VideoReviewLessonOverview => ({
  rubricVersion: 2,
  newIssueCount: 6,
  threshold: 20,
  minIssues: 5,
  latestRun: null,
  ...overrides,
})

describe('审核经验整理展示', () => {
  it('排队与进行中视为进行中', () => {
    expect(isReviewLessonRunActive(run({ status: VideoReviewLessonRunStatus.PENDING }))).toBe(true)
    expect(isReviewLessonRunActive(run({ status: VideoReviewLessonRunStatus.RUNNING }))).toBe(true)
    expect(isReviewLessonRunActive(run())).toBe(false)
    expect(isReviewLessonRunActive(null)).toBe(false)
  })

  it('进行中或新增问题不足时给出不可整理的原因', () => {
    expect(reviewLessonRunBlock(overview())).toBeUndefined()
    expect(reviewLessonRunBlock(overview({ newIssueCount: 4 }))).toBe('新增问题至少 5 条才能整理')
    expect(
      reviewLessonRunBlock(
        overview({ newIssueCount: 0, latestRun: run({ status: VideoReviewLessonRunStatus.RUNNING }) }),
      ),
    ).toBe('整理进行中，请稍候')
  })

  it('按最近一次整理的状态给出结果说明', () => {
    expect(reviewLessonRunResult(null)).toBeNull()
    expect(reviewLessonRunResult(run({ status: VideoReviewLessonRunStatus.PENDING }))).toBeNull()
    expect(
      reviewLessonRunResult(run({ status: VideoReviewLessonRunStatus.FAILED, error: '超时' })),
    ).toBe('整理失败：超时')
    expect(reviewLessonRunResult(run())).toBe('整理了 12 个问题，没有归纳出反复出现的经验')
    expect(
      reviewLessonRunResult(
        run({
          lessons: [
            { title: '补实拍', rule: '工厂实景用实拍', group: VideoReviewLessonGroup.MATERIALS, occurrences: 3 },
          ],
        }),
      ),
    ).toBe('整理了 12 个问题，归纳出 1 条经验，已提交入库审批')
  })
})
