/**
 * @file 产品三视图设定图协议测试
 * @description 验证生成请求的修改意见长度、回选历史版本参数、设定图集合与单个版本的合法与非法样例。
 */
import { describe, expect, it } from 'vitest'
import { PRODUCT_VIEW_MAX_NOTE } from '../constants/video-studio.constants'
import {
  ConfirmProductViewsRequestSchema,
  GenerateProductViewsRequestSchema,
  ProductViewItemSchema,
  ProductViewSetSchema,
  SelectProductViewRequestSchema,
} from '../schemas/video-product-view.schema'

const item = {
  id: '00000000-0000-4000-8000-000000000001',
  generationId: '00000000-0000-4000-8000-000000000002',
  status: 'succeeded',
  source: 'generated',
  note: null,
  engine: 'agy',
  error: null,
  imageUrl: '/api/v1/video-generations/x/product-views/items/y/image',
  createdAt: '2026-12-11T00:00:00.000Z',
  updatedAt: '2026-12-11T00:00:00.000Z',
}

describe('产品三视图设定图协议', () => {
  it('生成请求只接受修改意见，并去掉首尾空白', () => {
    expect(GenerateProductViewsRequestSchema.parse({})).toEqual({})
    expect(GenerateProductViewsRequestSchema.parse({ note: ' 背景更亮 ' })).toEqual({
      note: '背景更亮',
    })
    expect(
      GenerateProductViewsRequestSchema.safeParse({ note: 'x'.repeat(PRODUCT_VIEW_MAX_NOTE + 1) })
        .success,
    ).toBe(false)
  })

  it('回选历史版本需要合法 id', () => {
    expect(SelectProductViewRequestSchema.safeParse({ viewId: item.id }).success).toBe(true)
    expect(SelectProductViewRequestSchema.safeParse({ viewId: 'bad' }).success).toBe(false)
  })

  it('单个版本与设定图集合的合法与非法样例', () => {
    expect(ProductViewItemSchema.safeParse(item).success).toBe(true)
    expect(ProductViewItemSchema.safeParse({ ...item, status: 'unknown' }).success).toBe(false)
    expect(ProductViewItemSchema.safeParse({ ...item, source: 'ai' }).success).toBe(false)
    const set = {
      generationId: item.generationId,
      current: item,
      history: [item],
      confirmed: false,
      confirmedAt: null,
      running: true,
    }
    expect(ProductViewSetSchema.safeParse(set).success).toBe(true)
    expect(ProductViewSetSchema.safeParse({ ...set, current: null }).success).toBe(true)
    expect(ProductViewSetSchema.safeParse({ ...set, current: null, skipped: true }).success).toBe(
      true,
    )
    expect(ConfirmProductViewsRequestSchema.parse({})).toEqual({})
    expect(ConfirmProductViewsRequestSchema.parse({ skipped: true })).toEqual({ skipped: true })
    expect(ProductViewSetSchema.safeParse({ ...set, current: { front: item } }).success).toBe(false)
  })
})
