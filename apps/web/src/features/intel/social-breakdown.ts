/**
 * @file 爆款内容拆解展示工具
 * @description 爆款内容与其视频分析任务（拆解）之间的对应：查询参数的 id 去重、排序与数量上限，按内容 id 索引分析任务（同一条内容只保留最新一个）；纯函数。
 */
import { VIDEO_ANALYSIS_MAX_SOCIAL_IDS, type VideoAnalysis } from '@knowframe/shared'

/** 排序后作为查询键，同一页内容顺序变化不会重复请求 */
export function toBreakdownQueryIds(ids: readonly string[]): string[] {
  return [...new Set(ids)].sort().slice(0, VIDEO_ANALYSIS_MAX_SOCIAL_IDS)
}

export function indexBreakdowns(
  analyses: readonly VideoAnalysis[] | undefined,
): Map<string, VideoAnalysis> {
  const index = new Map<string, VideoAnalysis>()
  analyses?.forEach(analysis => {
    if (!analysis.socialVideoId) return
    const existing = index.get(analysis.socialVideoId)
    if (!existing || existing.createdAt < analysis.createdAt) {
      index.set(analysis.socialVideoId, analysis)
    }
  })
  return index
}
