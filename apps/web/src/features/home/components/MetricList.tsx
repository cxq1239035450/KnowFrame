/**
 * @file 首页运营概况
 * @description 情报指标展示累计数量和对应的近七日新增走势，其余指标保持紧凑排列，均可跳转到来源功能。
 */
import type { DashboardMetric, DashboardTrend } from '@knowframe/shared'
import { Tooltip } from 'antd'
import { useNavigate } from 'react-router'
import { formatCompactNumber } from '@/lib/format'
import { groupDashboardMetrics, sectionPath } from '../home'

interface MetricListProps {
  metrics: readonly DashboardMetric[]
  trends: readonly DashboardTrend[]
}

function DailyBars({ trend }: { trend: DashboardTrend }): React.JSX.Element {
  const max = Math.max(1, ...trend.points.map(point => point.value))
  return (
    <span className="home-daily-bars" aria-hidden>
      {trend.points.map(point => (
        <span
          key={point.date}
          data-zero={point.value === 0}
          style={{ height: Math.max(2, (point.value / max) * 24) }}
        />
      ))}
    </span>
  )
}

export function MetricList({ metrics, trends }: MetricListProps): React.JSX.Element {
  const navigate = useNavigate()
  const { highlights, remaining } = groupDashboardMetrics(metrics, trends)
  return (
    <div className="home-metric-grid">
      {highlights.map(({ metric, trend }) => (
        <Tooltip
          key={metric.key}
          title={
            <>
              <div>{trend.label}</div>
              {trend.points.map(point => (
                <div key={point.date}>
                  {point.date} · {point.value}
                </div>
              ))}
            </>
          }
        >
          <button
            type="button"
            className="home-metric home-metric-highlight"
            data-key={metric.key}
            onClick={() => navigate(sectionPath(metric.section))}
          >
            <span>{metric.label}</span>
            <strong>{formatCompactNumber(metric.value)}</strong>
            <DailyBars trend={trend} />
            {metric.hint && <span>{metric.hint}</span>}
          </button>
        </Tooltip>
      ))}
      {remaining.map(metric => (
        <Tooltip key={metric.key} title={metric.hint ?? metric.label}>
          <button
            type="button"
            className="home-metric"
            onClick={() => navigate(sectionPath(metric.section))}
          >
            <span>{metric.label}</span>
            <strong>{formatCompactNumber(metric.value)}</strong>
          </button>
        </Tooltip>
      ))}
    </div>
  )
}
