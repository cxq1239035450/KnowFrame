/**
 * @file 外贸视频预设测试
 * @description 验证外贸预设元数据的完整性（17 个预设、6 张快捷卡片、默认画面风格存在于风格预设中、建议时长在允许范围内）、预设选项补全、建议时长挑选，以及新建任务表单中外贸字段与 成片时长上限的校验。
 */
import { describe, expect, it } from 'vitest'
import {
  CreateVideoGenerationRequestSchema,
  findVideoStylePreset,
  resolveVideoTradeOptions,
  suggestVideoTradeDuration,
  VIDEO_DURATION_MAX_SEC,
  VIDEO_DURATION_MIN_SEC,
  VIDEO_INQUIRY_CTAS,
  VIDEO_TRADE_PRESETS,
  VIDEO_VISUAL_STYLE_PRESETS,
  VideoCameraMotion,
  VideoContentDirection,
  VideoInquiryCtaId,
  VideoPace,
  VideoPrimaryFormat,
  VideoTone,
  VideoTradeOptionsSchema,
  VideoTradePresetId,
} from '../index'

describe('外贸预设元数据', () => {
  it('覆盖全部 17 个预设，首屏快捷卡片为 6 张', () => {
    expect(VIDEO_TRADE_PRESETS.map(preset => preset.id).sort()).toEqual(
      Object.values(VideoTradePresetId).sort(),
    )
    expect(VIDEO_TRADE_PRESETS.filter(preset => preset.quick).map(preset => preset.id)).toEqual(
      expect.arrayContaining([
        VideoTradePresetId.PRODUCT_OVERVIEW,
        VideoTradePresetId.PRODUCT_BENEFIT,
        VideoTradePresetId.PRODUCT_WITH_PROOF,
        VideoTradePresetId.MANUFACTURING_STEP,
        VideoTradePresetId.QUALITY_INSPECTION,
        VideoTradePresetId.PRODUCT_CUSTOMIZATION,
      ]),
    )
    expect(VIDEO_TRADE_PRESETS.filter(preset => preset.quick)).toHaveLength(6)
  })

  it('默认画面风格都是已有的风格预设，建议时长在允许范围内', () => {
    for (const preset of VIDEO_TRADE_PRESETS) {
      expect(
        findVideoStylePreset(VIDEO_VISUAL_STYLE_PRESETS, preset.defaultVisualStyle),
      ).toBeDefined()
      const [min, max] = preset.durationRange
      expect(min).toBeGreaterThanOrEqual(VIDEO_DURATION_MIN_SEC)
      expect(max).toBeLessThanOrEqual(VIDEO_DURATION_MAX_SEC)
      expect(preset.structure.length).toBeGreaterThan(0)
    }
  })

  it('公司实力预设都要求真实实拍证据，产品＋实力展示同时出现在两个方向', () => {
    const company = VIDEO_TRADE_PRESETS.filter(
      preset => preset.directions[0] === VideoContentDirection.COMPANY,
    )
    expect(company.every(preset => preset.requiresLiveEvidence)).toBe(true)
    const proof = VIDEO_TRADE_PRESETS.find(p => p.id === VideoTradePresetId.PRODUCT_WITH_PROOF)
    expect(proof?.directions).toEqual([
      VideoContentDirection.PRODUCT,
      VideoContentDirection.COMPANY,
    ])
  })

  it('询盘动作覆盖 5 类并带中英文话术', () => {
    expect(VIDEO_INQUIRY_CTAS.map(cta => cta.id).sort()).toEqual(
      Object.values(VideoInquiryCtaId).sort(),
    )
    expect(VIDEO_INQUIRY_CTAS.every(cta => cta.en && cta.zh)).toBe(true)
  })
})

describe('resolveVideoTradeOptions', () => {
  it('未填写的选项取预设默认值', () => {
    const options = resolveVideoTradeOptions({ presetId: VideoTradePresetId.QUALITY_INSPECTION })
    expect(options).toEqual({
      contentDirection: VideoContentDirection.COMPANY,
      presetId: VideoTradePresetId.QUALITY_INSPECTION,
      primaryFormat: VideoPrimaryFormat.BRAND_DOCUMENTARY,
      pace: VideoPace.MODERATE,
      tone: VideoTone.PROFESSIONAL,
      cameraMotion: VideoCameraMotion.STABLE,
      targetBuyer: null,
      coreMessage: null,
      ctaId: VideoInquiryCtaId.REQUEST_SPEC_SHEET,
    })
    expect(VideoTradeOptionsSchema.parse(options)).toEqual(options)
  })

  it('保留用户填写的选项，预设不允许的方向回落到默认方向', () => {
    const options = resolveVideoTradeOptions({
      presetId: VideoTradePresetId.PRODUCT_OVERVIEW,
      contentDirection: VideoContentDirection.COMPANY,
      pace: VideoPace.FAST,
      ctaId: VideoInquiryCtaId.REQUEST_CATALOG,
      coreMessage: '  不锈钢球阀耐腐蚀  ',
      targetBuyer: '   ',
    })
    expect(options).toMatchObject({
      contentDirection: VideoContentDirection.PRODUCT,
      pace: VideoPace.FAST,
      cameraMotion: VideoCameraMotion.MODERATE,
      ctaId: VideoInquiryCtaId.REQUEST_CATALOG,
      coreMessage: '不锈钢球阀耐腐蚀',
      targetBuyer: null,
    })
    expect(
      resolveVideoTradeOptions({
        presetId: VideoTradePresetId.PRODUCT_WITH_PROOF,
        contentDirection: VideoContentDirection.COMPANY,
      }).contentDirection,
    ).toBe(VideoContentDirection.COMPANY)
  })
})

describe('suggestVideoTradeDuration', () => {
  it('取建议区间内最短的时长选项', () => {
    expect(suggestVideoTradeDuration(VideoTradePresetId.PRODUCT_OVERVIEW)).toBe(10)
    expect(suggestVideoTradeDuration(VideoTradePresetId.PRODUCT_TUTORIAL)).toBe(20)
    expect(suggestVideoTradeDuration(VideoTradePresetId.COMPANY_OVERVIEW)).toBe(30)
  })
})

describe('CreateVideoGenerationRequestSchema 外贸字段', () => {
  const PROFILE_ID = '0b8f3c1e-2d4a-4c6b-9e8f-1a2b3c4d5e6f'

  it('接受外贸预设与企业画像，空字符串视为未填写', () => {
    const parsed = CreateVideoGenerationRequestSchema.parse({
      inputText: '球阀',
      presetId: 'product_with_proof',
      contentDirection: 'company',
      enterpriseProfileId: PROFILE_ID,
      ctaId: 'request_spec_sheet',
      coreMessage: ' 双重密封 ',
      targetBuyer: '',
      pace: '',
    })
    expect(parsed).toMatchObject({
      presetId: VideoTradePresetId.PRODUCT_WITH_PROOF,
      contentDirection: VideoContentDirection.COMPANY,
      enterpriseProfileId: PROFILE_ID,
      ctaId: VideoInquiryCtaId.REQUEST_SPEC_SHEET,
      coreMessage: '双重密封',
    })
    expect(parsed.targetBuyer).toBeUndefined()
    expect(parsed.pace).toBeUndefined()
  })

  it('拒绝未知预设、未选预设时的外贸选项与非法画像 id', () => {
    expect(CreateVideoGenerationRequestSchema.safeParse({ presetId: 'unknown' }).success).toBe(
      false,
    )
    expect(CreateVideoGenerationRequestSchema.safeParse({ ctaId: 'request_catalog' }).success).toBe(
      false,
    )
    expect(
      CreateVideoGenerationRequestSchema.safeParse({ enterpriseProfileId: PROFILE_ID }).success,
    ).toBe(true)
    expect(CreateVideoGenerationRequestSchema.safeParse({ enterpriseProfileId: 'x' }).success).toBe(
      false,
    )
  })

  it('成片时长单独校验', () => {
    expect(CreateVideoGenerationRequestSchema.parse({ durationSec: '45' }).durationSec).toBe(45)
    expect(CreateVideoGenerationRequestSchema.safeParse({ durationSec: '1801' }).success).toBe(
      false,
    )
  })
})
