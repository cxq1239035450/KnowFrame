/**
 * @file 素材库页面展示规则
 * @description 素材库页面的分页大小、筛选条件到列表参数的转换（空条件不发送、换条件回到第一页由调用方负责），以及素材格子下方的来源、大小、尺寸与取用次数说明。纯函数，便于单测。
 */
import {
  type Asset,
  type AssetAuthenticity,
  type AssetSource,
  AssetStatus,
} from '@knowframe/shared'
import { ASSET_SOURCE_LABELS, type AssetListParams } from '@/lib/asset-library'
import { formatBytes } from '@/lib/format'

export const ASSET_PAGE_SIZE = 24

export interface AssetFilters {
  keyword?: string
  tag?: string
  authenticity?: AssetAuthenticity
  source?: AssetSource
  status: AssetStatus
}

export const DEFAULT_ASSET_FILTERS: AssetFilters = { status: AssetStatus.ACTIVE }

export function toAssetListParams(filters: AssetFilters, page: number): AssetListParams {
  const keyword = filters.keyword?.trim()
  const tag = filters.tag?.trim()
  return {
    page,
    pageSize: ASSET_PAGE_SIZE,
    status: filters.status,
    ...(keyword && { keyword }),
    ...(tag && { tag }),
    ...(filters.authenticity && { authenticity: filters.authenticity }),
    ...(filters.source && { source: filters.source }),
  }
}

export function assetMeta(asset: Asset): string {
  return [
    ASSET_SOURCE_LABELS[asset.source],
    formatBytes(asset.bytes),
    asset.width && asset.height ? `${asset.width}×${asset.height}` : null,
    asset.usageCount ? `用过 ${asset.usageCount} 次` : null,
  ]
    .filter(Boolean)
    .join(' · ')
}
