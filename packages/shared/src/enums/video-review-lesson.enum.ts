/**
 * @file 审核经验枚举
 * @description 定义生成前审核建议的处理状态，以及审核经验整理的触发方式、运行状态与经验分组；经验整理把同一企业近期审核中的中、高严重度问题归纳为可复用的写稿经验，提交入库审批。
 */

/** 生成前审核建议的处理状态；未记录的建议视为待处理 */
export const VideoReviewSuggestionStatus = {
  PENDING: 'pending',
  DONE: 'done',
  IGNORED: 'ignored',
} as const
export type VideoReviewSuggestionStatus =
  (typeof VideoReviewSuggestionStatus)[keyof typeof VideoReviewSuggestionStatus]

/** 审核经验整理的触发方式 */
export const VideoReviewLessonTrigger = {
  /** 新增的中、高严重度问题达到阈值后自动整理 */
  AUTO: 'auto',
  /** 用户手动整理 */
  MANUAL: 'manual',
} as const
export type VideoReviewLessonTrigger =
  (typeof VideoReviewLessonTrigger)[keyof typeof VideoReviewLessonTrigger]

/** 审核经验整理状态：pending → running → completed，失败为 failed，可重新整理 */
export const VideoReviewLessonRunStatus = {
  PENDING: 'pending',
  RUNNING: 'running',
  COMPLETED: 'completed',
  FAILED: 'failed',
} as const
export type VideoReviewLessonRunStatus =
  (typeof VideoReviewLessonRunStatus)[keyof typeof VideoReviewLessonRunStatus]

/** 经验分组，与生成前审核的三个维度一致 */
export const VideoReviewLessonGroup = {
  MATERIALS: 'materials',
  SCRIPT: 'script',
  CAMERA: 'camera',
} as const
export type VideoReviewLessonGroup =
  (typeof VideoReviewLessonGroup)[keyof typeof VideoReviewLessonGroup]
