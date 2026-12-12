/**
 * @file 视频分析上传与链接请求构造测试
 * @description 覆盖上传校验、multipart 表单构造（可选企业画像、空字段不发送、补充维度逗号分隔或显式为空）与按链接分析的请求构造及校验提示。
 */
import { VIDEO_MAX_UPLOAD_BYTES } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  buildAnalysisFormData,
  buildAnalysisLinkRequest,
  validateAnalysisFile,
} from './analysis-upload'

const PROFILE_ID = '0b6b2a52-3dc9-4f0e-a935-e3bdce7aa4b2'

describe('上传', () => {
  it('校验格式与大小', () => {
    expect(validateAnalysisFile({ type: 'video/mp4', size: 10 })).toBeNull()
    expect(validateAnalysisFile({ type: 'image/png', size: 10 })).toContain('只支持')
    expect(validateAnalysisFile({ type: 'video/webm', size: 0 })).toBe('视频文件为空')
    expect(validateAnalysisFile({ type: 'video/mp4', size: VIDEO_MAX_UPLOAD_BYTES + 1 })).toBe(
      '视频不能超过 100 MB',
    )
  })

  it('空字段不发送，补充维度逗号分隔', () => {
    const form = buildAnalysisFormData(new Blob(['x']), 'ref.mp4', {
      profileId: PROFILE_ID,
      title: ' 竞品 ',
      sourceUrl: '',
      note: '重点看开头',
      aspects: ['pacing', 'virality'],
    })
    expect((form.get('file') as File).name).toBe('ref.mp4')
    expect(form.get('profileId')).toBe(PROFILE_ID)
    expect(form.get('title')).toBe('竞品')
    expect(form.has('sourceUrl')).toBe(false)
    expect(form.get('note')).toBe('重点看开头')
    expect(form.get('aspects')).toBe('pacing,virality')
  })

  it('一个补充维度都不选时显式传空字符串', () => {
    const form = buildAnalysisFormData(new Blob(['x']), 'ref.mp4', { aspects: [] })
    expect(form.get('aspects')).toBe('')
  })
})

describe('buildAnalysisLinkRequest', () => {
  it('去掉空字段，补充维度按固定顺序', () => {
    expect(
      buildAnalysisLinkRequest({
        url: ' https://www.tiktok.com/@a/video/1 ',
        profileId: PROFILE_ID,
        title: '',
        note: ' 看开头 ',
        aspects: ['virality', 'audiovisual'],
      }),
    ).toEqual({
      ok: true,
      value: {
        url: 'https://www.tiktok.com/@a/video/1',
        profileId: PROFILE_ID,
        note: '看开头',
        aspects: ['audiovisual', 'virality'],
      },
    })
  })

  it('链接不是 http(s) 时提示', () => {
    expect(buildAnalysisLinkRequest({ url: 'ftp://a.com/v', aspects: [] })).toEqual({
      ok: false,
      error: '请输入完整的 http(s) 视频链接',
    })
  })
})
