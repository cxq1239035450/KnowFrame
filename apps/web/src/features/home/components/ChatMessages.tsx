/**
 * @file Agent 对话消息列表
 * @description 按时间顺序展示会话中的消息，有新消息或回答状态变化时滚动到底部。
 */
import type {
  AppSection,
  AssistantMessage,
  AssistantToolDecision,
  ExecutableAssistantAction,
} from '@knowframe/shared'
import { Flex } from 'antd'
import { useEffect, useRef } from 'react'
import { AssistantMessageItem } from './AssistantMessageItem'
import type { ToolConfirmingState } from './AssistantToolTrace'

interface ChatMessagesProps {
  messages: readonly AssistantMessage[]
  retryableId: string | undefined
  retryingId: string | undefined
  executingActionKey: string | undefined
  confirming: ToolConfirmingState | undefined
  onRetry: (messageId: string) => void
  onNavigate: (section: AppSection) => void
  onExecuteAction: (
    messageId: string,
    actionIndex: number,
    action: ExecutableAssistantAction,
  ) => void
  onDecideToolCall: (
    messageId: string,
    toolCallId: string,
    decision: AssistantToolDecision,
  ) => void
}

export function ChatMessages({
  messages,
  retryableId,
  retryingId,
  executingActionKey,
  confirming,
  onRetry,
  onNavigate,
  onExecuteAction,
  onDecideToolCall,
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
          executingActionKey={executingActionKey}
          confirming={confirming}
          onRetry={onRetry}
          onNavigate={onNavigate}
          onExecuteAction={onExecuteAction}
          onDecideToolCall={onDecideToolCall}
        />
      ))}
      <div ref={bottomRef} />
    </Flex>
  )
}
