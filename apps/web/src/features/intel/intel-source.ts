/**
 * @file 情报来源类型展示配置
 * @description 定义来源类型的中文名与标签颜色。
 */
import { IntelSourceType } from '@knowframe/shared'

export const INTEL_SOURCE_META: Record<IntelSourceType, { label: string; color: string }> = {
  [IntelSourceType.INDUSTRY]: { label: '行业动态', color: 'blue' },
  [IntelSourceType.COMPETITOR]: { label: '竞品内容', color: 'volcano' },
  [IntelSourceType.REFERENCE]: { label: '参考素材', color: 'green' },
}

export const INTEL_SOURCE_OPTIONS = Object.values(IntelSourceType).map(value => ({
  value,
  label: INTEL_SOURCE_META[value].label,
}))
