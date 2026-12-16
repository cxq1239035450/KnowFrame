/**
 * @file 视频草稿常量
 * @description 草稿历史版本的保留数量与改动摘要长度上限，以及草稿修改提案的修改项数量与理由长度上限。
 */

/** 每个生成任务保留的最近草稿版本数，更早的快照在写入新版本时清理 */
export const VIDEO_DRAFT_REVISIONS_KEPT = 50

/** 草稿版本改动摘要的最大长度 */
export const VIDEO_DRAFT_SUMMARY_MAX = 200

/** 一份草稿修改提案最多包含的修改项 */
export const VIDEO_DRAFT_PATCH_MAX_OPS = 30

/** 草稿修改提案理由的最大长度 */
export const VIDEO_DRAFT_PATCH_RATIONALE_MAX = 500
