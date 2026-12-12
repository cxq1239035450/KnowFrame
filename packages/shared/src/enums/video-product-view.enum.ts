/**
 * @file 产品三视图设定图枚举
 * @description 三视图设定图（一张图里画出产品正面、侧面、背面）单个版本的生成状态与来源（Agent 生成或人工上传）。
 */

/** 设定图版本的状态：pending → running → succeeded | failed */
export const ProductViewStatus = {
  PENDING: 'pending',
  RUNNING: 'running',
  SUCCEEDED: 'succeeded',
  FAILED: 'failed',
} as const
export type ProductViewStatus = (typeof ProductViewStatus)[keyof typeof ProductViewStatus]

/** 设定图来源 */
export const ProductViewSource = {
  /** Agent 生成 */
  GENERATED: 'generated',
  /** 人工上传替换 */
  UPLOADED: 'uploaded',
} as const
export type ProductViewSource = (typeof ProductViewSource)[keyof typeof ProductViewSource]
