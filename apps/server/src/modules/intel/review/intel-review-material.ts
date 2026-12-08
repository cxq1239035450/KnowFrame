/**
 * @file 采集批次校验材料
 * @description 把一个采集批次（关键词、来源类型、采集方式与本批次的新资料）组织为交给 bot 校验的 Markdown 材料；每篇资料带序号 [n]，供评分表中的问题定位使用。纯函数，正文只给摘录。
 */
import type { IntelCollector, IntelSourceType } from '@knowframe/shared'
import { SOURCE_TYPE_LABELS } from '../collectors/intel-collect-prompt'

export const REVIEW_EXCERPT_MAX_CHARS = 1500

export interface ReviewMaterialCollection {
  keywords: string[]
  sourceTypes: IntelSourceType[]
  collector: IntelCollector
  engine: string | null
}

export interface ReviewMaterialItem {
  title: string
  content: string
  sourceType: IntelSourceType
  sourceUrl: string
  sourceName: string
  fetchedAt: Date
  publishedAt: Date | null
}

const typeLabel = (type: IntelSourceType): string => `${type}（${SOURCE_TYPE_LABELS[type]}）`

export function excerptOf(content: string, maxChars = REVIEW_EXCERPT_MAX_CHARS): string {
  return content.length > maxChars ? `${content.slice(0, maxChars)}…` : content
}

export function buildIntelReviewMaterial(
  collection: ReviewMaterialCollection,
  items: ReviewMaterialItem[],
): string {
  const header = [
    '# 情报采集批次',
    '',
    '请校验这一批采集结果的质量。资料按序号列出，问题定位请使用资料序号（如 [1]）。',
    '',
    `- 采集关键词：${collection.keywords.join('、')}`,
    `- 来源类型：${collection.sourceTypes.map(typeLabel).join('、')}`,
    `- 采集方式：${collection.collector}${collection.engine ? `（引擎 ${collection.engine}）` : ''}`,
    `- 资料数：${items.length}`,
  ]
  const sections = items.flatMap((item, index) => [
    '',
    `## [${index + 1}] ${item.title}`,
    '',
    `- 来源：${item.sourceName}`,
    `- 地址：${item.sourceUrl}`,
    `- 发布时间：${item.publishedAt?.toISOString() ?? '未知'}`,
    `- 采集时间：${item.fetchedAt.toISOString()}`,
    `- 来源类型：${typeLabel(item.sourceType)}`,
    '',
    `正文摘录（共 ${item.content.length} 字）：`,
    '',
    excerptOf(item.content),
  ])
  return [...header, ...sections].join('\n')
}
