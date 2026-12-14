/**
 * @file 素材库展示规则测试
 * @description 覆盖上传图片校验、默认名称、素材信息规整与校验提示、上传表单字段顺序与标签拼接。
 */
import { ASSET_MAX_UPLOAD_BYTES, AssetAuthenticity } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import {
  buildAssetUploadForm,
  defaultAssetName,
  toAssetInfoRequest,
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
