/**
 * @file 角色卡枚举
 * @description 角色卡的状态，以及角色图片的用途、来源与生成状态。角色图片本身存放在素材库中，这里只描述它在角色卡里的用途；Agent 生成的设定图逐轮记录状态，失败原因保留到下一次生成。
 */
/** 归档的角色不出现在默认列表和生成任务的角色选择里，已选用它的生成任务不受影响 */
export const CharacterStatus = {
  ACTIVE: 'active',
  ARCHIVED: 'archived',
} as const
export type CharacterStatus = (typeof CharacterStatus)[keyof typeof CharacterStatus]

/** 角色图片的用途：sheet 为设定图（一张图内画出正、侧、背面），其余为单视角或补充图 */
export const CharacterImageRole = {
  SHEET: 'sheet',
  FRONT: 'front',
  SIDE: 'side',
  BACK: 'back',
  EXTRA: 'extra',
} as const
export type CharacterImageRole = (typeof CharacterImageRole)[keyof typeof CharacterImageRole]

/** 角色图片从哪里来：直接上传、从素材库选取，或 Agent 生成的设定图 */
export const CharacterImageOrigin = {
  UPLOAD: 'upload',
  LIBRARY: 'library',
  GENERATED: 'generated',
} as const
export type CharacterImageOrigin = (typeof CharacterImageOrigin)[keyof typeof CharacterImageOrigin]

/** 上传与素材库选取的图片直接为 succeeded；Agent 生成的设定图经历 pending → running → succeeded / failed */
export const CharacterImageStatus = {
  PENDING: 'pending',
  RUNNING: 'running',
  SUCCEEDED: 'succeeded',
  FAILED: 'failed',
} as const
export type CharacterImageStatus = (typeof CharacterImageStatus)[keyof typeof CharacterImageStatus]
