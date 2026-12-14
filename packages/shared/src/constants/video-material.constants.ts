/**
 * @file 素材拓展常量
 * @description 素材拓展需求清单的数量与文字长度上限，以及“继续优化”的版本数与修改说明长度上限，前后端共用。需求名称沿用参考图名称上限，生成后作为参考图名称。
 */

/** 同一任务中尚未完成（待确认、排队、生成中、失败）的素材需求上限 */
export const VIDEO_MAX_MATERIAL_NEEDS = 8
/** 用途说明长度上限 */
export const VIDEO_MAX_MATERIAL_PURPOSE = 60
/** 生图提示词长度上限 */
export const VIDEO_MAX_MATERIAL_PROMPT = 800
/** 请 Agent 分析素材需求时附带的补充说明长度上限 */
export const VIDEO_MAX_MATERIAL_NOTE = 500
/** 一项素材保留的版本上限（含首次生成的 v1），删除未采用的版本可腾出名额 */
export const VIDEO_MAX_MATERIAL_VERSIONS = 6
/** “继续优化”时修改说明的长度上限 */
export const VIDEO_MAX_MATERIAL_INSTRUCTION = 300
