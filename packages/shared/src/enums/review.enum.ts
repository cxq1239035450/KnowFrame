/**
 * @file 审核枚举
 * @description 定义审核结论。
 */

/** 审核结论 */
export const ReviewDecision = {
  APPROVED: 'approved',
  REJECTED: 'rejected',
} as const
export type ReviewDecision = (typeof ReviewDecision)[keyof typeof ReviewDecision]
