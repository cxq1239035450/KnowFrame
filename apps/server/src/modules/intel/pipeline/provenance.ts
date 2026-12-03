/**
 * @file 溯源标注
 * @description 为采集文档生成溯源信息（来源类型、地址、名称、采集时间、发布时间），并用共享 schema 校验。
 */
import { type IntelSourceType, type Provenance, ProvenanceSchema } from '@knowframe/shared'
import type { CrawledDocument } from '@integrations/crawler/crawler.port'

/** 返回 null 表示文档缺少合法的来源信息，应被丢弃 */
export function buildProvenance(
  doc: CrawledDocument,
  sourceType: IntelSourceType,
  fetchedAt: string,
): Provenance | null {
  const result = ProvenanceSchema.safeParse({
    sourceType,
    sourceUrl: doc.url,
    sourceName: doc.sourceName,
    fetchedAt,
    publishedAt: normalizeDate(doc.publishedAt),
  })
  return result.success ? result.data : null
}

function normalizeDate(value: string | null): string | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}
