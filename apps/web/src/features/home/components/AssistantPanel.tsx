/**
 * @file Agent 对话面板
 * @description 首页与 Agent 对话：左侧会话列表（新建、切换、删除），右侧消息与输入框；Agent 自动调用只读工具、按明确指令直接执行 L1 操作，L2 操作登记为待确认单，由用户点击卡片或回复“确认执行”后执行；旧消息中的分级建议操作卡片仍可确认执行。
 */
import { PlusOutlined, RobotOutlined } from '@ant-design/icons'
import {
  type AppSection,
  AssistantToolCallStatus,
  type AssistantToolDecision,
  type ExecutableAssistantAction,
} from '@knowframe/shared'
import { Alert, App, Button, Card, Flex, Spin, Tag, Typography, theme } from 'antd'
import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router'
import { getErrorMessage } from '@/lib/request'
import {
  useAssistantConversation,
  useAssistantConversations,
  useConfirmAssistantToolCall,
  useCreateAssistantConversation,
  useDeleteAssistantConversation,
  useExecuteAssistantAction,
  useRetryAssistantMessage,
  useSendAssistantMessage,
} from '../api/assistant.api'
import { hasPendingTickets } from '../assistant-tools'
import { findRetryableReply, hasPendingReply, sectionPath } from '../home'
import { useConversationParam } from '../hooks/useConversationParam'
import { ChatComposer } from './ChatComposer'
import { ChatMessages } from './ChatMessages'
import { ConversationList } from './ConversationList'

const PANEL_HEIGHT = 540

const SUGGESTIONS = [
  '检查最近的 Bot 评分是否合理，有没有双审分歧需要我复核？',
  '有哪些双审高分一致的入库候选可以直接审批通过？',
  '按当前启用的行业配置给出下一步采集与短视频脚本建议',
]

export interface ExternalPromptTrigger {
  seq: number
  content: string
}

export function AssistantPanel({
  externalPrompt,
}: {
  externalPrompt?: ExternalPromptTrigger | null
}): React.JSX.Element {
  const navigate = useNavigate()
  const { message } = App.useApp()
  const { token } = theme.useToken()
  const [conversationId, setConversationId] = useConversationParam()
  const conversations = useAssistantConversations()
  const detail = useAssistantConversation(conversationId)
  const create = useCreateAssistantConversation()
  const send = useSendAssistantMessage()
  const retry = useRetryAssistantMessage()
  const executeAction = useExecuteAssistantAction()
  const confirmToolCall = useConfirmAssistantToolCall()
  const remove = useDeleteAssistantConversation()
  const handledSeq = useRef(0)

  const messages = conversationId ? detail.data?.messages : undefined
  const pending = hasPendingReply(messages)
  const awaitingConfirm = hasPendingTickets(messages)
  const sending = create.isPending || send.isPending

  const handleSend = async (content: string): Promise<boolean> => {
    try {
      if (conversationId) {
        await send.mutateAsync({ conversationId, content })
      } else {
        const created = await create.mutateAsync(content)
        setConversationId(created.id)
      }
      return true
    } catch (error) {
      message.error(`发送失败：${getErrorMessage(error)}`)
      return false
    }
  }

  useEffect(() => {
    if (!externalPrompt || externalPrompt.seq === handledSeq.current) return
    if (pending || sending) {
      message.warning('当前会话还有回答在进行中，请稍候再试')
      handledSeq.current = externalPrompt.seq
      return
    }
    handledSeq.current = externalPrompt.seq
    void handleSend(externalPrompt.content)
  })

  const handleRetry = (messageId: string): void => {
    retry.mutate(messageId, {
      onError: error => message.error(`重新回答失败：${getErrorMessage(error)}`),
    })
  }

  const handleDelete = (id: string): void => {
    remove.mutate(id, {
      onSuccess: () => {
        if (id === conversationId) setConversationId(undefined)
      },
      onError: error => message.error(`删除失败：${getErrorMessage(error)}`),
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

  const renderThread = (): React.JSX.Element => {
    if (!conversationId) {
      return (
        <Flex vertical gap={12} align="flex-start">
          <Typography.Text type="secondary">
            我可以查询情报、知识库和视频数据，按你的明确指令发起采集、脚本等低风险任务；审批入库、渲染和发布会先生成待确认单，由你确认后才执行。
          </Typography.Text>
          {SUGGESTIONS.map(question => (
            <Button key={question} disabled={sending} onClick={() => void handleSend(question)}>
              {question}
            </Button>
          ))}
        </Flex>
      )
    }
    if (detail.isPending) return <Spin style={{ margin: 'auto' }} />
    if (detail.isError) {
      return (
        <Alert
          type="error"
          showIcon
          title="会话加载失败"
          description={getErrorMessage(detail.error)}
          action={
            <Button size="small" onClick={() => setConversationId(undefined)}>
              新对话
            </Button>
          }
        />
      )
    }
    return (
      <ChatMessages
        messages={detail.data.messages}
        retryableId={findRetryableReply(detail.data.messages)?.id}
        retryingId={retry.isPending ? retry.variables : undefined}
        executingActionKey={executingActionKey}
        confirming={confirming}
        onRetry={handleRetry}
        onNavigate={handleNavigate}
        onExecuteAction={handleExecuteAction}
        onDecideToolCall={handleDecideToolCall}
      />
    )
  }

  return (
    <Card
      size="small"
      title={
        <Flex align="center" gap={8} wrap>
          <RobotOutlined style={{ color: token.colorPrimary }} />
          <span>智能运营与双审助手</span>
          <Tag color="processing" style={{ marginInlineEnd: 0 }}>
            分级确认执行
          </Tag>
        </Flex>
      }
      extra={
        <Button
          size="small"
          icon={<PlusOutlined />}
          disabled={!conversationId}
          onClick={() => setConversationId(undefined)}
        >
          新对话
        </Button>
      }
      styles={{ body: { padding: 0 } }}
    >
      <Flex style={{ height: PANEL_HEIGHT }}>
        <div
          style={{
            width: 220,
            flexShrink: 0,
            overflowY: 'auto',
            padding: 8,
            borderInlineEnd: `1px solid ${token.colorBorderSecondary}`,
          }}
        >
          <ConversationList
            conversations={conversations.data?.items ?? []}
            loading={conversations.isPending}
            activeId={conversationId}
            deletingId={remove.isPending ? remove.variables : undefined}
            onSelect={setConversationId}
            onDelete={handleDelete}
          />
        </div>
        <Flex vertical style={{ flex: 1, minWidth: 0 }}>
          <Flex vertical style={{ flex: 1, overflowY: 'auto', padding: 16 }}>
            {renderThread()}
          </Flex>
          <div style={{ padding: 12, borderTop: `1px solid ${token.colorBorderSecondary}` }}>
            <ChatComposer
              disabled={pending || (Boolean(conversationId) && !detail.data)}
              sending={sending}
              placeholder={
                pending
                  ? 'Agent 正在核对数据并回答，请稍候…'
                  : awaitingConfirm
                    ? '回复“确认执行”执行待确认操作，回复“取消”放弃；也可以继续提问'
                    : '输入问题，Enter 发送，Shift+Enter 换行'
              }
              onSend={handleSend}
            />
          </div>
        </Flex>
      </Flex>
    </Card>
  )
}
