/**
 * @file 外贸预设表单规则测试
 * @description 覆盖按方向列出快捷卡片与全部预设、切换方向时的预设挑选、选择预设时的默认值预填与联动补丁，以及外贸预设摘要文字。
 */
import {
  VideoCameraMotion,
  VideoContentDirection,
  VideoInquiryCtaId,
  VideoPace,
  VideoPrimaryFormat,
  VideoTone,
  VideoTradePresetId,
} from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  formatTradeSummary,
  getDirectionPresets,
  getQuickPresets,
  getTradePresetDefaults,
  getTradeSelectionPatch,
  resolvePresetForDirection,
} from './trade-preset-form'

const { PRODUCT, COMPANY } = VideoContentDirection

describe('getDirectionPresets / getQuickPresets', () => {
  it('跨方向的“产品＋实力展示”在两个方向都出现，在公司实力中排在原生预设之后', () => {
    for (const direction of [PRODUCT, COMPANY]) {
      expect(getDirectionPresets(direction).map(p => p.id)).toContain(
        VideoTradePresetId.PRODUCT_WITH_PROOF,
      )
    }
    expect(getDirectionPresets(COMPANY).at(-1)?.id).toBe(VideoTradePresetId.PRODUCT_WITH_PROOF)
  })

  it('快捷卡片只包含 quick 预设，且属于当前方向', () => {
    const quick = getQuickPresets(COMPANY)
    expect(quick.length).toBeGreaterThan(0)
    expect(quick.every(p => p.quick && p.directions.includes(COMPANY))).toBe(true)
    expect(quick.map(p => p.id)).not.toContain(VideoTradePresetId.PRODUCT_OVERVIEW)
  })
})

describe('resolvePresetForDirection', () => {
  it('当前预设属于该方向时保留', () => {
    expect(resolvePresetForDirection(COMPANY, VideoTradePresetId.PRODUCT_WITH_PROOF)).toBe(
      VideoTradePresetId.PRODUCT_WITH_PROOF,
    )
  })

  it('不属于该方向时取第一张快捷卡片', () => {
    const first = getQuickPresets(COMPANY)[0]?.id
    expect(resolvePresetForDirection(COMPANY, VideoTradePresetId.PRODUCT_OVERVIEW)).toBe(first)
    expect(first).toBe(VideoTradePresetId.MANUFACTURING_STEP)
    expect(resolvePresetForDirection(PRODUCT, undefined)).toBe(getQuickPresets(PRODUCT)[0]?.id)
  })
})

describe('getTradePresetDefaults', () => {
  it('产品快速展示：产品展示、商业棚拍、10 秒、索取规格', () => {
    expect(getTradePresetDefaults(VideoTradePresetId.PRODUCT_OVERVIEW)).toEqual({
      primaryFormat: VideoPrimaryFormat.PRODUCT_SHOWCASE,
      pace: VideoPace.MODERATE,
      tone: VideoTone.PROFESSIONAL,
      cameraMotion: VideoCameraMotion.MODERATE,
      ctaId: VideoInquiryCtaId.REQUEST_SPEC_SHEET,
      visualStyle: '商业棚拍',
      durationSec: 10,
    })
  })

  it('纪实类预设默认稳定运镜与纪实摄影', () => {
    const defaults = getTradePresetDefaults(VideoTradePresetId.QUALITY_INSPECTION)
    expect(defaults.cameraMotion).toBe(VideoCameraMotion.STABLE)
    expect(defaults.visualStyle).toBe('纪实摄影')
    expect(defaults.durationSec).toBe(20)
  })
})

describe('getTradeSelectionPatch', () => {
  it('选择预设时预填该预设的默认值', () => {
    expect(
      getTradeSelectionPatch(
        { presetId: VideoTradePresetId.MANUFACTURING_STEP },
        { presetId: VideoTradePresetId.MANUFACTURING_STEP },
      ),
    ).toEqual(getTradePresetDefaults(VideoTradePresetId.MANUFACTURING_STEP))
  })

  it('切换方向且当前预设不允许时换成新方向的第一张快捷卡片并预填', () => {
    const patch = getTradeSelectionPatch(
      { contentDirection: COMPANY },
      { contentDirection: COMPANY, presetId: VideoTradePresetId.PRODUCT_OVERVIEW },
    )
    const first = getQuickPresets(COMPANY)[0]?.id
    expect(patch.presetId).toBe(first)
    expect(patch.visualStyle).toBeDefined()
  })

  it('切换方向但当前预设仍允许时不改动', () => {
    expect(
      getTradeSelectionPatch(
        { contentDirection: COMPANY },
        { presetId: VideoTradePresetId.PRODUCT_WITH_PROOF },
      ),
    ).toEqual({})
    expect(getTradeSelectionPatch({}, {})).toEqual({})
  })
})

describe('formatTradeSummary', () => {
  it('输出 预设 · 方向 · 询盘动作', () => {
    expect(
      formatTradeSummary({
        contentDirection: COMPANY,
        presetId: VideoTradePresetId.PRODUCT_WITH_PROOF,
        primaryFormat: VideoPrimaryFormat.PRODUCT_SHOWCASE,
        pace: VideoPace.MODERATE,
        tone: VideoTone.PROFESSIONAL,
        cameraMotion: VideoCameraMotion.MODERATE,
        targetBuyer: null,
        coreMessage: null,
        ctaId: VideoInquiryCtaId.REQUEST_CATALOG,
      }),
    ).toBe('产品＋实力展示 · 公司实力 · 索取目录')
  })
})
