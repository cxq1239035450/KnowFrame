/**
 * @file 生成前审核请求测试
 * @description 校验草稿轮次、镜头参数与付费重做指令的边界。
 */
import { expect, it } from 'vitest'
import { ProductionReviewRequestSchema } from '../schemas/video-studio.schema'

it('接受有轮次的草稿，拒绝无效版本与付费重做指令', () => {
  const draft = { attempt: 2, script: ' 展示螺栓 ', clipGuideMode: 'reference' }
  expect(ProductionReviewRequestSchema.parse(draft).script).toBe('展示螺栓')
  for (const invalid of [{}, { attempt: -1 }, { ...draft, regenerateClipIds: [] }]) {
    expect(ProductionReviewRequestSchema.safeParse(invalid).success).toBe(false)
  }
})
