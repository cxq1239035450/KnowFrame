/**
 * @file 审核经验整理记录映射
 * @description 把整理记录实体映射为共享包中的 VideoReviewLessonRun：经验条目去掉内部的支撑问题编号，不对外返回问题快照；尚未提交候选时候选 id 为空数组。
 */
import type { VideoReviewLessonRun } from '@knowframe/shared'
import type { VideoReviewLessonRunEntity } from '../entities/video-review-lesson-run.entity'

export function toVideoReviewLessonRunView(
  entity: VideoReviewLessonRunEntity,
): VideoReviewLessonRun {
  return {
    id: entity.id,
    trigger: entity.trigger,
    status: entity.status,
    cutoffAt: entity.cutoffAt.toISOString(),
    issueCount: entity.issueCount,
    lessons: entity.lessons.map(({ title, rule, group, occurrences }) => ({
      title,
      rule,
      group,
      occurrences,
    })),
    candidateIds: entity.candidateIds ?? [],
    error: entity.error,
    createdAt: entity.createdAt.toISOString(),
    completedAt: entity.completedAt?.toISOString() ?? null,
  }
}
