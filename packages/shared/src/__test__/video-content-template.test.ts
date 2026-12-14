/**
 * @file 视频创作模板常量测试
 * @description 验证每个创作模板恰有一份描述、外贸产品与自由创作的流程规则、按 id 查找模板以及按请求推断模板的三种分支。
 */
import { describe, expect, it } from 'vitest'
import {
  getVideoContentTemplate,
  resolveVideoContentTemplate,
  VIDEO_CONTENT_TEMPLATES,
  VIDEO_DEFAULT_CONTENT_TEMPLATE,
  VIDEO_LEGACY_CONTENT_TEMPLATE,
  VideoContentTemplate,
  VideoTradePresetId,
} from '../index'

describe('VIDEO_CONTENT_TEMPLATES', () => {
  it('每个模板恰有一份描述', () => {
    expect(VIDEO_CONTENT_TEMPLATES.map(item => item.id).sort()).toEqual(
      Object.values(VideoContentTemplate).sort(),
    )
  })

  it('外贸产品需要三视图并允许外贸预设，自由创作都不需要', () => {
    expect(getVideoContentTemplate(VideoContentTemplate.TRADE_PRODUCT)).toMatchObject({
      requiresProductSheet: true,
      allowsTradePreset: true,
      scriptPolicy: 'trade',
      reviewRubric: 'trade',
    })
    expect(getVideoContentTemplate(VideoContentTemplate.FREE)).toMatchObject({
      requiresProductSheet: false,
      allowsTradePreset: false,
      scriptPolicy: 'free',
      reviewRubric: 'general',
    })
  })

  it('新任务默认自由创作，历史任务按外贸产品处理', () => {
    expect(VIDEO_DEFAULT_CONTENT_TEMPLATE).toBe(VideoContentTemplate.FREE)
    expect(VIDEO_LEGACY_CONTENT_TEMPLATE).toBe(VideoContentTemplate.TRADE_PRODUCT)
  })

  it('未知模板抛出错误', () => {
    expect(() => getVideoContentTemplate('unknown' as VideoContentTemplate)).toThrow('不支持')
  })
})

describe('resolveVideoContentTemplate', () => {
  it('显式模板优先', () => {
    expect(
      resolveVideoContentTemplate({
        contentTemplate: VideoContentTemplate.TRADE_PRODUCT,
        presetId: null,
      }),
    ).toBe(VideoContentTemplate.TRADE_PRODUCT)
  })

  it('只传外贸预设时按外贸产品处理', () => {
    expect(resolveVideoContentTemplate({ presetId: VideoTradePresetId.PRODUCT_OVERVIEW })).toBe(
      VideoContentTemplate.TRADE_PRODUCT,
    )
  })

  it('都没有时用默认模板', () => {
    expect(resolveVideoContentTemplate({})).toBe(VIDEO_DEFAULT_CONTENT_TEMPLATE)
  })
})
