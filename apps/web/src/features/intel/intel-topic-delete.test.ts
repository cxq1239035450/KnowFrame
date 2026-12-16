/**
 * @file 行业采集配置删除提示测试
 * @description 覆盖只列出非零的关联数据、按批次、资讯、爆款内容、画像的顺序排列，以及没有关联数据时返回 null。
 */
import { describe, expect, it } from 'vitest'
import { describeTopicUsage } from './intel-topic-delete'

describe('describeTopicUsage', () => {
  it('按固定顺序列出非零的关联数据', () => {
    expect(
      describeTopicUsage({
        collectionCount: 3,
        newsItemCount: 0,
        socialVideoCount: 12,
        personaCount: 1,
      }),
    ).toBe('3 个采集批次、12 条爆款内容、1 个用户画像')
  })

  it('没有关联数据时返回 null', () => {
    expect(
      describeTopicUsage({
        collectionCount: 0,
        newsItemCount: 0,
        socialVideoCount: 0,
        personaCount: 0,
      }),
    ).toBeNull()
  })
})
