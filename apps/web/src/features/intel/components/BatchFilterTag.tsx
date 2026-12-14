/**
 * @file 采集批次过滤标记
 * @description 热点资讯与爆款内容列表按某个采集批次过滤时显示的可关闭标记，关闭后恢复显示全部结果；只负责展示。
 */
import { FilterOutlined } from '@ant-design/icons'
import { Tag } from 'antd'

export function BatchFilterTag({ onClear }: { onClear: () => void }): React.JSX.Element {
  return (
    <Tag
      color="blue"
      icon={<FilterOutlined />}
      closable
      onClose={event => {
        event.preventDefault()
        onClear()
      }}
    >
      只显示所选采集批次
    </Tag>
  )
}
