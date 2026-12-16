/**
 * @file 镜头调度与本地剪辑契约测试
 * @description 限制单次调度并发，拒绝将生成参数混入剪辑和审核；配乐可指定素材库背景音乐。
 */
import { expect, it } from 'vitest'
import {
  ProductionReviewRequestSchema,
  RenderVideoRequestSchema,
  VideoEditSchema,
} from '../schemas/video-studio.schema'

it('并发有界，剪辑保留本地包装选项，审核不触发执行', () => {
  const autoEdit = { music: true, titleCard: true, narration: false }
  expect(RenderVideoRequestSchema.parse({ parallelism: 3, autoEdit })).toEqual({
    parallelism: 3,
    autoEdit,
  })
  for (const parallelism of [0, 1.5, 4])
    expect(RenderVideoRequestSchema.safeParse({ parallelism }).success).toBe(false)
  expect(RenderVideoRequestSchema.safeParse({ autoEdit: { url: 'file.mp3' } }).success).toBe(false)
  expect(ProductionReviewRequestSchema.safeParse({ attempt: 1, autoEdit }).success).toBe(false)
  expect(
    VideoEditSchema.parse({
      clipIds: ['30229aa0-46ac-4727-892e-ced68e8619d6'],
      captions: [],
      keepAudio: true,
      captionsEnabled: true,
      finish: autoEdit,
    }).finish,
  ).toEqual(autoEdit)
})

it('配乐可指定素材库背景音乐 id，id 必须是 uuid', () => {
  const finish = { music: true, musicAssetId: '30229aa0-46ac-4727-892e-ced68e8619d6' }
  expect(RenderVideoRequestSchema.parse({ autoEdit: finish }).autoEdit).toEqual(finish)
  expect(
    RenderVideoRequestSchema.safeParse({ autoEdit: { music: true, musicAssetId: 'song.mp3' } })
      .success,
  ).toBe(false)
})
