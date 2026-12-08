/**
 * @file 近 7 天趋势卡片
 * @description 每条趋势一张卡片：名称、所属功能页、近 7 天合计与折线小图，点击卡片进入对应功能页。
 */
import type { DashboardTrend } from '@knowframe/shared'
import { Card, Flex, Typography } from 'antd'
import { useNavigate } from 'react-router'
import { formatShortDate, sectionPath } from '../home'
import { SectionTag } from './SectionTag'
import { TrendSparkline } from './TrendSparkline'

export function TrendCards({ trends }: { trends: readonly DashboardTrend[] }): React.JSX.Element {
  const navigate = useNavigate()
  return (
    <Flex gap={12} wrap>
      {trends.map(trend => {
        const total = trend.points.reduce((sum, point) => sum + point.value, 0)
        const first = trend.points[0]
        const last = trend.points[trend.points.length - 1]
        return (
          <Card
            key={trend.key}
            size="small"
            hoverable
            style={{ flex: '1 1 240px' }}
            onClick={() => navigate(sectionPath(trend.section))}
          >
            <Flex justify="space-between" align="center" gap={8}>
              <Typography.Text strong>{trend.label}</Typography.Text>
              <SectionTag section={trend.section} />
            </Flex>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              近 {trend.points.length} 天共 {total}
            </Typography.Text>
            <TrendSparkline points={trend.points} label={trend.label} />
            {first && last && (
              <Flex justify="space-between">
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {formatShortDate(first.date)}
                </Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {formatShortDate(last.date)}
                </Typography.Text>
              </Flex>
            )}
          </Card>
        )
      })}
    </Flex>
  )
}
