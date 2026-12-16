/**
 * @file Agent 对话消息
 * @description 首页助手与创作助手共用的一条对话消息：用户问题靠右，Agent 回答靠左；回答进行中显示等待提示与已完成的工具步骤，失败或中断时显示原因与“重新回答”，完成时渲染工具调用轨迹、L2 待确认卡片与调用方提供的修改提案卡片；回答下方的附加内容（如首页的跳转按钮与旧版建议操作）由调用方通过 renderExtra 提供。
 */
import { RedoOutlined, RobotOutlined } from '@ant-design/icons'
import {
  type AppSection,
  type AssistantMessage,
  AssistantMessageRole,
  type AssistantToolCall,
  AssistantMessageStatus,
  type AssistantToolDecision,
} from '@knowframe/shared'
import { Alert, Button, Flex, Spin, Typography, theme } from 'antd'
import type { ReactNode } from 'react'
import { formatDateTime } from '@/lib/format'
import { engineLabel } from './assistant-tools'
import { AssistantToolTrace, type ToolConfirmingState } from './AssistantToolTrace'

const DEFAULT_RUNNING_HINT = 'Agent 正在思考，可能需要几分钟…'

export interface AssistantMessageItemProps {
  message: AssistantMessage
  /** 只有最后一条失败或中断的回答可以重新回答 */
  retryable: boolean
  retrying: boolean
  /** 当前正在提交的 L2 待确认单决定 */
  confirming?: ToolConfirmingState
  /** 回答进行中的等待提示 */
  runningHint?: string
  onRetry: (messageId: string) => void
  /** 不提供时工具轨迹不显示“前往”按钮 */
  onNavigate?: (section: AppSection) => void
  onDecideToolCall: (messageId: string, toolCallId: string, decision: AssistantToolDecision) => void
  /** 修改提案卡片，只在已完成的回答上渲染 */
  renderProposal?: (message: AssistantMessage, call: AssistantToolCall) => ReactNode
  /** 已完成回答下方的附加内容 */
  renderExtra?: (message: AssistantMessage) => ReactNode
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
      renderProposal={decidable ? props.renderProposal : undefined}
    />
  )
  if (message.status === AssistantMessageStatus.RUNNING) {
    return (
      <Flex vertical gap={8}>
        <Flex align="center" gap={8}>
          <Spin size="small" />
          <Typography.Text type="secondary">
            {props.runningHint ?? DEFAULT_RUNNING_HINT}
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
      {props.renderExtra?.(message)}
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
