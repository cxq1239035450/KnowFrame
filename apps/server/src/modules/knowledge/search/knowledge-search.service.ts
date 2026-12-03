/**
 * @file 知识检索服务
 * @description 对查询文本做向量化，在各条目的当前版本中按余弦距离检索，返回带引用依据的结果。
 */
import { Inject, Injectable } from '@nestjs/common'
import { DataSource } from 'typeorm'
import type { KnowledgeSearchHit, KnowledgeSearchRequest } from '@knowframe/shared'
import { LLM_PORT, type LlmPort } from '@integrations/llm/llm.port'
import { EMBEDDING_DIMENSIONS, EXCERPT_LENGTH } from '../knowledge.constants'

interface RawHit {
  entryId: string
  version: number
  title: string
  content: string
  sourceUrl: string | null
  score: string | number
}

// ORDER BY 直接使用距离表达式，才能命中 HNSW 索引
const SEARCH_SQL = `
  SELECT v.entry_id AS "entryId", v.version, e.title, v.content, v.source_url AS "sourceUrl",
         1 - (v.embedding <=> $1::vector) AS score
  FROM knowledge_versions v
  JOIN knowledge_entries e ON e.id = v.entry_id AND e.current_version = v.version
  ORDER BY v.embedding <=> $1::vector
  LIMIT $2`

@Injectable()
export class KnowledgeSearchService {
  constructor(
    private readonly dataSource: DataSource,
    @Inject(LLM_PORT) private readonly llm: LlmPort,
  ) {}

  async search(request: KnowledgeSearchRequest): Promise<KnowledgeSearchHit[]> {
    const [vector] = await this.llm.embed({ texts: [request.query], dimensions: EMBEDDING_DIMENSIONS })
    const rows: RawHit[] = await this.dataSource.query(SEARCH_SQL, [toVectorLiteral(vector!), request.topK])
    return rows.map(row => ({
      entryId: row.entryId,
      version: row.version,
      title: row.title,
      excerpt: toExcerpt(row.content),
      score: Number(row.score),
      citation: { entryId: row.entryId, version: row.version, title: row.title, sourceUrl: row.sourceUrl },
    }))
  }
}

export const toVectorLiteral = (vector: number[]): string => `[${vector.join(',')}]`

const toExcerpt = (content: string): string => {
  const chars = Array.from(content)
  return chars.length > EXCERPT_LENGTH ? `${chars.slice(0, EXCERPT_LENGTH).join('')}…` : content
}
