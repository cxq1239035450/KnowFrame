/**
 * @file 首页图表与建议操作展示纯函数
 * @description 把首页看板的多模块按日趋势转换为联合时间轴图表行数据，把 Bot 评分健康度与入库双审一致性统计转换为柱状图序列，并为分级建议操作生成风险标签与参数摘要。
 */
import {
  ASSISTANT_ACTION_TIERS,
  AssistantActionTier,
  AssistantActionType,
  type DashboardCandidateAudit,
  type DashboardScorecardAudit,
  type DashboardTrend,
  type ExecutableAssistantAction,
  KnowledgeCandidateDecision,
  PUBLISH_PLACEMENTS,
} from '@knowframe/shared'
import { formatShortDate } from './home'

export type AuditTone = 'success' | 'primary' | 'warning' | 'danger' | 'neutral'

export interface AuditChartBar {
  key: string
  label: string
  value: number
  tone: AuditTone
}

export interface CombinedTrendSeries {
  key: string
  label: string
}

export interface CombinedTrendData {
  series: CombinedTrendSeries[]
  rows: Array<Record<string, string | number>>
}

export interface ActionCardMeta {
  tier: AssistantActionTier
  tierLabel: string
  tierColor: string
  needsPopconfirm: boolean
  parameterSummary: string
}

const PLACEMENT_LABELS = new Map(PUBLISH_PLACEMENTS.map(item => [item.id, item.label]))

/** 将多条按天统计的模块趋势合并到同一日期横轴，供全链路对比图使用 */
export function buildCombinedTrendData(trends: readonly DashboardTrend[]): CombinedTrendData {
  const series: CombinedTrendSeries[] = trends.map(item => ({
    key: item.key,
    label: item.label,
  }))
  const byDate = new Map<string, Record<string, string | number>>()
  for (const trend of trends) {
    for (const point of trend.points) {
      const existing = byDate.get(point.date) ?? {
        date: point.date,
        shortDate: formatShortDate(point.date),
      }
      existing[trend.key] = point.value
      byDate.set(point.date, existing)
    }
  }
  const rows = [...byDate.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([, row]) => {
      const filled: Record<string, string | number> = { ...row }
      for (const item of series) {
        if (typeof filled[item.key] !== 'number') filled[item.key] = 0
      }
      return filled
    })
  return { series, rows }
}

/** Bot 评分表结论与硬规则异常分布柱状图数据 */
export function buildScorecardChartBars(audit: DashboardScorecardAudit): AuditChartBar[] {
  return [
    { key: 'pass', label: '合格', value: audit.pass, tone: 'success' },
    { key: 'revise', label: '需修改', value: audit.revise, tone: 'primary' },
    { key: 'fail', label: '不合格', value: audit.fail, tone: 'neutral' },
    { key: 'anomaly', label: '打分异常', value: audit.anomaly, tone: 'danger' },
  ]
}

/** 待审批候选的双审一致性分布柱状图数据 */
export function buildCandidateAuditChartBars(audit: DashboardCandidateAudit): AuditChartBar[] {
  return [
    { key: 'consensusApprove', label: '一致推荐', value: audit.consensusApprove, tone: 'success' },
    { key: 'normalReview', label: '常规待审', value: audit.normalReview, tone: 'primary' },
    { key: 'conflict', label: '双审分歧', value: audit.conflict, tone: 'warning' },
    { key: 'consensusReject', label: '一致驳回', value: audit.consensusReject, tone: 'neutral' },
  ]
}

/** 为助手返回的可执行建议操作提取风险分级样式与参数摘要 */
export function describeExecutableAction(action: ExecutableAssistantAction): ActionCardMeta {
  const tier = ASSISTANT_ACTION_TIERS[action.type]
  const isL2 = tier === AssistantActionTier.L2
  const base = {
    tier,
    tierLabel: isL2 ? 'L2 知识库变更' : 'L1 低风险任务',
    tierColor: isL2 ? 'gold' : 'blue',
    needsPopconfirm: isL2,
  }

  switch (action.type) {
    case AssistantActionType.COLLECT_NEWS:
      return {
        ...base,
        parameterSummary: `热点资讯采集 · 关键词：${action.keywords.slice(0, 4).join('、')} · 市场：${action.market}${action.language ? ` · 语言：${action.language}` : ''}`,
      }
    case AssistantActionType.COLLECT_SOCIAL: {
      const terms = [...action.keywords, ...action.hashtags].slice(0, 4).join('、')
      return {
        ...base,
        parameterSummary: `爆款内容采集 · 词/标签：${terms} · 覆盖 ${action.placements.length} 个版位（${action.market}）`,
      }
    }
    case AssistantActionType.RETRY_COLLECTION_REVIEW:
      return {
        ...base,
        parameterSummary: `重新执行批次 Bot 校验 · 批次 ${action.collectionId.slice(0, 8)}`,
      }
    case AssistantActionType.DECIDE_CANDIDATE: {
      const verb =
        action.decision === KnowledgeCandidateDecision.APPROVE ? '审批通过并入库' : '审批驳回'
      return {
        ...base,
        parameterSummary: `${verb} · 「${action.candidateTitle}」`,
      }
    }
    case AssistantActionType.DRAFT_VIDEO_SCRIPT: {
      const placementLabel = PLACEMENT_LABELS.get(action.placement) ?? action.placement
      const excerpt =
        action.inputText.length > 36 ? `${action.inputText.slice(0, 36)}…` : action.inputText
      return {
        ...base,
        parameterSummary: `脚本草稿 · ${placementLabel}（${action.durationSec}s ${action.aspectRatio}）· ${excerpt}`,
      }
    }
  }
}
