/**
 * @file 企业画像知识库正文
 * @description 纯函数：生成企业画像入库候选的槽位键、标题与 Markdown 正文；槽位键 enterprise:<画像 id> 让同一企业每次提交的画像版本写入同一知识条目。正文开头注明画像来源（Agent 阅读官网生成、是否经过人工编辑），随后列出概述、行业、产品、应用场景、目标客户、卖点、市场、关键词与 Hashtag、想要与不想要的内容、置信度与官网依据。
 */
import { type EnterpriseProfileContent, PersonaConfidence } from '@knowframe/shared'

const CONFIDENCE_LABELS: Record<PersonaConfidence, string> = {
  [PersonaConfidence.LOW]: '低',
  [PersonaConfidence.MEDIUM]: '中',
  [PersonaConfidence.HIGH]: '高',
}

export function enterpriseSlotKey(profileId: string): string {
  return `enterprise:${profileId}`
}

export function enterpriseKnowledgeTitle(
  content: EnterpriseProfileContent,
  revision: number,
): string {
  return `${content.name} 企业画像 v${revision}`
}

const bullets = (items: readonly string[]): string[] =>
  items.length > 0 ? items.map(item => `- ${item}`) : ['- 未提供']

export interface EnterpriseKnowledgeInput {
  website: string
  revision: number
  edited: boolean
  content: EnterpriseProfileContent
}

export function buildEnterpriseKnowledgeContent(input: EnterpriseKnowledgeInput): string {
  const { content } = input
  const origin = input.edited
    ? 'Agent 阅读企业官网生成，并经过人工编辑（以人工内容为准）'
    : 'Agent 阅读企业官网生成'
  return [
    `> 说明：本画像由${origin}，官网 ${input.website}。`,
    '',
    `# ${enterpriseKnowledgeTitle(content, input.revision)}`,
    '',
    '## 概述',
    '',
    content.summary,
    '',
    `- 主营行业：${content.industry}`,
    `- 目标市场：${content.markets.length > 0 ? content.markets.join('、') : '未提供'}`,
    '',
    '## 产品',
    '',
    ...content.products.map(
      product =>
        `- ${product.name}（${product.category}）${product.description ? `：${product.description}` : ''}`,
    ),
    '',
    '## 应用场景',
    '',
    ...bullets(content.applications),
    '',
    '## 目标客户',
    '',
    ...bullets(content.targetCustomers),
    '',
    '## 核心卖点',
    '',
    ...bullets(content.sellingPoints),
    '',
    '## 关键词与 Hashtag',
    '',
    `- 关键词：${content.keywords.join('、')}`,
    `- Hashtag：${content.hashtags.length > 0 ? content.hashtags.join(' ') : '未提供'}`,
    '',
    '## 想要借鉴的内容',
    '',
    ...bullets(content.wantedContent),
    '',
    '## 不想要的内容',
    '',
    ...bullets(content.excludedContent),
    '',
    '## 置信度',
    '',
    `${CONFIDENCE_LABELS[content.confidence]}（${content.confidence}）`,
    '',
    '## 依据',
    '',
    ...(content.evidence.length > 0
      ? content.evidence.map(item => `- ${item.note}：${item.url}`)
      : ['- 无']),
  ].join('\n')
}
