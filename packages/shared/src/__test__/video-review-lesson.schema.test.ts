/**
 * @file 审核经验 schema 测试
 * @description 覆盖建议处理状态（键格式、只接受已处理与忽略）、定向优化附带的建议键（格式、去重、条数）、审核经验条目（分组、规则长度）、写脚本采用的经验引用（条数上限）、整理记录与评分表的评分规则版本字段的合法与非法样例。
 */
import { describe, expect, it } from 'vitest'
import {
  ScorecardSchema,
  UpdateVideoReviewSuggestionsSchema,
  VIDEO_REVIEW_LESSON_PROMPT_MAX,
  VIDEO_REVIEW_LESSON_RULE_MAX,
  VIDEO_REVIEW_SUGGESTION_KEYS_MAX,
  VideoReviewLessonRefsSchema,
  VideoReviewLessonRunSchema,
  VideoReviewLessonSchema,
  VideoRevisionRequestSchema,
} from '../index'

const reviewedAt = '2026-12-17T03:00:00.000Z'

describe('UpdateVideoReviewSuggestionsSchema', () => {
  it('接受问题序号、维度与总结三种键，状态只能是已处理或忽略', () => {
    const parsed = UpdateVideoReviewSuggestionsSchema.parse({
      reviewedAt,
      statuses: { 'issue-0': 'done', 'dim-camera': 'ignored', summary: 'done' },
    })
    expect(Object.keys(parsed.statuses)).toHaveLength(3)
  })

  it('拒绝其他键格式、待处理状态与非法时间', () => {
    const bad = [
      { reviewedAt, statuses: { 'materials:abc': 'done' } },
      { reviewedAt, statuses: { 'issue-1': 'pending' } },
      { reviewedAt: '昨天', statuses: {} },
    ]
    for (const input of bad)
      expect(UpdateVideoReviewSuggestionsSchema.safeParse(input).success).toBe(false)
  })
})

describe('VideoRevisionRequestSchema.suggestionKeys', () => {
  const revision = {
    target: 'script',
    attempt: 3,
    reviewedAt,
    revisionNote: '精简结尾',
    shotNumbers: [2],
  }

  it('可以省略；提供时接受合法且不重复的建议键', () => {
    expect(VideoRevisionRequestSchema.parse(revision).suggestionKeys).toBeUndefined()
    expect(
      VideoRevisionRequestSchema.parse({ ...revision, suggestionKeys: ['issue-0', 'issue-3'] })
        .suggestionKeys,
    ).toEqual(['issue-0', 'issue-3'])
  })

  it('拒绝空数组、重复键、非法格式与超过上限', () => {
    const tooMany = Array.from(
      { length: VIDEO_REVIEW_SUGGESTION_KEYS_MAX + 1 },
      (_, i) => `issue-${i}`,
    )
    for (const suggestionKeys of [[], ['issue-0', 'issue-0'], ['materials:abc'], tooMany])
      expect(VideoRevisionRequestSchema.safeParse({ ...revision, suggestionKeys }).success).toBe(
        false,
      )
  })
})

describe('VideoReviewLessonRefsSchema', () => {
  const ref = {
    citation: {
      entryId: '0b6c2b5e-6f3a-4f3e-9d61-2f1b8a8d6a11',
      version: 1,
      title: '审核经验 · 素材 · 占位须补素材',
      sourceUrl: null,
    },
    group: 'materials',
    rule: '缺少实拍图时写待补充占位',
  }

  it('接受不超过注入上限的经验引用', () => {
    const refs = Array.from({ length: VIDEO_REVIEW_LESSON_PROMPT_MAX }, () => ref)
    expect(VideoReviewLessonRefsSchema.parse(refs)).toHaveLength(VIDEO_REVIEW_LESSON_PROMPT_MAX)
  })

  it('拒绝超过上限、未知分组与空规则', () => {
    const refs = Array.from({ length: VIDEO_REVIEW_LESSON_PROMPT_MAX + 1 }, () => ref)
    expect(VideoReviewLessonRefsSchema.safeParse(refs).success).toBe(false)
    expect(VideoReviewLessonRefsSchema.safeParse([{ ...ref, group: 'audio' }]).success).toBe(false)
    expect(VideoReviewLessonRefsSchema.safeParse([{ ...ref, rule: '' }]).success).toBe(false)
  })
})

describe('VideoReviewLessonSchema', () => {
  const lesson = {
    title: '占位须补素材',
    rule: '缺少实拍图时写待补充占位',
    group: 'materials',
    occurrences: 3,
  }

  it('接受合法的经验条目', () => {
    expect(VideoReviewLessonSchema.parse(lesson)).toEqual(lesson)
  })

  it('拒绝未知分组、超长规则与非正出现次数', () => {
    expect(VideoReviewLessonSchema.safeParse({ ...lesson, group: 'audio' }).success).toBe(false)
    expect(
      VideoReviewLessonSchema.safeParse({
        ...lesson,
        rule: '长'.repeat(VIDEO_REVIEW_LESSON_RULE_MAX + 1),
      }).success,
    ).toBe(false)
    expect(VideoReviewLessonSchema.safeParse({ ...lesson, occurrences: 0 }).success).toBe(false)
  })
})

describe('VideoReviewLessonRunSchema', () => {
  const run = {
    id: '0b6c2b5e-6f3a-4f3e-9d61-2f1b8a8d6a11',
    trigger: 'auto',
    status: 'completed',
    cutoffAt: reviewedAt,
    issueCount: 21,
    lessons: [],
    candidateIds: [],
    error: null,
    createdAt: reviewedAt,
    completedAt: reviewedAt,
  }

  it('接受合法的整理记录', () => {
    expect(VideoReviewLessonRunSchema.parse(run).issueCount).toBe(21)
  })

  it('拒绝未知触发方式与状态', () => {
    expect(VideoReviewLessonRunSchema.safeParse({ ...run, trigger: 'cron' }).success).toBe(false)
    expect(VideoReviewLessonRunSchema.safeParse({ ...run, status: 'done' }).success).toBe(false)
  })
})

describe('ScorecardSchema.rubricVersion', () => {
  const scorecard = {
    subject: 'video-script',
    verdict: 'revise',
    score: 66,
    dimensions: [{ key: 'script', label: '剧本', score: 7, comment: '' }],
    issues: [],
    summary: '',
    reviewer: { id: 'bot', label: 'bot' },
    reviewedAt,
  }

  it('旧评分表没有版本号，新评分表带正整数版本号', () => {
    expect(ScorecardSchema.parse(scorecard).rubricVersion).toBeUndefined()
    expect(ScorecardSchema.parse({ ...scorecard, rubricVersion: 2 }).rubricVersion).toBe(2)
    expect(ScorecardSchema.safeParse({ ...scorecard, rubricVersion: 0 }).success).toBe(false)
  })
})
