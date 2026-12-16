/**
 * @file 创作助手提案卡片
 * @description 在创作助手回答中展示一份草稿修改提案：修改理由、修改项列表、基础版本与状态；待处理时按当前已保存的草稿统计冲突与过期项，提供“在分镜中查看 / 全部应用 / 放弃”（有冲突、过期项或未保存的修改时只能在分镜中审阅后应用）；已处理或已失效时只显示结果。
 */
import {
  describeDraftPatchOp,
  type AssistantMessage,
  type AssistantToolCall,
  type VideoGeneration,
} from '@knowframe/shared'
import { Button, Card, Flex, Tag, Tooltip, Typography } from 'antd'
import { isOpenProposal, toolStatusMeta } from '@/components/assistant/assistant-tools'
import { previewProposal } from '../draft-patch-view'
import type { DraftProposalActions } from '../hooks/useDraftProposals'

const LIST_MAX = 6

interface Props {
  generation: VideoGeneration
  message: AssistantMessage
  call: AssistantToolCall
  actions: DraftProposalActions
  /** 分镜页有未保存的修改 */
  modified: boolean
}

export function ProposalCard({
  generation,
  message,
  call,
  actions,
  modified,
}: Props): React.JSX.Element | null {
  const proposal = call.proposal
  if (!proposal) return null
  const ref = { messageId: message.id, call }
  const open = isOpenProposal(call)
  const status = toolStatusMeta(call)
  const preview = open ? previewProposal(generation, proposal) : undefined
  const reviewing =
    actions.reviewing?.messageId === message.id && actions.reviewing.call.id === call.id
  const busy = actions.busyKey === `${message.id}:${call.id}`
  const needsReview = Boolean(
    modified ||
    (preview && (preview.conflictCount > 0 || preview.staleCount > 0 || preview.invalidCount > 0)),
  )
  return (
    <Card
      size="small"
      title={
        <Flex align="center" gap={6} wrap>
          <span>修改提案</span>
          <Tag color="purple" style={{ marginInlineEnd: 0 }}>
            {proposal.ops.length} 项修改
          </Tag>
          <Tag color={status.color} style={{ marginInlineEnd: 0 }}>
            {status.label}
          </Tag>
        </Flex>
      }
      extra={
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          基于版本 {proposal.baseRevision}
        </Typography.Text>
      }
    >
      <Flex vertical gap={8}>
        <Typography.Text>{proposal.rationale}</Typography.Text>
        <ul style={{ margin: 0, paddingInlineStart: 18 }}>
          {proposal.ops.slice(0, LIST_MAX).map(op => (
            <li key={op.id}>
              <Typography.Text style={{ fontSize: 13 }}>{describeDraftPatchOp(op)}</Typography.Text>
            </li>
          ))}
          {proposal.ops.length > LIST_MAX && (
            <li>
              <Typography.Text type="secondary">
                另有 {proposal.ops.length - LIST_MAX} 项
              </Typography.Text>
            </li>
          )}
        </ul>
        {preview &&
          (preview.conflictCount > 0 || preview.staleCount > 0 || preview.invalidCount > 0) && (
            <Flex gap={6} wrap>
              {preview.conflictCount > 0 && (
                <Tag color="warning">{preview.conflictCount} 项冲突</Tag>
              )}
              {preview.staleCount > 0 && <Tag>{preview.staleCount} 项已过期</Tag>}
              {preview.invalidCount > 0 && (
                <Tag color="error">{preview.invalidCount} 项不能应用</Tag>
              )}
            </Flex>
          )}
        {!open && call.resultSummary && (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {call.resultSummary}
          </Typography.Text>
        )}
        {open && (
          <Flex gap={8} wrap align="center">
            {reviewing ? (
              <Tag color="processing">正在分镜中查看</Tag>
            ) : (
              <Button
                size="small"
                type="primary"
                disabled={busy}
                onClick={() => void actions.open(ref)}
              >
                在分镜中查看
              </Button>
            )}
            <Tooltip
              title={
                actions.blockedReason ??
                (needsReview ? '有冲突、过期项或未保存的修改，请在分镜中审阅后应用' : undefined)
              }
            >
              <Button
                size="small"
                loading={busy}
                disabled={Boolean(actions.blockedReason) || needsReview || reviewing}
                onClick={() => void actions.apply(ref)}
              >
                全部应用
              </Button>
            </Tooltip>
            <Button
              size="small"
              type="link"
              danger
              disabled={busy}
              onClick={() => void actions.dismiss(ref)}
            >
              放弃
            </Button>
          </Flex>
        )}
      </Flex>
    </Card>
  )
}
