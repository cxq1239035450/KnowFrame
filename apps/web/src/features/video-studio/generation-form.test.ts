/**
 * @file 生成表单取值与提交数据测试
 * @description 覆盖初始值（默认自由创作、预填的外贸预设默认值、默认投放位置的推荐规格）、按模式发送的创作模板、选择投放位置时按模式预填的规格、multipart 表单字段的构造（含可选行业、企业画像、选用的角色、内容/画面风格、创作参数，以及外贸预设字段只在外贸预设模式发送），以及选择行业时预填的市场与语言；视频生成方式随请求发送，首帧图只在首帧起拍时作为 firstFrame 上传。
 */
import {
  DEFAULT_PUBLISH_PLACEMENT,
  findPublishPlacement,
  VideoContentDirection,
  VideoContentTemplate,
  VideoTradePresetId,
} from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  buildGenerationFormData,
  type GenerationFormValues,
  getPlacementChangeDefaults,
  getTopicDefaults,
  INITIAL_GENERATION_VALUES,
  needsFirstFrame,
} from './generation-form'
import { getTradePresetDefaults } from './trade-preset-form'

const FREE_VALUES: GenerationFormValues = { ...INITIAL_GENERATION_VALUES, mode: 'free' }
const TRADE_VALUES: GenerationFormValues = {
  ...INITIAL_GENERATION_VALUES,
  mode: 'trade',
  ...getTradePresetDefaults(VideoTradePresetId.PRODUCT_OVERVIEW),
}
const TRADE_ONLY_FIELDS = [
  'presetId',
  'contentDirection',
  'primaryFormat',
  'pace',
  'tone',
  'cameraMotion',
  'ctaId',
  'targetBuyer',
  'coreMessage',
]

describe('INITIAL_GENERATION_VALUES', () => {
  it('默认自由创作：时长与画幅取默认投放位置的推荐值，不预填画面风格', () => {
    const recommended = findPublishPlacement(DEFAULT_PUBLISH_PLACEMENT)?.recommended
    expect(INITIAL_GENERATION_VALUES.mode).toBe('free')
    expect(INITIAL_GENERATION_VALUES.durationSec).toBe(recommended?.durationSec)
    expect(INITIAL_GENERATION_VALUES.aspectRatio).toBe(recommended?.aspectRatio)
    expect(INITIAL_GENERATION_VALUES.visualStyle).toBe('')
  })

  it('外贸字段预先按产品快速展示填好，切换到外贸产品时可直接使用', () => {
    expect(INITIAL_GENERATION_VALUES.contentDirection).toBe(VideoContentDirection.PRODUCT)
    expect(INITIAL_GENERATION_VALUES.presetId).toBe(VideoTradePresetId.PRODUCT_OVERVIEW)
    expect(TRADE_VALUES.durationSec).toBe(10)
    expect(TRADE_VALUES.visualStyle).toBe('商业棚拍')
  })
})

describe('getPlacementChangeDefaults', () => {
  it('自由创作取推荐时长与画幅，外贸预设只取画幅', () => {
    const recommended = findPublishPlacement(DEFAULT_PUBLISH_PLACEMENT)?.recommended
    expect(getPlacementChangeDefaults('free', DEFAULT_PUBLISH_PLACEMENT)).toEqual(recommended)
    expect(getPlacementChangeDefaults('trade', DEFAULT_PUBLISH_PLACEMENT)).toEqual({
      aspectRatio: recommended?.aspectRatio,
    })
  })
})

describe('buildGenerationFormData', () => {
  it('写入全部规格字段，空文案不发送', () => {
    const form = buildGenerationFormData({ ...FREE_VALUES, inputText: '  ' }, undefined)
    expect(form.has('inputText')).toBe(false)
    expect(form.get('durationSec')).toBe(String(FREE_VALUES.durationSec))
    expect(form.get('placement')).toBe(DEFAULT_PUBLISH_PLACEMENT)
    expect(form.has('image')).toBe(false)
    expect(form.has('topicId')).toBe(false)
    expect(form.has('enterpriseProfileId')).toBe(false)
    expect(form.has('mode')).toBe(false)
    expect(form.get('contentTemplate')).toBe(VideoContentTemplate.FREE)
    expect(form.get('clipAudio')).toBe('true')
    expect(form.has('captionsEnabled')).toBe(false)
  })

  it('手动关闭原声时明确发送 false', () => {
    const form = buildGenerationFormData({ ...FREE_VALUES, clipAudio: false }, undefined)
    expect(form.get('clipAudio')).toBe('false')
  })

  it('自由创作：填写内容风格与画面风格时随表单发送，空白风格不发送', () => {
    const form = buildGenerationFormData(
      { ...FREE_VALUES, contentStyle: ' 痛点解决 ', visualStyle: '电影感' },
      undefined,
    )
    expect(form.get('contentStyle')).toBe('痛点解决')
    expect(form.get('visualStyle')).toBe('电影感')

    const empty = buildGenerationFormData(
      { ...FREE_VALUES, contentStyle: '  ', visualStyle: '' },
      undefined,
    )
    expect(empty.has('contentStyle')).toBe(false)
    expect(empty.has('visualStyle')).toBe(false)
  })

  it('自由创作从不发送外贸预设字段', () => {
    const form = buildGenerationFormData(
      { ...FREE_VALUES, targetBuyer: '工程商', coreMessage: '交期快' },
      undefined,
    )
    for (const field of TRADE_ONLY_FIELDS) expect(form.has(field)).toBe(false)
  })

  it('外贸预设：发送预设字段与去除空白的目标采购商、核心信息，不发送内容风格', () => {
    const form = buildGenerationFormData(
      {
        ...TRADE_VALUES,
        contentStyle: '痛点解决',
        targetBuyer: ' 北美水处理工程承包商 ',
        coreMessage: ' 316 不锈钢阀体 ',
      },
      undefined,
    )
    expect(form.get('contentTemplate')).toBe(VideoContentTemplate.TRADE_PRODUCT)
    expect(form.get('presetId')).toBe(VideoTradePresetId.PRODUCT_OVERVIEW)
    expect(form.get('contentDirection')).toBe('product')
    expect(form.get('primaryFormat')).toBe(TRADE_VALUES.primaryFormat)
    expect(form.get('pace')).toBe(TRADE_VALUES.pace)
    expect(form.get('tone')).toBe(TRADE_VALUES.tone)
    expect(form.get('cameraMotion')).toBe(TRADE_VALUES.cameraMotion)
    expect(form.get('ctaId')).toBe(TRADE_VALUES.ctaId)
    expect(form.get('targetBuyer')).toBe('北美水处理工程承包商')
    expect(form.get('coreMessage')).toBe('316 不锈钢阀体')
    expect(form.get('visualStyle')).toBe('商业棚拍')
    expect(form.has('contentStyle')).toBe(false)
  })

  it('外贸预设：空白目标采购商与核心信息不发送，缺失的选项按预设默认值补全', () => {
    const form = buildGenerationFormData(
      {
        ...TRADE_VALUES,
        presetId: VideoTradePresetId.QUALITY_INSPECTION,
        contentDirection: undefined,
        primaryFormat: undefined,
        ctaId: undefined,
        targetBuyer: '  ',
        coreMessage: '',
      },
      undefined,
    )
    expect(form.get('contentDirection')).toBe('company')
    expect(form.get('primaryFormat')).toBe('brand_documentary')
    expect(form.get('ctaId')).toBe('request_spec_sheet')
    expect(form.has('targetBuyer')).toBe(false)
    expect(form.has('coreMessage')).toBe(false)
  })

  it('两种模式都发送选择的企业画像', () => {
    const enterpriseProfileId = '00000000-0000-4000-8000-000000000002'
    for (const mode of ['trade', 'free'] as const) {
      const form = buildGenerationFormData(
        { ...INITIAL_GENERATION_VALUES, mode, enterpriseProfileId },
        undefined,
      )
      expect(form.get('enterpriseProfileId')).toBe(enterpriseProfileId)
    }
  })

  it('两种模式都用逗号连接选用的角色，未选角色时不发送', () => {
    const characterIds = [
      '00000000-0000-4000-8000-000000000011',
      '00000000-0000-4000-8000-000000000012',
    ]
    for (const mode of ['trade', 'free'] as const) {
      const form = buildGenerationFormData(
        { ...INITIAL_GENERATION_VALUES, mode, characterIds },
        undefined,
      )
      expect(form.get('characterIds')).toBe(characterIds.join(','))
    }
    const none = buildGenerationFormData({ ...FREE_VALUES, characterIds: [] }, undefined)
    expect(none.has('characterIds')).toBe(false)
  })

  it('选择了行业时发送 topicId', () => {
    const topicId = '00000000-0000-4000-8000-000000000001'
    const form = buildGenerationFormData({ ...FREE_VALUES, topicId }, undefined)
    expect(form.get('topicId')).toBe(topicId)
  })

  it('附带去除空白的文案与图片文件', () => {
    const blob = new Blob(['x'], { type: 'image/jpeg' })
    const form = buildGenerationFormData(
      { ...FREE_VALUES, inputText: ' 新品上市 ' },
      { blob, name: 'image.jpg' },
    )
    expect(form.get('inputText')).toBe('新品上市')
    const image = form.get('image')
    expect(image).toBeInstanceOf(Blob)
    expect((image as File).name).toBe('image.jpg')
  })
})

describe('getTopicDefaults', () => {
  it('预填市场；行业限定了语言时同时预填输出语言', () => {
    expect(getTopicDefaults({ market: 'us', language: 'en' })).toEqual({
      market: 'us',
      outputLanguage: 'en',
    })
    expect(getTopicDefaults({ market: 'jp', language: null })).toEqual({ market: 'jp' })
  })
})

describe('视频生成方式', () => {
  const image = { blob: new Blob(['p'], { type: 'image/png' }), name: 'product.png' }
  const first = { blob: new Blob(['f'], { type: 'image/png' }), name: 'first.png' }

  it('默认参考图保持一致与智能分组，不选模型时不发送，首帧图不上传', () => {
    const form = buildGenerationFormData(FREE_VALUES, image, first)
    expect(form.get('clipGuideMode')).toBe('reference')
    expect(form.get('clipSplitMode')).toBe('smart')
    expect(form.has('clipModel')).toBe(false)
    expect(form.has('image')).toBe(true)
    expect(form.has('firstFrame')).toBe(false)
    expect(needsFirstFrame(FREE_VALUES)).toBe(false)
  })

  it('首帧起拍时上传首帧图，产品原图仍走 image 字段', () => {
    const values: GenerationFormValues = {
      ...FREE_VALUES,
      clipGuideMode: 'first_frame',
      clipSplitMode: 'single',
      clipModel: 'happywan-prime',
    }
    const form = buildGenerationFormData(values, image, first)
    expect(needsFirstFrame(values)).toBe(true)
    expect(form.get('clipGuideMode')).toBe('first_frame')
    expect(form.get('clipSplitMode')).toBe('single')
    expect(form.get('clipModel')).toBe('happywan-prime')
    expect((form.get('firstFrame') as File).name).toBe('first.png')
    expect((form.get('image') as File).name).toBe('product.png')
  })
})
