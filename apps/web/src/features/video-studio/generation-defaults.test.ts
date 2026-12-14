/**
 * @file 创作表单推荐联动测试
 * @description 验证仅覆盖未修改的默认字段，行业、方向、平台及创作模式改变时不会误删用户输入。
 */
import { findPublishPlacement, VideoContentDirection, VideoTradePresetId } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import { getGenerationChange, getRecommendedValues } from './generation-defaults'
import { INITIAL_GENERATION_VALUES } from './generation-form'
import { getTradePresetDefaults } from './trade-preset-form'

const original = INITIAL_GENERATION_VALUES
describe('脚本表单推荐', () => {
  it('手动指定时长、风格与镜头节奏后，更换方向仅更新剩余字段', () => {
    const change = getGenerationChange({ durationSec: 45 }, original, ['visualStyle', 'pace'])
    const { patch } = getGenerationChange(
      { contentDirection: VideoContentDirection.COMPANY },
      original,
      change.manual,
    )
    expect(patch.presetId).toBe(VideoTradePresetId.MANUFACTURING_STEP)
    expect(patch.primaryFormat).toBeDefined()
    for (const field of [
      'durationSec',
      'visualStyle',
      'pace',
      'inputText',
      'targetBuyer',
      'coreMessage',
    ]) {
      expect(patch).not.toHaveProperty(field)
    }
  })
  it('自由创作使用平台推荐时长且不残留默认棚拍风格，切回时恢复外贸设置', () => {
    const free = { ...original, mode: 'free' as const }
    const { patch } = getGenerationChange({ mode: 'free' }, free, [])
    expect(patch.durationSec).toBe(findPublishPlacement(free.placement)?.recommended.durationSec)
    expect(patch.visualStyle).toBe('')
    const preset = getTradePresetDefaults(VideoTradePresetId.PRODUCT_OVERVIEW)
    const trade = getGenerationChange({ mode: 'trade' }, { ...original, mode: 'trade' }, [])
    expect(trade.patch.visualStyle).toBe(preset.visualStyle)
    expect(trade.patch.durationSec).toBe(preset.durationSec)
    expect(
      getGenerationChange({ mode: 'free' }, free, ['durationSec', 'visualStyle']).patch,
    ).not.toHaveProperty('visualStyle')
  })
  it('用户的语言选择优先于行业推荐，移除行业后撤回自动市场', () => {
    const { patch, manual } = getGenerationChange(
      { topicId: 'new' },
      original,
      ['outputLanguage'],
      { market: 'jp', language: 'en' },
    )
    expect(patch).toEqual({ market: 'jp' })
    expect(getGenerationChange({ topicId: undefined }, original, manual).patch).toEqual({
      market: original.market,
    })
  })
  it('切换平台不会覆盖自定义画幅和时长', () => {
    const changed = getGenerationChange(
      { placement: original.placement },
      { ...original, mode: 'free' },
      ['aspectRatio', 'durationSec'],
    )
    expect(changed.patch).toEqual({})
  })
  it('恢复推荐时仅改动选项，保留用户文案、受众和核心卖点', () => {
    const values = {
      ...original,
      inputText: '示例',
      targetBuyer: '采购商',
      coreMessage: '卖点',
      durationSec: 45,
      visualStyle: '自定义',
    }
    const updated = { ...values, ...getRecommendedValues(values, { market: 'jp', language: 'en' }) }
    expect(updated).toMatchObject({
      inputText: '示例',
      targetBuyer: '采购商',
      coreMessage: '卖点',
      market: 'jp',
      outputLanguage: 'en',
      durationSec: original.durationSec,
      visualStyle: original.visualStyle,
    })
  })
})
