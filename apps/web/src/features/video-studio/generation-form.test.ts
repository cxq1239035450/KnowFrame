/**
 * @file 生成表单取值与提交数据测试
 * @description 覆盖初始值取默认投放位置推荐规格、multipart 表单字段的构造（含可选行业），以及选择行业时预填的市场与语言。
 */
import { DEFAULT_PUBLISH_PLACEMENT, findPublishPlacement } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  buildGenerationFormData,
  getTopicDefaults,
  INITIAL_GENERATION_VALUES,
} from './generation-form'

describe('INITIAL_GENERATION_VALUES', () => {
  it('规格取默认投放位置的推荐值', () => {
    const recommended = findPublishPlacement(DEFAULT_PUBLISH_PLACEMENT)?.recommended
    expect(INITIAL_GENERATION_VALUES.durationSec).toBe(recommended?.durationSec)
    expect(INITIAL_GENERATION_VALUES.aspectRatio).toBe(recommended?.aspectRatio)
  })
})

describe('buildGenerationFormData', () => {
  it('写入全部规格字段，空文案不发送', () => {
    const form = buildGenerationFormData(
      { ...INITIAL_GENERATION_VALUES, inputText: '  ' },
      undefined,
    )
    expect(form.has('inputText')).toBe(false)
    expect(form.get('durationSec')).toBe(String(INITIAL_GENERATION_VALUES.durationSec))
    expect(form.get('placement')).toBe(DEFAULT_PUBLISH_PLACEMENT)
    expect(form.has('image')).toBe(false)
    expect(form.has('topicId')).toBe(false)
  })

  it('选择了行业时发送 topicId', () => {
    const topicId = '00000000-0000-4000-8000-000000000001'
    const form = buildGenerationFormData({ ...INITIAL_GENERATION_VALUES, topicId }, undefined)
    expect(form.get('topicId')).toBe(topicId)
  })

  it('附带去除空白的文案与图片文件', () => {
    const blob = new Blob(['x'], { type: 'image/jpeg' })
    const form = buildGenerationFormData(
      { ...INITIAL_GENERATION_VALUES, inputText: ' 新品上市 ' },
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
