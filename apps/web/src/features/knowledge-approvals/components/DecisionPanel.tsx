/**
 * @file 人工审批
 * @description 待审批的候选可填写备注后通过（写入知识库）或驳回（需二次确认）；已审批的候选展示审批结论、审批人、备注与时间。
 */
import {
  KNOWLEDGE_CANDIDATE_MAX_NOTE,
  type KnowledgeCandidate,
  KnowledgeCandidateDecision,
} from '@knowframe/shared'
import { App, Button, Card, Flex, Input, Popconfirm, Tag, Typography } from 'antd'
import { useState } from 'react'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useDecideKnowledgeCandidate } from '../api/knowledge-approvals.api'
import { buildDecisionRequest, canDecide } from '../candidate-status'

export function DecisionPanel({ candidate }: { candidate: KnowledgeCandidate }): React.JSX.Element {
  const [note, setNote] = useState('')
  const { message } = App.useApp()
  const decide = useDecideKnowledgeCandidate()

  const submit = async (decision: KnowledgeCandidateDecision): Promise<void> => {
    const body = buildDecisionRequest(decision, note)
    if (!body.ok) {
      message.error(body.error)
      return
    }
    try {
      await decide.mutateAsync({ id: candidate.id, body: body.value })
      message.success(decision === 'approve' ? '已通过，内容已写入知识库' : '已驳回')
      setNote('')
    } catch (error) {
      message.error(`审批失败：${getErrorMessage(error)}`)
    }
  }

  if (candidate.decision) {
    const approved = candidate.decision.decision === KnowledgeCandidateDecision.APPROVE
    return (
      <Card size="small" title="审批结论">
        <Flex vertical gap={6}>
          <Flex gap={8} align="center" wrap>
            <Tag color={approved ? 'success' : 'default'}>{approved ? '通过' : '驳回'}</Tag>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {candidate.decision.decidedBy} · {formatDateTime(candidate.decision.decidedAt)}
            </Typography.Text>
          </Flex>
          {candidate.decision.note && (
            <Typography.Paragraph className="pre-wrap" style={{ margin: 0 }}>
              {candidate.decision.note}
            </Typography.Paragraph>
          )}
          {candidate.entryId && (
            <Typography.Text type="secondary">知识条目：{candidate.entryId}</Typography.Text>
          )}
        </Flex>
      </Card>
    )
  }

  if (!canDecide(candidate)) {
    return (
      <Card size="small" title="人工审批">
        <Typography.Text type="secondary">Agent 评估完成后才能审批。</Typography.Text>
      </Card>
    )
  }

  return (
    <Card size="small" title="人工审批">
      <Flex vertical gap={8}>
        <Input.TextArea
          rows={3}
          value={note}
          maxLength={KNOWLEDGE_CANDIDATE_MAX_NOTE}
          showCount
          placeholder="备注（可选），例如驳回原因"
          onChange={event => setNote(event.target.value)}
          disabled={decide.isPending}
        />
        <Flex gap={8}>
          <Button
            type="primary"
            loading={decide.isPending && decide.variables?.body.decision === 'approve'}
            disabled={decide.isPending}
            onClick={() => void submit(KnowledgeCandidateDecision.APPROVE)}
          >
            通过并入库
          </Button>
          <Popconfirm
            title="确认驳回？"
            description="驳回后该内容不会写入知识库。"
            okText="驳回"
            okButtonProps={{ danger: true }}
            onConfirm={() => submit(KnowledgeCandidateDecision.REJECT)}
          >
            <Button
              danger
              loading={decide.isPending && decide.variables?.body.decision === 'reject'}
              disabled={decide.isPending}
            >
              驳回
            </Button>
          </Popconfirm>
        </Flex>
      </Flex>
    </Card>
  )
}
