/**
 * @file 数据趋势折线图
 * @description 轻量 SVG 折线图：按同步时间展示单条发布某项累计数据的变化，标出最大值与首尾时间，悬停数据点显示数值与时间；颜色取自 Ant Design 主题 token，不引入图表库。
 */
import type { VideoPublicationMetricPoint } from '@knowframe/shared'
import { theme } from 'antd'
import { formatCompactNumber, formatDateTime } from '@/lib/format'
import { buildChartPoints, type ChartBox, toSvgPath, type TrendMetric } from '../video-publication'

const BOX: ChartBox = { width: 640, height: 200, padding: 28 }

interface MetricTrendChartProps {
  points: readonly VideoPublicationMetricPoint[]
  metric: TrendMetric
  label: string
}

export function MetricTrendChart({
  points,
  metric,
  label,
}: MetricTrendChartProps): React.JSX.Element {
  const { token } = theme.useToken()
  const chartPoints = buildChartPoints(points, metric, BOX)
  const max = Math.max(0, ...chartPoints.map(point => point.value))
  const first = chartPoints[0]
  const last = chartPoints[chartPoints.length - 1]
  const baseline = BOX.height - BOX.padding

  return (
    <svg
      role="img"
      aria-label={`${label}趋势`}
      viewBox={`0 0 ${BOX.width} ${BOX.height}`}
      style={{ width: '100%', height: 'auto', display: 'block' }}
    >
      <line
        x1={BOX.padding}
        x2={BOX.width - BOX.padding}
        y1={baseline}
        y2={baseline}
        stroke={token.colorBorder}
      />
      <line
        x1={BOX.padding}
        x2={BOX.width - BOX.padding}
        y1={BOX.padding}
        y2={BOX.padding}
        stroke={token.colorBorderSecondary}
        strokeDasharray="4 4"
      />
      <text x={BOX.padding} y={BOX.padding - 8} fontSize={11} fill={token.colorTextSecondary}>
        {formatCompactNumber(max)}
      </text>
      {chartPoints.length > 1 && (
        <path
          d={toSvgPath(chartPoints)}
          fill="none"
          stroke={token.colorPrimary}
          strokeWidth={2}
          strokeLinejoin="round"
        />
      )}
      {chartPoints.map(point => (
        <circle key={point.capturedAt} cx={point.x} cy={point.y} r={3.5} fill={token.colorPrimary}>
          <title>{`${formatDateTime(point.capturedAt)}：${label} ${point.value.toLocaleString()}`}</title>
        </circle>
      ))}
      {first && (
        <text x={BOX.padding} y={BOX.height - 8} fontSize={11} fill={token.colorTextSecondary}>
          {formatDateTime(first.capturedAt)}
        </text>
      )}
      {last && last !== first && (
        <text
          x={BOX.width - BOX.padding}
          y={BOX.height - 8}
          fontSize={11}
          textAnchor="end"
          fill={token.colorTextSecondary}
        >
          {formatDateTime(last.capturedAt)}
        </text>
      )}
    </svg>
  )
}
