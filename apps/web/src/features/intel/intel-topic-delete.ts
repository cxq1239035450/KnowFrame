/**
 * @file 行业采集配置删除提示
 * @description 把关联某个行业采集配置的历史数据数量转换为删除确认中的中文说明：列出非零的批次、资讯、爆款内容与画像数量；纯函数。删除为软删除，历史数据保留。
 */
import type { IntelTopicUsage } from '@knowframe/shared'

const USAGE_LABELS: ReadonlyArray<[keyof IntelTopicUsage, string]> = [
  ['collectionCount', '个采集批次'],
  ['newsItemCount', '条热点资讯'],
  ['socialVideoCount', '条爆款内容'],
  ['personaCount', '个用户画像'],
]

/** 关联的历史数据，如“3 个采集批次、12 条爆款内容”；没有任何关联时返回 null */
export function describeTopicUsage(usage: IntelTopicUsage): string | null {
  const parts = USAGE_LABELS.filter(([key]) => usage[key] > 0).map(
    ([key, label]) => `${usage[key]} ${label}`,
  )
  return parts.length > 0 ? parts.join('、') : null
}
