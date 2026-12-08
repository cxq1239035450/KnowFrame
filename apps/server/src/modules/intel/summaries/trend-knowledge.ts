/**
 * @file 爆款规律总结知识库正文
 * @description 纯函数：生成爆款规律总结入库候选的标题与 Markdown 正文。正文开头注明这是 Agent 根据一个采集批次的公开爆款内容归纳的结果、不是平台统计数据，随后列出概述、选题方向、开场钩子、高频内容标签、文案建议、推荐 Hashtag、发布时间规律、版位差异、置信度、依据与局限。每个采集批次的每轮总结是一个独立条目，视频脚本按行业、版位、市场与语言取最新一条。
 */
import {
  type OutputLanguage,
  PersonaConfidence,
  type PublishMarket,
  SOCIAL_PLACEMENT_LABELS,
  type SocialPlacement,
  type SocialTrendSummary,
} from '@knowframe/shared'
import { describeLanguage, describeMarket } from '../social/social-collect-prompt'

export interface TrendKnowledgeInput {
  /** 未关联行业采集配置时为 null */
  topicName: string | null
  placements: readonly SocialPlacement[]
  market: PublishMarket
  language: OutputLanguage | null
  /** 采集批次创建时间，用于标题中的日期 */
  collectedAt: Date
  videoCount: number
  summary: SocialTrendSummary
}

const CONFIDENCE_LABELS: Record<PersonaConfidence, string> = {
  [PersonaConfidence.LOW]: '低',
  [PersonaConfidence.MEDIUM]: '中',
  [PersonaConfidence.HIGH]: '高',
}

export function trendTitle(
  input: Pick<
    TrendKnowledgeInput,
    'topicName' | 'placements' | 'market' | 'language' | 'collectedAt'
  >,
): string {
  const scope = [
    input.topicName ?? '通用',
    input.placements.map(placement => SOCIAL_PLACEMENT_LABELS[placement]).join(' / '),
    describeMarket(input.market),
    ...(input.language ? [describeLanguage(input.language)] : []),
  ].join(' · ')
  return `${scope} 爆款规律 ${input.collectedAt.toISOString().slice(0, 10)}`
}

const bullets = (items: readonly string[]): string[] =>
  items.length > 0 ? items.map(item => `- ${item}`) : ['- 无']

export function buildTrendKnowledgeContent(input: TrendKnowledgeInput): string {
  const { summary } = input
  const placements = input.placements.map(placement => SOCIAL_PLACEMENT_LABELS[placement])
  const industry = input.topicName ? `「${input.topicName}」行业` : '已采集行业'
  return [
    `> 说明：本总结由 Agent 根据${industry}在 ${placements.join('、')} 版位（${describeMarket(input.market)}，语言${describeLanguage(input.language)}）一个采集批次的 ${input.videoCount} 条公开爆款内容归纳，不是平台统计数据，结论仅供参考。`,
    '',
    `# ${trendTitle(input)}`,
    '',
    '## 概述',
    '',
    summary.summary,
    '',
    '## 爆款选题方向',
    '',
    ...bullets(summary.topicDirections),
    '',
    '## 开场钩子规律',
    '',
    ...bullets(summary.hookPatterns),
    '',
    '## 高频内容标签',
    '',
    ...bullets(summary.topContentTags.map(item => `${item.tag}（${item.count}）`)),
    '',
    '## 文案建议',
    '',
    ...bullets(summary.copywritingTips),
    '',
    '## 推荐 Hashtag',
    '',
    summary.hashtagSuggestions.length > 0 ? summary.hashtagSuggestions.join(' ') : '无',
    '',
    '## 发布时间规律',
    '',
    ...bullets(summary.postingTimeObservations),
    '',
    '## 版位差异',
    '',
    ...bullets(
      summary.placementNotes.map(
        item => `${SOCIAL_PLACEMENT_LABELS[item.placement]}：${item.note}`,
      ),
    ),
    '',
    '## 置信度',
    '',
    `${CONFIDENCE_LABELS[summary.confidence]}（${summary.confidence}）`,
    '',
    '## 依据',
    '',
    ...summary.evidence.map(item => `- ${item.note}：${item.url}`),
    '',
    '## 局限',
    '',
    ...bullets(summary.caveats),
  ].join('\n')
}
