/**
 * @file 情报处理管线
 * @description 串联清洗、溯源标注与去重，把采集到的原始文档转换为可入库的资料列表。
 */
import type { IntelSourceType, Provenance } from '@knowframe/shared'
import type { CrawledDocument } from '@integrations/crawler/crawler.port'
import { cleanText } from './clean'
import { contentHashOf, dedupeByHash } from './dedupe'
import { buildProvenance } from './provenance'

export interface CollectedDocument {
  sourceType: IntelSourceType
  doc: CrawledDocument
}

export interface PreparedIntelItem {
  title: string
  content: string
  contentHash: string
  provenance: Provenance
}

export function runIntelPipeline(
  collected: CollectedDocument[],
  fetchedAt: string,
): PreparedIntelItem[] {
  const prepared = collected.flatMap(({ sourceType, doc }): PreparedIntelItem[] => {
    const content = cleanText(doc.rawContent)
    const title = cleanText(doc.title)
    const provenance = buildProvenance(doc, sourceType, fetchedAt)
    if (!content || !title || !provenance) return []
    return [{ title, content, contentHash: contentHashOf(content), provenance }]
  })
  return dedupeByHash(prepared)
}
