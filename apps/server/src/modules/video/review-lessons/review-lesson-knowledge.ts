/**
 * @file 审核经验入库内容
 * @description 纯函数：把一条审核经验与支撑它的问题整理为入库候选的标题、正文与幂等键。正文只附少量问题摘录作为依据，供 Agent 评估与人工审批判断经验是否成立。
 */
import { VIDEO_REVIEW_LESSON_GROUP_LABELS, type VideoReviewLesson } from '@knowframe/shared'
import type { ReviewLessonIssue } from './review-lesson-issues'

export const REVIEW_LESSON_KNOWLEDGE_CATEGORY = 'review-lesson'
/** 正文中附上的问题摘录数 */
export const REVIEW_LESSON_EXAMPLES = 3
const EXAMPLE_MAX = 120

const SEVERITY_LABELS = { high: '高', medium: '中' } as const

/** 每次整理的第 n 条经验只提交一次入库审批 */
export const sourceKeyOfReviewLesson = (runId: string, index: number): string =>
  `video-review-lesson:${runId}-${index}`

export function reviewLessonTitle(lesson: VideoReviewLesson): string {
  return `审核经验 · ${VIDEO_REVIEW_LESSON_GROUP_LABELS[lesson.group]} · ${lesson.title}`
}

export function buildReviewLessonContent(
  lesson: VideoReviewLesson,
  issues: readonly ReviewLessonIssue[],
): string {
  const examples = issues.slice(0, REVIEW_LESSON_EXAMPLES).map(issue => {
    const text =
      issue.description.length > EXAMPLE_MAX
        ? `${issue.description.slice(0, EXAMPLE_MAX)}…`
        : issue.description
    return `- [${SEVERITY_LABELS[issue.severity]}] ${issue.type}：${text.replace(/\s+/g, ' ')}`
  })
  return [
    `审核经验：${lesson.title}`,
    `分组：${VIDEO_REVIEW_LESSON_GROUP_LABELS[lesson.group]}`,
    `规则：${lesson.rule}`,
    `依据：近期生成前审核中有 ${lesson.occurrences} 条中、高严重度问题指向这条经验，例如：`,
    ...examples,
  ].join('\n')
}
