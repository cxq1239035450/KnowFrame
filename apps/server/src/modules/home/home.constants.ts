/**
 * @file 首页模块常量
 * @description 首页 Agent 回答时带上的对话历史条数、单条历史的截断长度与知识库检索条数、工具结果写入上下文的长度上限，以及看板每个模块提供的最近动态条数。
 */

/** 回答时最多带上的历史消息数（不含当前问题） */
export const ASSISTANT_HISTORY_LIMIT = 10

/** 单条历史消息写入提示词时的最大字符数 */
export const ASSISTANT_HISTORY_MESSAGE_MAX_CHARS = 1000

/** 回答前从知识库检索的条数 */
export const ASSISTANT_KNOWLEDGE_TOP_K = 5

/** 单个工具结果写入模型上下文时的最大字符数 */
export const ASSISTANT_TOOL_RESULT_MAX_CHARS = 3000

/** 每个业务模块提供给看板的最近动态条数，合并后再按时间截取 */
export const DASHBOARD_MODULE_ACTIVITY_LIMIT = 8
