/**
 * @file 视频分析枚举
 * @description 定义参考/竞品视频分析任务的状态。
 */

/** 分析状态：pending → analyzing → analyzed，失败为 failed；bot 校验状态单独记录 */
export const VideoAnalysisStatus = {
  PENDING: 'pending',
  ANALYZING: 'analyzing',
  ANALYZED: 'analyzed',
  FAILED: 'failed',
} as const
export type VideoAnalysisStatus = (typeof VideoAnalysisStatus)[keyof typeof VideoAnalysisStatus]
