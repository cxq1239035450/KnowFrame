/**
 * @file 视频参考图协议测试
 * @description 验证首帧图与参考图的集合、上传表单用途字段与路径参数的合法与非法样例。
 */
import { describe, expect, it } from 'vitest'
import {
  UploadVideoReferenceImageRequestSchema,
  VideoReferenceImageParamSchema,
  VideoReferenceImageSetSchema,
} from '../schemas/video-reference.schema'

const image = {
  id: '00000000-0000-4000-8000-000000000001',
  generationId: '00000000-0000-4000-8000-000000000002',
  role: 'reference',
  imageUrl: '/api/v1/video-generations/x/reference-images/y/image',
  createdAt: '2026-12-11T00:00:00.000Z',
}

describe('视频参考图协议', () => {
  it('上传只接受首帧图或参考图两种用途', () => {
    expect(UploadVideoReferenceImageRequestSchema.parse({ role: 'first_frame' })).toEqual({
      role: 'first_frame',
    })
    expect(UploadVideoReferenceImageRequestSchema.safeParse({ role: 'sheet' }).success).toBe(false)
    expect(UploadVideoReferenceImageRequestSchema.safeParse({}).success).toBe(false)
  })

  it('集合中首帧图可以为空，参考图用途必须合法', () => {
    const set = { generationId: image.generationId, firstFrame: null, references: [image] }
    expect(VideoReferenceImageSetSchema.safeParse(set).success).toBe(true)
    expect(
      VideoReferenceImageSetSchema.safeParse({
        ...set,
        firstFrame: { ...image, role: 'first_frame' },
      }).success,
    ).toBe(true)
    expect(
      VideoReferenceImageSetSchema.safeParse({ ...set, references: [{ ...image, role: 'x' }] })
        .success,
    ).toBe(false)
  })

  it('路径参数需要合法 id', () => {
    expect(
      VideoReferenceImageParamSchema.safeParse({ id: image.generationId, imageId: image.id })
        .success,
    ).toBe(true)
    expect(VideoReferenceImageParamSchema.safeParse({ id: 'x', imageId: image.id }).success).toBe(
      false,
    )
  })
})
