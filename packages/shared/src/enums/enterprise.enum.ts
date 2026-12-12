/**
 * @file 企业画像枚举
 * @description 定义企业画像的生成状态。
 */

/** 企业画像状态：generating（Agent 阅读官网生成中）→ completed，失败为 failed，可重新生成 */
export const EnterpriseProfileStatus = {
  GENERATING: 'generating',
  COMPLETED: 'completed',
  FAILED: 'failed',
} as const
export type EnterpriseProfileStatus =
  (typeof EnterpriseProfileStatus)[keyof typeof EnterpriseProfileStatus]
