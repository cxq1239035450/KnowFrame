/**
 * @file 发布数据汇总卡片
 * @description 按当前筛选条件展示发布记录数（已发布 / 发布中 / 失败）与已发布视频的累计播放、互动、新增粉丝、互动率和完播率。
 */
import type { VideoPublicationStats } from '@knowframe/shared'
import { Card, Col, Row, Statistic, Typography } from 'antd'
import { formatCompactNumber } from '@/lib/format'
import { formatPercent } from '../video-publication'

export function PublicationStatsCards({
  stats,
  loading,
}: {
  stats: VideoPublicationStats | undefined
  loading: boolean
}): React.JSX.Element {
  const interactions = stats ? stats.likes + stats.comments + stats.shares + stats.saves : undefined
  const items = [
    {
      title: '发布记录',
      value: stats?.total,
      extra:
        stats && `已发布 ${stats.published} · 发布中 ${stats.publishing} · 失败 ${stats.failed}`,
    },
    { title: '累计播放', value: formatCompactNumber(stats?.views) },
    {
      title: '累计互动',
      value: formatCompactNumber(interactions),
      extra:
        stats &&
        `赞 ${formatCompactNumber(stats.likes)} · 评 ${formatCompactNumber(stats.comments)} · 转 ${formatCompactNumber(stats.shares)} · 藏 ${formatCompactNumber(stats.saves)}`,
    },
    { title: '新增粉丝', value: formatCompactNumber(stats?.followersGained) },
    { title: '互动率', value: formatPercent(stats?.engagementRate, 2) },
    { title: '完播率（按播放加权）', value: formatPercent(stats?.completionRate) },
  ]
  return (
    <Row gutter={[12, 12]}>
      {items.map(item => (
        <Col key={item.title} xs={12} md={8} xl={4}>
          <Card size="small" loading={loading && !stats} style={{ height: '100%' }}>
            <Statistic title={item.title} value={item.value ?? '—'} />
            {item.extra && (
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {item.extra}
              </Typography.Text>
            )}
          </Card>
        </Col>
      ))}
    </Row>
  )
}
