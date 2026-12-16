/**
 * @file Agent 工具调用轨迹
 * @description 在一条 Agent 回答下展示本轮工具调用：只读与 L1 调用折叠为轨迹列表（状态、结果摘要，提供跳转时可前往所属功能页），L2 调用逐张渲染为待确认卡片（并告知卡片这条回答能否用文字回复确认），已登记的草稿修改提案交给调用方提供的卡片渲染（未提供时按轨迹展示）；回答仍在进行时只展示已完成的步骤，不允许确认。
 */
import { ToolOutlined } from '@ant-design/icons'
import {
  APP_SECTION_LABELS,
  type AppSection,
  type AssistantMessage,
  type AssistantToolCall,
  type AssistantToolDecision,
  AssistantToolTier,
} from '@knowframe/shared'
import { Button, Collapse, Flex, Tag, Typography } from 'antd'
import type { ReactNode } from 'react'
import { groupToolCalls, isTextConfirmable, toolStatusMeta } from './assistant-tools'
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
  /** 不提供时不显示“前往”按钮（如已在目标页面内） */
  onNavigate?: (section: AppSection) => void
  onDecide: (messageId: string, toolCallId: string, decision: AssistantToolDecision) => void
  /** 修改提案的卡片；不提供时提案按普通轨迹展示 */
  renderProposal?: (message: AssistantMessage, call: AssistantToolCall) => ReactNode
}

const TIER_TAGS: Partial<Record<AssistantToolTier, { label: string; color: string }>> = {
  [AssistantToolTier.L1]: { label: 'L1 操作', color: 'blue' },
  [AssistantToolTier.PROPOSAL]: { label: '修改提案', color: 'purple' },
}

export function AssistantToolTrace({
  message,
  decidable,
  confirming,
  onNavigate,
  onDecide,
  renderProposal,
}: AssistantToolTraceProps): React.JSX.Element | null {
  const groups = groupToolCalls(message.toolCalls)
  const { tickets } = groups
  const proposals = renderProposal ? groups.proposals : []
  const trace = renderProposal ? groups.trace : [...groups.trace, ...groups.proposals]
  if (trace.length === 0 && tickets.length === 0 && proposals.length === 0) return null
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
                            color={TIER_TAGS[call.tier]?.color ?? 'default'}
                            style={{ marginInlineEnd: 0 }}
                          >
                            {TIER_TAGS[call.tier]?.label ?? '查询'}
                          </Tag>
                          <Typography.Text style={{ fontSize: 12 }}>{call.title}</Typography.Text>
                          <Tag color={status.color} style={{ marginInlineEnd: 0 }}>
                            {status.label}
                          </Tag>
                          {call.targetSection && onNavigate && (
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
      {proposals.map(call => (
        <div key={call.id}>{renderProposal?.(message, call)}</div>
      ))}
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
