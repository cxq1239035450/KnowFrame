/**
 * @file 素材库筛选栏
 * @description 素材库页面的筛选控件：图片与背景音乐切换、可用与已归档切换、关键词与标签搜索；图片另有真实性与来源筛选。只把变更交给调用方，换条件回到第一页由调用方负责。
 */
import { AssetKind, AssetStatus } from '@knowframe/shared'
import { Flex, Input, Segmented, Select } from 'antd'
import { ASSET_AUTHENTICITY_OPTIONS, ASSET_SOURCE_OPTIONS } from '@/lib/asset-library'
import type { AssetFilters } from '../asset-library'

interface AssetFilterBarProps {
  filters: AssetFilters
  onChange: (patch: Partial<AssetFilters>) => void
}

export function AssetFilterBar({ filters, onChange }: AssetFilterBarProps): React.JSX.Element {
  const image = filters.kind === AssetKind.IMAGE
  return (
    <Flex gap={8} wrap style={{ marginBottom: 16 }}>
      <Segmented
        value={filters.kind}
        options={[
          { value: AssetKind.IMAGE, label: '图片' },
          { value: AssetKind.AUDIO, label: '背景音乐' },
        ]}
        onChange={kind => onChange({ kind, authenticity: undefined, source: undefined })}
      />
      <Segmented
        value={filters.status}
        options={[
          { value: AssetStatus.ACTIVE, label: '可用' },
          { value: AssetStatus.ARCHIVED, label: '已归档' },
        ]}
        onChange={status => onChange({ status })}
      />
      <Input.Search
        allowClear
        placeholder="搜索名称、描述或标签"
        style={{ width: 240 }}
        onSearch={keyword => onChange({ keyword })}
      />
      <Input.Search
        allowClear
        placeholder="按标签筛选"
        style={{ width: 160 }}
        onSearch={tag => onChange({ tag })}
      />
      {image && (
        <>
          <Select
            allowClear
            placeholder="真实性"
            style={{ width: 120 }}
            options={ASSET_AUTHENTICITY_OPTIONS}
            value={filters.authenticity}
            onChange={authenticity => onChange({ authenticity })}
          />
          <Select
            allowClear
            placeholder="来源"
            style={{ width: 130 }}
            options={ASSET_SOURCE_OPTIONS}
            value={filters.source}
            onChange={source => onChange({ source })}
          />
        </>
      )}
    </Flex>
  )
}
