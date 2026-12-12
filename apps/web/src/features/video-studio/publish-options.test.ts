/**
 * @file 发布平台表单选项与提示测试
 * @description 覆盖投放位置分组、推荐规格与提示推导、时长选项合并，以及平台展示文案。
 */
import {
  PUBLISH_PLACEMENTS,
  PUBLISH_PROFILES_VERIFIED_AT,
  VIDEO_DURATION_MAX_SEC,
} from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  buildDurationOptions,
  formatPublishLabel,
  getPlacementDefaults,
  getPlacementTips,
  PLACEMENT_OPTION_GROUPS,
  placementShortLabel,
} from './publish-options'

describe('PLACEMENT_OPTION_GROUPS', () => {
  it('每个投放位置都出现在所属平台分组中', () => {
    const ids = PLACEMENT_OPTION_GROUPS.flatMap(group => group.options.map(option => option.value))
    expect(ids.sort()).toEqual(PUBLISH_PLACEMENTS.map(item => item.id).sort())
    expect(PLACEMENT_OPTION_GROUPS[0]?.label).toBe('TikTok')
  })
})

describe('getPlacementDefaults / getPlacementTips', () => {
  it('返回投放位置的推荐时长与画幅', () => {
    expect(getPlacementDefaults('youtube-video')).toEqual({ durationSec: 30, aspectRatio: '16:9' })
    expect(getPlacementDefaults('unknown')).toBeUndefined()
    expect(getPlacementDefaults(undefined)).toBeUndefined()
  })

  it('提示包含推荐规格、官方规格、三条习惯与核对日期', () => {
    const tips = getPlacementTips('tiktok-feed')
    expect(tips?.recommendation).toBe('已按该模块推荐填入 15 秒 · 9:16，可手动修改')
    expect(tips?.officialSpec).toContain('9:16')
    expect(tips?.tips).toHaveLength(3)
    expect(tips?.verifiedAt).toBe(PUBLISH_PROFILES_VERIFIED_AT)
    expect(getPlacementTips('nope')).toBeUndefined()
    expect(getPlacementTips('tiktok-feed', true)?.recommendation).toContain(
      '时长已按外贸预设建议填写',
    )
  })
})

describe('buildDurationOptions', () => {
  it('合并当前取值并升序排列', () => {
    const values = buildDurationOptions(12).map(option => option.value)
    expect(values).toContain(12)
    expect(values).toEqual([...values].sort((a, b) => a - b))
  })

  it('超出允许范围的取值不加入', () => {
    expect(buildDurationOptions(VIDEO_DURATION_MAX_SEC + 1).map(o => o.value)).not.toContain(
      VIDEO_DURATION_MAX_SEC + 1,
    )
    expect(buildDurationOptions()[0]).toEqual({ value: 5, label: '5 秒' })
  })
})

describe('formatPublishLabel', () => {
  const target = { placement: 'tiktok-feed', market: 'us', outputLanguage: 'zh-CN' } as const

  it('带平台名时去掉投放位置里重复的平台前缀', () => {
    expect(formatPublishLabel(target, true)).toBe('TikTok · 信息流（For You） · 美国 · 简体中文')
  })

  it('不带平台名时使用投放位置全称', () => {
    expect(formatPublishLabel(target, false)).toBe('TikTok 信息流（For You） · 美国 · 简体中文')
  })

  it('名称不以平台名开头时保持原样', () => {
    expect(placementShortLabel('YouTube', 'Shorts')).toBe('Shorts')
    expect(placementShortLabel('TikTok', 'TikTok')).toBe('TikTok')
  })
})
