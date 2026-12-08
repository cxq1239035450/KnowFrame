/**
 * @file 入库审批页
 * @description Agent 评估过的入库候选（采集资料、视频分析结论）在这里由人工通过或驳回，通过的内容写入知识库；筛选条件与打开的候选保存在 URL 参数中。
 */
import { Card, Flex, Typography } from 'antd'
import { CandidateDrawer } from '@/features/knowledge-approvals/components/CandidateDrawer'
import { CandidateTable } from '@/features/knowledge-approvals/components/CandidateTable'
import { useApprovalParams } from '@/features/knowledge-approvals/hooks/useApprovalParams'

export function KnowledgeApprovalsPage(): React.JSX.Element {
  const params = useApprovalParams()

  return (
    <Flex vertical gap={8}>
      <Typography.Title level={3} style={{ margin: 0 }}>
        入库审批
      </Typography.Title>
      <Typography.Text type="secondary">
        情报采集与视频分析产生的内容先由 Agent 评估、bot 校验，再由人工审批，通过后才写入知识库。
      </Typography.Text>
      <Card size="small">
        <CandidateTable
          status={params.status}
          source={params.source}
          selectedId={params.candidateId}
          onStatusChange={params.setStatus}
          onSourceChange={params.setSource}
          onOpen={params.openCandidate}
        />
      </Card>
      <CandidateDrawer
        candidateId={params.candidateId}
        onClose={() => params.openCandidate(undefined)}
      />
    </Flex>
  )
}
