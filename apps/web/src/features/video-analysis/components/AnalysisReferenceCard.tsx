/**
 * @file 视频分析的爆款内容数据
 * @description 分析来自爆款内容时展示随任务保存的平台数据：版位、发布账号、发布时间、播放与互动数据（拿不到的显示“—”），以及回到情报中心查看原内容详情的入口；这些数据是“爆款因素”等维度的依据。
 */
import { SOCIAL_PLACEMENT_LABELS, type VideoAnalysisReference } from '@knowframe/shared'
import { Card, Descriptions } from 'antd'
import { Link } from 'react-router'
import { formatCompactNumber, formatDateTime } from '@/lib/format'

export function AnalysisReferenceCard({
  reference,
  socialVideoId,
}: {
  reference: VideoAnalysisReference
  socialVideoId: string | null
}): React.JSX.Element {
  return (
    <Card
      size="small"
      title="爆款内容数据"
      extra={
        socialVideoId && <Link to={`/intel?tab=videos&video=${socialVideoId}`}>在情报中心查看</Link>
      }
    >
      <Descriptions size="small" column={2}>
        <Descriptions.Item label="版位">
          {SOCIAL_PLACEMENT_LABELS[reference.placement]}
        </Descriptions.Item>
        <Descriptions.Item label="发布账号">{reference.accountName || '—'}</Descriptions.Item>
        <Descriptions.Item label="发布时间">
          {reference.publishedAt ? formatDateTime(reference.publishedAt) : '未知'}
        </Descriptions.Item>
        <Descriptions.Item label="播放">{formatCompactNumber(reference.views)}</Descriptions.Item>
        <Descriptions.Item label="点赞">{formatCompactNumber(reference.likes)}</Descriptions.Item>
        <Descriptions.Item label="评论">
          {formatCompactNumber(reference.comments)}
        </Descriptions.Item>
        <Descriptions.Item label="分享">{formatCompactNumber(reference.shares)}</Descriptions.Item>
      </Descriptions>
    </Card>
  )
}
