/**
 * @file 趋势迷你面积图
 * @description 基于 Recharts AreaChart 按天展示单个指标近 7 天的数量变化，悬停显示具体日期与数值，颜色取自 Ant Design 主题 token，并通过 useId 生成独立渐变标识避免多卡片冲突。
 */
import type { DashboardTrendPoint } from '@knowframe/shared'
import { theme } from 'antd'
import { useId } from 'react'
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatShortDate } from '../home'

export function TrendSparkline({
  points,
  label,
}: {
  points: readonly DashboardTrendPoint[]
  label: string
}): React.JSX.Element {
  const { token } = theme.useToken()
  const gradientId = `trend-spark-${useId().replace(/:/g, '')}`
  const data = points.map(point => ({
    date: point.date,
    shortDate: formatShortDate(point.date),
    value: point.value,
  }))

  return (
    <figure
      aria-label={`${label}近 ${points.length} 天趋势图`}
      style={{ margin: '6px 0 2px', width: '100%', height: 72 }}
      onClick={event => event.stopPropagation()}
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 6, right: 4, bottom: 0, left: 4 }}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={token.colorPrimary} stopOpacity={0.32} />
              <stop offset="95%" stopColor={token.colorPrimary} stopOpacity={0.03} />
            </linearGradient>
          </defs>
          <XAxis dataKey="shortDate" hide />
          <YAxis allowDecimals={false} hide domain={[0, 'auto']} />
          <Tooltip
            contentStyle={{
              background: token.colorBgElevated,
              border: `1px solid ${token.colorBorderSecondary}`,
              borderRadius: token.borderRadiusSM,
              fontSize: 12,
              padding: '4px 8px',
            }}
            labelFormatter={(_, payload) => {
              const first = payload?.[0]?.payload as { date?: string } | undefined
              return first?.date ?? ''
            }}
            formatter={value => [Number(value ?? 0), label]}
          />
          <Area
            type="monotone"
            dataKey="value"
            stroke={token.colorPrimary}
            strokeWidth={2}
            fill={`url(#${gradientId})`}
            activeDot={{ r: 4 }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </figure>
  )
}
