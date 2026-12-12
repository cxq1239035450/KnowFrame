/**
 * @file 参考图与首帧展示规则测试
 * @description 覆盖首帧优先模式的可用条件、剩余参考图数量与上传表单字段。
 */
import {
  VIDEO_MAX_REFERENCE_IMAGES,
  type VideoReferenceImage,
  type VideoReferenceImageSet,
} from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  buildReferenceUploadForm,
  canUseFirstFrameMode,
  remainingReferenceSlots,
} from './reference-images'

const GENERATION_ID = '00000000-0000-4000-8000-000000000001'

const image = (id: number, role: VideoReferenceImage['role']): VideoReferenceImage => ({
  id: `00000000-0000-4000-8000-00000000020${id}`,
  generationId: GENERATION_ID,
  role,
  imageUrl: `/api/v1/ref/${id}`,
  createdAt: '2026-01-01T00:00:00.000Z',
})

const EMPTY: VideoReferenceImageSet = {
  generationId: GENERATION_ID,
  firstFrame: null,
  references: [],
}

describe('canUseFirstFrameMode', () => {
  it('上传了首帧图才可用', () => {
    expect(canUseFirstFrameMode(undefined)).toBe(false)
    expect(canUseFirstFrameMode(EMPTY)).toBe(false)
    expect(canUseFirstFrameMode({ ...EMPTY, references: [image(1, 'reference')] })).toBe(false)
    expect(canUseFirstFrameMode({ ...EMPTY, firstFrame: image(2, 'first_frame') })).toBe(true)
  })
})

describe('remainingReferenceSlots', () => {
  it('按上限扣除已上传的参考图，不小于 0', () => {
    expect(remainingReferenceSlots(undefined)).toBe(VIDEO_MAX_REFERENCE_IMAGES)
    expect(remainingReferenceSlots({ ...EMPTY, references: [image(1, 'reference')] })).toBe(
      VIDEO_MAX_REFERENCE_IMAGES - 1,
    )
    const full = Array.from({ length: VIDEO_MAX_REFERENCE_IMAGES + 1 }, (_, i) =>
      image(i, 'reference'),
    )
    expect(remainingReferenceSlots({ ...EMPTY, references: full })).toBe(0)
  })
})

describe('buildReferenceUploadForm', () => {
  it('包含用途与 image 文件字段', () => {
    const form = buildReferenceUploadForm(new Blob(['x'], { type: 'image/png' }), 'first_frame')
    expect(form.get('role')).toBe('first_frame')
    expect(form.get('image')).toBeInstanceOf(Blob)
  })
})
