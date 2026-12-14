/**
 * @file 素材拓展枚举
 * @description 素材拓展（按脚本用本机 Agent 生成画面参考图）中每一项需求的状态与来源。状态流转：draft → queued → generating → completed | failed，失败后可再次生成。
 */

/** 素材需求状态：draft 待确认，queued 已排队，generating 生成中，completed 已生成并加入参考图，failed 生成失败 */
export const VideoMaterialNeedStatus = {
  DRAFT: 'draft',
  QUEUED: 'queued',
  GENERATING: 'generating',
  COMPLETED: 'completed',
  FAILED: 'failed',
} as const
export type VideoMaterialNeedStatus =
  (typeof VideoMaterialNeedStatus)[keyof typeof VideoMaterialNeedStatus]

/** 素材需求来源：Agent 按脚本建议，或用户手动新增 */
export const VideoMaterialNeedOrigin = {
  AGENT: 'agent',
  MANUAL: 'manual',
} as const
export type VideoMaterialNeedOrigin =
  (typeof VideoMaterialNeedOrigin)[keyof typeof VideoMaterialNeedOrigin]
