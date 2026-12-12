/**
 * @file 知识库常量
 * @description 入库审批相关的长度上限、默认审批人与“先创建企业画像”的提示文案，前后端共用。
 */

export const KNOWLEDGE_CANDIDATE_MAX_NOTE = 1000
export const KNOWLEDGE_CANDIDATE_MAX_DECIDER = 64
export const KNOWLEDGE_CANDIDATE_DEFAULT_DECIDER = 'local-user'

/** 还没有企业画像时，入库相关页面与跳过提交的日志使用同一句提示 */
export const KNOWLEDGE_PROFILE_REQUIRED_HINT =
  '知识库内容按企业归属，请先在“企业画像”中创建企业画像，再把内容提交入库'
