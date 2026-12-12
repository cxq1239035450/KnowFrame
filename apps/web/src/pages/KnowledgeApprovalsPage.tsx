/**
 * @file 入库审批页
 * @description 只展示当前工作空间的候选；主体是入库审批工作区：Agent 评估与 bot 校验过的入库候选（采集资料、视频分析结论、用户画像等）在这里由人工逐条或批量通过、驳回，通过的内容写入知识库；筛选条件与打开的候选保存在 URL 参数中。
 */
import { PageHeader } from '@/components/PageHeader'
import { ApprovalWorkspace } from '@/features/knowledge-approvals/components/ApprovalWorkspace'
import { useApprovalParams } from '@/features/knowledge-approvals/hooks/useApprovalParams'

export function KnowledgeApprovalsPage(): React.JSX.Element {
  const params = useApprovalParams()
  return (
    <>
      <PageHeader
        title="入库审批"
        description="Agent 评估与 bot 校验已完成双审的候选在这里由你决定是否写入知识库；双审有分歧的候选请打开逐条复核。"
      />
      <ApprovalWorkspace params={params} />
    </>
  )
}
