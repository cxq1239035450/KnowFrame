/**
 * @file 后台任务动态枚举
 * @description 定义顶部通知铃铛展示的后台任务类型（采集、爆款规律总结、画像推断、视频分析、脚本、渲染、发布、入库评估）与任务状态（运行中、成功、失败）。
 */

/** 后台任务类型，前端按类型拼详情链接 */
export const TaskActivityKind = {
  INTEL_COLLECTION: 'intel-collection',
  TREND_SUMMARY: 'trend-summary',
  AUDIENCE_PERSONA: 'audience-persona',
  VIDEO_ANALYSIS: 'video-analysis',
  VIDEO_SCRIPT: 'video-script',
  VIDEO_RENDER: 'video-render',
  VIDEO_PUBLICATION: 'video-publication',
  KNOWLEDGE_ASSESSMENT: 'knowledge-assessment',
} as const
export type TaskActivityKind = (typeof TaskActivityKind)[keyof typeof TaskActivityKind]

/** 后台任务状态 */
export const TaskActivityState = {
  RUNNING: 'running',
  SUCCEEDED: 'succeeded',
  FAILED: 'failed',
} as const
export type TaskActivityState = (typeof TaskActivityState)[keyof typeof TaskActivityState]
