/**
 * @file 素材库展示规则测试
 * @description 覆盖上传图片与背景音乐校验、默认名称、素材与音乐信息规整与校验提示、上传表单字段顺序与标签拼接、音频时长显示。
 */
import {
  ASSET_MAX_AUDIO_UPLOAD_BYTES,
  ASSET_MAX_UPLOAD_BYTES,
  AssetAuthenticity,
} from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  buildAssetUploadForm,
  buildAudioUploadForm,
  defaultAssetName,
  formatAudioDuration,
  toAssetInfoRequest,
  toAudioInfoRequest,
  validateAssetAudio,
  validateAssetImage,
} from './asset-library'

describe('asset-library', () => {
  it('只接受不超过上限的 PNG、JPEG、WebP', () => {
    expect(validateAssetImage({ type: 'image/png', size: 10 })).toBeUndefined()
    expect(validateAssetImage({ type: 'image/gif', size: 10 })).toContain('只支持')
    expect(validateAssetImage({ type: 'image/webp', size: ASSET_MAX_UPLOAD_BYTES + 1 })).toContain(
      '不能超过 4 MB',
    )
  })

  it('默认名称去掉路径与扩展名并截断', () => {
    expect(defaultAssetName('C:\\photos\\展厅 阀门.JPG')).toBe('展厅 阀门')
    expect(defaultAssetName(`${'阀'.repeat(80)}.png`)).toHaveLength(60)
  })

  it('素材信息去掉空值后校验，不合法时给出可读提示', () => {
    expect(
      toAssetInfoRequest({
        name: '  ',
        description: '',
        tags: [' 阀门 ', '阀门', ''],
        authenticity: AssetAuthenticity.REAL_PHOTO,
      }),
    ).toEqual({ ok: true, value: { tags: ['阀门'], authenticity: AssetAuthenticity.REAL_PHOTO } })
    expect(toAssetInfoRequest({ name: 'a'.repeat(61) })).toEqual({
      ok: false,
      error: '名称最多 60 个字，且不能换行',
    })
    expect(toAssetInfoRequest({ tags: ['a#b'] })).toMatchObject({ ok: false })
  })

  it('上传表单先放文字字段再放图片，标签用逗号连接', () => {
    const form = buildAssetUploadForm(new Blob(['x']), {
      name: '阀门',
      tags: ['实拍', '展厅'],
      authenticity: AssetAuthenticity.REAL_PHOTO,
    })
    expect([...form.keys()]).toEqual(['name', 'tags', 'authenticity', 'image'])
    expect(form.get('tags')).toBe('实拍,展厅')
    expect(form.has('description')).toBe(false)
  })
})

describe('asset-library 背景音乐', () => {
  it('按扩展名接受 MP3、M4A、WAV、OGG，并限制大小', () => {
    expect(validateAssetAudio({ name: '片头.MP3', size: 10 })).toBeUndefined()
    expect(validateAssetAudio({ name: 'loop.m4a', size: 10 })).toBeUndefined()
    expect(validateAssetAudio({ name: 'track.flac', size: 10 })).toContain('只支持')
    expect(validateAssetAudio({ name: 'noext', size: 10 })).toContain('只支持')
    expect(validateAssetAudio({ name: 'a.wav', size: ASSET_MAX_AUDIO_UPLOAD_BYTES + 1 })).toContain(
      '不能超过 30 MB',
    )
    expect(defaultAssetName('D:\\music\\轻快钢琴.ogg')).toBe('轻快钢琴')
  })

  it('授权说明必填，其余空值去掉后校验', () => {
    expect(
      toAudioInfoRequest({ name: ' 轻快 ', tags: [' 钢琴 '], licenseNote: ' 自有版权 ' }),
    ).toEqual({
      ok: true,
      value: { name: '轻快', tags: ['钢琴'], licenseNote: '自有版权' },
    })
    expect(toAudioInfoRequest({ licenseNote: '  ' })).toEqual({
      ok: false,
      error: '请填写授权说明或音乐来源',
    })
    expect(toAudioInfoRequest({ licenseNote: 'a'.repeat(501) })).toEqual({
      ok: false,
      error: '授权说明最多 500 个字',
    })
  })

  it('上传表单先放文字字段与授权说明，最后放音频', () => {
    const form = buildAudioUploadForm(new Blob(['x']), {
      name: '轻快',
      tags: ['钢琴', '科技'],
      licenseNote: 'CC0',
    })
    expect([...form.keys()]).toEqual(['name', 'tags', 'licenseNote', 'audio'])
    expect(form.get('tags')).toBe('钢琴,科技')
  })

  it('时长显示为分:秒，未识别时提示未知', () => {
    expect(formatAudioDuration(65.4)).toBe('1:05')
    expect(formatAudioDuration(9)).toBe('0:09')
    expect(formatAudioDuration(null)).toBe('时长未知')
  })
})
