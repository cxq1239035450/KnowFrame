/**
 * @file 爆款内容筛选与展示工具测试
 * @description 覆盖时间范围到 since 参数的换算、默认筛选条件、切换平台时的版位清除、查询参数转换（标签去空白），以及互动数据字段顺序、相对发布时间、时长与内容标签折叠。
 */
import { describe, expect, it } from 'vitest'
import {
  applyPlatformFilter,
  computeSince,
  createVideoFilters,
  formatDuration,
  formatRelativeTime,
  METRIC_FIELDS,
  splitTags,
  toVideoQuery,
} from './social-video'

const NOW = Date.parse('2026-03-10T08:45:30.123Z')

describe('computeSince', () => {
  it('近 7 天与近 30 天向下取整到整点', () => {
    expect(computeSince('7d', NOW)).toBe('2026-03-03T08:00:00.000Z')
    expect(computeSince('30d', NOW)).toBe('2026-02-08T08:00:00.000Z')
  })

  it('同一小时内结果不变', () => {
    expect(computeSince('7d', NOW)).toBe(computeSince('7d', NOW + 60_000))
  })

  it('“全部”不限制时间', () => {
    expect(computeSince('all', NOW)).toBeUndefined()
  })
})

describe('METRIC_FIELDS', () => {
  it('按播放、点赞、评论、分享排列', () => {
    expect(METRIC_FIELDS.map(field => field.key)).toEqual(['views', 'likes', 'comments', 'shares'])
  })
})

describe('爆款内容筛选', () => {
  it('默认展示全部时间、按最新排序', () => {
    expect(createVideoFilters()).toEqual({
      range: 'all',
      since: undefined,
      sort: 'recent',
    })
  })

  it('切换平台时清除不属于该平台的版位', () => {
    const base = { ...createVideoFilters(), placement: 'youtube-shorts' as const }
    expect(applyPlatformFilter(base, 'youtube').placement).toBe('youtube-shorts')
    expect(applyPlatformFilter(base, 'tiktok')).toMatchObject({
      platform: 'tiktok',
      placement: undefined,
    })
    expect(applyPlatformFilter(base, undefined).placement).toBe('youtube-shorts')
  })

  it('查询参数不包含时间范围，标签去空白、为空时不发送', () => {
    expect(
      toVideoQuery({ range: 'all', sort: 'views', placement: 'tiktok-feed', tag: ' 开箱 ' }),
    ).toEqual({ sort: 'views', placement: 'tiktok-feed', tag: '开箱' })
    expect(toVideoQuery({ range: '7d', sort: 'recent', tag: '  ', market: 'us' })).toEqual({
      sort: 'recent',
      market: 'us',
    })
  })
})

describe('展示工具', () => {
  it('相对发布时间', () => {
    const ago = (ms: number) => new Date(NOW - ms).toISOString()
    expect(formatRelativeTime(null, NOW)).toBe('未知')
    expect(formatRelativeTime(ago(10_000), NOW)).toBe('刚刚')
    expect(formatRelativeTime(ago(5 * 60_000), NOW)).toBe('5 分钟前')
    expect(formatRelativeTime(ago(3 * 3_600_000), NOW)).toBe('3 小时前')
    expect(formatRelativeTime(ago(3 * 86_400_000), NOW)).toBe('3 天前')
    expect(formatRelativeTime(ago(65 * 86_400_000), NOW)).toBe('2 个月前')
    expect(formatRelativeTime(ago(800 * 86_400_000), NOW)).toBe('2 年前')
  })

  it('时长显示为 mm:ss，拿不到时显示占位符', () => {
    expect(formatDuration(null)).toBe('—')
    expect(formatDuration(7)).toBe('00:07')
    expect(formatDuration(125)).toBe('02:05')
    expect(formatDuration(3725)).toBe('1:02:05')
  })

  it('内容标签超过上限时折叠', () => {
    expect(splitTags(['a', 'b', 'c'], 2)).toEqual({ visible: ['a', 'b'], hiddenCount: 1 })
    expect(splitTags(['a'])).toEqual({ visible: ['a'], hiddenCount: 0 })
  })
})
