/**
 * @file 素材库枚举
 * @description 素材库中素材的类型、来源、真实性与状态。真实性用于告诉写脚本与审核的 Agent 哪些画面是实拍、哪些是 AI 生成，不能把 AI 生成的画面当作实拍证据。
 */
export const AssetKind = {
  IMAGE: 'image',
} as const
export type AssetKind = (typeof AssetKind)[keyof typeof AssetKind]

/** 素材从哪里存入：直接上传，或从生成任务的参考图、三视图设定图手动存入 */
export const AssetSource = {
  UPLOAD: 'upload',
  REFERENCE_IMAGE: 'reference_image',
  PRODUCT_VIEW: 'product_view',
} as const
export type AssetSource = (typeof AssetSource)[keyof typeof AssetSource]

export const AssetAuthenticity = {
  /** 实拍照片：可以作为真实外观、场景的依据 */
  REAL_PHOTO: 'real_photo',
  /** AI 生成：只能参考外观，不能证明真实场景或性能 */
  AI_GENERATED: 'ai_generated',
  UNKNOWN: 'unknown',
} as const
export type AssetAuthenticity = (typeof AssetAuthenticity)[keyof typeof AssetAuthenticity]

/** 归档的素材不出现在默认列表和选择弹窗里，已引用它的生成任务不受影响 */
export const AssetStatus = {
  ACTIVE: 'active',
  ARCHIVED: 'archived',
} as const
export type AssetStatus = (typeof AssetStatus)[keyof typeof AssetStatus]
