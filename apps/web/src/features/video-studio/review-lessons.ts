/**
 * @file 审核经验整理展示
 * @description 纯函数：判断整理是否排队或进行中，按概况给出手动整理不可用的原因（进行中、新增问题不足），以及最近一次整理的结果说明（提交了几条经验待审批、没有归纳出经验或失败原因）。门槛以服务端返回的概况为准，服务端仍会再次校验。
 */
import {
  type VideoReviewLessonOverview,
  type VideoReviewLessonRun,
  VideoReviewLessonRunStatus,
} from '@knowframe/shared'

export function isReviewLessonRunActive(run: VideoReviewLessonRun | null): boolean {
  return (
    run?.status === VideoReviewLessonRunStatus.PENDING ||
    run?.status === VideoReviewLessonRunStatus.RUNNING
  )
}

/** 手动整理不可用的原因；可以整理时返回 undefined */
export function reviewLessonRunBlock(overview: VideoReviewLessonOverview): string | undefined {
  if (isReviewLessonRunActive(overview.latestRun)) return '整理进行中，请稍候'
  if (overview.newIssueCount < overview.minIssues) {
    return `新增问题至少 ${overview.minIssues} 条才能整理`
  }
  return undefined
}

/** 最近一次整理的结果说明；排队、进行中或从未整理时返回 null */
export function reviewLessonRunResult(run: VideoReviewLessonRun | null): string | null {
  if (!run || isReviewLessonRunActive(run)) return null
  if (run.status === VideoReviewLessonRunStatus.FAILED) return `整理失败：${run.error ?? '未知原因'}`
  if (!run.lessons.length) return `整理了 ${run.issueCount} 个问题，没有归纳出反复出现的经验`
  return `整理了 ${run.issueCount} 个问题，归纳出 ${run.lessons.length} 条经验，已提交入库审批`
}
