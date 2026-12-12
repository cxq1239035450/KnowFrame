/**
 * @file 入库候选详情抽屉
 * @description 展示候选的来源、归属企业（提交时确定，只展示不可更改）、正文、Agent 入库评估、来源对象的 bot 评分表与人工审批区（可“通过并看下一条”）；加载时显示骨架屏，评估中由 hook 自动轮询。
 */
import { Alert, Descriptions, Drawer, Flex, Result, Skeleton, Tag, Typography } from 'antd'
import { toCompletedReview } from '@/components/scorecard'
import { ScorecardCard } from '@/components/ScorecardCard'
import { ownerLabel, useProfileNames } from '@/lib/enterprise-profiles'
import { formatDateTime } from '@/lib/format'
import { ApiError, getErrorMessage } from '@/lib/request'
import { useKnowledgeCandidate, useRetryCandidateAssessment } from '../api/knowledge-approvals.api'
import { CANDIDATE_SOURCE_META } from '../candidate-status'
import { CandidateAssessmentCard } from './CandidateAssessmentCard'
import { CandidateStatusTag } from './CandidateStatusTag'
import { DecisionPanel } from './DecisionPanel'

interface CandidateDrawerProps {
  candidateId: string | undefined
  /** 当前列表中的下一条待审批候选 */
  nextId?: string
  onOpen?: (id: string) => void
  onClose: () => void
}

const CONTENT_STYLE: React.CSSProperties = {
  maxHeight: 320,
  overflow: 'auto',
  margin: 0,
  padding: 12,
  borderRadius: 6,
  background: 'rgba(0, 0, 0, 0.02)',
}

export function CandidateDrawer({
  candidateId,
  nextId,
  onOpen,
  onClose,
}: CandidateDrawerProps): React.JSX.Element {
  const { data: candidate, isLoading, error } = useKnowledgeCandidate(candidateId)
  const retry = useRetryCandidateAssessment()
  const names = useProfileNames()

  const body = (): React.ReactNode => {
    if (isLoading) return <Skeleton active paragraph={{ rows: 10 }} />
    if (!candidate) {
      const notFound = error instanceof ApiError && (error.status === 404 || error.status === 400)
      return (
        <Result
          status={notFound ? '404' : 'error'}
          title={notFound ? '候选不存在' : getErrorMessage(error)}
        />
      )
    }
    const source = CANDIDATE_SOURCE_META[candidate.source]
    return (
      <Flex vertical gap={12}>
        {error && <Alert type="warning" showIcon title={`刷新失败：${getErrorMessage(error)}`} />}
        {retry.error && (
          <Alert type="error" showIcon title={`重新评估失败：${getErrorMessage(retry.error)}`} />
        )}
        <Descriptions size="small" column={2}>
          <Descriptions.Item label="来源">
            <Tag>{source.label}</Tag>
          </Descriptions.Item>
          <Descriptions.Item label="分类">{candidate.category ?? '—'}</Descriptions.Item>
          <Descriptions.Item label="归属企业" span={2}>
            {candidate.profileId ? ownerLabel(candidate.profileId, names) : '未归属'}
          </Descriptions.Item>
          <Descriptions.Item label="原始链接" span={2}>
            {candidate.sourceUrl ? (
              <Typography.Link href={candidate.sourceUrl} target="_blank" rel="noreferrer">
                {candidate.sourceUrl}
              </Typography.Link>
            ) : (
              '—'
            )}
          </Descriptions.Item>
          <Descriptions.Item label="创建时间">
            {formatDateTime(candidate.createdAt)}
          </Descriptions.Item>
          <Descriptions.Item label="更新时间">
            {formatDateTime(candidate.updatedAt)}
          </Descriptions.Item>
        </Descriptions>
        <Typography.Paragraph className="pre-wrap" style={CONTENT_STYLE}>
          {candidate.content}
        </Typography.Paragraph>
        <CandidateAssessmentCard
          candidate={candidate}
          retrying={retry.isPending}
          onRetry={() => retry.mutate(candidate.id)}
        />
        {candidate.scorecard ? (
          <ScorecardCard
            review={toCompletedReview(candidate.scorecard)}
            subject={candidate.scorecard.subject}
          />
        ) : (
          <Typography.Text type="secondary">来源对象暂无 bot 评分表</Typography.Text>
        )}
        <DecisionPanel key={candidate.id} candidate={candidate} nextId={nextId} onNext={onOpen} />
      </Flex>
    )
  }

  return (
    <Drawer
      open={Boolean(candidateId)}
      onClose={onClose}
      size={720}
      title={
        candidate ? (
          <Flex gap={8} align="center">
            <span>{candidate.title}</span>
            <CandidateStatusTag status={candidate.status} />
          </Flex>
        ) : (
          '入库候选'
        )
      }
      destroyOnHidden
    >
      {body()}
    </Drawer>
  )
}
