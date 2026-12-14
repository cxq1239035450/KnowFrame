/**
 * @file 人工审批
 * @description 待审批的候选可填写备注后通过（写入知识库；没有归属企业的候选不能通过，提示并链接到企业画像页）、通过后直接打开下一条待审批候选，或驳回（需二次确认）；已审批的候选展示审批结论、审批人、备注与时间，已入库的提供“查看知识条目”跳转到知识库并打开该条目。
 */
import {
  KNOWLEDGE_CANDIDATE_MAX_NOTE,
  KNOWLEDGE_PROFILE_REQUIRED_HINT,
  type KnowledgeCandidate,
  KnowledgeCandidateDecision,
} from '@knowframe/shared'
import { ArrowRightOutlined } from '@ant-design/icons'
import { Alert, App, Button, Card, Flex, Input, Popconfirm, Tag, Typography } from 'antd'
import { useState } from 'react'
import { Link } from 'react-router'
import { HelpTip } from '@/components/HelpTip'
import { ENTERPRISE_URL, knowledgeEntryUrl } from '@/lib/flow-links'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useDecideKnowledgeCandidate } from '../api/knowledge-approvals.api'
import { buildDecisionRequest, canApprove, canDecide } from '../candidate-status'

interface DecisionPanelProps {
  candidate: KnowledgeCandidate
  /** 下一条待审批候选；没有时不显示“通过并看下一条” */
  nextId?: string
  onNext?: (id: string) => void
}

export function DecisionPanel({
  candidate,
  nextId,
  onNext,
}: DecisionPanelProps): React.JSX.Element {
  const [note, setNote] = useState('')
  const [goNext, setGoNext] = useState(false)
  const { message } = App.useApp()
  const decide = useDecideKnowledgeCandidate()

  const submit = async (decision: KnowledgeCandidateDecision, next?: string): Promise<void> => {
    setGoNext(Boolean(next))
    const body = buildDecisionRequest(decision, note)
    if (!body.ok) {
      message.error(body.error)
      return
    }
    try {
      await decide.mutateAsync({ id: candidate.id, body: body.value })
      message.success(decision === 'approve' ? '已通过，内容已写入知识库' : '已驳回')
      setNote('')
      if (next) onNext?.(next)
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
          {approved && candidate.entryId && (
            <Link to={knowledgeEntryUrl(candidate.entryId, candidate.title)}>
              <Button type="primary" size="small">
                查看知识条目 <ArrowRightOutlined />
              </Button>
            </Link>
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

  const approvable = canApprove(candidate)
  return (
    <Card size="small" title="人工审批">
      <Flex vertical gap={8}>
        {!approvable && (
          <Alert
            type="warning"
            showIcon
            title={
              <Flex gap={6} align="center" wrap>
                <span>该候选没有归属企业，不能通过入库，只能驳回</span>
                <HelpTip
                  title={`${KNOWLEDGE_PROFILE_REQUIRED_HINT}；创建后重新采集或重新分析，新的候选会自动归属企业。`}
                />
              </Flex>
            }
            action={
              <Link to={ENTERPRISE_URL}>
                <Button size="small">去创建企业画像</Button>
              </Link>
            }
          />
        )}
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
            loading={decide.isPending && decide.variables?.body.decision === 'approve' && !goNext}
            disabled={decide.isPending || !approvable}
            onClick={() => void submit(KnowledgeCandidateDecision.APPROVE)}
          >
            通过并入库
          </Button>
          {nextId && onNext && approvable && (
            <Button
              loading={decide.isPending && decide.variables?.body.decision === 'approve' && goNext}
              disabled={decide.isPending}
              onClick={() => void submit(KnowledgeCandidateDecision.APPROVE, nextId)}
            >
              通过并看下一条
            </Button>
          )}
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
