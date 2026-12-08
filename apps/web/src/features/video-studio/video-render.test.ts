/**
 * @file 成片展示与上传校验测试
 * @description 覆盖成片名称、分辨率展示、上传文件校验与表单构造。
 */
import { VIDEO_MAX_UPLOAD_BYTES, VideoRenderSource } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  buildUploadFormData,
  formatResolution,
  RENDER_SOURCE_META,
  renderDisplayName,
  renderOptionLabel,
  validateVideoFile,
} from './video-render'

const ID = '1234abcd-0000-4000-8000-000000000001'

describe('renderDisplayName', () => {
  it('没有标题时用 id 前缀', () => {
    expect(renderDisplayName({ id: ID, title: null })).toBe('未命名视频 1234abcd')
    expect(renderOptionLabel({ id: ID, title: '新品', ratingCount: 2 })).toBe('新品（已评 2 次）')
  })

  it('每种来源都有标签', () => {
    Object.values(VideoRenderSource).forEach(source =>
      expect(RENDER_SOURCE_META[source].label).toBeTruthy(),
    )
  })
})

describe('formatResolution', () => {
  it('缺少尺寸时显示占位符', () => {
    expect(formatResolution(720, 1280)).toBe('720×1280')
    expect(formatResolution(null, 1280)).toBe('-')
  })
})

describe('validateVideoFile', () => {
  it('校验格式与大小', () => {
    expect(validateVideoFile({ type: 'video/mp4', size: 10 })).toBeNull()
    expect(validateVideoFile({ type: 'video/x-matroska', size: 10 })).toContain('只支持')
    expect(validateVideoFile({ type: 'video/webm', size: 0 })).toBe('视频文件为空')
    expect(validateVideoFile({ type: 'video/quicktime', size: VIDEO_MAX_UPLOAD_BYTES + 1 })).toBe(
      '视频不能超过 100 MB',
    )
  })
})

describe('buildUploadFormData', () => {
  it('空标题与主题不发送', () => {
    const form = buildUploadFormData(new Blob(['x']), 'a.mp4', { title: ' 演示 ', topic: ' ' })
    expect((form.get('file') as File).name).toBe('a.mp4')
    expect(form.get('title')).toBe('演示')
    expect(form.has('topic')).toBe(false)
  })
})
