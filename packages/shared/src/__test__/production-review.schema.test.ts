/**
 * @file 生成前审核请求测试
 * @description 校验草稿轮次、镜头参数与付费重做指令的边界，以及提交生成时跳过审核的确认标记。
 */
import { expect, it } from 'vitest'
import {
  ProductionReviewRequestSchema,
  RenderVideoRequestSchema,
} from '../schemas/video-studio.schema'

it('接受有轮次的草稿，拒绝无效版本与付费重做指令', () => {
  const draft = { attempt: 2, script: ' 展示螺栓 ', clipGuideMode: 'reference' }
  expect(ProductionReviewRequestSchema.parse(draft).script).toBe('展示螺栓')
  for (const invalid of [
    {},
    { attempt: -1 },
    { ...draft, regenerateClipIds: [] },
    { ...draft, skipReview: true },
  ]) {
    expect(ProductionReviewRequestSchema.safeParse(invalid).success).toBe(false)
  }
})

it('提交生成可携带跳过审核的确认，只接受布尔值', () => {
  expect(RenderVideoRequestSchema.parse({ skipReview: true }).skipReview).toBe(true)
  expect(RenderVideoRequestSchema.parse({}).skipReview).toBeUndefined()
  expect(RenderVideoRequestSchema.safeParse({ skipReview: 'yes' }).success).toBe(false)
})
