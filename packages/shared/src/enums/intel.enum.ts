/**
 * @file 情报枚举
 * @description 定义情报资料的来源类型。
 */

/** 情报来源类型 */
export const IntelSourceType = {
  /** 行业动态 */
  INDUSTRY: 'industry',
  /** 竞品内容 */
  COMPETITOR: 'competitor',
  /** 参考素材 */
  REFERENCE: 'reference',
} as const
export type IntelSourceType = (typeof IntelSourceType)[keyof typeof IntelSourceType]
