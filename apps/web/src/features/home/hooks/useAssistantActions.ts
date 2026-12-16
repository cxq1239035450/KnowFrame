/**
 * @file 助手消息操作
 * @description 将消息重试、跳转、旧版建议操作和工具待确认单绑定到当前会话，集中管理操作状态与反馈。
 */
import {
  type AppSection,
  AssistantToolCallStatus,
  type AssistantToolDecision,
  type ExecutableAssistantAction,
} from '@knowframe/shared'
import { App } from 'antd'
import { useNavigate } from 'react-router'
import { getErrorMessage } from '@/lib/request'
import {
  useRetryAssistantMessage,
  useExecuteAssistantAction,
  useConfirmAssistantToolCall,
} from '../api/assistant.api'
import type { ToolConfirmingState } from '@/components/assistant/AssistantToolTrace'
import { sectionPath } from '../home'

export interface AssistantActionHandlers {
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
  onDecideToolCall: (messageId: string, toolCallId: string, decision: AssistantToolDecision) => void
}

export function useAssistantActions(conversationId: string | undefined): AssistantActionHandlers {
  const navigate = useNavigate()
  const { message } = App.useApp()
  const retry = useRetryAssistantMessage()
  const executeAction = useExecuteAssistantAction()
  const confirmToolCall = useConfirmAssistantToolCall()
  const handleRetry = (messageId: string): void => {
    retry.mutate(messageId, {
      onError: error => message.error(`重新回答失败：${getErrorMessage(error)}`),
    })
  }

  const handleNavigate = (section: AppSection): void => {
    navigate(sectionPath(section))
  }

  const handleExecuteAction = (
    messageId: string,
    actionIndex: number,
    action: ExecutableAssistantAction,
  ): void => {
    if (!conversationId) return
    executeAction.mutate(
      { conversationId, messageId, actionIndex, action },
      {
        onSuccess: ({ summary }) => message.success(summary),
        onError: error => message.error(`执行失败：${getErrorMessage(error)}`),
      },
    )
  }

  const handleDecideToolCall = (
    messageId: string,
    toolCallId: string,
    decision: AssistantToolDecision,
  ): void => {
    if (!conversationId) return
    confirmToolCall.mutate(
      { conversationId, messageId, toolCallId, decision },
      {
        onSuccess: detail => {
          const call = detail.messages
            .find(item => item.id === messageId)
            ?.toolCalls.find(item => item.id === toolCallId)
          if (call?.status === AssistantToolCallStatus.FAILED) {
            message.error(call.resultSummary ?? '执行失败')
          } else {
            message.success(call?.resultSummary ?? '已处理')
          }
        },
        onError: error => message.error(`操作失败：${getErrorMessage(error)}`),
      },
    )
  }

  const confirming =
    confirmToolCall.isPending && confirmToolCall.variables
      ? {
          key: `${confirmToolCall.variables.messageId}:${confirmToolCall.variables.toolCallId}`,
          decision: confirmToolCall.variables.decision,
        }
      : undefined

  const executingActionKey =
    executeAction.isPending && executeAction.variables
      ? `${executeAction.variables.messageId}:${executeAction.variables.actionIndex}`
      : undefined

  return {
    retryingId: retry.isPending ? retry.variables : undefined,
    executingActionKey,
    confirming,
    onRetry: handleRetry,
    onNavigate: handleNavigate,
    onExecuteAction: handleExecuteAction,
    onDecideToolCall: handleDecideToolCall,
  }
}
