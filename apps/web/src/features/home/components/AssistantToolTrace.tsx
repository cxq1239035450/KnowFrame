/**
 * @file Agent 工具调用轨迹
 * @description 在一条 Agent 回答下展示本轮工具调用：只读与 L1 调用折叠为轨迹列表（状态、结果摘要、跳转到所属功能页），L2 调用逐张渲染为待确认卡片（并告知卡片这条回答能否用文字回复确认）；回答仍在进行时只展示已完成的步骤，不允许确认。
 */
import { ToolOutlined } from '@ant-design/icons'
import {
  APP_SECTION_LABELS,
  type AppSection,
  type AssistantMessage,
  type AssistantToolDecision,
  AssistantToolTier,
} from '@knowframe/shared'
import { Button, Collapse, Flex, Tag, Typography } from 'antd'
import { groupToolCalls, isTextConfirmable, toolStatusMeta } from '../assistant-tools'
import { AssistantToolTicketCard } from './AssistantToolTicketCard'

/** 当前正在提交的确认：`${messageId}:${toolCallId}` 与决定 */
export interface ToolConfirmingState {
  key: string
  decision: AssistantToolDecision
}

interface AssistantToolTraceProps {
  message: AssistantMessage
  decidable: boolean
  confirming: ToolConfirmingState | undefined
  onNavigate: (section: AppSection) => void
  onDecide: (messageId: string, toolCallId: string, decision: AssistantToolDecision) => void
}

export function AssistantToolTrace({
  message,
  decidable,
  confirming,
  onNavigate,
  onDecide,
}: AssistantToolTraceProps): React.JSX.Element | null {
  const { trace, tickets } = groupToolCalls(message.toolCalls)
  if (trace.length === 0 && tickets.length === 0) return null
  const textConfirmable = isTextConfirmable(message)
  const actionCount = trace.filter(call => call.tier === AssistantToolTier.L1).length
  const summary =
    actionCount > 0
      ? `调用了 ${trace.length} 个工具（含 ${actionCount} 个直接执行的操作）`
      : `调用了 ${trace.length} 个查询工具`

  return (
    <Flex vertical gap={8}>
      {trace.length > 0 && (
        <Collapse
          size="small"
          ghost
          items={[
            {
              key: 'trace',
              label: (
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  <ToolOutlined style={{ marginInlineEnd: 4 }} />
                  {summary}
                </Typography.Text>
              ),
              children: (
                <Flex vertical gap={6}>
                  {trace.map(call => {
                    const status = toolStatusMeta(call)
                    return (
                      <Flex key={call.id} vertical gap={2}>
                        <Flex align="center" gap={6} wrap>
                          <Tag
                            color={call.tier === AssistantToolTier.L1 ? 'blue' : 'default'}
                            style={{ marginInlineEnd: 0 }}
                          >
                            {call.tier === AssistantToolTier.L1 ? 'L1 操作' : '查询'}
                          </Tag>
                          <Typography.Text style={{ fontSize: 12 }}>{call.title}</Typography.Text>
                          <Tag color={status.color} style={{ marginInlineEnd: 0 }}>
                            {status.label}
                          </Tag>
                          {call.targetSection && (
                            <Button
                              size="small"
                              type="link"
                              style={{ paddingInline: 0, height: 'auto' }}
                              onClick={() => onNavigate(call.targetSection!)}
                            >
                              前往{APP_SECTION_LABELS[call.targetSection]}
                            </Button>
                          )}
                        </Flex>
                        {call.resultSummary && (
                          <Typography.Text
                            type={status.color === 'error' ? 'danger' : 'secondary'}
                            style={{ fontSize: 12, wordBreak: 'break-all' }}
                          >
                            {call.resultSummary}
                          </Typography.Text>
                        )}
                      </Flex>
                    )
                  })}
                </Flex>
              ),
            },
          ]}
        />
      )}
      {tickets.map(call => {
        const key = `${message.id}:${call.id}`
        return (
          <AssistantToolTicketCard
            key={call.id}
            call={call}
            decidable={decidable}
            textConfirmable={textConfirmable}
            submitting={confirming?.key === key ? confirming.decision : undefined}
            onNavigate={onNavigate}
            onDecide={decision => onDecide(message.id, call.id, decision)}
          />
        )
      })}
    </Flex>
  )
}
