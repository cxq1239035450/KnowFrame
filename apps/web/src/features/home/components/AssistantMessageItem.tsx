/**
 * @file Agent 对话消息
 * @description 展示一条对话消息：用户问题靠右，Agent 回答靠左；回答进行中显示等待提示与已完成的工具步骤，失败或中断时显示原因与“重新回答”，完成时渲染工具调用轨迹、L2 待确认卡片和跳转按钮（旧消息中的 L1/L2 建议操作卡片仍可确认执行）。
 */
import { RedoOutlined, RobotOutlined } from '@ant-design/icons'
import {
  type AppSection,
  type AssistantMessage,
  AssistantActionType,
  AssistantMessageRole,
  AssistantMessageStatus,
  type AssistantToolDecision,
  type ExecutableAssistantAction,
} from '@knowframe/shared'
import { Alert, Button, Flex, Spin, Typography, theme } from 'antd'
import { formatDateTime } from '@/lib/format'
import { engineLabel } from '../assistant-tools'
import { AssistantActionCard } from './AssistantActionCard'
import { AssistantToolTrace, type ToolConfirmingState } from './AssistantToolTrace'

export interface AssistantMessageItemProps {
  message: AssistantMessage
  /** 只有最后一条失败或中断的回答可以重新回答 */
  retryable: boolean
  retrying: boolean
  /** 当前正在执行的动作键 `${messageId}:${index}` */
  executingActionKey?: string
  /** 当前正在提交的 L2 待确认单决定 */
  confirming?: ToolConfirmingState
  onRetry: (messageId: string) => void
  onNavigate: (section: AppSection) => void
  onExecuteAction: (
    messageId: string,
    actionIndex: number,
    action: ExecutableAssistantAction,
  ) => void
  onDecideToolCall: (messageId: string, toolCallId: string, decision: AssistantToolDecision) => void
}

function ActionList({
  message,
  executingActionKey,
  onNavigate,
  onExecuteAction,
}: Pick<
  AssistantMessageItemProps,
  'message' | 'executingActionKey' | 'onNavigate' | 'onExecuteAction'
>): React.JSX.Element | null {
  if (message.actions.length === 0) return null
  const navActions = message.actions
    .map((action, index) => ({ action, index }))
    .filter(item => item.action.type === AssistantActionType.NAVIGATE)
  const execActions = message.actions
    .map((action, index) => ({ action, index }))
    .filter(item => item.action.type !== AssistantActionType.NAVIGATE)

  return (
    <Flex vertical gap={8}>
      {execActions.map(({ action, index }) => (
        <AssistantActionCard
          key={`${action.type}-${index}`}
          action={action}
          executing={executingActionKey === `${message.id}:${index}`}
          onNavigate={onNavigate}
          onExecute={executable => onExecuteAction(message.id, index, executable)}
        />
      ))}
      {navActions.length > 0 && (
        <Flex gap={8} wrap>
          {navActions.map(({ action, index }) => (
            <AssistantActionCard
              key={`${action.type}-${index}`}
              action={action}
              executing={false}
              onNavigate={onNavigate}
              onExecute={() => undefined}
            />
          ))}
        </Flex>
      )}
    </Flex>
  )
}

function ReplyBody(props: AssistantMessageItemProps): React.JSX.Element {
  const { message, retryable, retrying, onRetry } = props
  const retryButton = retryable && (
    <Button
      size="small"
      icon={<RedoOutlined />}
      loading={retrying}
      onClick={() => onRetry(message.id)}
    >
      重新回答
    </Button>
  )
  if (message.status === AssistantMessageStatus.RUNNING && message.interrupted) {
    return (
      <Alert
        type="warning"
        showIcon
        title="回答已中断"
        description="任务已不在队列中。"
        action={retryButton}
      />
    )
  }
  const trace = (decidable: boolean): React.JSX.Element => (
    <AssistantToolTrace
      message={message}
      decidable={decidable}
      confirming={props.confirming}
      onNavigate={props.onNavigate}
      onDecide={props.onDecideToolCall}
    />
  )
  if (message.status === AssistantMessageStatus.RUNNING) {
    return (
      <Flex vertical gap={8}>
        <Flex align="center" gap={8}>
          <Spin size="small" />
          <Typography.Text type="secondary">
            Agent 正在核对看板、双审状态与知识库，可能需要几分钟…
          </Typography.Text>
        </Flex>
        {trace(false)}
      </Flex>
    )
  }
  if (message.status === AssistantMessageStatus.FAILED) {
    return (
      <Alert
        type="error"
        showIcon
        title="回答失败"
        description={message.error ?? '未知错误'}
        action={retryButton}
      />
    )
  }
  return (
    <Flex vertical gap={8}>
      <Typography.Paragraph className="pre-wrap" style={{ margin: 0 }}>
        {message.content}
      </Typography.Paragraph>
      {trace(true)}
      <ActionList
        message={message}
        executingActionKey={props.executingActionKey}
        onNavigate={props.onNavigate}
        onExecuteAction={props.onExecuteAction}
      />
    </Flex>
  )
}

export function AssistantMessageItem(props: AssistantMessageItemProps): React.JSX.Element {
  const { message } = props
  const { token } = theme.useToken()
  const isUser = message.role === AssistantMessageRole.USER
  const meta = [formatDateTime(message.createdAt), !isUser && engineLabel(message.engine)].filter(
    Boolean,
  )

  return (
    <Flex vertical align={isUser ? 'flex-end' : 'flex-start'} gap={4}>
      <Flex gap={8} align="flex-start" style={{ maxWidth: '92%' }}>
        {!isUser && <RobotOutlined style={{ color: token.colorPrimary, marginTop: 10 }} />}
        <div
          style={{
            padding: '8px 12px',
            borderRadius: token.borderRadiusLG,
            background: isUser ? token.colorPrimaryBg : token.colorFillTertiary,
            minWidth: 0,
          }}
        >
          {isUser ? (
            <Typography.Text className="pre-wrap">{message.content}</Typography.Text>
          ) : (
            <ReplyBody {...props} />
          )}
        </div>
      </Flex>
      <Typography.Text type="secondary" style={{ fontSize: 12, paddingInline: isUser ? 0 : 22 }}>
        {meta.join(' · ')}
      </Typography.Text>
    </Flex>
  )
}
