/**
 * @file 审核经验问题收集
 * @description 纯函数：从生成任务当前保存的生成前审核评分表中收集可用于归纳写稿经验的问题。只取当前评分规则版本、在统计区间内完成的审核中的中、高严重度问题；用户标记为忽略的问题视为误报，不参与统计与归纳。按审核完成时间从新到旧排列，截取上限后编号为 I1、I2…。问题的分组规则与页面的建议分组一致。
 */
import {
  type Scorecard,
  ScorecardIssueSeverity,
  ScorecardSubject,
  type VideoContentTemplate,
  VideoReviewLessonGroup,
  type VideoReviewSuggestionStates,
  VideoReviewSuggestionStatus,
} from '@knowframe/shared'

export interface ReviewLessonIssue {
  /** 本次整理中的问题编号，如 I1 */
  ref: string
  generationId: string
  reviewedAt: string
  group: VideoReviewLessonGroup
  severity: typeof ScorecardIssueSeverity.MEDIUM | typeof ScorecardIssueSeverity.HIGH
  type: string
  description: string
  /** 用户对这条建议的处理状态；忽略的问题不会出现在这里 */
  status: typeof VideoReviewSuggestionStatus.PENDING | typeof VideoReviewSuggestionStatus.DONE
  contentTemplate: VideoContentTemplate | null
  placement: string
}

export interface ReviewedGeneration {
  id: string
  scorecard: Scorecard | null
  suggestions: VideoReviewSuggestionStates | null
  contentTemplate: VideoContentTemplate | null
  placement: string
}

export interface LessonIssueWindow {
  rubricVersion: number
  /** 上次完成整理的截止时间，不含；从未整理时为 null */
  after: Date | null
  /** 本次统计截止时间，含 */
  until: Date
}

/** 与页面按问题类型分组审核建议的规则一致 */
export function lessonIssueGroup(type: string): VideoReviewLessonGroup {
  if (/素材|材料|实拍|参考图|首帧|补拍|materials?/i.test(type)) {
    return VideoReviewLessonGroup.MATERIALS
  }
  if (/运镜|景别|镜头|转场|机位|camera/i.test(type)) return VideoReviewLessonGroup.CAMERA
  return VideoReviewLessonGroup.SCRIPT
}

function inWindow(scorecard: Scorecard, window: LessonIssueWindow): boolean {
  const at = Date.parse(scorecard.reviewedAt)
  return (
    scorecard.subject === ScorecardSubject.VIDEO_SCRIPT &&
    scorecard.rubricVersion === window.rubricVersion &&
    at <= window.until.getTime() &&
    (!window.after || at > window.after.getTime())
  )
}

function statusOf(
  generation: ReviewedGeneration,
  scorecard: Scorecard,
  index: number,
): VideoReviewSuggestionStatus {
  const states = generation.suggestions
  if (!states || states.reviewedAt !== scorecard.reviewedAt) {
    return VideoReviewSuggestionStatus.PENDING
  }
  return states.statuses[`issue-${index}`] ?? VideoReviewSuggestionStatus.PENDING
}

/** max 为空时不截取，用于统计新增问题数 */
export function collectLessonIssues(
  generations: readonly ReviewedGeneration[],
  window: LessonIssueWindow,
  max?: number,
): ReviewLessonIssue[] {
  const issues: Omit<ReviewLessonIssue, 'ref'>[] = []
  for (const generation of generations) {
    const scorecard = generation.scorecard
    if (!scorecard || !inWindow(scorecard, window)) continue
    scorecard.issues.forEach((issue, index) => {
      if (issue.severity === ScorecardIssueSeverity.LOW) return
      const status = statusOf(generation, scorecard, index)
      if (status === VideoReviewSuggestionStatus.IGNORED) return
      issues.push({
        generationId: generation.id,
        reviewedAt: scorecard.reviewedAt,
        group: lessonIssueGroup(issue.type),
        severity: issue.severity,
        type: issue.type,
        description: issue.description,
        status,
        contentTemplate: generation.contentTemplate,
        placement: generation.placement,
      })
    })
  }
  issues.sort((a, b) => Date.parse(b.reviewedAt) - Date.parse(a.reviewedAt))
  return issues
    .slice(0, max ?? issues.length)
    .map((issue, index) => ({ ref: `I${index + 1}`, ...issue }))
}
