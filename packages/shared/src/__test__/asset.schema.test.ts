/**
 * @file 素材库协议测试
 * @description 验证素材结构、列表查询默认值（默认只列图片）、图片与背景音乐上传表单（授权说明必填）、修改请求、存入请求与从素材库添加参考图请求的合法与非法样例。
 */
import { describe, expect, it } from 'vitest'
import {
  AssetListQuerySchema,
  AssetSchema,
  AttachAssetReferenceRequestSchema,
  SaveToAssetLibraryRequestSchema,
  UpdateAssetRequestSchema,
  UploadAssetRequestSchema,
  UploadAudioAssetRequestSchema,
} from '../schemas/asset.schema'

const asset = {
  id: '00000000-0000-4000-8000-000000000001',
  kind: 'image',
  name: 'LT-600 实拍正面',
  description: '',
  tags: ['液位计'],
  authenticity: 'real_photo',
  source: 'upload',
  sourceGenerationId: null,
  status: 'active',
  contentType: 'image/webp',
  bytes: 1024,
  width: 800,
  height: 800,
  durationSec: null,
  licenseNote: null,
  usageCount: 0,
  lastUsedAt: null,
  mediaUrl: '/api/v1/assets/00000000-0000-4000-8000-000000000001/media',
  createdAt: '2026-12-14T00:00:00.000Z',
  updatedAt: '2026-12-14T00:00:00.000Z',
}

describe('素材库协议', () => {
  it('素材结构校验真实性与来源枚举', () => {
    expect(AssetSchema.safeParse(asset).success).toBe(true)
    expect(AssetSchema.safeParse({ ...asset, authenticity: 'fake' }).success).toBe(false)
    expect(AssetSchema.safeParse({ ...asset, source: 'clip' }).success).toBe(false)
    expect(AssetSchema.safeParse({ ...asset, width: 0 }).success).toBe(false)
    const audio = {
      ...asset,
      kind: 'audio',
      contentType: 'audio/mpeg',
      width: null,
      height: null,
      durationSec: 92.4,
      licenseNote: '站酷曲库授权 #A-1',
    }
    expect(AssetSchema.safeParse(audio).success).toBe(true)
    expect(AssetSchema.safeParse({ ...audio, kind: 'video' }).success).toBe(false)
    expect(AssetSchema.safeParse({ ...audio, durationSec: 0 }).success).toBe(false)
  })

  it('列表默认只看未归档的素材，分页参数从字符串转换', () => {
    expect(AssetListQuerySchema.parse({ page: '2' })).toEqual({
      page: 2,
      pageSize: 20,
      kind: 'image',
      status: 'active',
    })
    expect(AssetListQuerySchema.parse({ kind: 'audio' }).kind).toBe('audio')
    expect(AssetListQuerySchema.safeParse({ kind: 'video' }).success).toBe(false)
    expect(AssetListQuerySchema.safeParse({ status: 'deleted' }).success).toBe(false)
    expect(AssetListQuerySchema.safeParse({ tag: 'a,b' }).success).toBe(false)
  })

  it('上传表单的标签按中英文逗号拆分、去空白并去重', () => {
    expect(UploadAssetRequestSchema.parse({ tags: '液位计， 实拍,液位计,, ' })).toEqual({
      tags: ['液位计', '实拍'],
    })
    expect(UploadAssetRequestSchema.parse({ tags: '' })).toEqual({ tags: [] })
    const many = Array.from({ length: 11 }, (_, i) => `t${i}`).join(',')
    expect(UploadAssetRequestSchema.safeParse({ tags: many }).success).toBe(false)
    expect(UploadAssetRequestSchema.safeParse({ tags: '#热门' }).success).toBe(false)
  })

  it('名称去掉首尾空白，不能为空、换行或超过 60 字', () => {
    expect(UploadAssetRequestSchema.parse({ name: ' 正面 ' })).toEqual({ name: '正面' })
    for (const name of ['  ', '正\n面', '字'.repeat(61)]) {
      expect(UploadAssetRequestSchema.safeParse({ name }).success).toBe(false)
    }
  })

  it('背景音乐上传必须写明授权说明，不接受真实性', () => {
    expect(
      UploadAudioAssetRequestSchema.parse({ licenseNote: ' 自有版权 ', tags: '轻快,企业' }),
    ).toEqual({ licenseNote: '自有版权', tags: ['轻快', '企业'] })
    expect(UploadAudioAssetRequestSchema.safeParse({}).success).toBe(false)
    expect(UploadAudioAssetRequestSchema.safeParse({ licenseNote: '  ' }).success).toBe(false)
    expect(UploadAudioAssetRequestSchema.safeParse({ licenseNote: '字'.repeat(501) }).success).toBe(
      false,
    )
    expect(
      UploadAudioAssetRequestSchema.parse({ licenseNote: '自有', authenticity: 'real_photo' }),
    ).toEqual({ licenseNote: '自有' })
  })

  it('修改请求至少包含一项，可归档或恢复', () => {
    expect(UpdateAssetRequestSchema.parse({ licenseNote: ' 新授权 ' })).toEqual({
      licenseNote: '新授权',
    })
    expect(UpdateAssetRequestSchema.safeParse({ licenseNote: '' }).success).toBe(false)
    expect(UpdateAssetRequestSchema.safeParse({}).success).toBe(false)
    expect(UpdateAssetRequestSchema.parse({ status: 'archived' })).toEqual({ status: 'archived' })
    expect(UpdateAssetRequestSchema.parse({ tags: ['a', 'a', 'b'] })).toEqual({ tags: ['a', 'b'] })
    expect(UpdateAssetRequestSchema.safeParse({ description: '字'.repeat(501) }).success).toBe(
      false,
    )
  })

  it('存入请求全部可省略；添加参考图需要合法的素材 id 与用途', () => {
    expect(SaveToAssetLibraryRequestSchema.parse({})).toEqual({})
    expect(
      AttachAssetReferenceRequestSchema.parse({
        assetId: asset.id,
        role: 'reference',
        name: ' 正面 ',
      }),
    ).toEqual({ assetId: asset.id, role: 'reference', name: '正面' })
    expect(
      AttachAssetReferenceRequestSchema.safeParse({ assetId: 'x', role: 'reference' }).success,
    ).toBe(false)
    expect(
      AttachAssetReferenceRequestSchema.safeParse({ assetId: asset.id, role: 'sheet' }).success,
    ).toBe(false)
  })
})
