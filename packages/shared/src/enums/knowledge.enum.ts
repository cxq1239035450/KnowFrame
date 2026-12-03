/**
 * @file 知识库枚举
 * @description 定义知识条目的类型。
 */

/** 知识条目类型 */
export const KnowledgeEntryKind = {
  /** 情报中心写入的外部资料 */
  SOURCE: 'source',
  /** 审核通过后归档的作品与复盘 */
  WORK: 'work',
} as const
export type KnowledgeEntryKind = (typeof KnowledgeEntryKind)[keyof typeof KnowledgeEntryKind]
