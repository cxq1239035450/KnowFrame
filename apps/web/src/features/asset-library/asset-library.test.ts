/**
 * @file 素材库页面展示规则测试
 * @description 覆盖筛选条件转列表参数时去掉空条件、背景音乐忽略真实性与来源，以及图片与音频说明的拼接。
 */
import {
  AssetAuthenticity,
  AssetKind,
  AssetSource,
  AssetStatus,
  type Asset,
} from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import { ASSET_PAGE_SIZE, assetMeta, toAssetListParams } from './asset-library'

describe('asset-library page rules', () => {
  it('空筛选条件不发送，保留类型、状态与分页', () => {
    expect(
      toAssetListParams(
        {
          kind: AssetKind.IMAGE,
          keyword: '  ',
          tag: ' 阀门 ',
          authenticity: AssetAuthenticity.REAL_PHOTO,
          status: AssetStatus.ARCHIVED,
        },
        2,
      ),
    ).toEqual({
      page: 2,
      pageSize: ASSET_PAGE_SIZE,
      kind: AssetKind.IMAGE,
      status: AssetStatus.ARCHIVED,
      tag: '阀门',
      authenticity: AssetAuthenticity.REAL_PHOTO,
    })
  })

  it('背景音乐不按真实性与来源筛选', () => {
    expect(
      toAssetListParams(
        {
          kind: AssetKind.AUDIO,
          keyword: '轻快',
          authenticity: AssetAuthenticity.REAL_PHOTO,
          source: AssetSource.UPLOAD,
          status: AssetStatus.ACTIVE,
        },
        1,
      ),
    ).toEqual({
      page: 1,
      pageSize: ASSET_PAGE_SIZE,
      kind: AssetKind.AUDIO,
      status: AssetStatus.ACTIVE,
      keyword: '轻快',
    })
  })

  it('素材说明包含来源、大小、尺寸与取用次数，缺失的部分省略', () => {
    const asset = {
      kind: AssetKind.IMAGE,
      source: AssetSource.PRODUCT_VIEW,
      bytes: 2048,
      width: 1024,
      height: 768,
      usageCount: 3,
    } as Asset
    expect(assetMeta(asset)).toMatch(/^三视图存入 · .+ · 1024×768 · 用过 3 次$/)
    expect(assetMeta({ ...asset, width: null, usageCount: 0 })).not.toContain('×')
  })

  it('背景音乐说明以时长开头', () => {
    const audio = {
      kind: AssetKind.AUDIO,
      source: AssetSource.UPLOAD,
      bytes: 2048,
      width: null,
      height: null,
      durationSec: 95.4,
      usageCount: 1,
    } as Asset
    expect(assetMeta(audio)).toMatch(/^1:35 · .+ · 用过 1 次$/)
    expect(assetMeta({ ...audio, durationSec: null })).toMatch(/^时长未知/)
  })
})
