/**
 * @file 功能页标签
 * @description 用固定颜色的标签标出看板数据、待处理事项与最近动态所属的功能页。
 */
import { APP_SECTION_LABELS, type AppSection } from '@knowframe/shared'
import { Tag } from 'antd'
import { SECTION_TAG_COLORS } from '../home'

export function SectionTag({ section }: { section: AppSection }): React.JSX.Element {
  return (
    <Tag color={SECTION_TAG_COLORS[section]} style={{ marginInlineEnd: 0 }}>
      {APP_SECTION_LABELS[section]}
    </Tag>
  )
}
