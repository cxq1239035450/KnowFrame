/**
 * @file 视频草稿枚举
 * @description 定义生成任务草稿版本的来源（脚本生成与定向优化、手动保存、送审或生成时附带的修改、素材与角色自动绑定、恢复历史版本、应用创作助手提案），以及草稿修改提案的修改项类型与逐项预演结果。
 */

/** 草稿版本来源 */
export const VideoDraftSource = {
  /** Agent 写出或重写完整脚本 */
  SCRIPT: 'script',
  /** 按审核意见定向优化剧本或运镜 */
  REVISION: 'revision',
  /** 用户在分镜页手动保存 */
  MANUAL: 'manual',
  /** 提交生成前审核时附带的修改 */
  REVIEW: 'review',
  /** 提交镜头生成时附带的修改 */
  RENDER: 'render',
  /** 素材拓展生成的图片自动绑定到分镜 */
  MATERIAL: 'material',
  /** 选用角色的主图自动绑定到分镜 */
  CHARACTER: 'character',
  /** 恢复历史版本 */
  RESTORE: 'restore',
  /** 应用创作助手的修改提案 */
  COPILOT: 'copilot',
} as const
export type VideoDraftSource = (typeof VideoDraftSource)[keyof typeof VideoDraftSource]

/** 草稿修改提案中的修改项类型 */
export const DraftPatchOpKind = {
  SCRIPT_UPDATE: 'script.update',
  SHOT_UPDATE: 'shot.update',
  SHOTS_RETIME: 'shots.retime',
  SHOT_INSERT: 'shot.insert',
  SHOT_REMOVE: 'shot.remove',
  SHOT_MOVE: 'shot.move',
  SHOT_BIND_IMAGE: 'shot.bindImage',
  SHOT_UNBIND_IMAGE: 'shot.unbindImage',
  CLIP_SETTINGS_UPDATE: 'clipSettings.update',
} as const
export type DraftPatchOpKind = (typeof DraftPatchOpKind)[keyof typeof DraftPatchOpKind]

/**
 * 按当前草稿预演一项修改的结果：
 * - applied：可以应用
 * - conflict：被修改的字段在提案之后又被改过，需要用户选择保留自己的修改或用提案覆盖
 * - invalid：镜头不存在、配图冲突等，不能应用
 * - stale：草稿版本已变化，插入、删除、移动镜头和调整时长需要重新提案
 * - skipped：用户没有勾选
 */
export const DraftPatchOpOutcome = {
  APPLIED: 'applied',
  CONFLICT: 'conflict',
  INVALID: 'invalid',
  STALE: 'stale',
  SKIPPED: 'skipped',
} as const
export type DraftPatchOpOutcome = (typeof DraftPatchOpOutcome)[keyof typeof DraftPatchOpOutcome]
