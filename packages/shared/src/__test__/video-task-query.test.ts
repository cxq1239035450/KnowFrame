/**
 * @file 视频生成任务筛选与版本契约测试
 * @description 覆盖旧版调用、任务检索、步骤筛选和对错误轮次的拒绝。
 */
import { describe, expect, it } from 'vitest'
import {
  VideoGenerationListQuerySchema,
  RegenerateVideoScriptRequestSchema,
  RenderVideoRequestSchema,
  ProductionReviewRequestSchema,
} from '../schemas/video-studio.schema'

import { ConfirmProductViewsRequestSchema } from '../schemas/video-product-view.schema'
import { VideoClipPlanSchema } from '../schemas/video-clip.schema'

it('生成计划包含每个镜头的处理方式，已有镜头必须具有唯一定位', () => {
  const first = { shotIndex: 0, durationSec: 3, action: 'create', clipId: null }
  const second = {
    shotIndex: 1,
    durationSec: 4,
    action: 'reuse',
    clipId: '81d2fe4d-722d-49d7-b9e9-ba8e1b56765d',
  }
  expect(VideoClipPlanSchema.safeParse({ items: [first, second] }).success).toBe(true)
  for (const items of [
    [],
    [first, first],
    [{ ...second, clipId: null }],
    [{ ...first, action: 'unrecognized' }],
  ]) {
    expect(VideoClipPlanSchema.safeParse({ items }).success).toBe(false)
  }
})

it('确认设定图可以绑定所见版本，兼容无请求体的旧客户端', () => {
  const viewId = '81d2fe4d-722d-49d7-b9e9-ba8e1b56765d'
  expect(ConfirmProductViewsRequestSchema.parse(undefined)).toEqual({})
  expect(ConfirmProductViewsRequestSchema.parse({ viewId })).toEqual({ viewId })
  expect(ConfirmProductViewsRequestSchema.safeParse({ viewId: 'invalid' }).success).toBe(false)
})

it('仅生成时可指定允许新提交的镜头，保留空授权和整段语义', () => {
  for (const approvedNewShotIndices of [[], [-1], [0, 2]]) {
    const body = { attempt: 3, approvedNewShotIndices }
    expect(RenderVideoRequestSchema.parse(body)).toEqual(body)
    expect(ProductionReviewRequestSchema.safeParse(body).success).toBe(false)
  }
  for (const approvedNewShotIndices of [[0, 0], [-1, 0], [0.1], [-2], [999]]) {
    expect(RenderVideoRequestSchema.safeParse({ approvedNewShotIndices }).success).toBe(false)
  }
})

describe('视频任务入口', () => {
  it('支持旧版分页及按步骤、状态和标题查询', () => {
    expect(VideoGenerationListQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 })
    expect(
      VideoGenerationListQuerySchema.parse({
        page: '2',
        keyword: '   50%_off ',
        readyFor: 'edit',
        status: 'clips_ready',
      }),
    ).toEqual({
      page: 2,
      pageSize: 20,
      keyword: '50%_off',
      readyFor: 'edit',
      status: 'clips_ready',
    })
    expect(
      VideoGenerationListQuerySchema.parse({ keyword: '  ', readyFor: 'clips' }).keyword,
    ).toBeUndefined()
  })
  it.each([{ readyFor: 'post' }, { keyword: 'a'.repeat(101) }, { status: 'bad' }])(
    '拒绝无效筛选 %o',
    query => {
      expect(VideoGenerationListQuerySchema.safeParse(query).success).toBe(false)
    },
  )
  it('生成和重写允许旧请求，提供版本时拒绝小数和负数，送审必须带版本', () => {
    for (const schema of [RegenerateVideoScriptRequestSchema, RenderVideoRequestSchema]) {
      expect(schema.safeParse({}).success).toBe(true)
      expect(schema.parse({ attempt: 3 })).toEqual({ attempt: 3 })
      for (const attempt of [-1, 1.5, '2'])
        expect(schema.safeParse({ attempt }).success).toBe(false)
    }
    expect(ProductionReviewRequestSchema.safeParse({}).success).toBe(false)
  })
})
