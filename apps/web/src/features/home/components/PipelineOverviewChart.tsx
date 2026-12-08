/**
 * @file 全链路近 7 天产出趋势对比图
 * @description 基于 Recharts AreaChart 在同一时间轴对比展示情报采集、爆款发现、知识入库、视频生成与成功发布的每日趋势。
 */
import type { DashboardTrend } from '@knowframe/shared'
import { Card, Empty, theme } from 'antd'
import { useId } from 'react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { buildCombinedTrendData } from '../home-charts'

export function PipelineOverviewChart({
  trends,
}: {
  trends: readonly DashboardTrend[]
}): React.JSX.Element {
  const { token } = theme.useToken()
  const baseId = useId().replace(/:/g, '')
  const { series, rows } = buildCombinedTrendData(trends)
  const palette = [
    token.colorPrimary,
    token.colorInfo,
    token.colorSuccess,
    '#722ed1',
    '#eb2f96',
  ]

  return (
    <Card size="small" title="近 7 天闭环产出趋势对比">
      {rows.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无趋势数据" />
      ) : (
        <figure
          aria-label="近 7 天各模块闭环产出趋势对比面积图"
          style={{ margin: 0, width: '100%', height: 250 }}
        >
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
              <defs>
                {series.map((item, index) => {
                  const color = palette[index % palette.length] ?? token.colorPrimary
                  return (
                    <linearGradient
                      key={item.key}
                      id={`pipe-${baseId}-${index}`}
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop offset="5%" stopColor={color} stopOpacity={0.22} />
                      <stop offset="95%" stopColor={color} stopOpacity={0.01} />
                    </linearGradient>
                  )
                })}
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={token.colorSplit} vertical={false} />
              <XAxis
                dataKey="shortDate"
                tick={{ fontSize: 12, fill: token.colorTextSecondary }}
                axisLine={{ stroke: token.colorBorderSecondary }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 12, fill: token.colorTextSecondary }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  background: token.colorBgElevated,
                  border: `1px solid ${token.colorBorderSecondary}`,
                  borderRadius: token.borderRadius,
                  fontSize: 12,
                }}
                labelFormatter={(_, payload) => {
                  const first = payload?.[0]?.payload as { date?: string } | undefined
                  return first?.date ? `日期：${first.date}` : ''
                }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {series.map((item, index) => {
                const color = palette[index % palette.length] ?? token.colorPrimary
                return (
                  <Area
                    key={item.key}
                    type="monotone"
                    dataKey={item.key}
                    name={item.label}
                    stroke={color}
                    strokeWidth={2}
                    fill={`url(#pipe-${baseId}-${index})`}
                    isAnimationActive={false}
                  />
                )
              })}
            </AreaChart>
          </ResponsiveContainer>
        </figure>
      )}
    </Card>
  )
}
