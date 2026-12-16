/**
 * @file 视频图片别名测试
 * @description 验证参考图、素材拓展生成图与首帧图的别名规则，别名的规整（去掉 @、转大写）与格式校验，以及解析出的类别与序号。
 */
import { describe, expect, it } from 'vitest'
import {
  parseVideoImageAlias,
  VideoImageAliasKind,
  VideoImageAliasSchema,
  videoImageAlias,
  VideoReferenceOrigin,
  VideoReferenceRole,
} from '../index'

describe('videoImageAlias', () => {
  it('普通参考图为 R、素材拓展生成的图为 M、首帧图为 F', () => {
    const role = VideoReferenceRole.REFERENCE
    expect(videoImageAlias({ role, origin: VideoReferenceOrigin.UPLOAD, seq: 3 })).toBe('R3')
    expect(videoImageAlias({ role, origin: VideoReferenceOrigin.ASSET, seq: 4 })).toBe('R4')
    expect(videoImageAlias({ role, origin: null, seq: 5 })).toBe('R5')
    expect(videoImageAlias({ role, origin: VideoReferenceOrigin.AI_GENERATED, seq: 6 })).toBe('M6')
    expect(
      videoImageAlias({
        role: VideoReferenceRole.FIRST_FRAME,
        origin: VideoReferenceOrigin.UPLOAD,
        seq: 7,
      }),
    ).toBe('F')
  })
})

describe('VideoImageAliasSchema', () => {
  it('去掉 @ 并转为大写', () => {
    expect(VideoImageAliasSchema.parse('@r10')).toBe('R10')
    expect(VideoImageAliasSchema.parse(' v ')).toBe('V')
  })

  it.each(['R0', 'R', 'X1', 'F1', 'R1a', '', 'R01'])('拒绝 %s', value => {
    expect(VideoImageAliasSchema.safeParse(value).success).toBe(false)
  })
})

describe('parseVideoImageAlias', () => {
  it('解析类别与序号', () => {
    expect(parseVideoImageAlias('R12')).toEqual({ kind: VideoImageAliasKind.REFERENCE, seq: 12 })
    expect(parseVideoImageAlias('m2')).toEqual({ kind: VideoImageAliasKind.GENERATED, seq: 2 })
    expect(parseVideoImageAlias('F')).toEqual({ kind: VideoImageAliasKind.FIRST_FRAME })
    expect(parseVideoImageAlias('V')).toEqual({ kind: VideoImageAliasKind.PRODUCT_VIEW })
    expect(parseVideoImageAlias('图片1')).toBeNull()
  })
})
