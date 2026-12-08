/**
 * @file 视频发布枚举
 * @description 定义成片发布到社媒平台后的发布记录状态与发布数据列表的排序方式。
 */

/** 发布记录状态：publishing（排队或上传中）→ published；上传失败为 failed，可重新发布 */
export const VideoPublicationStatus = {
  PUBLISHING: 'publishing',
  PUBLISHED: 'published',
  FAILED: 'failed',
} as const
export type VideoPublicationStatus =
  (typeof VideoPublicationStatus)[keyof typeof VideoPublicationStatus]

/** 发布数据列表排序：最近提交、播放量、互动率 */
export const VideoPublicationSort = {
  RECENT: 'recent',
  VIEWS: 'views',
  ENGAGEMENT: 'engagement',
} as const
export type VideoPublicationSort = (typeof VideoPublicationSort)[keyof typeof VideoPublicationSort]
