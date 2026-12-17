/**
 * @file 审核经验纯函数测试
 * @description 验证问题收集（只取当前评分规则版本、统计区间内的中、高严重度问题，忽略的问题不参与，按审核时间从新到旧编号并截取上限）、分组规则、提示词（排除误报说明、问题编号与截断）、输出 JSON Schema（只能引用本次编号）、结果规范化（过滤无效引用、支撑不足与重复标题，按出现次数排序截取）与入库候选内容。
 */
import {
  type Scorecard,
  ScorecardIssueSeverity,
  ScorecardSubject,
  ScorecardVerdict,
  VIDEO_REVIEW_LESSON_MAX_LESSONS,
  VideoReviewLessonGroup,
  VideoReviewSuggestionStatus,
} from '@knowframe/shared'
import {
  collectLessonIssues,
  lessonIssueGroup,
  type ReviewedGeneration,
} from '../review-lessons/review-lesson-issues'
import {
  buildReviewLessonContent,
  reviewLessonTitle,
  sourceKeyOfReviewLesson,
} from '../review-lessons/review-lesson-knowledge'
import {
  normalizeReviewLessons,
  ReviewLessonError,
} from '../review-lessons/review-lesson-normalize'
import {
  buildReviewLessonPrompt,
  LESSON_ISSUE_DESCRIPTION_MAX,
  reviewLessonJsonSchema,
} from '../review-lessons/review-lesson-prompt'

const card = (reviewedAt: string, overrides: Partial<Scorecard> = {}): Scorecard => ({
  subject: ScorecardSubject.VIDEO_SCRIPT,
  verdict: ScorecardVerdict.REVISE,
  score: 60,
  dimensions: [],
  issues: [
    {
      type: '缺少实拍',
      severity: ScorecardIssueSeverity.HIGH,
      description: '没有产品实拍图',
      ref: null,
    },
    {
      type: '钩子偏弱',
      severity: ScorecardIssueSeverity.MEDIUM,
      description: '开头没有冲突',
      ref: null,
    },
    {
      type: '字幕偏长',
      severity: ScorecardIssueSeverity.LOW,
      description: '字幕超过一行',
      ref: null,
    },
  ],
  summary: '',
  reviewer: { id: 'bot', label: 'Bot' },
  reviewedAt,
  rubricVersion: 2,
  ...overrides,
})

const generation = (
  id: string,
  scorecard: Scorecard | null,
  extra: Partial<ReviewedGeneration> = {},
): ReviewedGeneration => ({
  id,
  scorecard,
  suggestions: null,
  contentTemplate: null,
  placement: 'tiktok-feed',
  ...extra,
})

const window = { rubricVersion: 2, after: null, until: new Date('2026-06-01T00:00:00.000Z') }

describe('collectLessonIssues', () => {
  it('只收集中、高严重度问题，按审核时间从新到旧编号', () => {
    const issues = collectLessonIssues(
      [
        generation('g1', card('2026-05-01T00:00:00.000Z')),
        generation('g2', card('2026-05-02T00:00:00.000Z')),
      ],
      window,
    )
    expect(issues.map(issue => [issue.ref, issue.generationId, issue.type])).toEqual([
      ['I1', 'g2', '缺少实拍'],
      ['I2', 'g2', '钩子偏弱'],
      ['I3', 'g1', '缺少实拍'],
      ['I4', 'g1', '钩子偏弱'],
    ])
    expect(issues[0]).toMatchObject({
      group: VideoReviewLessonGroup.MATERIALS,
      status: VideoReviewSuggestionStatus.PENDING,
    })
  })

  it('跳过旧评分规则、区间外与没有评分表的审核', () => {
    const issues = collectLessonIssues(
      [
        generation('old-rubric', card('2026-05-01T00:00:00.000Z', { rubricVersion: undefined })),
        generation('before', card('2026-03-01T00:00:00.000Z')),
        generation('after-until', card('2026-07-01T00:00:00.000Z')),
        generation('none', null),
        generation('in', card('2026-05-01T00:00:00.000Z')),
      ],
      { ...window, after: new Date('2026-04-01T00:00:00.000Z') },
    )
    expect(new Set(issues.map(issue => issue.generationId))).toEqual(new Set(['in']))
  })

  it('忽略的问题视为误报不参与；已处理的问题带上状态；过期轮次的标记不生效', () => {
    const reviewedAt = '2026-05-01T00:00:00.000Z'
    const marked = generation('g1', card(reviewedAt), {
      suggestions: {
        reviewedAt,
        statuses: {
          'issue-0': VideoReviewSuggestionStatus.IGNORED,
          'issue-1': VideoReviewSuggestionStatus.DONE,
        },
      },
    })
    const stale = generation('g2', card(reviewedAt), {
      suggestions: {
        reviewedAt: '2026-04-01T00:00:00.000Z',
        statuses: { 'issue-0': VideoReviewSuggestionStatus.IGNORED },
      },
    })
    const issues = collectLessonIssues([marked, stale], window)
    expect(issues.map(issue => [issue.generationId, issue.type, issue.status])).toEqual([
      ['g1', '钩子偏弱', VideoReviewSuggestionStatus.DONE],
      ['g2', '缺少实拍', VideoReviewSuggestionStatus.PENDING],
      ['g2', '钩子偏弱', VideoReviewSuggestionStatus.PENDING],
    ])
  })

  it('按上限截取最近的问题', () => {
    const issues = collectLessonIssues(
      [
        generation('g1', card('2026-05-01T00:00:00.000Z')),
        generation('g2', card('2026-05-02T00:00:00.000Z')),
      ],
      window,
      3,
    )
    expect(issues.map(issue => issue.ref)).toEqual(['I1', 'I2', 'I3'])
    expect(issues[2]?.generationId).toBe('g1')
  })

  it('分组规则与页面一致', () => {
    expect(lessonIssueGroup('参考图不足')).toBe(VideoReviewLessonGroup.MATERIALS)
    expect(lessonIssueGroup('运镜单调')).toBe(VideoReviewLessonGroup.CAMERA)
    expect(lessonIssueGroup('卖点不清')).toBe(VideoReviewLessonGroup.SCRIPT)
  })
})

describe('审核经验提示词与规范化', () => {
  const issues = collectLessonIssues(
    [
      generation(
        'g1',
        card('2026-05-01T00:00:00.000Z', {
          issues: [
            {
              type: '缺少实拍',
              severity: ScorecardIssueSeverity.HIGH,
              description: '长'.repeat(400),
              ref: null,
            },
            {
              type: '缺少参考图',
              severity: ScorecardIssueSeverity.MEDIUM,
              description: '没有侧面',
              ref: null,
            },
          ],
        }),
      ),
    ],
    window,
  )

  it('提示词列出问题编号、说明误报已排除并截断过长描述', () => {
    const prompt = buildReviewLessonPrompt(issues)
    expect(prompt).toContain('用户标记为忽略的误报已排除')
    expect(prompt).toContain('- [I1] 分组=materials 严重度=high')
    expect(prompt).toContain(`${'长'.repeat(LESSON_ISSUE_DESCRIPTION_MAX)}…`)
    expect(prompt).not.toContain('长'.repeat(LESSON_ISSUE_DESCRIPTION_MAX + 1))
  })

  it('输出 Schema 只允许引用本次编号', () => {
    const schema = reviewLessonJsonSchema(['I1', 'I2']) as {
      properties: {
        lessons: {
          maxItems: number
          items: { properties: { issueRefs: { items: { enum: string[] } } } }
        }
      }
    }
    expect(schema.properties.lessons.maxItems).toBe(VIDEO_REVIEW_LESSON_MAX_LESSONS)
    expect(schema.properties.lessons.items.properties.issueRefs.items.enum).toEqual(['I1', 'I2'])
  })

  it('过滤无效引用、支撑不足、未知分组与重复标题，按出现次数排序', () => {
    const allowed = new Set(['I1', 'I2', 'I3'])
    const lessons = normalizeReviewLessons(
      {
        lessons: [
          { title: '钩子', rule: '开头先给冲突', group: 'script', issueRefs: ['I1', 'I9'] },
          {
            title: ' 素材 ',
            rule: ' 缺实拍时改用示意 ',
            group: 'materials',
            issueRefs: ['I1', 'I2', 'I2'],
          },
          { title: '运镜', rule: '变化景别', group: 'camera', issueRefs: ['I1', 'I2', 'I3'] },
          { title: '运镜', rule: '重复', group: 'camera', issueRefs: ['I1', 'I2'] },
          { title: '未知', rule: '规则', group: 'other', issueRefs: ['I1', 'I2'] },
        ],
      },
      allowed,
    )
    expect(lessons).toEqual([
      {
        title: '运镜',
        rule: '变化景别',
        group: 'camera',
        occurrences: 3,
        issueRefs: ['I1', 'I2', 'I3'],
      },
      {
        title: '素材',
        rule: '缺实拍时改用示意',
        group: 'materials',
        occurrences: 2,
        issueRefs: ['I1', 'I2'],
      },
    ])
  })

  it('整体格式不对时抛出 ReviewLessonError', () => {
    expect(() => normalizeReviewLessons({ lessons: 'x' }, new Set())).toThrow(ReviewLessonError)
  })

  it('入库内容带分组、规则与问题摘录，幂等键按记录与序号', () => {
    const lesson = {
      title: '素材',
      rule: '缺实拍时改用示意',
      group: VideoReviewLessonGroup.MATERIALS,
      occurrences: 2,
    }
    expect(sourceKeyOfReviewLesson('run-1', 0)).toBe('video-review-lesson:run-1-0')
    expect(reviewLessonTitle(lesson)).toBe('审核经验 · 素材 · 素材')
    const content = buildReviewLessonContent(lesson, issues)
    expect(content).toContain('规则：缺实拍时改用示意')
    expect(content).toContain('有 2 条中、高严重度问题')
    expect(content).toContain('- [中] 缺少参考图：没有侧面')
  })
})
