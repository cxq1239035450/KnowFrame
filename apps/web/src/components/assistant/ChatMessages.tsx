/**
 * @file Agent 对话消息列表
 * @description 首页助手与创作助手共用：按时间顺序展示会话中的消息，有新消息或回答状态变化时滚动到底部。
 */
import type { AssistantMessage } from '@knowframe/shared'
import { Flex } from 'antd'
import { useEffect, useRef } from 'react'
import { AssistantMessageItem, type AssistantMessageItemProps } from './AssistantMessageItem'

export type ChatMessagesProps = Omit<
  AssistantMessageItemProps,
  'message' | 'retryable' | 'retrying'
> & {
  messages: readonly AssistantMessage[]
  retryableId: string | undefined
  retryingId: string | undefined
}

export function ChatMessages({
  messages,
  retryableId,
  retryingId,
  ...itemProps
}: ChatMessagesProps): React.JSX.Element {
  const bottomRef = useRef<HTMLDivElement>(null)
  const last = messages[messages.length - 1]
  const scrollKey = `${messages.length}-${last?.status ?? ''}-${last?.interrupted ?? ''}-${last?.toolCalls.length ?? 0}`

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' })
  }, [scrollKey])

  return (
    <Flex vertical gap={12}>
      {messages.map(message => (
        <AssistantMessageItem
          key={message.id}
          message={message}
          retryable={message.id === retryableId}
          retrying={message.id === retryingId}
          {...itemProps}
        />
      ))}
      <div ref={bottomRef} />
    </Flex>
  )
}
