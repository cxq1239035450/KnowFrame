/**
 * @file 镜头素材枚举
 * @description 镜头素材状态（区分外部生成、结果待核对与素材已保存；状态未知不能自动重新付费提交）、可选的生成画质与模型、多镜头的生成方式（逐镜头拆分或整段一次生成）与画面引导方式（参考图或首帧）。
 */
export const VideoClipStatus = {
  PENDING: 'pending',
  SUBMITTING: 'submitting',
  RUNNING: 'running',
  GENERATED: 'generated',
  SUCCEEDED: 'succeeded',
  FAILED: 'failed',
  UNKNOWN: 'unknown',
} as const
export type VideoClipStatus = (typeof VideoClipStatus)[keyof typeof VideoClipStatus]

/** ComfyUI 镜头生成画质，对应 HappyWan 节点的 resolution */
export const VideoClipResolution = {
  P480: '480P',
  P720: '720P',
  P1080: '1080P',
} as const
export type VideoClipResolution = (typeof VideoClipResolution)[keyof typeof VideoClipResolution]

/** ComfyUI 镜头生成模型，对应 HappyWan 节点的 model */
export const VideoClipModel = {
  HAPPYWAN: 'happywan',
  HAPPYWAN_PRIME: 'happywan-prime',
} as const
export type VideoClipModel = (typeof VideoClipModel)[keyof typeof VideoClipModel]

/** 多镜头脚本的生成方式 */
export const VideoClipSplitMode = {
  /** 每个镜头单独生成一段，再按时间轴拼接 */
  PER_SHOT: 'per_shot',
  /** 所有镜头写进一条提示词，一次生成整段 */
  SINGLE: 'single',
} as const
export type VideoClipSplitMode = (typeof VideoClipSplitMode)[keyof typeof VideoClipSplitMode]

/** 第一段的画面引导方式；之后各段始终使用参考图 */
export const VideoClipGuideMode = {
  /** 三视图设定图与参考图交给模型参考；有首帧图时作为图1，提示词要求开头与之一致 */
  REFERENCE: 'reference',
  /** 首帧图严格作为第一段的首帧，这一段不带参考图 */
  FIRST_FRAME: 'first_frame',
} as const
export type VideoClipGuideMode = (typeof VideoClipGuideMode)[keyof typeof VideoClipGuideMode]

/** 整段一次生成的素材记录的镜头序号 */
export const WHOLE_VIDEO_SHOT_INDEX = -1
