/**
 * @file 视频工作室枚举
 * @description 定义短视频任务状态、定向优化范围、失败阶段、画幅、成片来源、评分维度，以及发布平台、投放位置、目标市场与输出语言。
 */

/** 生成任务状态：pending → scripting → scripted → rendering → clips_ready → composing → rendered，任一步失败为 failed */
export const VideoGenerationStatus = {
  PENDING: 'pending',
  SCRIPTING: 'scripting',
  SCRIPTED: 'scripted',
  CLIPS_READY: 'clips_ready',
  COMPOSING: 'composing',
  RENDERING: 'rendering',
  RENDERED: 'rendered',
  FAILED: 'failed',
} as const
export type VideoGenerationStatus =
  (typeof VideoGenerationStatus)[keyof typeof VideoGenerationStatus]

/** 当前已有内容可以打开的制作页面。 */
export const VideoTaskDestination = { CLIPS: 'clips', EDIT: 'edit' } as const
export type VideoTaskDestination = (typeof VideoTaskDestination)[keyof typeof VideoTaskDestination]

/** 生成任务失败所在阶段 */
export const VideoGenerationStage = {
  SCRIPT: 'script',
  VIDEO: 'video',
  COMPOSE: 'compose',
} as const
export type VideoGenerationStage = (typeof VideoGenerationStage)[keyof typeof VideoGenerationStage]

/** 定向优化只修改指定的文本字段，补充素材沿用独立的上传接口。 */
export const VideoRevisionTarget = { SCRIPT: 'script', CAMERA: 'camera' } as const
export type VideoRevisionTarget = (typeof VideoRevisionTarget)[keyof typeof VideoRevisionTarget]

/** 画幅 */
export const VideoAspectRatio = {
  PORTRAIT: '9:16',
  LANDSCAPE: '16:9',
  SQUARE: '1:1',
} as const
export type VideoAspectRatio = (typeof VideoAspectRatio)[keyof typeof VideoAspectRatio]

/** 成片来源 */
export const VideoRenderSource = {
  /** 由生成任务渲染 */
  GENERATED: 'generated',
  /** 用户上传 */
  UPLOADED: 'uploaded',
} as const
export type VideoRenderSource = (typeof VideoRenderSource)[keyof typeof VideoRenderSource]

/** 评分维度 */
export const RatingCriterionKey = {
  HOOK: 'hook',
  SCRIPT: 'script',
  VISUAL: 'visual',
  AUDIO: 'audio',
  PACING: 'pacing',
} as const
export type RatingCriterionKey = (typeof RatingCriterionKey)[keyof typeof RatingCriterionKey]

/** 发布平台 */
export const PublishPlatform = {
  TIKTOK: 'tiktok',
  YOUTUBE: 'youtube',
  FACEBOOK: 'facebook',
  INSTAGRAM: 'instagram',
} as const
export type PublishPlatform = (typeof PublishPlatform)[keyof typeof PublishPlatform]

/** 发布平台中的投放位置 */
export const PublishPlacement = {
  TIKTOK_FEED: 'tiktok-feed',
  TIKTOK_STORIES: 'tiktok-stories',
  YOUTUBE_SHORTS: 'youtube-shorts',
  YOUTUBE_VIDEO: 'youtube-video',
  FACEBOOK_REELS: 'facebook-reels',
  FACEBOOK_STORIES: 'facebook-stories',
  INSTAGRAM_REELS: 'instagram-reels',
  INSTAGRAM_STORIES: 'instagram-stories',
} as const
export type PublishPlacement = (typeof PublishPlacement)[keyof typeof PublishPlacement]

/** 目标市场：全球通用或按 ISO 3166-1 两位国家 / 地区代码（小写） */
export const PublishMarket = {
  /** 不限定国家或地区 */
  GLOBAL: 'global',
  US: 'us',
  GB: 'gb',
  CA: 'ca',
  AU: 'au',
  DE: 'de',
  FR: 'fr',
  ES: 'es',
  IT: 'it',
  BR: 'br',
  MX: 'mx',
  JP: 'jp',
  KR: 'kr',
  ID: 'id',
  PH: 'ph',
  TH: 'th',
  VN: 'vn',
  MY: 'my',
  SG: 'sg',
  IN: 'in',
  SA: 'sa',
  AE: 'ae',
} as const
export type PublishMarket = (typeof PublishMarket)[keyof typeof PublishMarket]

/** 字幕、口播与标题使用的输出语言 */
export const OutputLanguage = {
  EN: 'en',
  ZH_CN: 'zh-CN',
  ES: 'es',
  PT_BR: 'pt-BR',
  ID: 'id',
  JA: 'ja',
  KO: 'ko',
  FR: 'fr',
  DE: 'de',
} as const
export type OutputLanguage = (typeof OutputLanguage)[keyof typeof OutputLanguage]
