/**
 * @file 视频发布常量
 * @description 成片发布与发布数据同步的共用上限：一次批量同步的条数、自动刷新判定数据过期的分钟数与单条发布返回的趋势点数。
 */

/** 打开发布数据页时，数据超过这么多分钟没更新就自动同步 */
export const VIDEO_PUBLICATION_STALE_MINUTES = 10

/** 一次手动同步最多指定的发布记录数 */
export const VIDEO_PUBLICATION_SYNC_MAX_IDS = 100

/** 单条发布的数据趋势最多返回的点数（取最近的） */
export const VIDEO_PUBLICATION_MAX_TREND_POINTS = 200
