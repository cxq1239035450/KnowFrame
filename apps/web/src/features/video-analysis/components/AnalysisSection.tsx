/**
 * @file 视频分析结果的通用展示块
 * @description 视频分析结果各栏目共用的小组件：带标题的分区、要点列表与标签列表；只负责展示，不含业务逻辑。
 */
import { Flex, Tag, Typography } from 'antd'

export function Section({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <Flex vertical gap={4}>
      <Typography.Text strong>{title}</Typography.Text>
      {children}
    </Flex>
  )
}

export function Paragraph({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <Typography.Paragraph className="pre-wrap" style={{ margin: 0 }}>
      {children}
    </Typography.Paragraph>
  )
}

export function BulletList({
  items,
  empty,
}: {
  items: string[]
  empty: string
}): React.JSX.Element {
  if (items.length === 0) return <Typography.Text type="secondary">{empty}</Typography.Text>
  return (
    <ul style={{ margin: 0, paddingInlineStart: 20 }}>
      {items.map(item => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  )
}

export function TagList({ items, color }: { items: string[]; color?: string }): React.JSX.Element {
  return (
    <Flex gap={4} wrap>
      {items.map(item => (
        <Tag key={item} color={color} style={{ marginInlineEnd: 0 }}>
          {item}
        </Tag>
      ))}
    </Flex>
  )
}
