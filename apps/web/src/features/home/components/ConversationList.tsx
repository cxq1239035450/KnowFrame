/**
 * @file 助手历史会话抽屉
 * @description 按标题筛选最近会话，支持切换和确认删除。抽屉关闭后清空搜索词，当前会话由首页地址决定。
 */
import { DeleteOutlined, HistoryOutlined, MessageOutlined, SearchOutlined } from '@ant-design/icons'
import {
  Alert,
  App,
  Button,
  Drawer,
  Empty,
  Flex,
  Input,
  Popconfirm,
  Skeleton,
  Typography,
} from 'antd'
import { useState } from 'react'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useAssistantConversations, useDeleteAssistantConversation } from '../api/assistant.api'
import { filterConversations } from '../home'

interface ConversationListProps {
  activeId: string | undefined
  onSelect: (id: string | undefined) => void
}

export function ConversationList({ activeId, onSelect }: ConversationListProps): React.JSX.Element {
  const { message } = App.useApp()
  const [open, setOpen] = useState(false)
  const [keyword, setKeyword] = useState('')
  const conversations = useAssistantConversations()
  const remove = useDeleteAssistantConversation()
  const items = conversations.data?.items ?? []
  const filtered = filterConversations(items, keyword)
  const close = (): void => {
    setKeyword('')
    setOpen(false)
  }
  const handleDelete = (id: string): void => {
    remove.mutate(id, {
      onSuccess: () => {
        if (id === activeId) onSelect(undefined)
      },
      onError: error => message.error('删除失败，' + getErrorMessage(error)),
    })
  }

  return (
    <>
      <Button
        type="text"
        icon={<HistoryOutlined />}
        onClick={() => setOpen(true)}
        aria-label="历史会话"
        aria-expanded={open}
      >
        <span className="home-history-label">历史会话</span>
      </Button>
      <Drawer title="历史会话" size={380} open={open} onClose={close}>
        <Flex vertical gap={12}>
          <Input
            allowClear
            prefix={<SearchOutlined />}
            aria-label="搜索最近会话"
            placeholder="搜索最近 50 条会话的标题"
            value={keyword}
            onChange={event => setKeyword(event.target.value)}
          />
          {conversations.isPending ? (
            <Skeleton active />
          ) : conversations.isError ? (
            <Alert
              type="error"
              showIcon
              title="会话加载失败"
              description={getErrorMessage(conversations.error)}
              action={
                <Button size="small" onClick={() => void conversations.refetch()}>
                  重试
                </Button>
              }
            />
          ) : !filtered.length ? (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={items.length ? '未找到匹配的会话' : '还没有会话'}
            />
          ) : (
            <Flex vertical gap={4}>
              {filtered.map(item => (
                <div className="home-history-row" data-active={item.id === activeId} key={item.id}>
                  <button
                    type="button"
                    className="home-history-select"
                    aria-current={item.id === activeId}
                    onClick={() => {
                      onSelect(item.id)
                      close()
                    }}
                  >
                    <MessageOutlined />
                    <span className="home-history-text">
                      <Typography.Text ellipsis={{ tooltip: item.title }}>
                        {item.title}
                      </Typography.Text>
                      <time dateTime={item.lastMessageAt}>
                        {formatDateTime(item.lastMessageAt)}
                      </time>
                    </span>
                  </button>
                  <Popconfirm
                    title="删除这个会话？"
                    description="会话中的消息会一起删除。"
                    okText="删除"
                    okButtonProps={{ danger: true }}
                    onConfirm={() => handleDelete(item.id)}
                  >
                    <Button
                      type="text"
                      aria-label={'删除会话 ' + item.title}
                      icon={<DeleteOutlined />}
                      loading={remove.isPending && remove.variables === item.id}
                    />
                  </Popconfirm>
                </div>
              ))}
            </Flex>
          )}
        </Flex>
      </Drawer>
    </>
  )
}
