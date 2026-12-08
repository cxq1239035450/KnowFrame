/**
 * @file bot 校验枚举
 * @description 定义 bot（Rakazo）校验的对象、结论、问题严重程度与校验状态；校验结果以评分表形式附在采集批次、视频分析与视频脚本上。
 */

/** 校验对象：每类对象由不同的 bot 校验 */
export const ScorecardSubject = {
  /** 情报中心的一批采集结果 */
  INTEL_COLLECTION: 'intel-collection',
  /** 情报中心的一批爆款内容采集结果，与情报采集使用同一个 bot */
  INTEL_SOCIAL: 'intel-social',
  /** 参考/竞品视频的分析结果 */
  VIDEO_ANALYSIS: 'video-analysis',
  /** 视频工作室生成的脚本与文案 */
  VIDEO_SCRIPT: 'video-script',
} as const
export type ScorecardSubject = (typeof ScorecardSubject)[keyof typeof ScorecardSubject]

/** 校验结论 */
export const ScorecardVerdict = {
  /** 合格 */
  PASS: 'pass',
  /** 需要修改 */
  REVISE: 'revise',
  /** 不合格 */
  FAIL: 'fail',
} as const
export type ScorecardVerdict = (typeof ScorecardVerdict)[keyof typeof ScorecardVerdict]

/** 问题严重程度 */
export const ScorecardIssueSeverity = {
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high',
} as const
export type ScorecardIssueSeverity =
  (typeof ScorecardIssueSeverity)[keyof typeof ScorecardIssueSeverity]

/** 校验状态：pending → running → completed，失败为 failed，可重新校验 */
export const BotReviewStatus = {
  PENDING: 'pending',
  RUNNING: 'running',
  COMPLETED: 'completed',
  FAILED: 'failed',
} as const
export type BotReviewStatus = (typeof BotReviewStatus)[keyof typeof BotReviewStatus]
