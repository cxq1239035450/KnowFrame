/**
 * @file 知识库常量
 * @description 定义向量维度、检索摘要、版位画像与爆款规律总结正文长度、总结候选读取上限等知识库内部常量；修改向量维度需要同步新增迁移。
 */

/** 与数据库 knowledge_versions.embedding 列的维度一致 */
export const EMBEDDING_DIMENSIONS = 1536

/** 检索结果摘要的最大字数 */
export const EXCERPT_LENGTH = 120

/** 版位画像注入脚本提示词时正文的最大字数 */
export const PERSONA_CONTENT_MAX_CHARS = 4000

/** 爆款规律总结注入脚本提示词时正文的最大字数 */
export const TREND_CONTENT_MAX_CHARS = 4000

/** 挑选爆款规律总结时最多读取的候选行数（按入库时间从新到旧） */
export const TREND_SEARCH_LIMIT = 50
