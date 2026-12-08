/**
 * @file 采集批次状态标签
 * @description 展示采集批次的状态；采集或校验进行中显示旋转图标。
 */
import { SyncOutlined } from '@ant-design/icons'
import type { IntelCollection } from '@knowframe/shared'
import { Tag } from 'antd'
import { COLLECTION_STATUS_META, isCollectionActive } from '../intel-collection'

export function CollectionStatusTag({
  collection,
}: {
  collection: Pick<IntelCollection, 'status' | 'review'>
}): React.JSX.Element {
  const { label, color } = COLLECTION_STATUS_META[collection.status]
  return (
    <Tag color={color} icon={isCollectionActive(collection) ? <SyncOutlined spin /> : undefined}>
      {label}
    </Tag>
  )
}
