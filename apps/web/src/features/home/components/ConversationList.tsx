/**
 * @file Agent 会话列表
 * @description 列出最近的会话（标题取第一条消息、最近一条消息的时间），点击切换会话，可删除会话；当前会话高亮。
 */
import { DeleteOutlined } from '@ant-design/icons'
import type { AssistantConversation } from '@knowframe/shared'
import { Button, Empty, Flex, Popconfirm, Spin, Typography, theme } from 'antd'
import { formatDateTime } from '@/lib/format'

interface ConversationListProps {
  conversations: readonly AssistantConversation[]
  loading: boolean
  activeId: string | undefined
  deletingId: string | undefined
  onSelect: (id: string) => void
  onDelete: (id: string) => void
}

export function ConversationList({
  conversations,
  loading,
  activeId,
  deletingId,
  onSelect,
  onDelete,
}: ConversationListProps): React.JSX.Element {
  const { token } = theme.useToken()
  if (loading) return <Spin size="small" style={{ margin: 16 }} />
  if (conversations.length === 0) {
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有会话" />
  }
  return (
    <Flex vertical gap={2}>
      {conversations.map(conversation => {
        const active = conversation.id === activeId
        return (
          <Flex
            key={conversation.id}
            align="center"
            gap={4}
            role="button"
            tabIndex={0}
            aria-current={active}
            onClick={() => onSelect(conversation.id)}
            onKeyDown={event => {
              if (event.key === 'Enter') onSelect(conversation.id)
            }}
            style={{
              cursor: 'pointer',
              padding: '6px 8px',
              borderRadius: token.borderRadius,
              background: active ? token.colorPrimaryBg : undefined,
            }}
          >
            <Flex vertical style={{ flex: 1, minWidth: 0 }}>
              <Typography.Text ellipsis={{ tooltip: conversation.title }}>
                {conversation.title}
              </Typography.Text>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {formatDateTime(conversation.lastMessageAt)}
              </Typography.Text>
            </Flex>
            <Popconfirm
              title="删除这个会话？"
              description="会话中的消息会一起删除。"
              okText="删除"
              okButtonProps={{ danger: true }}
              onConfirm={() => onDelete(conversation.id)}
            >
              <Button
                size="small"
                type="text"
                aria-label="删除会话"
                icon={<DeleteOutlined />}
                loading={deletingId === conversation.id}
                onClick={event => event.stopPropagation()}
              />
            </Popconfirm>
          </Flex>
        )
      })}
    </Flex>
  )
}
