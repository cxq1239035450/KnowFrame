/**
 * @file 采集结果元数据工具
 * @description Firecrawl 与 crawler-hub 适配器共用的纯函数：按来源类型追加的检索词后缀、从网页元数据中读取站点名与发布时间、把时间文本转为 ISO 8601，以及识别 fetch 超时错误。
 */
import { IntelSourceType } from '@knowframe/shared'

/** 按来源类型追加检索词，让同一关键词分别命中行业、竞品与参考内容 */
export const QUERY_SUFFIX: Record<IntelSourceType, string> = {
  [IntelSourceType.INDUSTRY]: '行业动态',
  [IntelSourceType.COMPETITOR]: '竞品 评测',
  [IntelSourceType.REFERENCE]: '宣传片 案例',
}

export const PUBLISHED_TIME_KEYS = [
  'publishedTime',
  'article:published_time',
  'og:article:published_time',
  'datePublished',
]
export const SITE_NAME_KEYS = ['ogSiteName', 'og:site_name']

export type PageMetadata = Record<string, unknown> | null | undefined

export function metadataString(metadata: PageMetadata, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = metadata?.[key]
    const first = Array.isArray(value) ? value[0] : value
    if (typeof first === 'string' && first.trim()) return first.trim()
  }
  return undefined
}

/** fetch 超时抛出的是 DOMException，跨 realm 时 instanceof Error 不成立，按 name 判断 */
export function isTimeoutError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name: unknown }).name === 'TimeoutError'
  )
}

export function toIsoOrNull(value: string | undefined): string | null {
  if (!value) return null
  const time = Date.parse(value)
  return Number.isNaN(time) ? null : new Date(time).toISOString()
}
