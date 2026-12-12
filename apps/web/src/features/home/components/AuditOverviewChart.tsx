/**
 * @file Bot 校验与双审一致性分布图
 * @description 基于 Recharts BarChart 可视化展示全站 Bot 评分表结论（含硬规则打分异常）与入库待审候选的双审一致性分级；发现异常或双审分歧时支持一键让首页 Agent 诊断。
 */
import { RobotOutlined } from '@ant-design/icons'
import type { DashboardCandidateAudit, DashboardScorecardAudit } from '@knowframe/shared'
import { Button, Card, Flex, Segmented, Tag, Typography, theme } from 'antd'
import { useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  type AuditTone,
  buildCandidateAuditChartBars,
  buildScorecardChartBars,
} from '../home-charts'

type ChartTab = 'candidates' | 'scorecards'

interface AuditOverviewChartProps {
  scorecardAudit: DashboardScorecardAudit
  candidateAudit: DashboardCandidateAudit
  onAskDiagnose?: (prompt: string) => void
}

export function AuditOverviewChart({
  scorecardAudit,
  candidateAudit,
  onAskDiagnose,
}: AuditOverviewChartProps): React.JSX.Element {
  const { token } = theme.useToken()
  const [tab, setTab] = useState<ChartTab>('candidates')

  const toneColors: Record<AuditTone, string> = {
    success: token.colorSuccess,
    primary: token.colorPrimary,
    warning: token.colorWarning,
    danger: token.colorError,
    neutral: token.colorTextTertiary,
  }

  const bars =
    tab === 'candidates'
      ? buildCandidateAuditChartBars(candidateAudit)
      : buildScorecardChartBars(scorecardAudit)
  const riskCount = scorecardAudit.anomaly + candidateAudit.conflict

  return (
    <Card
      size="small"
      title={
        <Flex align="center" gap={8} wrap>
          <span>Bot 校验与双审监督</span>
          {riskCount > 0 ? (
            <Tag color="warning">{riskCount} 项分歧/异常待复核</Tag>
          ) : (
            <Tag color="success">无打分冲突</Tag>
          )}
        </Flex>
      }
      extra={
        <Segmented<ChartTab>
          size="small"
          value={tab}
          onChange={setTab}
          options={[
            { label: `入库双审 (${candidateAudit.pendingTotal})`, value: 'candidates' },
            { label: `Bot 评分表 (${scorecardAudit.total})`, value: 'scorecards' },
          ]}
        />
      }
    >
      <Flex vertical gap={8}>
        <figure
          aria-label={
            tab === 'candidates' ? '待审候选双审一致性柱状图' : 'Bot 评分表健康度分布柱状图'
          }
          style={{ margin: 0, width: '100%', height: 214 }}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={bars} margin={{ top: 8, right: 12, bottom: 0, left: -20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={token.colorSplit} vertical={false} />
              <XAxis
                dataKey="label"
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
                formatter={value => [Number(value ?? 0), '数量']}
              />
              <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={44} isAnimationActive={false}>
                {bars.map(entry => (
                  <Cell key={entry.key} fill={toneColors[entry.tone]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </figure>
        <Flex justify="space-between" align="center" gap={8} wrap>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {tab === 'candidates'
              ? `一致推荐通过 ${candidateAudit.consensusApprove} 条 · 分歧预警 ${candidateAudit.conflict} 条`
              : `合格 ${scorecardAudit.pass} 张 · 打分逻辑异常 ${scorecardAudit.anomaly} 张`}
          </Typography.Text>
          {onAskDiagnose && (
            <Button
              size="small"
              type="link"
              icon={<RobotOutlined />}
              style={{ paddingInline: 0 }}
              onClick={() =>
                onAskDiagnose(
                  '请检查最近的 Bot 评分表是否合理，列出双审分歧项和可以直接一键通过的高置信候选。',
                )
              }
            >
              让 Agent 诊断
            </Button>
          )}
        </Flex>
      </Flex>
    </Card>
  )
}
