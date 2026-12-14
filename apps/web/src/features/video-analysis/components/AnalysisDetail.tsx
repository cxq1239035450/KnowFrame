/**
 * @file 视频分析详情
 * @description 视频分析页右栏：展示选中分析任务的视频（按链接分析时下载完成后才能播放；模拟下载的样例视频给出警告）、基本信息（时长、来源、创建时间）、爆款内容的平台数据、一条最重要的进度/中断/失败提示与重新分析、分析结果、bot 评分表（可重新校验）和入库审批入口；分辨率、文件大小、关键帧、分析维度与分析引擎等技术参数收在默认折叠的“详细信息”中。分析或校验进行中由 hook 自动轮询。
 */
import { ReloadOutlined } from '@ant-design/icons'
import { VIDEO_ANALYSIS_ASPECT_LABELS, VIDEO_ANALYSIS_ORIGIN_LABELS } from '@knowframe/shared'
import {
  Button,
  Card,
  Collapse,
  Descriptions,
  Empty,
  Flex,
  Result,
  Skeleton,
  Typography,
} from 'antd'
import { Link } from 'react-router'
import { NoticeAlert } from '@/components/NoticeAlert'
import { ScorecardCard } from '@/components/ScorecardCard'
import { VideoPlayer } from '@/components/VideoPlayer'
import {
  analysisDisplayName,
  canRerunAnalysis,
  canRetryAnalysisReview,
  formatDuration,
  getAnalysisProgressText,
} from '@/components/video-analysis/analysis-status'
import { AnalysisResultView } from '@/components/video-analysis/AnalysisResultView'
import { AnalysisStatusTag } from '@/components/video-analysis/AnalysisStatusTag'
import { SimulatedMediaAlert } from '@/components/video-analysis/SimulatedMediaAlert'
import { formatBytes, formatDateTime } from '@/lib/format'
import { ApiError, getErrorMessage } from '@/lib/request'
import {
  useRerunVideoAnalysis,
  useRetryVideoAnalysisReview,
  useVideoAnalysis,
} from '../api/video-analysis.api'
import { AnalysisReferenceCard } from './AnalysisReferenceCard'

export function AnalysisDetail({
  analysisId,
}: {
  analysisId: string | undefined
}): React.JSX.Element {
  const { data: analysis, isLoading, error } = useVideoAnalysis(analysisId)
  const rerun = useRerunVideoAnalysis()
  const retryReview = useRetryVideoAnalysisReview()

  const wrap = (
    body: React.ReactNode,
    extra?: React.ReactNode,
    title: React.ReactNode = '分析详情',
  ): React.JSX.Element => (
    <Card title={title} size="small" extra={extra}>
      {body}
    </Card>
  )

  if (!analysisId) return wrap(<Empty description="从左侧选择一条分析记录查看详情。" />)
  if (isLoading) return wrap(<Skeleton active paragraph={{ rows: 8 }} />)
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
  const resolution =
    analysis.width && analysis.height ? `${analysis.width}×${analysis.height}` : '—'
  const aspects = analysis.aspects.map(aspect => VIDEO_ANALYSIS_ASPECT_LABELS[aspect]).join('、')
  const name = analysisDisplayName(analysis)

  return wrap(
    <Flex vertical gap={12}>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        时长 {formatDuration(analysis.durationSec)} ·{' '}
        {VIDEO_ANALYSIS_ORIGIN_LABELS[analysis.origin]} · 创建于{' '}
        {formatDateTime(analysis.createdAt)}
      </Typography.Text>
      {analysis.sourceUrl && (
        <Typography.Link href={analysis.sourceUrl} target="_blank" rel="noreferrer">
          {analysis.sourceUrl}
        </Typography.Link>
      )}
      {analysis.note && <Typography.Text>关注点：{analysis.note}</Typography.Text>}
      {analysis.mediaUrl ? (
        <VideoPlayer src={analysis.mediaUrl} />
      ) : (
        <Typography.Text type="secondary">视频下载完成后可以在这里播放。</Typography.Text>
      )}
      <SimulatedMediaAlert analysis={analysis} />
      {analysis.reference && (
        <AnalysisReferenceCard
          reference={analysis.reference}
          socialVideoId={analysis.socialVideoId}
        />
      )}
      <NoticeAlert
        items={[
          mutationError && { kind: 'error', title: `提交失败：${getErrorMessage(mutationError)}` },
          error && { kind: 'error', title: `刷新状态失败：${getErrorMessage(error)}` },
          analysis.status === 'failed' &&
            analysis.error && { kind: 'failure', title: `分析失败：${analysis.error}` },
          progress && { kind: analysis.interrupted ? 'interrupted' : 'progress', title: progress },
        ]}
      />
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
      <Collapse
        ghost
        size="small"
        items={[
          {
            key: 'details',
            label: '详细信息',
            children: (
              <Descriptions size="small" column={2}>
                <Descriptions.Item label="分辨率">{resolution}</Descriptions.Item>
                <Descriptions.Item label="文件大小">
                  {analysis.bytes === null ? '—' : formatBytes(analysis.bytes)}
                </Descriptions.Item>
                <Descriptions.Item label="关键帧">
                  {analysis.frameCount === null ? '—' : `${analysis.frameCount} 张`}
                </Descriptions.Item>
                <Descriptions.Item label="分析引擎">{analysis.engine ?? '—'}</Descriptions.Item>
                <Descriptions.Item label="分析维度" span={2}>
                  剧本、运镜、产品{aspects ? `；补充：${aspects}` : ''}
                </Descriptions.Item>
              </Descriptions>
            ),
          },
        ]}
      />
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
    <span title={name}>{name}</span>,
  )
}
