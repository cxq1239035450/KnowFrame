/**
 * @file 素材库页面展示规则测试
 * @description 覆盖筛选条件转列表参数时去掉空条件，以及素材说明的拼接。
 */
import { AssetAuthenticity, AssetSource, AssetStatus, type Asset } from '@knowframe/shared'
import { describe, expect, it } from 'vitest'
import { ASSET_PAGE_SIZE, assetMeta, toAssetListParams } from './asset-library'

describe('asset-library page rules', () => {
  it('空筛选条件不发送，保留状态与分页', () => {
    expect(
      toAssetListParams(
        {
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
      status: AssetStatus.ARCHIVED,
      tag: '阀门',
      authenticity: AssetAuthenticity.REAL_PHOTO,
    })
  })

  it('素材说明包含来源、大小、尺寸与取用次数，缺失的部分省略', () => {
    const asset = {
      source: AssetSource.PRODUCT_VIEW,
      bytes: 2048,
      width: 1024,
      height: 768,
      usageCount: 3,
    } as Asset
    expect(assetMeta(asset)).toMatch(/^三视图存入 · .+ · 1024×768 · 用过 3 次$/)
    expect(assetMeta({ ...asset, width: null, usageCount: 0 })).not.toContain('×')
  })
})
