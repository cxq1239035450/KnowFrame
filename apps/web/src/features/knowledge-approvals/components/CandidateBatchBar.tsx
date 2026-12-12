/**
 * @file 批量审批栏
 * @description 勾选候选后出现在列表上方：显示已选数量，批量通过（双审有分歧或没有归属企业的候选自动跳过，需逐条处理）或批量驳回（可填写统一的驳回原因），都需要二次确认；执行时显示进度，结束后提示成功、失败与跳过的数量。
 */
import {
  KNOWLEDGE_CANDIDATE_MAX_NOTE,
  type KnowledgeCandidate,
  KnowledgeCandidateDecision,
} from '@knowframe/shared'
import { App, Button, Flex, Input, Popconfirm, Progress, Typography } from 'antd'
import { useState } from 'react'
import { useBatchDecideKnowledgeCandidates } from '../api/knowledge-approvals.api'
import { planBatchDecision, summarizeBatchResult } from '../candidate-review'
import { buildDecisionRequest } from '../candidate-status'

interface CandidateBatchBarProps {
  candidates: readonly KnowledgeCandidate[]
  onBusyChange: (busy: boolean) => void
  onDone: () => void
  onClear: () => void
}

const DECISION_LABEL: Record<KnowledgeCandidateDecision, string> = {
  [KnowledgeCandidateDecision.APPROVE]: '通过',
  [KnowledgeCandidateDecision.REJECT]: '驳回',
}

export function CandidateBatchBar({
  candidates,
  onBusyChange,
  onDone,
  onClear,
}: CandidateBatchBarProps): React.JSX.Element {
  const { message } = App.useApp()
  const batch = useBatchDecideKnowledgeCandidates()
  const [note, setNote] = useState('')
  const [progress, setProgress] = useState<{ done: number; total: number }>()
  const approvePlan = planBatchDecision(candidates, KnowledgeCandidateDecision.APPROVE)
  const rejectPlan = planBatchDecision(candidates, KnowledgeCandidateDecision.REJECT)

  const run = async (decision: KnowledgeCandidateDecision): Promise<void> => {
    const plan = decision === KnowledgeCandidateDecision.APPROVE ? approvePlan : rejectPlan
    const body = buildDecisionRequest(decision, note)
    if (!body.ok) {
      message.error(body.error)
      return
    }
    setProgress({ done: 0, total: plan.targets.length })
    onBusyChange(true)
    try {
      const result = await batch.mutateAsync({
        ids: plan.targets,
        body: body.value,
        onProgress: (done, total) => setProgress({ done, total }),
      })
      const summary = `批量${DECISION_LABEL[decision]}完成：${summarizeBatchResult(result, plan.skipped.length)}`
      if (result.failed.length > 0) message.warning(summary, 6)
      else message.success(summary)
      setNote('')
      onDone()
    } finally {
      setProgress(undefined)
      onBusyChange(false)
    }
  }

  if (progress) {
    return (
      <Flex align="center" gap={12}>
        <Typography.Text>
          正在处理 {progress.done}/{progress.total}
        </Typography.Text>
        <Progress
          percent={progress.total ? Math.round((progress.done / progress.total) * 100) : 100}
          size="small"
          style={{ width: 200, margin: 0 }}
        />
      </Flex>
    )
  }

  const conflictSkips = approvePlan.skipped.length - rejectPlan.skipped.length

  return (
    <Flex align="center" gap={8} wrap>
      <Typography.Text>已选 {candidates.length} 条</Typography.Text>
      <Popconfirm
        title={`批量通过 ${approvePlan.targets.length} 条？`}
        description={
          <Typography.Text type="secondary">
            通过的内容会写入知识库。
            {conflictSkips > 0 &&
              `其中 ${conflictSkips} 条双审有分歧或没有归属企业，将跳过，请逐条处理。`}
          </Typography.Text>
        }
        okText="通过"
        okButtonProps={{ disabled: approvePlan.targets.length === 0 }}
        onConfirm={() => run(KnowledgeCandidateDecision.APPROVE)}
      >
        <Button type="primary" size="small" disabled={approvePlan.targets.length === 0}>
          批量通过
        </Button>
      </Popconfirm>
      <Popconfirm
        title={`批量驳回 ${rejectPlan.targets.length} 条？`}
        description={
          <Flex vertical gap={6} style={{ width: 280 }}>
            <Typography.Text type="secondary">驳回后这些内容不会写入知识库。</Typography.Text>
            <Input.TextArea
              rows={2}
              value={note}
              maxLength={KNOWLEDGE_CANDIDATE_MAX_NOTE}
              placeholder="驳回原因（可选），会记录到每一条"
              onChange={event => setNote(event.target.value)}
            />
          </Flex>
        }
        okText="驳回"
        okButtonProps={{ danger: true, disabled: rejectPlan.targets.length === 0 }}
        onConfirm={() => run(KnowledgeCandidateDecision.REJECT)}
      >
        <Button danger size="small" disabled={rejectPlan.targets.length === 0}>
          批量驳回
        </Button>
      </Popconfirm>
      <Button type="link" size="small" onClick={onClear}>
        取消选择
      </Button>
    </Flex>
  )
}
