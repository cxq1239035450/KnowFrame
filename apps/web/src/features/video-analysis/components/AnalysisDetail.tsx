/**
 * @file 视频分析详情
 * @description 展示选中分析任务的视频、基本信息、进度/中断/失败提示与重新分析、分析结果、bot 评分表（可重新校验）和入库审批入口；分析或校验进行中由 hook 自动轮询。
 */
import { ReloadOutlined } from '@ant-design/icons'
import { Alert, Button, Card, Empty, Flex, Result, Spin, Typography } from 'antd'
import { Link } from 'react-router'
import { ScorecardCard } from '@/components/ScorecardCard'
import { VideoPlayer } from '@/components/VideoPlayer'
import { formatBytes, formatDateTime } from '@/lib/format'
import { ApiError, getErrorMessage } from '@/lib/request'
import {
  analysisDisplayName,
  canRerunAnalysis,
  canRetryAnalysisReview,
  formatDuration,
  getAnalysisProgressText,
} from '../analysis-status'
import {
  useRerunVideoAnalysis,
  useRetryVideoAnalysisReview,
  useVideoAnalysis,
} from '../api/video-analysis.api'
import { AnalysisResultView } from './AnalysisResultView'
import { AnalysisStatusTag } from './AnalysisStatusTag'

export function AnalysisDetail({
  analysisId,
}: {
  analysisId: string | undefined
}): React.JSX.Element {
  const { data: analysis, isLoading, error } = useVideoAnalysis(analysisId)
  const rerun = useRerunVideoAnalysis()
  const retryReview = useRetryVideoAnalysisReview()

  const wrap = (body: React.ReactNode, extra?: React.ReactNode): React.JSX.Element => (
    <Card title="分析详情" size="small" extra={extra}>
      {body}
    </Card>
  )

  if (!analysisId) return wrap(<Empty description="上传一个视频，或从下方“分析记录”打开一条。" />)
  if (isLoading) return wrap(<Spin />)
  if (!analysis) {
    const notFound = error instanceof ApiError && (error.status === 404 || error.status === 400)
    return wrap(
      <Result
        status={notFound ? '404' : 'error'}
        title={notFound ? '分析记录不存在' : getErrorMessage(error)}
      />,
    )
  }

  const progress = getAnalysisProgressText(analysis)
  const mutationError = rerun.error ?? retryReview.error
  const resolution = analysis.width && analysis.height ? `${analysis.width}×${analysis.height}` : ''

  return wrap(
    <Flex vertical gap={12}>
      <Typography.Text strong>{analysisDisplayName(analysis)}</Typography.Text>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        时长 {formatDuration(analysis.durationSec)}
        {resolution ? ` · ${resolution}` : ''} · {formatBytes(analysis.bytes)}
        {analysis.engine ? ` · 分析：${analysis.engine}` : ''} · 上传于{' '}
        {formatDateTime(analysis.createdAt)}
      </Typography.Text>
      {analysis.sourceUrl && (
        <Typography.Link href={analysis.sourceUrl} target="_blank" rel="noreferrer">
          {analysis.sourceUrl}
        </Typography.Link>
      )}
      {analysis.note && <Typography.Text>关注点：{analysis.note}</Typography.Text>}
      <VideoPlayer src={analysis.mediaUrl} />
      {error && <Alert type="warning" showIcon title={`刷新状态失败：${getErrorMessage(error)}`} />}
      {mutationError && (
        <Alert type="error" showIcon title={`提交失败：${getErrorMessage(mutationError)}`} />
      )}
      {progress && (
        <Alert type={analysis.interrupted ? 'warning' : 'info'} showIcon title={progress} />
      )}
      {analysis.status === 'failed' && analysis.error && (
        <Alert type="error" showIcon title={`分析失败：${analysis.error}`} />
      )}
      {analysis.result && <AnalysisResultView result={analysis.result} />}
      {analysis.status === 'analyzed' && (
        <ScorecardCard
          review={analysis.review}
          subject="video-analysis"
          retrying={retryReview.isPending}
          onRetry={
            canRetryAnalysisReview(analysis) ? () => retryReview.mutate(analysis.id) : undefined
          }
        />
      )}
      {analysis.candidateId && (
        <Link to={`/knowledge-approvals?status=all&candidate=${analysis.candidateId}`}>
          查看入库审批
        </Link>
      )}
    </Flex>,
    <Flex gap={8} align="center">
      <AnalysisStatusTag analysis={analysis} />
      {canRerunAnalysis(analysis) && (
        <Button
          size="small"
          icon={<ReloadOutlined />}
          loading={rerun.isPending}
          onClick={() => rerun.mutate(analysis.id)}
        >
          重新分析
        </Button>
      )}
    </Flex>,
  )
}
