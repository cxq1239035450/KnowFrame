/**
 * @file 审核经验规范化
 * @description 纯函数：校验 Agent 归纳的审核经验。去掉空白与超长内容，只保留本次问题编号中的引用并去重，以有效引用数作为出现次数，丢弃支撑问题不足的经验与重复标题，按出现次数排序后截取上限。输出整体不符合格式时抛出 ReviewLessonError（重试也难以改善）。
 */
import { z } from 'zod'
import {
  VIDEO_REVIEW_LESSON_MAX_LESSONS,
  VIDEO_REVIEW_LESSON_RULE_MAX,
  type VideoReviewLesson,
  VideoReviewLessonGroup,
} from '@knowframe/shared'
import { LESSON_MIN_OCCURRENCES } from './review-lesson-prompt'

export class ReviewLessonError extends Error {}

const TITLE_MAX = 40

const OutputSchema = z.object({
  lessons: z.array(
    z.object({
      title: z.string(),
      rule: z.string(),
      group: z.string(),
      issueRefs: z.array(z.string()),
    }),
  ),
})

const GROUPS = new Set<string>(Object.values(VideoReviewLessonGroup))

export interface NormalizedReviewLesson extends VideoReviewLesson {
  issueRefs: string[]
}

export function normalizeReviewLessons(
  output: Record<string, unknown>,
  allowedRefs: ReadonlySet<string>,
): NormalizedReviewLesson[] {
  const parsed = OutputSchema.safeParse(output)
  if (!parsed.success) throw new ReviewLessonError('审核经验格式不符合要求')
  const seen = new Set<string>()
  const lessons: NormalizedReviewLesson[] = []
  for (const item of parsed.data.lessons) {
    const title = item.title.trim().slice(0, TITLE_MAX)
    const rule = item.rule.trim().slice(0, VIDEO_REVIEW_LESSON_RULE_MAX)
    const issueRefs = [...new Set(item.issueRefs.map(ref => ref.trim()))].filter(ref =>
      allowedRefs.has(ref),
    )
    if (!title || !rule || !GROUPS.has(item.group) || seen.has(title)) continue
    if (issueRefs.length < LESSON_MIN_OCCURRENCES) continue
    seen.add(title)
    lessons.push({
      title,
      rule,
      group: item.group as VideoReviewLessonGroup,
      occurrences: issueRefs.length,
      issueRefs,
    })
  }
  return lessons
    .sort((a, b) => b.occurrences - a.occurrences)
    .slice(0, VIDEO_REVIEW_LESSON_MAX_LESSONS)
}
