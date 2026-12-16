/**
 * @file L2 待确认操作卡片
 * @description 展示首页 Agent 登记的一张 L2 待确认单（维护采集配置、发起采集、修改发布文案、审批入库候选、渲染成片、发布成片）：参数明细、标红风险提示、执行结果，以及“确认执行 / 取消”按钮；只有这条回答允许文字确认时才提示可以回复“确认执行”；按钮只发出决定，是否执行由后端确认接口原子判定。
 */
import { ExclamationCircleOutlined } from '@ant-design/icons'
import {
  APP_SECTION_LABELS,
  type AppSection,
  type AssistantToolCall,
  AssistantToolCallStatus,
  AssistantToolDecision,
} from '@knowframe/shared'
import { Button, Descriptions, Flex, Tag, Typography, theme } from 'antd'
import { canConfirmTicket, describeToolArgs, toolStatusMeta } from './assistant-tools'

interface AssistantToolTicketCardProps {
  call: AssistantToolCall
  /** 回答完成后才允许确认或取消 */
  decidable: boolean
  /** 这条回答的待确认单能否用文字回复确认（恰好一张且不是发布成片） */
  textConfirmable: boolean
  /** 正在提交的决定，提交期间两个按钮都不可点 */
  submitting: AssistantToolDecision | undefined
  onNavigate?: (section: AppSection) => void
  onDecide: (decision: AssistantToolDecision) => void
}

export function AssistantToolTicketCard({
  call,
  decidable,
  textConfirmable,
  submitting,
  onNavigate,
  onDecide,
}: AssistantToolTicketCardProps): React.JSX.Element {
  const { token } = theme.useToken()
  const status = toolStatusMeta(call)
  const actionable = decidable && canConfirmTicket(call)
  const failed = call.status === AssistantToolCallStatus.FAILED
  const pending = call.status === AssistantToolCallStatus.PENDING_CONFIRMATION
  const argRows = describeToolArgs(call.args)

  return (
    <div
      style={{
        width: '100%',
        padding: '8px 10px',
        borderRadius: token.borderRadius,
        background: token.colorBgContainer,
        border: `1px solid ${pending ? token.colorWarningBorder : token.colorBorderSecondary}`,
      }}
    >
      <Flex vertical gap={6}>
        <Flex justify="space-between" align="center" gap={8} wrap>
          <Flex align="center" gap={6} wrap>
            <Tag color="gold" style={{ marginInlineEnd: 0 }}>
              L2 需确认
            </Tag>
            <Typography.Text strong>{call.title}</Typography.Text>
          </Flex>
          <Tag color={status.color} style={{ marginInlineEnd: 0 }}>
            {status.label}
          </Tag>
        </Flex>
        {argRows.length > 0 && (
          <Descriptions
            size="small"
            column={1}
            items={argRows.map(row => ({
              key: row.key,
              label: row.label,
              children: <span style={{ wordBreak: 'break-all' }}>{row.value}</span>,
            }))}
          />
        )}
        {call.warning && (
          <Typography.Text type="danger" style={{ fontSize: 12 }}>
            <ExclamationCircleOutlined style={{ marginInlineEnd: 4 }} />
            {call.warning}
          </Typography.Text>
        )}
        {call.resultSummary && (
          <Typography.Text
            type={failed ? 'danger' : 'secondary'}
            style={{ fontSize: 12, wordBreak: 'break-all' }}
          >
            {call.resultSummary}
          </Typography.Text>
        )}
        <Flex justify="space-between" align="center" gap={8} wrap>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {actionable && pending
              ? textConfirmable
                ? '也可以直接回复“确认执行”或“取消”'
                : '请点击“确认执行”确认，回复“取消”可放弃'
              : ''}
          </Typography.Text>
          <Flex align="center" gap={8}>
            {call.targetSection && onNavigate && (
              <Button size="small" type="link" onClick={() => onNavigate(call.targetSection!)}>
                前往{APP_SECTION_LABELS[call.targetSection]}
              </Button>
            )}
            {actionable && (
              <>
                <Button
                  size="small"
                  disabled={submitting !== undefined}
                  loading={submitting === AssistantToolDecision.CANCEL}
                  onClick={() => onDecide(AssistantToolDecision.CANCEL)}
                >
                  取消
                </Button>
                <Button
                  type="primary"
                  size="small"
                  danger={Boolean(call.warning)}
                  disabled={submitting !== undefined}
                  loading={submitting === AssistantToolDecision.CONFIRM}
                  aria-label={`${failed ? '重新确认执行' : '确认执行'} ${call.title}`}
                  onClick={() => onDecide(AssistantToolDecision.CONFIRM)}
                >
                  {failed ? '重新确认执行' : '确认执行'}
                </Button>
              </>
            )}
          </Flex>
        </Flex>
      </Flex>
    </div>
  )
}
