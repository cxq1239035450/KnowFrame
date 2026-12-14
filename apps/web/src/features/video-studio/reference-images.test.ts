/**
 * @file 参考图与首帧展示规则测试
 * @description 覆盖首帧优先模式的可用条件、剩余参考图数量、上传表单字段与图片名称规则。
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
  defaultReferenceName,
  isGenericFileName,
  normalizeReferenceName,
  referenceImageLabel,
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

describe('参考图名称', () => {
  it('上传表单带上名称，空名称不提交', () => {
    const file = new Blob(['x'], { type: 'image/png' })
    expect(buildReferenceUploadForm(file, 'reference', '阀门正面').get('name')).toBe('阀门正面')
    expect(buildReferenceUploadForm(file, 'reference', '').has('name')).toBe(false)
  })

  it('未命名时按顺序显示编号', () => {
    expect(referenceImageLabel({ name: ' 阀门 ' }, 0)).toBe('阀门')
    expect(referenceImageLabel({ name: null }, 1)).toBe('参考图 2')
    expect(referenceImageLabel({}, 2)).toBe('参考图 3')
  })

  it('默认名称取文件名，去掉路径、扩展名和换行，最多 40 字', () => {
    expect(defaultReferenceName('C:\\fakepath\\阀门.正面.JPG')).toBe('阀门.正面')
    expect(defaultReferenceName('现场/产品\n侧面.webp')).toBe('产品 侧面')
    expect(defaultReferenceName('新'.repeat(39) + '🟢.png')).toBe('新'.repeat(39))
  })

  it('相机、聊天软件、截图和哈希类文件名不作为默认名称', () => {
    for (const stem of [
      'IMG_20240501_123456',
      'DSC01234',
      'PXL_20240101_000000123',
      'mmexport1714540800000',
      '微信图片_20240501123456',
      'Screenshot 2024-05-01 at 10.00.00',
      '屏幕截图 2024-05-01 100000',
      '截图(3)',
      '0123',
      'e3b0c44298fc1c149afbf4c8996fb924',
      '3f2504e0-4f89-41d3-9a0c-0305e82c3301',
      '  ',
    ]) {
      expect(isGenericFileName(stem)).toBe(true)
    }
    for (const stem of ['阀门正面', 'IMG 展厅', '2号车间', 'logo', '产品图片-侧面']) {
      expect(isGenericFileName(stem)).toBe(false)
    }
    expect(defaultReferenceName('C:\\DCIM\\IMG_1234.JPG')).toBe('')
    expect(defaultReferenceName('微信图片_20240501123456.jpg')).toBe('')
    expect(defaultReferenceName('2号车间.png')).toBe('2号车间')
  })

  it('规整名称，超长或含制表符时拒绝', () => {
    expect(normalizeReferenceName('  阀门  ')).toBe('阀门')
    expect(normalizeReferenceName('')).toBe('')
    expect(normalizeReferenceName('字'.repeat(41))).toBeUndefined()
    expect(normalizeReferenceName('阀\t门')).toBeUndefined()
  })
})
