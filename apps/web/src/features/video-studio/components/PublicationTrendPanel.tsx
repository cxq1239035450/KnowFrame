/**
 * @file 单条发布详情与趋势
 * @description 发布数据表格展开行：最近一次同步的各项数据、发布文案与 Hashtag、平台链接，以及可切换指标（播放、互动、点赞、新增粉丝）的趋势折线图；趋势点来自每次同步记录的快照。
 */
import type { VideoPublication } from '@knowframe/shared'
import { Alert, Col, Descriptions, Empty, Flex, Row, Segmented, Spin, Tag, Typography } from 'antd'
import { useState } from 'react'
import { formatCompactNumber, formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useVideoPublicationTrend } from '../api/video-publication.api'
import {
  formatPercent,
  TREND_METRIC_LABELS,
  TREND_METRICS,
  type TrendMetric,
} from '../video-publication'
import { MetricTrendChart } from './MetricTrendChart'

export function PublicationTrendPanel({
  publication,
}: {
  publication: VideoPublication
}): React.JSX.Element {
  const [metric, setMetric] = useState<TrendMetric>('views')
  const { data, isLoading, error } = useVideoPublicationTrend(publication.id)
  const m = publication.metrics
  const points = data?.points ?? []

  return (
    <Row gutter={[24, 12]}>
      <Col xs={24} xl={14}>
        <Flex vertical gap={8}>
          <Segmented<TrendMetric>
            size="small"
            value={metric}
            onChange={setMetric}
            options={TREND_METRICS.map(value => ({ value, label: TREND_METRIC_LABELS[value] }))}
          />
          {error && (
            <Alert type="error" showIcon title={`读取趋势失败：${getErrorMessage(error)}`} />
          )}
          {isLoading ? (
            <Spin />
          ) : points.length === 0 ? (
            <Empty description="还没有同步过数据，点击“同步数据”后会出现趋势" />
          ) : (
            <>
              <MetricTrendChart
                points={points}
                metric={metric}
                label={TREND_METRIC_LABELS[metric]}
              />
              {points.length === 1 && (
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  目前只有 1 次同步记录，再同步一次即可看到变化趋势。
                </Typography.Text>
              )}
            </>
          )}
        </Flex>
      </Col>
      <Col xs={24} xl={10}>
        <Descriptions size="small" column={2} bordered>
          <Descriptions.Item label="播放">{formatCompactNumber(m?.views)}</Descriptions.Item>
          <Descriptions.Item label="点赞">{formatCompactNumber(m?.likes)}</Descriptions.Item>
          <Descriptions.Item label="评论">{formatCompactNumber(m?.comments)}</Descriptions.Item>
          <Descriptions.Item label="分享">{formatCompactNumber(m?.shares)}</Descriptions.Item>
          <Descriptions.Item label="收藏">{formatCompactNumber(m?.saves)}</Descriptions.Item>
          <Descriptions.Item label="新增粉丝">
            {formatCompactNumber(m?.followersGained)}
          </Descriptions.Item>
          <Descriptions.Item label="平均观看">{m ? `${m.avgWatchSec} 秒` : '—'}</Descriptions.Item>
          <Descriptions.Item label="完播率">{formatPercent(m?.completionRate)}</Descriptions.Item>
          <Descriptions.Item label="发布时间" span={2}>
            {formatDateTime(publication.publishedAt)}
          </Descriptions.Item>
          <Descriptions.Item label="平台链接" span={2}>
            {publication.externalUrl ? (
              <Typography.Link href={publication.externalUrl} target="_blank" ellipsis>
                {publication.externalUrl}
              </Typography.Link>
            ) : (
              '—'
            )}
          </Descriptions.Item>
          <Descriptions.Item label="发布文案" span={2}>
            <Typography.Paragraph style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
              {publication.caption || '—'}
            </Typography.Paragraph>
            {publication.hashtags.length > 0 && (
              <Flex gap={4} wrap style={{ marginTop: 4 }}>
                {publication.hashtags.map(tag => (
                  <Tag key={tag} color="blue">
                    {tag}
                  </Tag>
                ))}
              </Flex>
            )}
          </Descriptions.Item>
        </Descriptions>
      </Col>
    </Row>
  )
}
