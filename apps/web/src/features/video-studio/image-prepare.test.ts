/**
 * @file 参考图片预处理测试
 * @description 覆盖图片格式校验与缩放尺寸计算。
 */
import { describe, expect, it } from 'vitest'
import { IMAGE_MAX_SIDE, isSupportedImageType, planImageResize } from './image-prepare'

const MB = 1024 * 1024

describe('isSupportedImageType', () => {
  it('只接受 PNG、JPEG、WebP', () => {
    expect(isSupportedImageType('image/png')).toBe(true)
    expect(isSupportedImageType('image/webp')).toBe(true)
    expect(isSupportedImageType('image/gif')).toBe(false)
  })
})

describe('planImageResize', () => {
  it('尺寸与体积都在范围内时不处理', () => {
    expect(planImageResize({ width: 1200, height: 800, bytes: MB }, 4 * MB)).toEqual({
      resize: false,
      width: 1200,
      height: 800,
    })
  })

  it('长边超限时按比例缩小到上限', () => {
    expect(planImageResize({ width: 4096, height: 3072, bytes: MB }, 4 * MB)).toEqual({
      resize: true,
      width: IMAGE_MAX_SIDE,
      height: 1536,
    })
  })

  it('尺寸合适但体积接近上限时保持尺寸重新编码', () => {
    expect(planImageResize({ width: 1600, height: 900, bytes: 3.8 * MB }, 4 * MB)).toEqual({
      resize: true,
      width: 1600,
      height: 900,
    })
  })
})
